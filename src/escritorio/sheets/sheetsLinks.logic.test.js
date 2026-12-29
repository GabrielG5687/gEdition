import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLink } from "./sheetsLinks.logic.js";

test("aceita http, https e mailto, e completa o que falta", () => {
  const cases = {
    "https://exemplo.com/a?b=1#c": "https://exemplo.com/a?b=1#c",
    "HTTP://exemplo.com": "HTTP://exemplo.com",
    "mailto:a@exemplo.com": "mailto:a@exemplo.com",
    " www.exemplo.com ": "https://www.exemplo.com",
    "exemplo.com:8080/x": "https://exemplo.com:8080/x",
    "a@exemplo.com": "mailto:a@exemplo.com",
  };
  for (const [input, expected] of Object.entries(cases))
    assert.equal(normalizeLink(input), expected);
});

test("recusa qualquer outro protocolo, mesmo disfarçado", () => {
  const cases = [
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    "\u0001javascript:alert(1)",
    "javascript:1/1",
    "data:text/html,<script>",
    "vbscript:x",
    "file:///c:/x",
    "ftp://exemplo.com",
    "//exemplo.com",
    "/interno",
    "#Aba!A1",
    "mailto:",
    "https://",
    "",
    null,
    42,
    `https://exemplo.com/${"a".repeat(3000)}`,
  ];
  for (const input of cases)
    assert.equal(normalizeLink(input), null, String(input).slice(0, 40));
});
