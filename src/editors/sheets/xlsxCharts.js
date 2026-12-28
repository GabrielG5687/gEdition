import JSZip from 'jszip';
import { key } from './model.js';
import { paletteColor, seriesType, isSecondary } from './charts.js';

const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
const CT_DRAWING = 'application/vnd.openxmlformats-officedocument.drawing+xml';
const CT_CHART = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml';
const REL_DRAWING = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing';
const REL_CHART = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart';
const EMU = 9525;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const colName = (c) => { let s = ''; c++; while (c > 0) { c--; s = String.fromCharCode(65 + (c % 26)) + s; c = Math.floor(c / 26); } return s; };
const cellRef = (name, r, c) => `'${String(name).replace(/'/g, "''")}'!$${colName(c)}$${r + 1}`;
const rangeRef = (name, r1, c1, r2, c2) => `${cellRef(name, r1, c1)}:${cellRef(name, r2, c2)}`;
const hex = (c) => String(c || '4472C4').replace('#', '').toUpperCase().slice(0, 6);
const colorXml = (c) => `<a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill>`;
const titleXml = (text) => !text ? '' : `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr/></a:pPr><a:r><a:rPr lang="pt-BR"/><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;

function specs(chart, sheet) {
  const d = chart.data;
  if (!d) return null;
  const scatter = chart.type === 'scatter';
  const hasHeader = chart.hasHeader !== false;
  const hasCategories = chart.hasCategories !== false;
  const byRow = !!chart.byRow && !scatter;
  const name = sheet.name;
  const series = [];
  let catRef = null;
  let xRef = null;

  if (byRow) {
    const c0 = hasCategories ? d.c1 + 1 : d.c1;
    const r0 = hasHeader ? d.r1 + 1 : d.r1;
    if (c0 <= d.c2) catRef = rangeRef(name, d.r1, c0, d.r1, d.c2);
    for (let r = r0; r <= d.r2; r++) {
      const idx = series.length;
      series.push({
        idx,
        nameRef: hasHeader ? cellRef(name, r, d.c1) : null,
        valRef: rangeRef(name, r, c0, r, d.c2),
        type: scatter ? 'scatter' : seriesType(chart, idx),
        secondary: isSecondary(chart, idx),
        color: paletteColor(chart, idx),
      });
    }
  } else {
    const r0 = hasCategories ? d.r1 + 1 : d.r1;
    const c0 = hasHeader ? d.c1 + 1 : d.c1;
    const firstDataCol = scatter ? c0 : c0;
    if (d.r1 <= d.r2) catRef = rangeRef(name, r0, d.c1, d.r2, d.c1);
    if (scatter && firstDataCol <= d.c2) xRef = rangeRef(name, r0, firstDataCol, d.r2, firstDataCol);
    for (let c = scatter ? firstDataCol + 1 : c0; c <= d.c2; c++) {
      const idx = series.length;
      series.push({
        idx,
        nameRef: hasHeader ? cellRef(name, d.r1, c) : null,
        valRef: rangeRef(name, r0, c, d.r2, c),
        type: scatter ? 'scatter' : seriesType(chart, idx),
        secondary: isSecondary(chart, idx),
        color: paletteColor(chart, idx),
      });
    }
  }
  return { catRef, xRef, series };
}

function serXml(s, kind, chart) {
  const nameXml = s.nameRef ? `<c:tx><c:strRef><c:f>${esc(s.nameRef)}</c:f></c:strRef></c:tx>` : `<c:tx><c:v>Série ${s.idx + 1}</c:v></c:tx>`;
  const catXml = kind === 'scatter'
    ? `<c:xVal><c:numRef><c:f>${esc(s.xRef)}</c:f></c:numRef></c:xVal>`
    : `<c:cat><c:strRef><c:f>${esc(s.catRef)}</c:f></c:strRef></c:cat>`;
  const valXml = `<c:${kind === 'scatter' ? 'yVal' : 'val'}><c:numRef><c:f>${esc(s.valRef)}</c:f></c:numRef></c:${kind === 'scatter' ? 'yVal' : 'val'}>`;
  const smooth = chart.smooth && kind === 'line' ? '<c:smooth val="1"/>' : '';
  return `<c:ser><c:idx val="${s.idx}"/><c:order val="${s.idx}"/>${nameXml}<c:spPr>${colorXml(s.color)}</c:spPr>${catXml}${valXml}${smooth}</c:ser>`;
}

function chartElement(kind, series, chart, sp) {
  const ax = sp.secondary ? [102, 103] : [100, 101];
  const axIds = kind === 'pie' || kind === 'doughnut' ? '' : `<c:axId val="${ax[0]}"/><c:axId val="${ax[1]}"/>`;
  const tag = kind === 'column' ? 'barChart' : kind === 'pie' ? 'pieChart' : `${kind}Chart`;
  const grouping = kind === 'pie' || kind === 'doughnut' || kind === 'scatter' ? ''
    : `<c:grouping val="${chart.stacked ? 'stacked' : 'standard'}"/>`;
  const barDir = kind === 'bar' || kind === 'column' ? `<c:barDir val="${kind === 'bar' ? 'bar' : 'col'}"/>` : '';
  const style = kind === 'scatter' ? '<c:scatterStyle val="lineMarker"/>' : '';
  const ser = series.map((s) => serXml(s, kind === 'bar' || kind === 'column' ? 'cat' : kind, chart)).join('');
  const extra = kind === 'doughnut' ? '<c:holeSize val="55"/>' : '';
  return `<c:${tag}>${barDir}${grouping}${style}<c:varyColors val="0"/>${ser}${extra}${axIds}</c:${tag}>`;
}

function axesXml(chart, spec) {
  const hasSec = chart.type === 'combo' && spec.series.some((s) => s.secondary);
  if (chart.type === 'pie' || chart.type === 'doughnut') return '';
  const grid = chart.showGrid !== false ? '<c:majorGridlines/>' : '';
  const catTitle = titleXml(chart.xTitle);
  const valTitle = titleXml(chart.yTitle);
  const xAxis = chart.type === 'scatter'
    ? `<c:valAx><c:axId val="100"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${grid}${catTitle}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="101"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`
    : `<c:catAx><c:axId val="100"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${catTitle}<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="101"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>`;
  const yAxis = `<c:valAx><c:axId val="101"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${grid}${valTitle}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="100"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  const sec = hasSec
    ? `<c:catAx><c:axId val="102"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="1"/><c:axPos val="t"/><c:crossAx val="103"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>`
      + `<c:valAx><c:axId val="103"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="r"/>${titleXml(chart.y2Title)}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="102"/><c:crosses val="max"/><c:crossBetween val="between"/></c:valAx>`
    : '';
  return xAxis + yAxis + sec;
}

function chartXml(chart, spec) {
  const pie = chart.type === 'pie' || chart.type === 'doughnut';
  const series = pie ? spec.series.slice(0, 1) : spec.series;
  const groups = [];
  if (chart.type === 'combo') {
    for (const secondary of [false, true]) {
      for (const kind of ['column', 'area', 'line']) {
        const list = series.filter((s) => s.secondary === secondary && (s.type === kind || (s.type === 'bar' && kind === 'column')));
        if (list.length) groups.push({ kind: kind === 'column' ? 'column' : kind, series: list, secondary });
      }
    }
  } else {
    const kind = chart.type === 'column' ? 'column' : chart.type;
    if (series.length) groups.push({ kind, series, secondary: false });
  }
  const legendPos = { bottom: 'b', top: 't', left: 'l', right: 'r' }[chart.legendPos] || 'b';
  const legend = chart.legend === false ? '' : `<c:legend><c:legendPos val="${legendPos}"/><c:overlay val="0"/></c:legend>`;
  const body = groups.map((g) => chartElement(g.kind, g.series, chart, g)).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="${R}"><c:roundedCorners val="0"/><c:chart>${titleXml(chart.title)}<c:autoTitleDeleted val="${chart.title ? 0 : 1}"/><c:plotArea><c:layout/>${body}${axesXml(chart, spec)}</c:plotArea>${legend}<c:plotVisOnly val="1"/></c:chart><c:spPr>${colorXml(chart.bg || '#ffffff')}<a:ln><a:solidFill><a:srgbClr val="${hex(chart.border || '#dadce0')}"/></a:solidFill></a:ln></c:spPr></c:chartSpace>`;
}

function drawingXml(charts, sheet, chartRels) {
  const anchors = charts.map((ch, i) => {
    let x = Math.max(0, ch.x || 0); let y = Math.max(0, ch.y || 0);
    let col = 0; let row = 0;
    while (col < 16383 && x >= (sheet.colW[col] ?? 100)) { x -= sheet.colW[col] ?? 100; col++; }
    while (row < 1048575 && y >= (sheet.rowH[row] ?? 21)) { y -= sheet.rowH[row] ?? 21; row++; }
    const rid = chartRels[i];
    return `<xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${Math.round(x * EMU)}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${Math.round(y * EMU)}</xdr:rowOff></xdr:from>`
      + `<xdr:ext cx="${Math.round((ch.w || 520) * EMU)}" cy="${Math.round((ch.h || 340) * EMU)}"/>`
      + `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Gráfico ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>`
      + `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>`
      + `<a:graphic><a:graphicData uri="${C}"><c:chart xmlns:c="${C}" xmlns:r="${R}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${A}" xmlns:r="${R}">${anchors}</xdr:wsDr>`;
}

const relsXml = (items) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL}">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join('')}</Relationships>`;

export async function injectChartsXlsx(buffer, book) {
  const all = book.charts || [];
  if (!all.length) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  let chartNo = 0; let drawingNo = 0;
  let ct = await zip.file('[Content_Types].xml').async('string');

  for (let si = 0; si < book.sheets.length; si++) {
    const sheet = book.sheets[si];
    const charts = all.filter((ch) => ch.sheetId === sheet.id);
    if (!charts.length) continue;
    const sheetFile = `xl/worksheets/sheet${si + 1}.xml`;
    const sheetZip = zip.file(sheetFile);
    if (!sheetZip) continue;
    const sheetXml = await sheetZip.async('string');
    const valid = charts.map((ch) => ({ ch, spec: specs(ch, sheet) })).filter((x) => x.spec?.series.length);
    if (!valid.length) continue;

    drawingNo++;
    const drawName = `drawing${drawingNo}.xml`;
    const drawPath = `xl/drawings/${drawName}`;
    const drawRelsPath = `xl/drawings/_rels/${drawName}.rels`;
    const chartRels = [];
    const drawRelItems = [];
    for (const { ch, spec } of valid) {
      chartNo++;
      const chartName = `chart${chartNo}.xml`;
      const rid = `rId${chartNo}`;
      zip.file(`xl/charts/${chartName}`, chartXml(ch, spec));
      chartRels.push(rid);
      drawRelItems.push([rid, REL_CHART, `../charts/${chartName}`]);
      ct = ct.replace('</Types>', `<Override PartName="/xl/charts/${chartName}" ContentType="${CT_CHART}"/></Types>`);
    }
    zip.file(drawPath, drawingXml(valid.map((x) => x.ch), sheet, chartRels));
    zip.file(drawRelsPath, relsXml(drawRelItems));
    ct = ct.replace('</Types>', `<Override PartName="/${drawPath}" ContentType="${CT_DRAWING}"/></Types>`);

    const sheetRelsPath = `xl/worksheets/_rels/sheet${si + 1}.xml.rels`;
    let sheetRels = zip.file(sheetRelsPath) ? await zip.file(sheetRelsPath).async('string') : relsXml([]);
    const used = [...sheetRels.matchAll(/Id="rId(\d+)"/g)].map((m) => Number(m[1]));
    const nextId = `rId${used.length ? Math.max(...used) + 1 : 1}`;
    sheetRels = sheetRels.replace('</Relationships>', `<Relationship Id="${nextId}" Type="${REL_DRAWING}" Target="../drawings/${drawName}"/></Relationships>`);
    zip.file(sheetRelsPath, sheetRels);
    zip.file(sheetFile, sheetXml.replace('</worksheet>', `<drawing r:id="${nextId}"/></worksheet>`));
  }

  zip.file('[Content_Types].xml', ct);
  return zip.generateAsync({ type: 'arraybuffer' });
}
