import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { MISTURAS } from "./nomes.logic.js";
import { unidade } from "./parametros.logic.js";

/** O que os campos precisam saber do editor: nomes, padrões, formas e a cor de frente. */
export const Contexto = createContext(null);

/** Número digitado: vale ao sair do campo ou com Enter. */
export function Numero({ rotulo, valor, min = -1e6, max = 1e6, passo = 1, un = "", aoMudar }) {
  const casas = passo < 1 ? 2 : 0;
  const mostrado = valor === undefined || valor === null ? "" : String(+Number(valor).toFixed(casas)).replace(".", ",");
  const [texto, setTexto] = useState(mostrado);
  useEffect(() => setTexto(mostrado), [mostrado]);
  const aplicar = () => {
    const n = parseFloat(texto.replace(",", "."));
    if (Number.isFinite(n) && texto !== mostrado) aoMudar(Math.min(max, Math.max(min, n)));
    else setTexto(mostrado);
  };
  return (
    <span className="gqf-numero">
      <input
        type="text" inputMode="decimal" aria-label={rotulo} value={texto}
        onChange={(e) => setTexto(e.target.value)} onBlur={aplicar}
        onKeyDown={(e) => {
          if (e.key === "Enter") aplicar();
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          const n = (parseFloat(texto.replace(",", ".")) || 0) + (e.key === "ArrowUp" ? 1 : -1) * passo * (e.shiftKey ? 10 : 1);
          aoMudar(Math.min(max, Math.max(min, +n.toFixed(casas))));
        }}
      />
      {un && <small>{un}</small>}
    </span>
  );
}

/** Régua de uma faixa grande anda devagar no começo, onde a precisão importa. */
export function Faixa({ rotulo, valor, min, max, passo = 1, un = "", aoMudar, trilho }) {
  const curva = min >= 0 && max - min > 250;
  const ida = (v) => (curva ? Math.sqrt((v - min) / (max - min)) * 1000 : v);
  const volta = (v) => (curva ? min + (v / 1000) ** 2 * (max - min) : v);
  const acertar = (v) => +(Math.round(v / passo) * passo).toFixed(3);
  return (
    <label className="gqf-faixa">
      <span>{rotulo}</span>
      <Numero rotulo={rotulo} valor={valor} min={min} max={max} passo={passo} un={un} aoMudar={aoMudar} />
      <input
        type="range" aria-label={rotulo} min={curva ? 0 : min} max={curva ? 1000 : max} step={curva ? 1 : passo}
        value={ida(valor ?? min)} style={trilho && { "--trilho": trilho }} className={trilho ? "gqf-trilho" : undefined}
        onChange={(e) => aoMudar(Math.max(min, acertar(volta(Number(e.target.value)))))}
      />
    </label>
  );
}

export function Escolha({ rotulo, valor, opcoes, aoMudar }) {
  return (
    <label className="gqf-campo">
      {rotulo && <span>{rotulo}</span>}
      <select aria-label={rotulo} value={valor ?? ""} onChange={(e) => aoMudar(e.target.value)}>
        {!opcoes.some((o) => o && o[0] === valor) && <option value={valor ?? ""} hidden>—</option>}
        {opcoes.map((o, i) => (o ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={`-${i}`} disabled>──────</option>))}
      </select>
    </label>
  );
}

export function Liga({ rotulo, valor, aoMudar }) {
  return (
    <label className="gqf-liga">
      <input type="checkbox" checked={Boolean(valor)} onChange={(e) => aoMudar(e.target.checked)} />
      <span>{rotulo}</span>
    </label>
  );
}

export function Cor({ rotulo, valor, aoMudar }) {
  return (
    <label className="gqf-campo gqf-campo--cor">
      <span>{rotulo}</span>
      <input type="color" aria-label={rotulo} value={valor || "#000000"} onChange={(e) => aoMudar(e.target.value)} />
    </label>
  );
}

export function Mistura({ rotulo = "Mistura", valor, aoMudar, grupo = false }) {
  const { nomeDe } = useContext(Contexto);
  const atual = MISTURAS.find((m) => m && m.replace(/[^a-z]/gi, "").toLowerCase().startsWith(String(valor || "normal").replace(/[^a-z]/gi, "").toLowerCase()));
  const opcoes = MISTURAS.map((m) => m && [m, nomeDe(m)]);
  if (grupo) opcoes.unshift(["Pass Through", nomeDe("Pass Through")]);
  return <Escolha rotulo={rotulo} valor={valor === "Pass Through" ? valor : atual} opcoes={opcoes} aoMudar={aoMudar} />;
}

/** Um campo qualquer, a partir da descrição dele (ver parametros.logic.js). */
export function Campo({ campo, valor, aoMudar }) {
  const { rotulos, nomeDe, padroes, formas, frente } = useContext(Contexto);
  const rotulo = campo.nome ?? rotulos[campo.chave] ?? campo.chave;
  const un = campo.unidade ?? unidade(campo);
  switch (campo.tipo) {
    case "faixa":
      return <Faixa rotulo={rotulo} valor={valor} min={campo.min} max={campo.max} passo={campo.passo} un={un} aoMudar={aoMudar} />;
    case "numero":
      return (
        <label className="gqf-campo">
          <span>{rotulo}</span>
          <Numero rotulo={rotulo} valor={valor} un={un} aoMudar={aoMudar} />
        </label>
      );
    case "escolha":
      return <Escolha rotulo={rotulo} valor={valor} opcoes={campo.opcoes.map((o) => [o, campo.nomes?.[o] ?? rotulos[o] ?? o])} aoMudar={aoMudar} />;
    case "liga":
      return <Liga rotulo={rotulo} valor={valor} aoMudar={aoMudar} />;
    case "cor":
      return <Cor rotulo={rotulo} valor={valor ?? frente} aoMudar={aoMudar} />;
    case "mistura":
      return <Mistura rotulo={rotulo} valor={valor} aoMudar={aoMudar} />;
    case "padrao":
      return <Escolha rotulo={rotulo} valor={valor ?? padroes[0]} opcoes={padroes.map((p) => [p, nomeDe(p)])} aoMudar={aoMudar} />;
    case "forma":
      return <Escolha rotulo={rotulo} valor={valor} opcoes={formas.map((f) => [f, nomeDe(f)])} aoMudar={aoMudar} />;
    case "grade":
      return (
        <fieldset className="gqf-grade" style={{ "--lado": Math.sqrt(valor.length) }}>
          <legend>{rotulo}</legend>
          {valor.map((v, i) => (
            <Numero key={i} rotulo={`${rotulo} ${i + 1}`} valor={v} aoMudar={(n) => aoMudar(valor.map((a, j) => (j === i ? n : a)))} />
          ))}
        </fieldset>
      );
    default:
      return (
        <label className="gqf-campo">
          <span>{rotulo}</span>
          <input type="text" value={valor ?? ""} onChange={(e) => aoMudar(e.target.value)} />
        </label>
      );
  }
}

/** Gráfico de curva: clique cria um ponto, arraste move, arrastar para fora apaga. */
export function Curva({ pontos, cor = "currentColor", aoMudar }) {
  const ref = useRef(null);
  const arrasto = useRef(null);
  const [ativo, setAtivo] = useState(null);
  const aoPonto = (e) => {
    const r = ref.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 255, (1 - (e.clientY - r.top) / r.height) * 255];
  };
  const limitar = (v) => Math.round(Math.max(0, Math.min(255, v)));
  const baixar = (e) => {
    const p = aoPonto(e);
    let i = pontos.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 14);
    let lista = pontos;
    if (i < 0) {
      if (pontos.length > 15) return;
      const novo = p.map(limitar);
      if (pontos.some((q) => Math.abs(q[0] - novo[0]) < 4)) return;
      lista = [...pontos, novo].sort((a, b) => a[0] - b[0]);
      i = lista.indexOf(novo);
      aoMudar(lista);
    }
    arrasto.current = { i, lista };
    setAtivo(i);
    ref.current.setPointerCapture(e.pointerId);
  };
  const arrastar = (e) => {
    const a = arrasto.current;
    if (!a) return;
    const p = aoPonto(e);
    const { i, lista } = a;
    const ponta = i === 0 || i === lista.length - 1;
    if (!ponta && (p[1] < -30 || p[1] > 285)) return void aoMudar(lista.filter((_, j) => j !== i));
    const x = Math.max(i ? lista[i - 1][0] + 2 : 0, Math.min(i < lista.length - 1 ? lista[i + 1][0] - 2 : 255, limitar(p[0])));
    aoMudar(lista.map((q, j) => (j === i ? [x, limitar(p[1])] : q)));
  };
  const soltar = () => {
    arrasto.current = null;
  };
  const tecla = (e) => {
    if (ativo === null || !pontos[ativo]) return;
    const passo = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (passo) {
      e.preventDefault();
      const [x, y] = pontos[ativo];
      const nx = Math.max(ativo ? pontos[ativo - 1][0] + 2 : 0, Math.min(pontos[ativo + 1] ? pontos[ativo + 1][0] - 2 : 255, x + passo[0]));
      aoMudar(pontos.map((q, j) => (j === ativo ? [nx, limitar(y + passo[1])] : q)));
    } else if (e.key === "Delete" && ativo > 0 && ativo < pontos.length - 1) {
      e.stopPropagation();
      aoMudar(pontos.filter((_, j) => j !== ativo));
      setAtivo(null);
    }
  };
  return (
    <svg
      ref={ref} className="gqf-curva" viewBox="0 0 255 255" tabIndex={0} role="application" aria-label="Curva: clique para criar um ponto e arraste"
      onPointerDown={baixar} onPointerMove={arrastar} onPointerUp={soltar} onPointerCancel={soltar} onKeyDown={tecla}
    >
      <path className="gqf-curva__grade" d="M64 0V255M128 0V255M191 0V255M0 64H255M0 128H255M0 191H255M0 255L255 0" />
      <path d={caminhoDaCurva(pontos)} fill="none" stroke={cor} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {pontos.map(([x, y], i) => <circle key={i} cx={x} cy={255 - y} r={i === ativo ? 6 : 4.5} fill={i === ativo ? cor : "var(--office-card)"} stroke={cor} strokeWidth="2" />)}
    </svg>
  );
}

/** A mesma curva natural que o motor usa, só para desenhar. */
function caminhoDaCurva(pontos) {
  const n = pontos.length;
  const m = new Array(n).fill(0);
  const c = new Array(n).fill(0);
  const d = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i += 1) {
    const h0 = pontos[i][0] - pontos[i - 1][0];
    const h1 = pontos[i + 1][0] - pontos[i][0];
    const r = 6 * ((pontos[i + 1][1] - pontos[i][1]) / h1 - (pontos[i][1] - pontos[i - 1][1]) / h0);
    const den = 2 * (h0 + h1) - h0 * c[i - 1];
    c[i] = h1 / den;
    d[i] = (r - h0 * d[i - 1]) / den;
  }
  for (let i = n - 2; i > 0; i -= 1) m[i] = d[i] - c[i] * m[i + 1];
  let s = `M0 ${255 - pontos[0][1]}`;
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = pontos[i];
    const [x1, y1] = pontos[i + 1];
    const h = x1 - x0;
    for (let x = x0; x <= x1; x += 3) {
      const [a, b] = [(x1 - x) / h, (x - x0) / h];
      const y = a * y0 + b * y1 + (((a ** 3 - a) * m[i] + (b ** 3 - b) * m[i + 1]) * h * h) / 6;
      s += `L${x} ${255 - Math.max(0, Math.min(255, y))}`;
    }
  }
  return `${s}L${pontos[n - 1][0]} ${255 - pontos[n - 1][1]}L255 ${255 - pontos[n - 1][1]}`;
}
