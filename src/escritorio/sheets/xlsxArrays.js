/**
 * Fórmulas que ocupam várias células no .xlsx. A biblioteca grava como fórmula de matriz
 * antiga, de tamanho fixo; a marca abaixo diz ao Excel que o resultado cresce e encolhe.
 */
import JSZip from "jszip";

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const METADATA = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<metadata xmlns="${MAIN}" xmlns:xda="http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray"><metadataTypes count="1"><metadataType name="XLDAPR" minSupportedVersion="120000" copy="1" pasteAll="1" pasteValues="1" merge="1" splitFirst="1" rowColShift="1" clearFormats="1" clearComments="1" assign="1" coerce="1" cellMeta="1"/></metadataTypes><futureMetadata name="XLDAPR" count="1"><bk><extLst><ext uri="{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}"><xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk></futureMetadata><cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata></metadata>`;

/** cells: por página, os endereços das fórmulas (["C1", …]). */
export async function markDynamicArrays(buffer, cells) {
  if (!cells.some((list) => list.length)) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const edit = async (path, change) =>
    zip.file(path, change(await zip.file(path).async("string")));
  for (const [si, list] of cells.entries()) {
    if (!list.length) continue;
    const wanted = new Set(list);
    // eslint-disable-next-line no-await-in-loop
    await edit(`xl/worksheets/sheet${si + 1}.xml`, (xml) =>
      xml.replace(/<c r="([A-Z]+\d+)"/g, (part, a) =>
        wanted.has(a) ? `${part} cm="1"` : part
      )
    );
  }
  zip.file("xl/metadata.xml", METADATA);
  await edit("[Content_Types].xml", (xml) =>
    xml.replace(
      "</Types>",
      '<Override PartName="/xl/metadata.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml"/></Types>'
    )
  );
  await edit("xl/_rels/workbook.xml.rels", (xml) =>
    xml.replace(
      "</Relationships>",
      '<Relationship Id="rIdMetadata" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sheetMetadata" Target="metadata.xml"/></Relationships>'
    )
  );
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
