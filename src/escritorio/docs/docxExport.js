// Converte o JSON do TipTap em um arquivo .docx (biblioteca docx), mantendo a formatação
// usada pelo editor: fontes, tamanhos, cores, realce, links, alinhamento, entrelinha, recuo,
// listas (com marcadores, numeradas e de tarefas), tabelas, imagens, citações e código.
import { pageDims, mmToTwips } from "./pageSizes.js";
import {
  borderOf,
  normLayout,
  normRotation,
  splitCommentIds,
  isFloating,
  isMovable,
  layoutMode,
} from "./docsImage.logic.js";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ShadingType,
  BorderStyle,
  LevelFormat,
  AlignmentType,
  ExternalHyperlink,
  ImageRun,
  PageBreak,
  CommentRangeStart,
  CommentRangeEnd,
  CommentReference,
  Header,
  Footer,
  PageNumber,
  PageOrientation,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  VerticalPositionRelativeFrom,
  TextWrappingType,
  BuilderElement,
  LineRuleType,
} from "docx";

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];
const ALIGN = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};
const NUM_REF = "gedition-ordered";
const MAX_IMG_WIDTH = 624; // largura útil da página Carta com margens de 1 pol, em px

const hex = (c) => {
  if (!c) return undefined;
  if (c.startsWith("#"))
    return c.length === 4
      ? c
          .slice(1)
          .split("")
          .map((x) => x + x)
          .join("")
      : c.slice(1, 7);
  const m = c.match(/\d+/g);
  return m && m.length >= 3
    ? m
        .slice(0, 3)
        .map((n) => Number(n).toString(16).padStart(2, "0"))
        .join("")
    : undefined;
};

function runOptions(marks = []) {
  const o = {};
  marks.forEach((m) => {
    switch (m.type) {
      case "bold":
        o.bold = true;
        break;
      case "italic":
        o.italics = true;
        break;
      case "underline":
        o.underline = {};
        break;
      case "strike":
        o.strike = true;
        break;
      case "subscript":
        o.subScript = true;
        break;
      case "superscript":
        o.superScript = true;
        break;
      case "code":
        o.font = "Consolas";
        o.shading = { type: ShadingType.CLEAR, fill: "EEEEEE", color: "auto" };
        break;
      case "highlight":
        o.shading = {
          type: ShadingType.CLEAR,
          fill: hex(m.attrs?.color) || "FFFF00",
          color: "auto",
        };
        break;
      case "textStyle":
        if (m.attrs?.color) o.color = hex(m.attrs.color);
        if (m.attrs?.fontSize)
          o.size = Math.round(Number(m.attrs.fontSize) * 2);
        if (m.attrs?.fontFamily)
          o.font = m.attrs.fontFamily.split(",")[0].replace(/["']/g, "").trim();
        break;
      default:
    }
  });
  return o;
}

function dataUrlToBytes(src) {
  const [, meta, b64] = src.match(/^data:([^;]+);base64,(.*)$/) || [];
  if (!b64) return null;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const type = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/gif": "gif",
    "image/bmp": "bmp",
  }[meta];
  return type ? { bytes, type } : null;
}

async function imageRun(attrs) {
  let src = attrs.src || "";
  if (!src.startsWith("data:")) {
    // Imagem por URL: tenta baixar (só funciona se o servidor permitir CORS).
    try {
      const blob = await (await fetch(src)).blob();
      src = await new Promise((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
  const data = dataUrlToBytes(src);
  if (!data) return null;
  const size = await new Promise((res) => {
    const img = new Image();
    img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => res({ w: 300, h: 200 });
    img.src = src;
  });
  const pct =
    typeof attrs.width === "string" && attrs.width.endsWith("%")
      ? parseFloat(attrs.width) / 100
      : null;
  const width = Math.min(
    pct ? MAX_IMG_WIDTH * pct : parseFloat(attrs.width) || size.w,
    MAX_IMG_WIDTH
  );
  // Altura própria (imagem esticada) vale na proporção da largura gravada.
  const ownRatio = parseFloat(attrs.height) / parseFloat(attrs.width);
  const ratio = !pct && ownRatio > 0 ? ownRatio : size.h / size.w || 1;
  const rotation = normRotation(attrs.rotation);
  const alt = attrs.alt || "";
  const border = borderOf(attrs);
  const run = new ImageRun({
    data: data.bytes,
    type: data.type,
    transformation: {
      width,
      height: Math.round(width * ratio),
      ...(rotation ? { rotation } : {}),
    },
    ...(alt
      ? { altText: { name: "Imagem", title: "", description: alt } }
      : {}),
    ...floatingOptions(attrs),
    ...(border
      ? {
          outline: {
            type: "solidFill",
            solidFillType: "rgb",
            value: border.color.slice(1).toUpperCase(),
            width: Math.round(border.width * 12700),
          },
        }
      : {}),
  });
  if (border && border.style !== "solid") setDash(run, border.style);
  return run;
}

// A biblioteca não oferece borda pontilhada ou tracejada: completa o <a:ln> dela.
function setDash(element, style) {
  if (element?.rootKey === "a:ln") {
    element.root.push(
      new BuilderElement({
        name: "a:prstDash",
        attributes: {
          val: { key: "val", value: style === "dotted" ? "sysDot" : "dash" },
        },
      })
    );
    return true;
  }
  return (
    Array.isArray(element?.root) &&
    element.root.some((child) => setDash(child, style))
  );
}

// Texto ao redor: no Word a imagem fica ancorada ao parágrafo, com quebra quadrada.
function floatingOptions({ layout, x, y }) {
  const side = { "wrap-left": "LEFT", "wrap-right": "RIGHT" }[layout];
  const cm = (v) => Math.round(v * 360000);
  const emu = (px) => Math.round((Number(px) || 0) * 9525);
  if (isMovable(layout) && layoutMode(layout) !== "wrap")
    return {
      floating: {
        horizontalPosition: {
          relative: HorizontalPositionRelativeFrom.COLUMN,
          offset: emu(x),
        },
        verticalPosition: {
          relative: VerticalPositionRelativeFrom.PARAGRAPH,
          offset: isFloating(layout) ? emu(y) : 0,
        },
        wrap: {
          type: isFloating(layout)
            ? TextWrappingType.NONE
            : TextWrappingType.TOP_AND_BOTTOM,
        },
        behindDocument: layout === "behind",
        allowOverlap: true,
      },
    };
  if (layoutMode(layout) !== "wrap") return {};
  return {
    floating: {
      horizontalPosition: {
        relative: HorizontalPositionRelativeFrom.COLUMN,
        ...(side
          ? { align: HorizontalPositionAlign[side] }
          : { offset: emu(x) }),
      },
      verticalPosition: {
        relative: VerticalPositionRelativeFrom.PARAGRAPH,
        offset: emu(y),
      },
      wrap: { type: TextWrappingType.SQUARE },
      margins: {
        top: cm(0.1),
        bottom: cm(0.2),
        left: cm(side === "LEFT" ? 0 : 0.4),
        right: cm(side === "RIGHT" ? 0 : 0.4),
      },
    },
  };
}

// Imagem com os comentários abertos ligados a ela (início e fim em volta da imagem).
async function commentedImage(attrs, cs) {
  const idx = cs ? cs.counter++ : -1;
  const nums = cs
    ? splitCommentIds(attrs.commentIds)
        .map((id) => cs.num[id])
        .filter((n) => n !== undefined)
    : [];
  const out = [];
  nums.forEach((n) => {
    if (cs.started.has(n)) return;
    cs.started.add(n);
    out.push(new CommentRangeStart(n));
  });
  const img = await imageRun(attrs);
  if (img) out.push(img);
  nums.forEach((n) => {
    if (cs.last[n] === idx)
      out.push(
        new CommentRangeEnd(n),
        new TextRun({ children: [new CommentReference(n)] })
      );
  });
  return out;
}

// cs: estado dos comentários durante a exportação (contador de trechos de texto em ordem,
// número de cada comentário no Word e o último trecho de texto de cada um).
async function inlineRuns(nodes = [], cs = null) {
  const out = [];
  for (const c of nodes) {
    if (c.type === "hardBreak") {
      out.push(new TextRun({ break: 1 }));
      continue;
    }
    if (c.type === "pageNumber") {
      out.push(
        new TextRun({ children: [PageNumber.CURRENT], ...runOptions(c.marks) })
      );
      continue;
    }
    if (c.type === "image") {
      out.push(...(await commentedImage(c.attrs || {}, cs)));
      continue;
    }
    if (c.type !== "text") continue;
    const idx = cs ? cs.counter++ : -1;
    const nums = cs
      ? (c.marks || [])
          .filter((m) => m.type === "comment")
          .map((m) => cs.num[m.attrs?.commentId])
          .filter((n) => n !== undefined)
      : [];
    nums.forEach((n) => {
      if (!cs.started.has(n)) {
        cs.started.add(n);
        out.push(new CommentRangeStart(n));
      }
    });
    const run = new TextRun({ text: c.text || "", ...runOptions(c.marks) });
    const link = (c.marks || []).find((m) => m.type === "link");
    if (link?.attrs?.href) {
      out.push(
        new ExternalHyperlink({
          link: link.attrs.href,
          children: [
            new TextRun({
              text: c.text || "",
              ...runOptions(c.marks),
              color: "1155CC",
              underline: {},
            }),
          ],
        })
      );
    } else {
      out.push(run);
    }
    nums.forEach((n) => {
      if (cs.last[n] === idx)
        out.push(
          new CommentRangeEnd(n),
          new TextRun({ children: [new CommentReference(n)] })
        );
    });
  }
  return out.length ? out : [new TextRun("")];
}

function paragraphOptions(attrs = {}, ctx = {}) {
  const o = {};
  if (attrs.textAlign && ALIGN[attrs.textAlign])
    o.alignment = ALIGN[attrs.textAlign];
  const spacing = {};
  if (attrs.lineHeight)
    spacing.line = Math.round(Number(attrs.lineHeight) * 240);
  if (attrs.spaceBefore != null)
    spacing.before = Math.round(attrs.spaceBefore * 20);
  if (attrs.spaceAfter != null)
    spacing.after = Math.round(attrs.spaceAfter * 20);
  if (Object.keys(spacing).length) o.spacing = spacing;
  const left = Math.round((attrs.indent || 0) * 720 + (ctx.quote ? 720 : 0));
  if (left) o.indent = { left };
  if (ctx.quote)
    o.border = {
      left: { style: BorderStyle.SINGLE, size: 12, color: "CBD5E1", space: 8 },
    };
  return o;
}

// page: { size: 'a4' | 'letter', margin: cm }
// comments: comentários do editor; os abertos viram comentários nativos do Word
// (as respostas entram como parágrafos do mesmo comentário).
// hf: { header, footer } — JSON do TipTap do cabeçalho e do rodapé (ou null).
export async function tiptapToDocx(
  content,
  page = { size: "a4", margin: 2.54 },
  comments = [],
  hf = {}
) {
  let listInstance = 0;
  const open = comments.filter((c) => !c.resolved && !c.draft);
  const cs = { counter: 0, num: {}, last: {}, started: new Set() };
  open.forEach((c, i) => {
    cs.num[c.id] = i;
  });
  // Primeira passada: acha o último trecho de texto de cada comentário, na mesma ordem da exportação.
  let counter = 0;
  const scan = (n) => {
    if (n.type === "codeBlock") return;
    if (n.type === "image") {
      const idx = counter++;
      splitCommentIds(n.attrs?.commentIds).forEach((id) => {
        if (cs.num[id] !== undefined) cs.last[cs.num[id]] = idx;
      });
      return;
    }
    if (n.type === "text") {
      const idx = counter++;
      (n.marks || []).forEach((m) => {
        if (m.type === "comment" && cs.num[m.attrs?.commentId] !== undefined)
          cs.last[cs.num[m.attrs.commentId]] = idx;
      });
    }
    (n.content || []).forEach(scan);
  };
  scan(content || {});
  const usedComments = open.filter((c) => cs.last[cs.num[c.id]] !== undefined);

  const blocks = async (nodes, ctx = {}) => {
    const out = [];
    for (const n of nodes || []) out.push(...(await block(n, ctx)));
    return out;
  };

  const block = async (node, ctx) => {
    switch (node.type) {
      case "paragraph":
        return [
          new Paragraph({
            ...paragraphOptions(node.attrs, ctx),
            ...(ctx.list || {}),
            children: [
              ...(ctx.prefix || []),
              ...(await inlineRuns(node.content, cs)),
            ],
          }),
        ];
      case "heading":
        return [
          new Paragraph({
            ...paragraphOptions(node.attrs, ctx),
            heading: HEADINGS[(node.attrs?.level || 1) - 1],
            children: await inlineRuns(node.content, cs),
          }),
        ];
      case "image": {
        const children = await commentedImage(node.attrs || {}, cs);
        const alignment = ALIGN[normLayout(node.attrs?.layout)];
        return children.length
          ? [
              new Paragraph({
                children,
                ...(alignment ? { alignment } : {}),
                // Imagem fora da linha: o parágrafo que a ancora não pode abrir um vão
                ...(layoutMode(node.attrs?.layout) === "inline"
                  ? {}
                  : {
                      spacing: {
                        before: 0,
                        after: 0,
                        line: 20,
                        lineRule: LineRuleType.EXACT,
                      },
                    }),
              }),
            ]
          : [];
      }
      case "blockquote":
        return blocks(node.content, { ...ctx, quote: true });
      case "codeBlock": {
        const lines = (node.content || [])
          .map((c) => c.text || "")
          .join("")
          .split("\n");
        const runs = lines.flatMap((l, i) => [
          ...(i ? [new TextRun({ break: 1 })] : []),
          new TextRun({ text: l, font: "Consolas", size: 20 }),
        ]);
        return [
          new Paragraph({
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9", color: "auto" },
            children: runs,
          }),
        ];
      }
      case "horizontalRule":
        return [
          new Paragraph({
            border: {
              bottom: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: "999999",
                space: 1,
              },
            },
            children: [],
          }),
        ];
      case "pageBreak":
        return [new Paragraph({ children: [new PageBreak()] })];
      case "bulletList":
      case "orderedList":
      case "taskList": {
        const level = ctx.level ?? 0;
        const kind = node.type;
        const instance = kind === "orderedList" ? ++listInstance : 0;
        const out = [];
        for (const li of node.content || []) {
          for (const [idx, child] of (li.content || []).entries()) {
            if (
              ["bulletList", "orderedList", "taskList"].includes(child.type)
            ) {
              out.push(
                ...(await block(child, {
                  ...ctx,
                  level: level + 1,
                  list: null,
                  prefix: null,
                }))
              );
              continue;
            }
            let list = { indent: { left: 720 * (level + 1) } };
            let prefix = null;
            if (idx === 0) {
              if (kind === "orderedList")
                list = { numbering: { reference: NUM_REF, level, instance } };
              else if (kind === "bulletList") list = { bullet: { level } };
              else
                prefix = [
                  new TextRun({
                    text: li.attrs?.checked ? "☑ " : "☐ ",
                    font: "Segoe UI Symbol",
                  }),
                ];
            }
            out.push(...(await block(child, { ...ctx, list, prefix, level })));
          }
        }
        return out;
      }
      case "table": {
        const rows = [];
        for (const row of node.content || []) {
          const cells = [];
          for (const cell of row.content || []) {
            const ps = await blocks(cell.content, {});
            const bg =
              hex(cell.attrs?.backgroundColor) ||
              (cell.type === "tableHeader" ? "F1F5F9" : null);
            const cw = cell.attrs?.colwidth;
            cells.push(
              new TableCell({
                columnSpan: cell.attrs?.colspan || 1,
                rowSpan: cell.attrs?.rowspan || 1,
                shading: bg
                  ? { type: ShadingType.CLEAR, fill: bg, color: "auto" }
                  : undefined,
                // Largura em twips (1 px = 15 twips) quando a coluna tem largura definida.
                width:
                  cw && cw.every(Boolean)
                    ? {
                        size: cw.reduce((a, b) => a + b, 0) * 15,
                        type: WidthType.DXA,
                      }
                    : undefined,
                children: ps.length ? ps : [new Paragraph("")],
              })
            );
          }
          // Só passa tableHeader quando verdadeiro: o docx grava <w:tblHeader/> mesmo com false.
          const header = (row.content || []).every(
            (c) => c.type === "tableHeader"
          );
          rows.push(
            new TableRow({
              ...(header ? { tableHeader: true } : {}),
              children: cells,
            })
          );
        }
        return rows.length
          ? [
              new Table({
                rows,
                width: { size: 100, type: WidthType.PERCENTAGE },
              }),
              new Paragraph(""),
            ]
          : [];
      }
      default:
        return node.content ? blocks(node.content, ctx) : [];
    }
  };

  const children = await blocks(content?.content);
  if (!children.length) children.push(new Paragraph(""));
  const headerChildren = hf.header ? await blocks(hf.header.content) : null;
  const footerChildren = hf.footer ? await blocks(hf.footer.content) : null;
  const margins = page.margins || {
    top: page.margin ?? 2.54,
    right: page.margin ?? 2.54,
    bottom: page.margin ?? 2.54,
    left: page.margin ?? 2.54,
  };
  const tw = (cm) => Math.round((cm / 2.54) * 1440);

  const formats = [
    LevelFormat.DECIMAL,
    LevelFormat.LOWER_LETTER,
    LevelFormat.LOWER_ROMAN,
  ];
  const initials = (name = "") =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("");
  const doc = new Document({
    comments: {
      children: usedComments.map((c) => ({
        id: cs.num[c.id],
        author: c.author,
        initials: initials(c.author),
        date: new Date(c.createdAt),
        children: [
          ...c.text
            .split("\n")
            .map((l) => new Paragraph({ children: [new TextRun(l)] })),
          ...c.replies.map(
            (r) =>
              new Paragraph({
                children: [
                  new TextRun({ text: `${r.author}: `, bold: true }),
                  new TextRun(r.text),
                ],
              })
          ),
        ],
      })),
    },
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    numbering: {
      config: [
        {
          reference: NUM_REF,
          levels: Array.from({ length: 9 }, (_, i) => ({
            level: i,
            format: formats[i % 3],
            text: `%${i + 1}.`,
            alignment: AlignmentType.START,
            style: {
              paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } },
            },
          })),
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            // Medidas em twips (1/1440 pol).
            size: (() => {
              const d = pageDims(page);
              const landscape = d.wMm > d.hMm;
              // O docx espera largura/altura em retrato e inverte sozinho quando a orientação é paisagem.
              return {
                width: mmToTwips(Math.min(d.wMm, d.hMm)),
                height: mmToTwips(Math.max(d.wMm, d.hMm)),
                orientation: landscape
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
              };
            })(),
            margin: {
              top: tw(margins.top),
              right: tw(margins.right),
              bottom: tw(margins.bottom),
              left: tw(margins.left),
              header: 720,
              footer: 720,
            },
          },
        },
        headers: headerChildren?.length
          ? { default: new Header({ children: headerChildren }) }
          : undefined,
        footers: footerChildren?.length
          ? { default: new Footer({ children: footerChildren }) }
          : undefined,
        children,
      },
    ],
  });
  return Packer.toBlob(doc);
}
