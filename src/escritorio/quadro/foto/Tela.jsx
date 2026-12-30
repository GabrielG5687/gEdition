import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { coresDoBotao, enxugar, modoSelecao, usaBotaoDireito } from "./ferramentas.logic.js";
import {
  alcasDe, areaEntre, cantosDe, centroDe, contornoDaMascara, corteInicial, eImagemToda, girar, medidas, mover, puxarAlca, puxarCorte,
} from "./tela.logic.js";

const LADOS = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
const MIN_ZOOM = 0.02;
const MAX_ZOOM = 32;
const lista = (pontos) => pontos.map((p) => `${p[0]},${p[1]}`).join(" ");
const camadaAtiva = (camadas, id) => {
  for (const c of camadas || []) {
    if (c.id === id) return c;
    const dentro = camadaAtiva(c.children, id);
    if (dentro) return dentro;
  }
  return null;
};

/**
 * A imagem e os gestos em cima dela. Os gestos viram passos do motor pelas funções de ed;
 * enquanto a resposta não chega, o traço aparece desenhado por cima.
 */
const Tela = forwardRef(function Tela({ ed }, ref) {
  const { estado, ferramenta: f, op, ocupadoCom, travada } = ed;
  const palco = useRef(null);
  const quadro = useRef(null);
  const cursor = useRef(null);
  const [vista, setVista] = useState(null);
  const [mascara, setMascara] = useState(null);
  const [gesto, setGesto] = useState(null); // o que está sendo desenhado agora
  const [pendentes, setPendentes] = useState([]); // traços à espera do motor
  const [corte, setCorte] = useState(null);
  const [caixa, setCaixa] = useState(null); // transformação livre: { base, cantos }
  const [nos, setNos] = useState([]); // caneta e laço poligonal
  const [mao, setMao] = useState(false);
  const gestoRef = useRef(null);
  const abertaRef = useRef(null); // passos da transformação ainda não aplicada
  const vistaRef = useRef(null);
  vistaRef.current = vista;
  const { width: docW = 1, height: docH = 1 } = estado || {};
  const zoom = vista?.zoom || 1;

  const encaixada = useRef(null);
  const encaixar = useCallback(() => {
    const r = palco.current?.getBoundingClientRect();
    if (!r?.width) return;
    const z = Math.min(1, (r.width - 48) / docW, (r.height - 48) / docH);
    encaixada.current = { zoom: z, x: (r.width - docW * z) / 2, y: (r.height - docH * z) / 2 };
    setVista(encaixada.current);
  }, [docW, docH]);
  useLayoutEffect(encaixar, [encaixar]);
  // Muda o tamanho da janela: quem estava vendo a imagem inteira continua vendo
  const inteira = useRef(null);
  useEffect(() => {
    let antes = null;
    const olho = new ResizeObserver(([{ contentRect: r }]) => {
      if (antes && r.width) inteira.current?.();
      antes = r;
    });
    olho.observe(palco.current);
    return () => olho.disconnect();
  }, []);
  inteira.current = () => vistaRef.current === encaixada.current && encaixar();

  const ampliar = useCallback((fator, ponto) => {
    const r = palco.current.getBoundingClientRect();
    const [px, py] = ponto || [r.width / 2, r.height / 2];
    setVista((v) => {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, typeof fator === "function" ? fator(v.zoom) : v.zoom * fator));
      return { zoom: z, x: px - ((px - v.x) * z) / v.zoom, y: py - ((py - v.y) * z) / v.zoom };
    });
  }, []);

  useImperativeHandle(ref, () => ({
    /** Põe na tela o que o motor desenhou: a imagem toda ou só o pedaço que mudou. */
    pintar({ tela, desenho, mascara: nova }) {
      const c = quadro.current;
      if (!c) return;
      if (tela && (c.width !== tela.w || c.height !== tela.h)) {
        c.width = tela.w;
        c.height = tela.h;
      }
      if (desenho?.w && desenho.h) c.getContext("2d").putImageData(new ImageData(desenho.pixels, desenho.w, desenho.h), desenho.x, desenho.y);
      if (nova !== undefined) setMascara(nova);
    },
    encaixar,
    ampliar,
    quadro: () => quadro.current,
    /** Enter termina o que estiver aberto; Esc desiste. Devolvem se havia algo. */
    terminar,
    desistir,
    largarCaixa,
    /** Desfazer com a transformação ainda aberta: volta só ela. Devolve se havia o que voltar. */
    desfazerCaixa: () => Boolean(largarCaixa()) && (ed.prever(null), true),
  }));

  const ants = useMemo(() => {
    if (!mascara) return null;
    const { d, pontos } = contornoDaMascara(mascara);
    return { d, anima: pontos < 3000, escala: docW / mascara.w };
  }, [mascara, docW]);

  // A roda precisa de um ouvinte que possa impedir o zoom da página
  useEffect(() => {
    const alvo = palco.current;
    const roda = (e) => {
      e.preventDefault();
      const r = alvo.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) ampliar(Math.exp(-e.deltaY * 0.0022), [e.clientX - r.left, e.clientY - r.top]);
      else setVista((v) => (e.shiftKey && !e.deltaX ? { ...v, x: v.x - e.deltaY } : { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    alvo.addEventListener("wheel", roda, { passive: false });
    return () => alvo.removeEventListener("wheel", roda);
  }, [ampliar]);
  useEffect(() => {
    const campo = (e) => e.target.closest?.("input, textarea, select, button");
    const baixo = (e) => {
      if (e.key !== " " || campo(e)) return;
      e.preventDefault();
      setMao(true);
    };
    const alto = (e) => e.key === " " && setMao(false);
    const saiu = () => setMao(false);
    window.addEventListener("keydown", baixo);
    window.addEventListener("keyup", alto);
    window.addEventListener("blur", saiu);
    return () => {
      window.removeEventListener("keydown", baixo);
      window.removeEventListener("keyup", alto);
      window.removeEventListener("blur", saiu);
    };
  }, []);

  // ---------------- corte e transformação: abrem com a ferramenta
  const proporcao = op.proporcao === "original" ? docW / docH : Number(op.proporcao) || null;
  useEffect(() => {
    setCorte(f.gesto === "cortar" ? corteInicial(docW, docH, proporcao) : null);
  }, [f.gesto, docW, docH, proporcao]);
  const ativa = camadaAtiva(estado?.layers, estado?.activeLayer);
  const base = f.gesto === "transformar" ? (estado.hasSelection ? estado.selectionBounds : ativa?.bounds) : null;
  const baseTexto = base ? base.join() : "";
  useEffect(() => {
    setCaixa((c) => (f.gesto !== "transformar" ? null : c?.mexida ? c : base ? { base, cantos: cantosDe(base), mexida: false } : null));
  }, [f.gesto, baseTexto, estado?.activeLayer, caixa?.mexida]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setNos([]), [f.id]);
  const mexida = Boolean(caixa?.mexida);
  useEffect(() => ed.aoMexerCaixa(mexida), [mexida]); // eslint-disable-line react-hooks/exhaustive-deps
  /** A caixa volta a seguir a camada. Devolve os passos da transformação que estava aberta. */
  function largarCaixa() {
    const passos = abertaRef.current;
    if (!passos) return null;
    abertaRef.current = null;
    if (["alca", "caixaMover", "girar"].includes(gestoRef.current?.tipo)) gestoRef.current = null;
    setCaixa((c) => c && { base: c.base, cantos: cantosDe(c.base), mexida: false });
    return passos;
  }

  const passoTransformar = ({ base: [x, y, w, h], cantos }) => [["edit.transform", { rect: [x, y, x + w, y + h], quad: cantos }]];
  const mexerCaixa = (cantos) => {
    const nova = { ...caixa, cantos, mexida: true };
    setCaixa(nova);
    abertaRef.current = passoTransformar(nova);
    ed.prever(abertaRef.current);
  };

  const terminarNos = (fechado, todos = nos) => {
    setNos([]);
    if (f.gesto === "poligono" && todos.length > 2) ed.rodar(f.passos({ pontos: todos.map((n) => n.ponto), op, modo: ed.modoAgora }));
    if (f.gesto === "caneta" && todos.length > 1) ed.rodar(f.passos({ nos: todos, fechado, op, ...coresDoBotao(todos[0].direito, ed) }));
  };
  function terminar() {
    if (nos.length) return terminarNos(false), true;
    if (corte && f.gesto === "cortar") {
      const x = Math.round(corte.x);
      const y = Math.round(corte.y);
      ed.rodar([["image.crop", { x, y, width: Math.max(1, Math.round(corte.w)), height: Math.max(1, Math.round(corte.h)), deleteCroppedPixels: op.deleteCroppedPixels }]]);
      ed.voltarFerramenta();
      return true;
    }
    if (caixa) {
      const passos = abertaRef.current;
      abertaRef.current = null;
      if (passos) ed.aplicar(passos);
      setCaixa(null);
      ed.voltarFerramenta();
      return true;
    }
    return false;
  }
  function desistir() {
    if (gestoRef.current) {
      if (gestoRef.current.previu) ed.prever(null);
      gestoRef.current = null;
      setGesto(null);
      return true;
    }
    if (nos.length) return setNos([]), true;
    if (caixa || (corte && f.gesto === "cortar")) {
      if (abertaRef.current) ed.prever(null);
      abertaRef.current = null;
      setCaixa(null);
      ed.voltarFerramenta();
      return true;
    }
    return false;
  }

  // ---------------- ponteiro
  const aoPonto = (e) => {
    const r = palco.current.getBoundingClientRect();
    const v = vistaRef.current;
    const p = [(e.clientX - r.left - v.x) / v.zoom, (e.clientY - r.top - v.y) / v.zoom].map((n) => Math.round(n * 100) / 100);
    return e.pointerType === "pen" ? [...p, e.pressure || 0.5] : p;
  };
  const inteiro = (p) => [Math.floor(p[0]), Math.floor(p[1])];
  const temOrigem = f.origem && ed.origem;

  const baixar = (e) => {
    if (!estado || gestoRef.current) return;
    if (e.button === 1 || mao || f.gesto === "mao") {
      e.preventDefault();
      palco.current.setPointerCapture(e.pointerId);
      gestoRef.current = { tipo: "mao", x: e.clientX, y: e.clientY, vista: vistaRef.current };
      return;
    }
    const direito = e.button === 2;
    if (travada || (e.button !== 0 && !(direito && usaBotaoDireito(f)))) return;
    if (document.activeElement?.closest?.(".gqf")) document.activeElement.blur();
    const p = aoPonto(e);
    const [tipo, qual] = (e.target.dataset?.alca || "").split(":");
    palco.current.setPointerCapture(e.pointerId);
    const comecar = (g) => {
      gestoRef.current = { inicio: p, direito, ...g };
    };
    switch (f.gesto) {
      case "zoom": {
        const r = palco.current.getBoundingClientRect();
        ampliar(e.altKey ? 1 / 1.6 : 1.6, [e.clientX - r.left, e.clientY - r.top]);
        break;
      }
      case "gotas":
        ed.pegarCor(inteiro(p), direito || e.altKey);
        comecar({ tipo: "gotas", fundo: direito || e.altKey });
        break;
      case "texto":
        ed.escrever(p, coresDoBotao(direito, ed).frente);
        break;
      case "clique":
        ed.rodar(f.passos({ de: inteiro(p), op, ...coresDoBotao(direito, ed), alvo: ed.alvo, modo: modoSelecao(e, op.modo, estado.hasSelection) }));
        break;
      case "mover":
        comecar({ tipo: "mover" });
        if (op.automatica && !estado.hasSelection) ed.escolherEm(inteiro(p), e.ctrlKey);
        break;
      case "remendo":
        if (!estado.hasSelection) ed.avisar("Selecione primeiro o pedaço que quer corrigir (com o Laço, por exemplo).");
        else comecar({ tipo: "remendo" });
        break;
      case "cortar":
        comecar(tipo === "corte" ? { tipo: "corte", lado: LADOS[qual], area: corte } : tipo === "dentro" && (proporcao || !eImagemToda(corte, docW, docH)) ? { tipo: "corteMover", area: corte } : { tipo: "corteNovo" });
        break;
      case "transformar":
        if (!caixa) ed.avisar("Escolha uma camada com conteúdo para transformar.");
        else comecar({ tipo: tipo === "caixa" ? "alca" : tipo === "dentro" ? "caixaMover" : "girar", alca: Number(qual), cantos: caixa.cantos });
        break;
      case "poligono":
      case "caneta": {
        const perto = nos.length > 1 && Math.hypot(nos[0].ponto[0] - p[0], nos[0].ponto[1] - p[1]) * zoom < 10;
        if (perto || (f.gesto === "poligono" && e.detail > 1)) return void terminarNos(true);
        if (f.gesto === "poligono" && !nos.length) ed.fixarModo(modoSelecao(e, op.modo, estado.hasSelection));
        setNos((l) => [...l, { ponto: p.slice(0, 2), direito }]);
        if (f.gesto === "caneta") comecar({ tipo: "caneta" });
        break;
      }
      default: {
        if (f.origem && e.altKey) return void ed.marcarOrigem(p.slice(0, 2));
        if (f.origem && !ed.origem) return void ed.avisar("Segure Alt e clique no ponto de onde copiar.");
        comecar({ tipo: f.gesto, pontos: [p], modo: f.selecao ? modoSelecao(e, op.modo, estado.hasSelection, f.somar) : null });
        setGesto({ tipo: f.gesto, direito, pontos: [p], area: null, de: p, ate: p });
      }
    }
  };

  const arrastar = (e) => {
    mexerCursor(e);
    const g = gestoRef.current;
    if (!g) {
      if (nos.length) setGesto({ tipo: "fio", ate: aoPonto(e) });
      return;
    }
    if (g.tipo === "mao") return void setVista({ ...g.vista, x: g.vista.x + e.clientX - g.x, y: g.vista.y + e.clientY - g.y });
    const p = aoPonto(e);
    let [dx, dy] = [p[0] - g.inicio[0], p[1] - g.inicio[1]];
    if (e.shiftKey && ["mover", "caixaMover", "corteMover"].includes(g.tipo)) [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy];
    switch (g.tipo) {
      case "gotas":
        ed.pegarCor(inteiro(p), g.fundo);
        break;
      case "mover": {
        if (!g.passos && Math.hypot(dx, dy) * zoom < 3) return;
        const [mx, my] = [Math.round(dx), Math.round(dy)];
        const [x, y, w, h] = estado.selectionBounds || [];
        g.passos = estado.hasSelection
          ? [["edit.transform", { rect: [x, y, x + w, y + h], quad: mover(cantosDe([x, y, w, h]), mx, my) }]]
          : [["layer.translate", { dx: mx, dy: my }]];
        g.previu = true;
        ed.prever(g.passos);
        break;
      }
      case "remendo":
        setGesto({ tipo: "remendo", dx, dy });
        g.ate = p;
        break;
      case "corte":
        setCorte(puxarCorte(g.area, g.lado, dx, dy, proporcao));
        break;
      case "corteMover":
        setCorte({ ...g.area, x: g.area.x + dx, y: g.area.y + dy });
        break;
      case "corteNovo": {
        const area = areaEntre(g.inicio, p);
        if (area.w * zoom > 6 && area.h * zoom > 6) setCorte(proporcao ? puxarCorte(area, [1, 1], 0, 0, proporcao) : area);
        break;
      }
      case "alca":
        mexerCaixa(e.ctrlKey && g.alca < 4 ? caixa.cantos.map((c, i) => (i === g.alca ? p.slice(0, 2) : c)) : puxarAlca(g.cantos, g.alca, p, { livre: e.shiftKey, centro: e.altKey }));
        break;
      case "caixaMover":
        mexerCaixa(mover(g.cantos, dx, dy));
        break;
      case "girar": {
        const c = centroDe(g.cantos);
        const angulo = (q) => (Math.atan2(q[1] - c[1], q[0] - c[0]) * 180) / Math.PI;
        const graus = angulo(p) - angulo(g.inicio);
        mexerCaixa(girar(g.cantos, c, e.shiftKey ? Math.round(graus / 15) * 15 : graus));
        break;
      }
      case "caneta": {
        if (Math.hypot(dx, dy) * zoom < 4) return;
        const [x, y] = g.inicio;
        setNos((l) => [...l.slice(0, -1), { ...l.at(-1), ponto: [x, y], depois: [x + dx, y + dy], antes: [x - dx, y - dy] }]);
        break;
      }
      case "traco": {
        const mais = e.nativeEvent.getCoalescedEvents?.() || [];
        g.pontos.push(...(mais.length ? mais : [e.nativeEvent]).map(aoPonto));
        if (e.shiftKey && f.pincel) g.pontos = [g.pontos[0], p];
        setGesto({ tipo: "traco", direito: g.direito, pontos: [...g.pontos] });
        break;
      }
      case "area":
        g.area = areaEntre(g.inicio, p, { quadrada: e.shiftKey && (g.modo === null || !estado.hasSelection), centro: e.altKey && (g.modo === null || !estado.hasSelection) });
        setGesto({ tipo: "area", area: g.area });
        break;
      case "linha": {
        let ate = p.slice(0, 2);
        if (e.shiftKey) {
          const passo = Math.PI / 4;
          const a = Math.round(Math.atan2(dy, dx) / passo) * passo;
          const l = Math.hypot(dx, dy);
          ate = [g.inicio[0] + Math.cos(a) * l, g.inicio[1] + Math.sin(a) * l];
        }
        g.ate = ate;
        setGesto({ tipo: "linha", de: g.inicio, ate });
        break;
      }
      default:
    }
  };

  const soltar = () => {
    const g = gestoRef.current;
    gestoRef.current = null;
    if (!g) return;
    if (g.tipo === "mover" && g.passos) return void ed.aplicar(g.passos);
    if (g.tipo === "caneta") return;
    setGesto(null);
    const comum = { op, ...coresDoBotao(g.direito, ed), alvo: ed.alvo, modo: g.modo, origem: temOrigem ? ed.origem.params : null };
    if (g.tipo === "remendo" && g.ate) return void ed.rodar(f.passos({ ...comum, de: g.inicio, ate: g.ate }));
    if (g.tipo === "traco") {
      const pontos = enxugar(g.pontos, Math.max(0.5, 1 / zoom));
      if (f.fechado && pontos.length < 3) return void (g.modo === "replace" && estado.hasSelection && ed.rodar([["select.deselect", {}]]));
      const traco = { id: Math.random(), pontos, cor: corTraco(g.direito) };
      if (f.pincel) setPendentes((l) => [...l, traco]);
      const fim = ed.rodar(f.passos({ ...comum, pontos }));
      if (f.pincel) fim.then((r) => {
        setPendentes((l) => l.filter((t) => t !== traco));
        if (f.origem && op.aligned && r?.valor?.offset) ed.alinharOrigem(r.valor.offset);
      });
      return;
    }
    if (g.tipo === "area") {
      if (g.area && g.area.w >= 1 && g.area.h >= 1) ed.rodar(f.passos({ ...comum, area: g.area }));
      else if (f.selecao && g.modo === "replace" && estado.hasSelection) ed.rodar([["select.deselect", {}]]);
    }
    if (g.tipo === "linha" && g.ate) ed.rodar(f.passos({ ...comum, de: g.inicio.slice(0, 2), ate: g.ate }));
  };

  // ---------------- desenho por cima
  const mexerCursor = (e) => {
    if (!cursor.current) return;
    const r = palco.current.getBoundingClientRect();
    cursor.current.setAttribute("transform", `translate(${e.clientX - r.left} ${e.clientY - r.top})`);
  };
  const corTraco = (direito) => f.cor && !ed.alvo ? coresDoBotao(direito, ed).frente : f.id === "borracha" ? "#ffffff" : "#a78bfa";
  const forca = f.cor ? (op.opacity ?? 100) / 100 : 0.45;
  const px = 1 / zoom;
  const s = vista && `translate(${vista.x} ${vista.y}) scale(${zoom})`;
  const segurando = mao || f.gesto === "mao";
  const classe = segurando ? "mao" : f.pincel ? "pincel" : f.gesto;
  const traco = (pontos, cor, id) => (
    <polyline key={id} points={lista(pontos.length > 1 ? pontos : [pontos[0], [pontos[0][0] + 0.01, pontos[0][1]]])} fill="none" stroke={cor} strokeOpacity={forca} strokeWidth={op.size} strokeLinecap="round" strokeLinejoin="round" />
  );
  const alca = (p, dado, i) => <rect key={i} className="gqf-alca" data-alca={`${dado}:${i}`} x={p[0] - 5 * px} y={p[1] - 5 * px} width={10 * px} height={10 * px} />;
  const m = caixa && medidas(caixa.cantos);

  return (
    <div
      ref={palco} className={`gqf-palco gqf-palco--${classe} ${travada ? "travada" : ""}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={baixar} onPointerMove={arrastar} onPointerUp={soltar} onPointerCancel={soltar}
      onPointerEnter={(e) => { mexerCursor(e); if (cursor.current) cursor.current.style.display = ""; }} onPointerLeave={() => cursor.current && (cursor.current.style.display = "none")}
      onDoubleClick={(e) => { if (f.gesto === "transformar" && e.target.dataset?.alca) terminar(); }}
    >
      <canvas
        ref={quadro} className={`gqf-imagem ${zoom > 2 ? "gqf-imagem--pixels" : ""}`} role="img" aria-label={estado ? `Imagem de ${docW} por ${docH} pixels` : "Imagem"}
        style={vista && { width: docW * zoom, height: docH * zoom, transform: `translate(${vista.x}px,${vista.y}px)` }}
      />
      {vista && (
        <svg className="gqf-sobre" aria-hidden="true">
          <g transform={s}>
            {ants && (
              <g transform={`${gesto?.tipo === "remendo" ? `translate(${gesto.dx} ${gesto.dy})` : ""} scale(${ants.escala})`}>
                <path className="gqf-formigas gqf-formigas--fundo" d={ants.d} />
                <path className={`gqf-formigas ${ants.anima ? "gqf-formigas--anda" : ""}`} d={ants.d} />
              </g>
            )}
            {pendentes.map((t) => traco(t.pontos, t.cor, t.id))}
            {gesto?.tipo === "traco" && (f.pincel ? traco(gesto.pontos, corTraco(gesto.direito)) : <polyline className="gqf-linha" points={lista(gesto.pontos)} />)}
            {gesto?.area && (f.redonda
              ? <ellipse className="gqf-linha" cx={gesto.area.x + gesto.area.w / 2} cy={gesto.area.y + gesto.area.h / 2} rx={gesto.area.w / 2} ry={gesto.area.h / 2} />
              : <rect className="gqf-linha" x={gesto.area.x} y={gesto.area.y} width={gesto.area.w} height={gesto.area.h} />)}
            {gesto?.tipo === "linha" && <line className="gqf-linha" x1={gesto.de[0]} y1={gesto.de[1]} x2={gesto.ate[0]} y2={gesto.ate[1]} />}
            {nos.length > 0 && (
              <>
                <path className="gqf-linha" d={caminhoDosNos(nos, gesto?.tipo === "fio" ? gesto.ate : null)} />
                {nos.map((n, i) => (
                  <g key={i}>
                    {n.depois && <line className="gqf-linha" x1={n.antes[0]} y1={n.antes[1]} x2={n.depois[0]} y2={n.depois[1]} />}
                    <circle className="gqf-alca" cx={n.ponto[0]} cy={n.ponto[1]} r={(i ? 4 : 6) * px} />
                  </g>
                ))}
              </>
            )}
            {corte && f.gesto === "cortar" && (
              <>
                <path className="gqf-fora" fillRule="evenodd" d={`M${-1e5} ${-1e5}H1e5V1e5H${-1e5}ZM${corte.x} ${corte.y}h${corte.w}v${corte.h}h${-corte.w}Z`} />
                <rect className="gqf-linha gqf-dentro" data-alca="dentro" x={corte.x} y={corte.y} width={corte.w} height={corte.h} />
                <path className="gqf-tercos" d={[1, 2].map((i) => `M${corte.x + (corte.w * i) / 3} ${corte.y}v${corte.h}M${corte.x} ${corte.y + (corte.h * i) / 3}h${corte.w}`).join("")} />
                {LADOS.map(([a, b], i) => alca([corte.x + (corte.w * (a + 1)) / 2, corte.y + (corte.h * (b + 1)) / 2], "corte", i))}
              </>
            )}
            {caixa && (
              <>
                <polygon className="gqf-linha gqf-dentro" data-alca="dentro" points={lista(caixa.cantos)} />
                {alcasDe(caixa.cantos).map((p, i) => alca(p, "caixa", i))}
              </>
            )}
            {temOrigem && <path className="gqf-linha" d={`M${ed.origem.marca[0] - 9 * px} ${ed.origem.marca[1]}h${18 * px}M${ed.origem.marca[0]} ${ed.origem.marca[1] - 9 * px}v${18 * px}`} />}
          </g>
          {f.pincel && !segurando && !travada && (
            <g ref={cursor} style={{ display: "none" }}>
              <circle className="gqf-cursor gqf-cursor--fundo" r={Math.max(2, (op.size * zoom) / 2)} />
              <circle className="gqf-cursor" r={Math.max(2, (op.size * zoom) / 2)} />
            </g>
          )}
        </svg>
      )}
      {(caixa || (corte && f.gesto === "cortar") || nos.length > 1) && !travada && (
        <div className="gqf-confirma" onPointerDown={(e) => e.stopPropagation()}>
          {caixa && <span>{Math.round(m.w)} × {Math.round(m.h)} px · {Math.round(m.graus)}°</span>}
          {corte && f.gesto === "cortar" && <span>{Math.round(corte.w)} × {Math.round(corte.h)} px</span>}
          <button type="button" className="gqf-btn" onClick={desistir}><X size={16} aria-hidden="true" /> Cancelar</button>
          <button type="button" className="gqf-btn gqf-btn--forte" onClick={terminar}><Check size={16} aria-hidden="true" /> {f.gesto === "cortar" ? "Cortar" : "Aplicar"}</button>
        </div>
      )}
      {ocupadoCom && <div className="gqf-ocupado" role="status"><span className="gqf-roda" aria-hidden="true" />{ocupadoCom}</div>}
    </div>
  );
});
export default Tela;

function caminhoDosNos(nos, ate) {
  const ponto = (p) => `${p[0]} ${p[1]}`;
  let d = `M${ponto(nos[0].ponto)}`;
  for (let i = 1; i < nos.length; i += 1) d += `C${ponto(nos[i - 1].depois || nos[i - 1].ponto)} ${ponto(nos[i].antes || nos[i].ponto)} ${ponto(nos[i].ponto)}`;
  const ultimo = nos.at(-1);
  if (ate) d += `C${ponto(ultimo.depois || ultimo.ponto)} ${ponto(ate)} ${ponto(ate)}`;
  return d;
}
