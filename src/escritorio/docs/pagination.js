import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

// Divisão em páginas: o texto corre num fluxo contínuo e, antes de cada bloco que não cabe mais na
// página, entra um espaçador invisível que o empurra para o início da próxima. O desenho das folhas,
// do cabeçalho e do rodapé fica numa camada atrás (ver DocsEditor). Coordenadas em px sem zoom,
// relativas ao topo da área de texto da primeira página.
//
// getLayout(): { contentH, pitch } — altura útil do texto em cada página e a distância entre o
// topo de duas páginas seguidas (altura da folha + intervalo).
// onPages(n): avisado quando muda o número de páginas.

export const paginationKey = new PluginKey("pagination");

// Unidades que podem mudar de página: blocos de topo e, nas listas, cada item de primeiro nível.
function units(view) {
  const out = [];
  view.state.doc.forEach((node, offset) => {
    const isList = ["bulletList", "orderedList", "taskList"].includes(
      node.type.name
    );
    if (isList && node.childCount > 1) {
      node.forEach((child, childOffset) => {
        const pos = offset + 1 + childOffset;
        const dom = view.nodeDOM(pos);
        if (dom instanceof HTMLElement)
          out.push({ pos, dom, breakAfter: false });
      });
      return;
    }
    const dom = view.nodeDOM(offset);
    if (dom instanceof HTMLElement)
      out.push({
        pos: offset,
        dom,
        breakAfter: node.type.name === "pageBreak",
      });
  });
  return out;
}

function topIn(el, root) {
  let y = 0;
  let n = el;
  while (n && n !== root) {
    y += n.offsetTop;
    n = n.offsetParent;
  }
  return n === root
    ? y
    : el.getBoundingClientRect().top - root.getBoundingClientRect().top;
}

function measure(view, layout) {
  const root = view.dom;
  const { contentH, pitch } = layout;
  if (!contentH || !pitch) return null;
  const list = units(view);
  const breaks = [];
  let spacersAbove = 0; // altura dos espaçadores atuais acima da unidade (para achar a posição "natural")
  let shift = 0; // deslocamento que os novos espaçadores causam
  let page = 0;
  let forceNext = false;
  let lastBottom = 0;
  for (let i = 0; i < list.length; i++) {
    const { pos, dom, breakAfter } = list[i];
    const prev = dom.previousElementSibling;
    if (prev && prev.classList.contains("pg-spacer"))
      spacersAbove += prev.offsetHeight;
    const naturalTop = topIn(dom, root) - spacersAbove;
    // Com texto dos dois lados a imagem não tem altura no fluxo, mas precisa caber na página
    const wrapped =
      dom.dataset.layout === "wrap" ? dom.firstElementChild : null;
    const h = wrapped
      ? Math.max(0, wrapped.offsetTop + wrapped.offsetHeight)
      : dom.offsetHeight;
    let top = naturalTop + shift;
    // Um bloco maior que a página pode empurrar o seguinte para páginas mais à frente.
    while (top >= page * pitch + pitch) page++;
    const start = page * pitch;
    const end = start + contentH;
    const mustBreak =
      forceNext || (top + h > end + 0.5 && top > start + 0.5) || top > end;
    if (mustBreak && i > 0) {
      const target = (page + 1) * pitch;
      const add = target - top;
      if (add > 0) {
        breaks.push({ pos, height: Math.round(add) });
        shift += add;
        top += add;
      }
      page++;
    }
    forceNext = breakAfter;
    // Imagem com texto ao lado pode terminar abaixo do parágrafo seguinte
    lastBottom = Math.max(lastBottom, top + h);
  }
  const pages = Math.max(
    1,
    Math.floor(Math.max(0, lastBottom - 1) / pitch) + 1,
    page + 1
  );
  return { breaks, pages };
}

const sameBreaks = (a, b) =>
  a.length === b.length &&
  a.every((x, i) => x.pos === b[i].pos && Math.abs(x.height - b[i].height) < 2);

function spacerDecorations(doc, breaks) {
  return DecorationSet.create(
    doc,
    breaks.map((b) =>
      Decoration.widget(b.pos, () => spacer(b.height), {
        side: -1,
        ignoreSelection: true,
        key: `pg-${b.pos}-${b.height}`,
      })
    )
  );
}

/**
 * Leva as quebras de página para o documento novo pelo trecho que de fato mudou.
 * Na edição colaborativa o y-prosemirror aplica cada alteração remota substituindo o
 * documento inteiro; mapear pela transação apagaria todos os espaçadores (o texto
 * subia e voltava = "piscar"). Comparando os dois documentos, só a parte alterada
 * se move e as quebras fora dela ficam onde estavam.
 */
export function remapBreaks(breaks, oldDoc, newDoc) {
  const start = oldDoc.content.findDiffStart(newDoc.content);
  if (start == null) return breaks; // mesmo conteúdo
  const diffEnd = oldDoc.content.findDiffEnd(newDoc.content);
  let endA = diffEnd ? diffEnd.a : oldDoc.content.size;
  let endB = diffEnd ? diffEnd.b : newDoc.content.size;
  // Trecho repetido nas duas pontas (ex.: "aa" → "aaa"): ajusta como o ProseMirror
  if (endA < start) {
    endB += start - endA;
    endA = start;
  }
  if (endB < start) {
    endA += start - endB;
    endB = start;
  }
  const delta = endB - endA;
  const size = newDoc.content.size;
  // Início do bloco de topo onde a alteração começa (antes dele nada mudou)
  const $start = oldDoc.resolve(start);
  const blockStart = $start.depth > 0 ? $start.before(1) : start;
  const out = [];
  for (const b of breaks) {
    if (b.pos <= blockStart) {
      out.push(b);
      continue;
    }
    // Depois do trecho (ou dentro dele, ex.: parágrafo apagado): anda junto com o texto
    const pos = b.pos + delta;
    if (pos < blockStart || pos > size) continue;
    if (b.pos < endA) {
      // Dentro do trecho alterado: só vale se continuar num limite entre blocos;
      // senão a próxima medição recoloca
      const $pos = newDoc.resolve(pos);
      if ($pos.parent.inlineContent) continue;
    }
    out.push({ ...b, pos });
  }
  return out;
}

function spacer(height) {
  const el = document.createElement("div");
  el.className = "pg-spacer";
  el.contentEditable = "false";
  el.style.height = `${height}px`;
  return el;
}

export const Pagination = Extension.create({
  name: "pagination",
  addOptions() {
    return { getLayout: () => null, onPages: () => {} };
  },
  addProseMirrorPlugins() {
    const { getLayout, onPages } = this.options;
    return [
      new Plugin({
        key: paginationKey,
        state: {
          init: () => ({ breaks: [], deco: DecorationSet.empty }),
          apply(tr, value, oldState, newState) {
            const meta = tr.getMeta(paginationKey);
            if (meta?.breaks) {
              return {
                breaks: meta.breaks,
                deco: spacerDecorations(newState.doc, meta.breaks),
              };
            }
            if (!tr.docChanged) return value;
            const breaks = remapBreaks(value.breaks, oldState.doc, newState.doc);
            return { breaks, deco: spacerDecorations(newState.doc, breaks) };
          },
        },
        props: {
          decorations: (state) => paginationKey.getState(state).deco,
        },
        view(view) {
          let frame = 0;
          let pages = 0;
          let rounds = 0;
          const run = () => {
            frame = 0;
            if (view.isDestroyed) return;
            const layout = getLayout();
            const res = layout && measure(view, layout);
            if (!res) return;
            if (res.pages !== pages) {
              pages = res.pages;
              onPages(pages);
            }
            const cur = paginationKey.getState(view.state).breaks;
            // Limite de rodadas seguidas para nunca entrar em ciclo por diferença de arredondamento.
            if (!sameBreaks(cur, res.breaks) && rounds < 4) {
              rounds++;
              // Preserva a posição de rolagem: a inserção dos espaçadores de página
              // desloca o conteúdo e fazia a tela "piscar"/saltar a cada atualização
              // remota (edição colaborativa).
              const scrollers = [];
              let node = view.dom;
              while (node) {
                if (node.scrollHeight > node.clientHeight + 1) scrollers.push(node);
                node = node.parentElement;
              }
              const tops = scrollers.map((n) => n.scrollTop);
              view.dispatch(
                view.state.tr
                  .setMeta(paginationKey, { breaks: res.breaks })
                  .setMeta("addToHistory", false)
              );
              scrollers.forEach((n, i) => {
                n.scrollTop = tops[i];
              });
            } else rounds = 0;
          };
          const schedule = () => {
            if (!frame) frame = requestAnimationFrame(run);
          };
          // Imagens que terminam de carregar mudam a altura do texto.
          const onLoad = (e) => {
            if (e.target.tagName === "IMG") schedule();
          };
          view.dom.addEventListener("load", onLoad, true);
          const ro = new ResizeObserver(schedule);
          ro.observe(view.dom);
          schedule();
          return {
            update: () => schedule(),
            destroy: () => {
              cancelAnimationFrame(frame);
              ro.disconnect();
              view.dom.removeEventListener("load", onLoad, true);
            },
          };
        },
      }),
    ];
  },
  addCommands() {
    return {
      // Força o recálculo (ex.: mudou o tamanho do papel ou as margens).
      repaginate:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch)
            tr.setMeta("repaginate", true).setMeta("addToHistory", false);
          return true;
        },
    };
  },
});
