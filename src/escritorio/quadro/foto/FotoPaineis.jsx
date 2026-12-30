import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Blend, ChevronDown, ChevronRight, CircleDashed, Contrast, CopyPlus, CornerLeftDown, Eye, EyeOff, Folder, FolderPlus, ImagePlus,
  Plus, SlidersHorizontal, Sparkles, Trash2, Type,
} from "lucide-react";
import { Pop } from "../ContextBar.jsx";
import { Contexto, Faixa, Mistura } from "./Campos.jsx";
import { ESTILOS } from "./FotoDialog.jsx";
import { emLista } from "./tela.logic.js";

/** Régua que só chama o motor ao parar de mexer um instante. */
function FaixaCalma({ valor, aoMudar, ...props }) {
  const [local, setLocal] = useState(null);
  const espera = useRef(0);
  useEffect(() => setLocal(null), [valor]);
  useEffect(() => () => clearTimeout(espera.current), []);
  return (
    <Faixa
      {...props} valor={local ?? valor}
      aoMudar={(v) => {
        setLocal(v);
        clearTimeout(espera.current);
        espera.current = setTimeout(() => aoMudar(v), 120);
      }}
    />
  );
}

/** Miniaturas em PNG: uma por camada, refeita só quando a camada ativa muda. */
export function useMiniaturas(ed) {
  const { estado, pedir } = ed;
  const [urls, setUrls] = useState({});
  const guardadas = useRef(urls);
  guardadas.current = urls;
  useEffect(() => () => Object.values(guardadas.current).forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    if (!estado) return undefined;
    let vale = true;
    const espera = setTimeout(async () => {
      const todas = emLista(estado.layers).filter((c) => !c.children && c.kind !== "Adjustment");
      const fila = todas.flatMap((c) => [[c.id, 0, String(c.id)], ...(c.hasMask ? [[c.id, 1, `${c.id}m`]] : [])]);
      const ajustes = emLista(estado.layers).filter((c) => c.kind === "Adjustment" && c.hasMask).map((c) => [c.id, 1, `${c.id}m`]);
      for (const [camada, mascara, chave] of [...fila, ...ajustes]) {
        if (!vale) return;
        if (guardadas.current[chave] && camada !== estado.activeLayer) continue;
        const png = await pedir("miniatura", { camada, mascara, lado: 72 }).catch(() => null);
        if (!png || !vale) continue;
        const url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
        setUrls((u) => {
          if (u[chave]) URL.revokeObjectURL(u[chave]);
          return { ...u, [chave]: url };
        });
      }
    }, 500);
    return () => {
      vale = false;
      clearTimeout(espera);
    };
  }, [estado?.revision, estado?.activeLayer]); // eslint-disable-line react-hooks/exhaustive-deps
  return urls;
}

const ICONES = { Adjustment: Contrast, Type, Group: Folder };

export function Camadas({ ed, abrirComando, abrirEstilos, aoAbrirImagem }) {
  const { estado, rodar } = ed;
  const { nomeDe, menus } = useContext(Contexto);
  const [fechados, setFechados] = useState(new Set());
  const [renomeando, setRenomeando] = useState(null);
  const [alvo, setAlvo] = useState(null); // onde a camada arrastada vai cair
  const arrastada = useRef(null);
  const urls = useMiniaturas(ed);
  const camadas = useMemo(() => emLista(estado.layers, fechados), [estado.layers, fechados]);
  const ativa = useMemo(() => emLista(estado.layers).find((c) => c.id === estado.activeLayer), [estado]);
  const ajustes = menus.ajustes;
  const mudar = (params) => rodar([["layer.setProps", { layer: ativa.id, ...params }]]);
  const editar = (c) => {
    if (c.kind === "Adjustment") ed.editarAjuste(c);
    else if (c.kind === "Type") ed.editarTexto(c.id);
    else if (c.kind !== "Group") abrirEstilos();
  };
  const soltarEm = (e, c) => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (c.children && y > 0.25 && y < 0.75) return "into";
    return y < 0.5 ? "above" : "below";
  };
  const nome = (c) => (c.kind === "Type" ? c.name : nomeDe(c.name));
  return (
    <section className="gqf-camadas" aria-label="Camadas">
      {ativa && (
        <div className="gqf-ajustes-camada">
          <Mistura valor={ativa.blend} grupo={Boolean(ativa.children)} aoMudar={(blend) => mudar({ blend })} />
          <FaixaCalma key={`o${ativa.id}`} rotulo="Opacidade" valor={Math.round(ativa.opacity * 100)} min={0} max={100} un="%" aoMudar={(v) => mudar({ opacity: v / 100 })} />
          <FaixaCalma key={`p${ativa.id}`} rotulo="Preenchimento" valor={Math.round(ativa.fill * 100)} min={0} max={100} un="%" aoMudar={(v) => mudar({ fill: v / 100 })} />
        </div>
      )}
      <ul className="gqf-lista" role="listbox" aria-label="Lista de camadas" aria-multiselectable="true">
        {camadas.map((c) => {
          const Icone = ICONES[c.kind];
          const naMascara = c.id === estado.activeLayer && ed.alvo === "mask";
          return (
            <li
              key={c.id} role="option" aria-selected={c.selected} tabIndex={0} draggable={renomeando !== c.id}
              className={`${c.selected ? "ativa" : ""} ${c.visible ? "" : "escondida"} ${alvo?.id === c.id ? `cai-${alvo.onde}` : ""}`}
              style={{ paddingLeft: 6 + c.nivel * 16 }}
              onClick={(e) => {
                if (e.target.closest("button, input")) return;
                ed.escolherAlvo(null);
                rodar([["layer.select", { layer: c.id, mode: e.ctrlKey ? "toggle" : e.shiftKey ? "range" : "replace" }]]);
              }}
              onDoubleClick={(e) => { if (!e.target.closest("button, input, .gqf-nome")) editar(c); }}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter") { e.stopPropagation(); rodar([["layer.select", { layer: c.id }]]); }
                if (e.key === "F2") setRenomeando(c.id);
              }}
              onDragStart={(e) => { arrastada.current = c.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); }}
              onDragOver={(e) => {
                if (arrastada.current === null || arrastada.current === c.id) return;
                e.preventDefault();
                const onde = soltarEm(e, c);
                if (alvo?.id !== c.id || alvo.onde !== onde) setAlvo({ id: c.id, onde });
              }}
              onDragLeave={() => setAlvo(null)}
              onDrop={(e) => { e.preventDefault(); rodar([["layer.moveTo", { layer: arrastada.current, target: c.id, position: soltarEm(e, c) }]]); setAlvo(null); }}
              onDragEnd={() => { arrastada.current = null; setAlvo(null); }}
            >
              <button type="button" className="gqf-icone" aria-label={`${c.visible ? "Esconder" : "Mostrar"} ${nome(c)}`} title={c.visible ? "Esconder" : "Mostrar"} onClick={() => rodar([["layer.setProps", { layer: c.id, visible: !c.visible }]])}>
                {c.visible ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
              </button>
              {c.children && (
                <button type="button" className="gqf-icone" aria-label={fechados.has(c.id) ? "Abrir grupo" : "Fechar grupo"} aria-expanded={!fechados.has(c.id)} onClick={() => setFechados((f) => { const n = new Set(f); if (!n.delete(c.id)) n.add(c.id); return n; })}>
                  {fechados.has(c.id) ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                </button>
              )}
              {c.clipped && <CornerLeftDown size={13} aria-label="Recortada pela camada de baixo" />}
              <span className={`gqf-mini ${naMascara ? "" : "gqf-mini--alvo"}`} title={c.kind === "Adjustment" ? "Dois cliques: mudar o ajuste" : c.kind === "Type" ? "Dois cliques: mudar o texto" : "Dois cliques: estilos da camada"}>
                {Icone ? <Icone size={18} aria-hidden="true" /> : urls[c.id] && <img src={urls[c.id]} alt="" draggable={false} />}
              </span>
              {c.hasMask && (
                <button type="button" className={`gqf-mini gqf-mini--mascara ${naMascara ? "gqf-mini--alvo" : ""}`} aria-pressed={naMascara} aria-label="Pintar na máscara" title="Pintar na máscara: preto esconde, branco mostra" onClick={() => { rodar([["layer.select", { layer: c.id }]]); ed.escolherAlvo("mask"); }}>
                  {urls[`${c.id}m`] && <img src={urls[`${c.id}m`]} alt="" draggable={false} />}
                </button>
              )}
              {renomeando === c.id ? (
                <input
                  autoFocus className="gqf-nome" aria-label="Nome da camada" defaultValue={nome(c)} onFocus={(e) => e.target.select()}
                  onBlur={(e) => { setRenomeando(null); const novo = e.target.value.trim(); if (novo && novo !== nome(c)) rodar([["layer.setProps", { layer: c.id, name: novo }]]); }}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") { e.target.value = nome(c); e.target.blur(); } }}
                />
              ) : <span className="gqf-nome" title="Dois cliques: mudar o nome" onDoubleClick={() => setRenomeando(c.id)}>{nome(c)}</span>}
              {c.effects?.items.some((i) => i.enabled) && (
                <button type="button" className="gqf-icone" aria-label="Estilos da camada" title="Estilos da camada" onClick={() => { rodar([["layer.select", { layer: c.id }]]).then(() => abrirEstilos()); }}><Sparkles size={14} aria-hidden="true" /></button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="gqf-acoes" role="toolbar" aria-label="Ações das camadas">
        <button type="button" className="gqf-icone" title="Nova camada" aria-label="Nova camada" onClick={() => rodar([["layer.new.layer", {}]])}><Plus size={17} aria-hidden="true" /></button>
        <button type="button" className="gqf-icone" title="Colocar uma imagem como camada" aria-label="Colocar uma imagem como camada" onClick={aoAbrirImagem}><ImagePlus size={17} aria-hidden="true" /></button>
        <Pop label="Nova camada de ajuste" className="gqf-icone" button={<SlidersHorizontal size={17} aria-hidden="true" />}>
          {(fechar) => <div className="gqf-menu-pop">{ajustes.map((a) => <button key={a.id} type="button" onClick={() => { fechar(); abrirComando(a); }}>{a.nome}</button>)}</div>}
        </Pop>
        <Pop label="Estilos da camada" className="gqf-icone" button={<Sparkles size={17} aria-hidden="true" />}>
          {(fechar) => <div className="gqf-menu-pop">{ESTILOS.map(([tipo, n]) => <button key={tipo} type="button" onClick={() => { fechar(); abrirEstilos(tipo); }}>{n}</button>)}</div>}
        </Pop>
        <button type="button" className="gqf-icone" title={estado.hasSelection ? "Máscara com a seleção" : "Máscara de camada"} aria-label="Adicionar máscara" disabled={!ativa || ativa.hasMask} onClick={() => rodar([[estado.hasSelection ? "layer.layerMask.revealSelection" : "layer.layerMask.revealAll", {}]]).then((r) => r && ed.escolherAlvo("mask"))}><CircleDashed size={17} aria-hidden="true" /></button>
        <button type="button" className="gqf-icone" title="Agrupar" aria-label="Agrupar" onClick={() => rodar([["layer.groupLayers", {}]])}><FolderPlus size={17} aria-hidden="true" /></button>
        <button type="button" className="gqf-icone" title="Recortar pela camada de baixo" aria-label="Recortar pela camada de baixo" aria-pressed={Boolean(ativa?.clipped)} disabled={!ativa} onClick={() => mudar({ clipped: !ativa.clipped })}><Blend size={17} aria-hidden="true" /></button>
        <button type="button" className="gqf-icone" title="Duplicar (Ctrl+J)" aria-label="Duplicar" disabled={!ativa} onClick={() => rodar([["layer.duplicate", {}]])}><CopyPlus size={17} aria-hidden="true" /></button>
        <button type="button" className="gqf-icone" title="Excluir camada" aria-label="Excluir camada" disabled={!ativa} onClick={() => rodar([["layer.delete", {}]])}><Trash2 size={17} aria-hidden="true" /></button>
      </div>
    </section>
  );
}

export function Historico({ ed }) {
  const { nomeDe } = useContext(Contexto);
  const { passado, futuro, irPara } = ed.historico;
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector(".ativa")?.scrollIntoView({ block: "nearest" }); }, [passado.length]);
  return (
    <section className="gqf-camadas" aria-label="Histórico">
      <ol className="gqf-lista gqf-historico" ref={ref}>
        {passado.map((h, i) => (
          <li key={i} className={i === passado.length - 1 ? "ativa" : ""}>
            <button type="button" onClick={() => irPara(i - passado.length + 1)}>{i ? nomeDe(h) : "Abrir"}</button>
          </li>
        ))}
        {futuro.map((h, i) => (
          <li key={`f${i}`} className="escondida"><button type="button" onClick={() => irPara(i + 1)}>{nomeDe(h)}</button></li>
        ))}
      </ol>
    </section>
  );
}

/** Os consertos que mais se pedem, com um clique. */
export function Rapido({ ed, abrirComando, porId }) {
  const { rodar } = ed;
  const comando = (id) => () => abrirComando(porId.get(id));
  const GRUPOS = [
    ["Com um clique", [
      ["Remover o fundo", () => rodar([["layer.removeBackground", {}]], "Procurando o assunto…")],
      ["Selecionar o assunto", () => rodar([["select.subject", {}]], "Procurando o assunto…")],
      ["Selecionar o céu", () => rodar([["select.sky", {}]], "Procurando o céu…")],
      ["Apagar a seleção da foto", () => (ed.estado.hasSelection ? rodar([["edit.contentAwareFill", {}], ["select.deselect", {}]], "Refazendo o fundo…") : ed.avisar("Selecione primeiro o que quer apagar."))],
      ["Tom automático", comando("image.autoTone")], ["Contraste automático", comando("image.autoContrast")], ["Cor automática", comando("image.autoColor")],
    ]],
    ["Ajustar", ["brightnessContrast", "levels", "curves", "exposure", "vibrance", "hueSaturation", "colorBalance", "blackWhite", "photoFilter", "colorLookup", "gradientMap", "selectiveColor"].map((k) => [porId.get(`layer.newAdjustmentLayer.${k}`).nome, comando(`layer.newAdjustmentLayer.${k}`)])],
    ["Filtros", ["filter.cameraRaw", "filter.filterGallery", "filter.blur.gaussianBlur", "filter.blurGallery.tiltShift", "filter.sharpen.smartSharpen", "filter.noise.reduceNoise", "filter.stylize.oilPaint", "filter.pixelate.mosaic", "image.adjustments.shadowsHighlights", "filter.lensCorrection"].map((id) => [porId.get(id).nome, comando(id)])],
  ];
  return (
    <section className="gqf-rapido" aria-label="Rápido">
      {GRUPOS.map(([titulo, itens]) => (
        <div key={titulo}>
          <h3>{titulo}</h3>
          <div>{itens.map(([nome, acao]) => <button key={nome} type="button" className="gqf-btn" onClick={acao}>{nome}</button>)}</div>
        </div>
      ))}
    </section>
  );
}
