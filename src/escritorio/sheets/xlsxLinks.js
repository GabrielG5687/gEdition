/**
 * Links em células com número no .xlsx. A biblioteca só grava link em texto, e
 * trocar o número por texto tiraria a célula das contas.
 */
import JSZip from "jszip";
import { addr, unkey } from "./model.js";
import { addRelations, escapeXml } from "./xlsxParts.js";

const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
/** O que vem depois dos links na ordem fixa das partes da página. */
const AFTER =
  /<(printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<\/worksheet>/;

export async function addNumberLinks(buffer, book) {
  const found = book.sheets.map((sheet) =>
    [...sheet.cells].filter(
      ([, cell]) =>
        cell.link &&
        cell.f == null &&
        cell.v != null &&
        typeof cell.v !== "string"
    )
  );
  if (!found.some((list) => list.length)) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  for (const [si, list] of found.entries()) {
    if (!list.length) continue;
    const page = `xl/worksheets/sheet${si + 1}.xml`;
    const links = list
      .map(([k], i) => {
        const { r, c } = unkey(k);
        return `<hyperlink xmlns:r="${REL}" ref="${addr(
          r,
          c
        )}" r:id="rIdLink${i}"/>`;
      })
      .join("");
    // eslint-disable-next-line no-await-in-loop
    const xml = await zip.file(page).async("string");
    zip.file(
      page,
      xml.includes("</hyperlinks>")
        ? xml.replace("</hyperlinks>", `${links}</hyperlinks>`)
        : xml.replace(
            AFTER,
            (part) => `<hyperlinks>${links}</hyperlinks>${part}`
          )
    );
    // eslint-disable-next-line no-await-in-loop
    await addRelations(
      zip,
      `xl/worksheets/_rels/sheet${si + 1}.xml.rels`,
      list.map(
        ([, cell], i) =>
          `<Relationship Id="rIdLink${i}" Type="${REL}/hyperlink" Target="${escapeXml(
            cell.link
          )}" TargetMode="External"/>`
      )
    );
  }
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
