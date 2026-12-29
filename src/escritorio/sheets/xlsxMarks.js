/**
 * Notas e comentários no .xlsx, lidos e escritos direto nas partes do arquivo.
 * A nota é a "anotação" do Excel. O comentário é a conversa do Excel 365
 * (threadedComments) e leva junto o mesmo texto como anotação, para os programas
 * mais antigos e o LibreOffice.
 */
import JSZip from "jszip";
import { addr, key, parseAddr, unkey } from "./model.js";
import { newMarkId, spotOf } from "./sheetsMarks.logic.js";
import { LIMITS, isId } from "./sheetsSchema.logic.js";
import {
  XLSX_CREATOR,
  addRelations,
  all,
  attr,
  escapeXml as escape,
  first,
  parseXml,
  readRels,
  readText,
} from "./xlsxParts.js";

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const DOC =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MS = "http://schemas.microsoft.com/office";
const THREADS = `${MS}/spreadsheetml/2018/threadedcomments`;
const MS_REL = `${MS}/2017/10/relationships`;
/** Marca do gEdition no identificador da pessoa: assim cada um reconhece o que escreveu. */
const USER = "gedition:";
const PLACEHOLDER = "tc=";
const TEXT_MAX = 32_767;

const GUID = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/;
/** O mesmo texto dá sempre o mesmo identificador. */
export function guidOf(text) {
  if (GUID.test(text)) return text;
  let out = "";
  for (let part = 0; part < 4; part++) {
    let h = 0x811c9dc5 ^ (part * 0x9e3779b1);
    for (const ch of `${part}${text}`)
      h = Math.imul(h ^ ch.codePointAt(0), 0x01000193);
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out
    .toUpperCase()
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/**
 * O Excel aceita uma conversa por célula, e nota ou conversa. Quando a planilha tem
 * mais (duas pessoas comentaram juntas), tudo entra na conversa mais antiga.
 */
function perCell(sheet) {
  const threads = new Map();
  for (const t of sheet.comments || []) {
    const spot = spotOf(sheet, t.r, t.c);
    const k = key(spot.r1, spot.c1);
    const root = threads.get(k);
    if (root) {
      root.replies = [...root.replies, t, ...t.replies];
      root.resolved = root.resolved && t.resolved;
    } else threads.set(k, { ...t });
  }
  const notes = new Map();
  for (const [at, text] of Object.entries(sheet.notes || {})) {
    const pos = unkey(at);
    const spot = spotOf(sheet, pos.r, pos.c);
    const k = key(spot.r1, spot.c1);
    const root = threads.get(k);
    if (root)
      root.replies = [
        {
          id: guidOf(`nota:${at}:${text}`),
          author: "Nota",
          authorId: null,
          createdAt: root.createdAt,
          text,
        },
        ...root.replies,
      ];
    else notes.set(k, notes.has(k) ? `${notes.get(k)}\n${text}` : text);
  }
  return { threads, notes };
}

const plainThread = (t) =>
  [
    "[Comentário encadeado]",
    "",
    `${t.author}: ${t.text}`,
    ...t.replies.map((r) => `${r.author}: ${r.text}`),
  ]
    .join("\n")
    .slice(0, TEXT_MAX);

/** Caixa escondida que o Excel exige para cada anotação. */
function boxXml(k, text, i, page) {
  const { r, c } = unkey(k);
  const lines = text
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 28)), 0);
  const h = Math.max(4, Math.min(20, lines + 1));
  const top = Math.max(0, r - 1);
  return `<v:shape id="_x0000_s${
    1025 + page * 1024 + i
  }" type="#_x0000_t202" style="position:absolute;margin-left:60pt;margin-top:1.5pt;width:150pt;height:${
    h * 15
  }pt;z-index:${
    i + 1
  };visibility:hidden" fillcolor="#ffffe1" o:insetmode="auto"><v:fill color2="#ffffe1"/><v:shadow color="black" obscured="t"/><v:path o:connecttype="none"/><v:textbox style="mso-direction-alt:auto"><div style="text-align:left"></div></v:textbox><x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/><x:Anchor>${
    c + 1
  }, 15, ${top}, 10, ${c + 3}, 60, ${
    top + h
  }, 4</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>${r}</x:Row><x:Column>${c}</x:Column></x:ClientData></v:shape>`;
}

const drawingXml = (boxes, page) =>
  `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${
    page + 1
  }"/></o:shapelayout><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>${boxes.join(
    ""
  )}</xml>`;

const relation = (id, type, target) =>
  `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;

/** Põe notas e comentários no arquivo pronto, com as páginas na mesma ordem. */
export async function addMarksToXlsx(buffer, book) {
  if (!book.sheets.some((s) => s.notes || s.comments)) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const types = [];
  const people = new Map();
  const personOf = ({ author, authorId }) => {
    const userId = authorId == null ? author : `${USER}${authorId}`;
    const k = `${userId}|${author}`;
    if (!people.has(k))
      people.set(k, { id: guidOf(`pessoa:${k}`), author, userId });
    return people.get(k).id;
  };

  for (const [si, sheet] of book.sheets.entries()) {
    const { threads, notes } = perCell(sheet);
    if (!threads.size && !notes.size) continue;
    const n = si + 1;
    // Autor vazio é descartado pelo LibreOffice, e os outros trocariam de lugar
    const authors = [XLSX_CREATOR];
    const list = [...notes].map(([k, text]) => ({ k, text, author: 0 }));
    for (const [k, t] of threads)
      list.push({
        k,
        text: plainThread(t),
        author: authors.push(`${PLACEHOLDER}{${guidOf(t.id)}}`) - 1,
        uid: guidOf(t.id),
      });
    const order = ({ k }) => {
      const { r, c } = unkey(k);
      return r * LIMITS.cols + c;
    };
    list.sort((a, b) => order(a) - order(b));
    const items = list.map(({ k, text, author, uid }) => {
      const { r, c } = unkey(k);
      return `<comment ref="${addr(r, c)}" authorId="${author}" shapeId="0"${
        uid ? ` xr:uid="{${uid}}"` : ""
      }><text><r><rPr><sz val="9"/><rFont val="Tahoma"/></rPr><t xml:space="preserve">${escape(
        text
      )}</t></r></text></comment>`;
    });
    zip.file(
      `xl/comments${n}.xml`,
      `${HEAD}<comments xmlns="${MAIN}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="xr" xmlns:xr="${MS}/spreadsheetml/2014/revision"><authors>${authors
        .map((a) => `<author>${a}</author>`)
        .join("")}</authors><commentList>${items.join(
        ""
      )}</commentList></comments>`
    );
    types.push([
      `/xl/comments${n}.xml`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml",
    ]);
    zip.file(
      `xl/drawings/vmlDrawing${n}.vml`,
      drawingXml(
        list.map(({ k, text }, i) => boxXml(k, text, i, si)),
        si
      )
    );
    const relations = [
      relation(
        "rIdCaixas",
        `${DOC}/vmlDrawing`,
        `../drawings/vmlDrawing${n}.vml`
      ),
      relation("rIdNotas", `${DOC}/comments`, `../comments${n}.xml`),
    ];

    if (threads.size) {
      const body = [];
      for (const [k, t] of threads) {
        const { r, c } = unkey(k);
        const root = guidOf(t.id);
        const one = (entry, extra) =>
          `<threadedComment ref="${addr(r, c)}" dT="${new Date(entry.createdAt)
            .toISOString()
            .replace("Z", "")}" personId="{${personOf(entry)}}" id="{${guidOf(
            entry.id
          )}}"${extra}><text>${escape(entry.text)}</text></threadedComment>`;
        body.push(one(t, t.resolved ? ' done="1"' : ""));
        for (const reply of t.replies)
          body.push(one(reply, ` parentId="{${root}}"`));
      }
      zip.file(
        `xl/threadedComments/threadedComment${n}.xml`,
        `${HEAD}<ThreadedComments xmlns="${THREADS}" xmlns:x="${MAIN}">${body.join(
          ""
        )}</ThreadedComments>`
      );
      types.push([
        `/xl/threadedComments/threadedComment${n}.xml`,
        "application/vnd.ms-excel.threadedcomments+xml",
      ]);
      relations.push(
        relation(
          "rIdConversas",
          `${MS_REL}/threadedComment`,
          `../threadedComments/threadedComment${n}.xml`
        )
      );
    }
    // eslint-disable-next-line no-await-in-loop
    await addRelations(
      zip,
      `xl/worksheets/_rels/sheet${n}.xml.rels`,
      relations
    );
    const page = `xl/worksheets/sheet${n}.xml`;
    // eslint-disable-next-line no-await-in-loop
    const xml = await zip.file(page).async("string");
    zip.file(
      page,
      // A ordem das partes é fixa: depois dos gráficos
      xml.replace(
        /<(tableParts|extLst)\b|<\/worksheet>/,
        (part) => `<legacyDrawing xmlns:r="${DOC}" r:id="rIdCaixas"/>${part}`
      )
    );
  }

  if (people.size) {
    zip.file(
      "xl/persons/person.xml",
      `${HEAD}<personList xmlns="${THREADS}" xmlns:x="${MAIN}">${[
        ...people.values(),
      ]
        .map(
          ({ id, author, userId }) =>
            `<person displayName="${escape(
              author
            )}" id="{${id}}" userId="${escape(userId)}" providerId="None"/>`
        )
        .join("")}</personList>`
    );
    types.push([
      "/xl/persons/person.xml",
      "application/vnd.ms-excel.person+xml",
    ]);
    await addRelations(zip, "xl/_rels/workbook.xml.rels", [
      relation("rIdPessoas", `${MS_REL}/person`, "persons/person.xml"),
    ]);
  }
  const contents = await zip.file("[Content_Types].xml").async("string");
  zip.file(
    "[Content_Types].xml",
    contents
      .replace(/<Types\b[^>]*>/, (open) =>
        /Extension="vml"/.test(contents)
          ? open
          : `${open}<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>`
      )
      .replace(
        "</Types>",
        `${types
          .map(
            ([part, type]) =>
              `<Override PartName="${part}" ContentType="${type}"/>`
          )
          .join("")}</Types>`
      )
  );
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

// ---------------- ler
const bare = (id) => (id || "").replace(/[{}]/g, "").toUpperCase();
const textOf = (node) =>
  all(node, "t")
    .filter((t) => t.parentNode?.localName !== "rPh")
    .map((t) => t.textContent)
    .join("")
    .replace(/\r\n?/g, "\n");
const timeOf = (text) => {
  // Sem fuso escrito, a data do Excel é a universal
  const zone = /(Z|[+-]\d\d:\d\d)$/.test(text || "") ? "" : "Z";
  const time = Date.parse(`${text}${zone}`);
  return Number.isFinite(time) && time >= 0 ? time : 0;
};

async function readPeople(zip) {
  const rels = await readRels(zip, "xl/workbook.xml");
  const people = new Map();
  for (const { type, path } of rels.values()) {
    if (type !== "person" || !path) continue;
    // eslint-disable-next-line no-await-in-loop
    const xml = await readText(zip, path);
    if (!xml) continue;
    for (const node of all(parseXml(xml), "person")) {
      const user = attr(node, "userId") || "";
      const mine = user.startsWith(USER) ? user.slice(USER.length) : null;
      const author = attr(node, "displayName") || "Sem nome";
      people.set(bare(attr(node, "id")), {
        author,
        authorId: /^\d{1,15}$/.test(mine || "") ? Number(mine) : mine || null,
      });
    }
  }
  return people;
}

/** Completa as páginas já lidas com as notas e os comentários de cada uma. */
export async function readXlsxMarks(zip, pages, sheets) {
  const people = await readPeople(zip);
  for (const page of pages) {
    const sheet = sheets.find((s) => s.name === page.name);
    if (!sheet) continue;
    const parts = { comments: [], threadedComment: [] };
    // eslint-disable-next-line no-await-in-loop
    const rels = await readRels(zip, page.path);
    // eslint-disable-next-line no-await-in-loop
    for (const { type, path } of rels.values())
      if (parts[type] && path) parts[type].push(await readText(zip, path));

    const place = (node) => {
      const pos = parseAddr((attr(node, "ref") || "").replace(/\$/g, ""));
      if (!pos || pos.r < 0 || pos.r >= LIMITS.rows || pos.c >= LIMITS.cols)
        return null;
      // A marca pode estar depois da última célula preenchida
      sheet.rows = Math.max(sheet.rows, pos.r + 1);
      sheet.cols = Math.max(sheet.cols, pos.c + 1);
      return pos;
    };
    const threads = new Map();
    const answers = [];
    for (const xml of parts.threadedComment.filter(Boolean))
      for (const node of all(parseXml(xml), "threadedComment")) {
        const pos = place(node);
        const text = (first(node, "text")?.textContent || "")
          .replace(/\r\n?/g, "\n")
          .slice(0, LIMITS.mark);
        if (!pos || !text.trim()) continue;
        const id = bare(attr(node, "id"));
        const entry = {
          id: isId(id) ? id : newMarkId(),
          ...(people.get(bare(attr(node, "personId"))) || {
            author: "Sem nome",
            authorId: null,
          }),
          createdAt: timeOf(attr(node, "dT")),
          text,
        };
        const parent = attr(node, "parentId");
        if (parent) answers.push({ parent: bare(parent), entry, pos });
        else
          threads.set(id, {
            ...entry,
            ...pos,
            resolved: /^(1|true)$/.test(attr(node, "done") || ""),
            replies: [],
          });
      }
    for (const { parent, entry, pos } of answers) {
      const root = threads.get(parent);
      if (root) root.replies.push(entry);
      else
        threads.set(entry.id, {
          ...entry,
          ...pos,
          resolved: false,
          replies: [],
        });
    }
    if (threads.size) sheet.comments = [...threads.values()];

    const talked = new Set([...threads.values()].map((t) => key(t.r, t.c)));
    const notes = {};
    for (const xml of parts.comments.filter(Boolean)) {
      const root = parseXml(xml);
      const authors = all(first(root, "authors"), "author").map(
        (a) => a.textContent || ""
      );
      for (const node of all(root, "comment")) {
        const pos = place(node);
        if (!pos) continue;
        const k = key(pos.r, pos.c);
        const copy = (authors[Number(attr(node, "authorId"))] || "").startsWith(
          PLACEHOLDER
        );
        // Cópia de uma conversa que já foi lida
        if (copy && talked.has(k)) continue;
        const text = textOf(first(node, "text")).slice(0, LIMITS.mark);
        if (text.trim()) notes[k] = text;
      }
    }
    if (Object.keys(notes).length) sheet.notes = notes;
  }
}
