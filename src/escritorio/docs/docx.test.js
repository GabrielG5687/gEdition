import test from "node:test";
import assert from "node:assert/strict";
import { DOMParser } from "@xmldom/xmldom";
import { tiptapToDocx } from "./docxExport.js";
import { importDocx } from "./docxImport.js";
import { normPage } from "./pageSizes.js";

if (!global.DOMParser) global.DOMParser = DOMParser;

const EMPTY = { type: "doc", content: [{ type: "paragraph" }] };

test("documento vazio salvo abre em branco, na página padrão", async () => {
  const blob = await tiptapToDocx(EMPTY, normPage(null), [], {});
  const result = await importDocx(Buffer.from(await blob.arrayBuffer()));
  assert.deepEqual(
    result.content.content.map((node) => [
      node.type,
      node.content?.length || 0,
    ]),
    [["paragraph", 0]]
  );
  assert.deepEqual(normPage(result.page), normPage(null));
  assert.deepEqual(result.comments || [], []);
});
