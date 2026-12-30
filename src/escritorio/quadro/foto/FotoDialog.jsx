import React, { useContext, useEffect, useRef, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { Campo, Contexto, Cor, Curva, Escolha, Faixa, Liga, Numero } from "./Campos.jsx";
import { lerParametros, valoresPadrao } from "./parametros.logic.js";

const CORES = { reds: "Vermelhos", yellows: "Amarelos", greens: "Verdes", cyans: "Cianos", blues: "Azuis", magentas: "Magentas", whites: "Brancos", neutrals: "Neutros", blacks: "Pretos" };
const CANAIS = [["points", "RGB"], ["red", "Vermelho"], ["green", "Verde"], ["blue", "Azul"]];
const RETA = [[0, 0], [255, 255]];
const ARCO = "linear-gradient(90deg,#0ff,#00f,#f0f,#f00,#ff0,#0f0,#0ff)";

function Abas({ opcoes, valor, aoMudar }) {
  return (
    <div className="gqf-abas" role="tablist">
      {opcoes.map(([id, nome]) => (
        <button key={id} type="button" role="tab" aria-selected={valor === id} onClick={() => aoMudar(id)}>{nome}</button>
      ))}
    </div>
  );
}

function Curvas({ valores, mudar }) {
  const [canal, setCanal] = useState("points");
  const cor = { points: "currentColor", red: "#ef4444", green: "#16a34a", blue: "#2563eb" }[canal];
  return (
    <>
      <Abas opcoes={CANAIS} valor={canal} aoMudar={setCanal} />
      <Curva key={canal} pontos={valores[canal] || RETA} cor={cor} aoMudar={(p) => mudar({ [canal]: p })} />
      <p className="gqf-dica">Clique na linha para criar um ponto. Arraste para cima para clarear, para baixo para escurecer. Delete apaga o ponto.</p>
      <button type="button" className="gqf-btn" onClick={() => mudar({ [canal]: RETA })}>Voltar esta curva ao normal</button>
    </>
  );
}

const NIVEIS = { inBlack: 0, gamma: 1, inWhite: 255, outBlack: 0, outWhite: 255 };
function Niveis({ valores, mudar }) {
  const [canal, setCanal] = useState("points");
  const atual = canal === "points" ? valores : { ...NIVEIS, ...valores[canal] };
  const definir = (parte) => mudar(canal === "points" ? parte : { [canal]: { ...atual, ...parte } });
  const linha = (chave, rotulo, min, max, passo = 1) => (
    <Faixa rotulo={rotulo} valor={atual[chave] ?? NIVEIS[chave]} min={min} max={max} passo={passo} aoMudar={(v) => definir({ [chave]: v })} />
  );
  return (
    <>
      <Abas opcoes={CANAIS} valor={canal} aoMudar={setCanal} />
      {linha("inBlack", "Pretos", 0, 253)}
      {linha("gamma", "Tons médios", 0.1, 4, 0.01)}
      {linha("inWhite", "Brancos", 2, 255)}
      <h4>Saída</h4>
      {linha("outBlack", "Preto", 0, 255)}
      {linha("outWhite", "Branco", 0, 255)}
    </>
  );
}

const EIXOS = [["Ciano — vermelho", "linear-gradient(90deg,#0cc,#bbb,#e00)"], ["Magenta — verde", "linear-gradient(90deg,#d0d,#bbb,#0b0)"], ["Amarelo — azul", "linear-gradient(90deg,#dd0,#bbb,#00e)"]];
function Equilibrio({ valores, mudar }) {
  const [tom, setTom] = useState("midtones");
  const atual = valores[tom] || [0, 0, 0];
  return (
    <>
      <Abas opcoes={[["shadows", "Sombras"], ["midtones", "Médios"], ["highlights", "Realces"]]} valor={tom} aoMudar={setTom} />
      {EIXOS.map(([rotulo, trilho], i) => (
        <Faixa key={rotulo} rotulo={rotulo} trilho={trilho} valor={atual[i]} min={-100} max={100} aoMudar={(v) => mudar({ [tom]: atual.map((a, j) => (j === i ? v : a)) })} />
      ))}
      <Liga rotulo="Preservar luminosidade" valor={valores.preserveLuminosity ?? true} aoMudar={(v) => mudar({ preserveLuminosity: v })} />
    </>
  );
}

function MatizSaturacao({ valores, mudar }) {
  const [cor, setCor] = useState("tudo");
  const colorir = Boolean(valores.colorize);
  const tudo = cor === "tudo" || colorir;
  const atual = tudo ? valores : { hue: 0, saturation: 0, lightness: 0, ...valores[cor] };
  const definir = (parte) => mudar(tudo ? parte : { [cor]: { ...atual, ...parte } });
  return (
    <>
      {!colorir && <Escolha rotulo="Mexer em" valor={cor} opcoes={[["tudo", "Todas as cores"], ...Object.entries(CORES).slice(0, 6)]} aoMudar={setCor} />}
      <Faixa rotulo="Matiz" trilho={ARCO} valor={atual.hue ?? 0} min={colorir ? 0 : -180} max={colorir ? 360 : 180} un="°" aoMudar={(hue) => definir({ hue })} />
      <Faixa rotulo="Saturação" valor={atual.saturation ?? 0} min={colorir ? 0 : -100} max={100} aoMudar={(saturation) => definir({ saturation })} />
      <Faixa rotulo="Luminosidade" valor={atual.lightness ?? 0} min={-100} max={100} aoMudar={(lightness) => definir({ lightness })} />
      <Liga rotulo="Colorir (uma cor só)" valor={colorir} aoMudar={(v) => mudar({ colorize: v, hue: 0, saturation: v ? 25 : 0 })} />
    </>
  );
}

function Misturador({ valores, mudar }) {
  const mono = Boolean(valores.monochrome);
  const [aba, setAba] = useState("red");
  const saida = mono ? "gray" : aba;
  const padrao = { red: [100, 0, 0, 0], green: [0, 100, 0, 0], blue: [0, 0, 100, 0], gray: [40, 40, 20, 0] };
  const atual = valores[saida] || padrao[saida];
  return (
    <>
      <Liga rotulo="Monocromático" valor={mono} aoMudar={(v) => mudar({ monochrome: v, ...(v ? { gray: valores.gray || padrao.gray } : {}) })} />
      {!mono && <Abas opcoes={CANAIS.slice(1)} valor={aba} aoMudar={setAba} />}
      {["Vermelho", "Verde", "Azul", "Constante"].map((rotulo, i) => (
        <Faixa key={rotulo} rotulo={rotulo} valor={atual[i]} min={-200} max={200} un="%" aoMudar={(v) => mudar({ [saida]: atual.map((a, j) => (j === i ? v : a)) })} />
      ))}
    </>
  );
}

function CorSeletiva({ valores, mudar }) {
  const [cor, setCor] = useState("reds");
  const atual = valores[cor] || [0, 0, 0, 0];
  return (
    <>
      <Escolha rotulo="Cores" valor={cor} opcoes={Object.entries(CORES)} aoMudar={setCor} />
      {["Ciano", "Magenta", "Amarelo", "Preto"].map((rotulo, i) => (
        <Faixa key={rotulo} rotulo={rotulo} valor={atual[i]} min={-100} max={100} un="%" aoMudar={(v) => mudar({ [cor]: atual.map((a, j) => (j === i ? v : a)) })} />
      ))}
      <Escolha rotulo="Método" valor={valores.method ?? "relative"} opcoes={[["relative", "Relativo"], ["absolute", "Absoluto"]]} aoMudar={(method) => mudar({ method })} />
    </>
  );
}

const PRONTOS = [["#000000", "#ffffff"], ["#3b1d0f", "#f3dfc1"], ["#0f172a", "#fbbf24"], ["#1e1b4b", "#db2777", "#fde68a"], ["#042f2e", "#5eead4"], ["#450a0a", "#ef4444", "#fff7ed"], ["#172554", "#60a5fa", "#ffffff"], ["#365314", "#fef08a"]];
const emParadas = (cores) => cores.map((c, i) => [i / (cores.length - 1), c]);
const fundoDegrade = (paradas) => `linear-gradient(90deg,${paradas.map(([t, c]) => `${c} ${t * 100}%`).join(",")})`;
function MapaDegrade({ valores, mudar }) {
  const paradas = valores.stops || emParadas(PRONTOS[0]);
  const definir = (lista) => mudar({ stops: [...lista].sort((a, b) => a[0] - b[0]) });
  return (
    <>
      <div className="gqf-degrades">
        {PRONTOS.map((cores) => <button key={cores.join()} type="button" aria-label={`Degradê ${cores.join(", ")}`} style={{ background: fundoDegrade(emParadas(cores)) }} onClick={() => definir(emParadas(cores))} />)}
      </div>
      <div className="gqf-degrade" style={{ background: fundoDegrade(paradas) }} />
      {paradas.map(([t, cor], i) => (
        <div className="gqf-parada" key={i}>
          <input type="color" aria-label={`Cor ${i + 1}`} value={cor} onChange={(e) => definir(paradas.map((p, j) => (j === i ? [t, e.target.value] : p)))} />
          <input type="range" aria-label={`Posição da cor ${i + 1}`} min="0" max="100" value={t * 100} onChange={(e) => mudar({ stops: paradas.map((p, j) => (j === i ? [Number(e.target.value) / 100, cor] : p)) })} onPointerUp={() => definir(paradas)} />
          <button type="button" className="gqf-icone" aria-label={`Tirar cor ${i + 1}`} disabled={paradas.length < 3} onClick={() => definir(paradas.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden="true" /></button>
        </div>
      ))}
      <button type="button" className="gqf-btn" disabled={paradas.length > 7} onClick={() => definir([...paradas, [0.5, "#888888"]])}><Plus size={14} aria-hidden="true" /> Cor</button>
      <Liga rotulo="Inverter" valor={valores.reverse} aoMudar={(reverse) => mudar({ reverse })} />
    </>
  );
}

const ABAS_RAW = [
  ["luz", "Luz", ["temperature", "tint", "exposure", "contrast", "highlights", "shadows", "whites", "blacks", "texture", "clarity", "dehaze", "vibrance", "saturation"]],
  ["curva", "Curva", ["curveHighlights", "curveLights", "curveDarks", "curveShadows"]],
  ["cores", "Cores", []],
  ["detalhe", "Detalhe", ["sharpenAmount", "sharpenRadius", "sharpenDetail", "sharpenMasking", "noiseLuminance", "noiseLuminanceDetail", "noiseColor", "noiseColorDetail"]],
  ["efeitos", "Efeitos", ["grainAmount", "grainSize", "grainRoughness", "vignetteAmount", "vignetteMidpoint", "vignetteRoundness", "vignetteFeather", "vignetteHighlights"]],
];
const TONS_RAW = ["Vermelhos", "Laranjas", "Amarelos", "Verdes", "Água", "Azuis", "Roxos", "Magentas"];
const ZERO8 = [0, 0, 0, 0, 0, 0, 0, 0];
function CameraRaw({ campos, valores, mudar }) {
  const [aba, setAba] = useState("luz");
  const [qual, setQual] = useState("hslSat");
  const porChave = new Map(campos.map((c) => [c.chave, c]));
  const tons = valores[qual] || ZERO8;
  const chaves = ABAS_RAW.find((a) => a[0] === aba)[2];
  return (
    <>
      <Abas opcoes={ABAS_RAW} valor={aba} aoMudar={setAba} />
      {chaves.map((k) => porChave.has(k) && <Campo key={k} campo={porChave.get(k)} valor={valores[k]} aoMudar={(v) => mudar({ [k]: v })} />)}
      {aba === "curva" && <Curva pontos={valores.pointCurve || RETA} aoMudar={(pointCurve) => mudar({ pointCurve })} />}
      {aba === "cores" && (
        <>
          <Escolha rotulo="Mexer em" valor={qual} opcoes={[["hslHue", "Matiz"], ["hslSat", "Saturação"], ["hslLum", "Luminosidade"]]} aoMudar={setQual} />
          {TONS_RAW.map((rotulo, i) => <Faixa key={rotulo} rotulo={rotulo} valor={tons[i]} min={-100} max={100} aoMudar={(v) => mudar({ [qual]: tons.map((a, j) => (j === i ? v : a)) })} />)}
        </>
      )}
    </>
  );
}

function Galeria({ valores, mudar }) {
  const { galeria } = useContext(Contexto);
  const { filter, params } = valores.effects?.[0] || {};
  const atual = galeria.find((g) => g.chave === filter);
  const definir = (chave, novos) => mudar({ effects: [{ filter: chave, params: novos }] });
  const grupos = [...new Set(galeria.map((g) => g.grupo))];
  return (
    <>
      <label className="gqf-campo">
        <span>Efeito</span>
        <select value={filter ?? ""} onChange={(e) => definir(e.target.value, valoresPadrao(lerParametros(galeria.find((g) => g.chave === e.target.value).params)))}>
          {!atual && <option value="" hidden>Escolha…</option>}
          {grupos.map((grupo) => (
            <optgroup key={grupo} label={grupo}>
              {galeria.filter((g) => g.grupo === grupo).map((g) => <option key={g.chave} value={g.chave}>{g.nome}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {atual && lerParametros(atual.params).map((campo) => (
        <Campo key={campo.chave} campo={campo} valor={params[campo.chave]} aoMudar={(v) => definir(filter, { ...params, [campo.chave]: v })} />
      ))}
    </>
  );
}

function Visual({ campos, valores, mudar }) {
  const abrir = async (e) => {
    const [arquivo] = e.target.files;
    if (arquivo) mudar({ data: await arquivo.text(), fileName: arquivo.name, lut: undefined });
  };
  const lut = campos.find((c) => c.chave === "lut");
  return (
    <>
      <Campo campo={lut} valor={valores.lut} aoMudar={(v) => mudar({ lut: v, data: undefined, fileName: undefined })} />
      <label className="gqf-campo">
        <span>{valores.fileName || "Ou um arquivo .cube, .3dl ou .look"}</span>
        <input type="file" accept=".cube,.3dl,.look" onChange={abrir} />
      </label>
    </>
  );
}

function TamanhoImagem({ campos, valores, mudar }) {
  const [presa, setPresa] = useState(true);
  const razao = useRef(valores.width / valores.height).current;
  const largura = (width) => mudar({ width, ...(presa ? { height: Math.max(1, Math.round(width / razao)) } : {}) });
  const altura = (height) => mudar({ height, ...(presa ? { width: Math.max(1, Math.round(height * razao)) } : {}) });
  const modo = campos.find((c) => c.chave === "resample");
  return (
    <>
      <label className="gqf-campo"><span>Largura</span><Numero rotulo="Largura" min={1} max={20000} un="px" valor={valores.width} aoMudar={largura} /></label>
      <label className="gqf-campo"><span>Altura</span><Numero rotulo="Altura" min={1} max={20000} un="px" valor={valores.height} aoMudar={altura} /></label>
      <Liga rotulo="Manter a proporção" valor={presa} aoMudar={setPresa} />
      <Campo campo={modo} valor={valores.resample} aoMudar={(resample) => mudar({ resample })} />
    </>
  );
}

const ESPECIAIS = { imageSize: TamanhoImagem, colorLookup: Visual, curves: Curvas, levels: Niveis, colorBalance: Equilibrio, hueSaturation: MatizSaturacao, channelMixer: Misturador, selectiveColor: CorSeletiva, gradientMap: MapaDegrade, cameraRaw: CameraRaw, filterGallery: Galeria };
/** Comandos que abrem painel mesmo sem campos simples. */
export const temEditor = (id) => Object.hasOwn(ESPECIAIS, id.split(".").at(-1));

/** Valores com que o painel de um comando novo começa. */
export function valoresNovos(id, params, galeria = []) {
  const tipo = id.split(".").at(-1);
  if (tipo === "filterGallery") {
    const { chave, params: descricao } = galeria.find((g) => g.chave === "watercolor") || galeria[0];
    return { effects: [{ filter: chave, params: valoresPadrao(lerParametros(descricao)) }] };
  }
  if (tipo === "gradientMap") return { stops: emParadas(PRONTOS[0]) };
  if (tipo === "colorLookup") return { lut: "warm" };
  if (tipo === "selectiveColor") return { method: "relative" };
  return valoresPadrao(lerParametros(params || "{}"));
}

/**
 * Painel de um comando: cada mudança mostra o efeito na imagem. Nada vale até "Aplicar".
 * dialogo: { titulo, id, params, valores, passos(valores) → passos do motor }
 */
export function FotoDialog({ dialogo, prever, aplicar, cancelar }) {
  const { titulo, id, params, inicial, passos } = dialogo;
  const [valores, setValores] = useState(inicial);
  const [mostrar, setMostrar] = useState(true);
  const ref = useRef(null);
  const campos = lerParametros(params || "{}");
  const Especial = ESPECIAIS[id.split(".").at(-1)];
  useEffect(() => {
    if (mostrar) prever(passos(valores));
    else prever(null);
  }, [valores, mostrar]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => ref.current?.querySelector("input, select, svg[tabindex]")?.focus(), []);
  const mudar = (parte) =>
    setValores((v) => {
      const novo = { ...v, ...parte };
      if ("filter" in parte) delete novo.color; // filtro de fotos: ou um pronto, ou a cor
      if ("color" in parte) delete novo.filter;
      return novo;
    });
  return (
    <form ref={ref} className="gqf-dialogo" aria-label={titulo} onSubmit={(e) => { e.preventDefault(); aplicar(passos(valores)); }}>
      <h2>{titulo}</h2>
      <div className="gqf-rolagem">
        {Especial ? <Especial campos={campos} valores={valores} mudar={mudar} />
          : campos.map((campo) => <Campo key={campo.chave} campo={campo} valor={valores[campo.chave]} aoMudar={(v) => mudar({ [campo.chave]: v })} />)}
      </div>
      <Pe mostrar={mostrar} setMostrar={setMostrar} cancelar={cancelar} />
    </form>
  );
}

function Pe({ mostrar, setMostrar, cancelar }) {
  return (
    <footer>
      {setMostrar && <Liga rotulo="Mostrar na imagem" valor={mostrar} aoMudar={setMostrar} />}
      <div>
        <button type="button" className="gqf-btn" onClick={cancelar}><X size={16} aria-hidden="true" /> Cancelar</button>
        <button type="submit" className="gqf-btn gqf-btn--forte"><Check size={16} aria-hidden="true" /> Aplicar</button>
      </div>
    </footer>
  );
}

export const ESTILOS = [
  ["dropShadow", "Sombra projetada"], ["innerShadow", "Sombra interna"], ["outerGlow", "Brilho externo"], ["innerGlow", "Brilho interno"], ["stroke", "Contorno"],
  ["bevelEmboss", "Chanfro e entalhe"], ["satin", "Acetinado"], ["colorOverlay", "Cobrir com cor"], ["gradientOverlay", "Cobrir com degradê"], ["patternOverlay", "Cobrir com padrão"],
];
/** Contorno em degradê ainda não tem campos próprios: o contorno é sempre de uma cor. */
const DO_DEGRADE = new Set(["style", "angle"]);
const COMECO = {
  dropShadow: { color: "#000000" }, innerShadow: { color: "#000000" }, outerGlow: { color: "#ffffbe", size: 10 }, innerGlow: { color: "#ffffbe", size: 10 }, stroke: { color: "#ffffff", opacity: 100 },
  satin: { color: "#000000" }, colorOverlay: { color: "#7c3aed", opacity: 100 }, gradientOverlay: { from: "#7c3aed", to: "#f97316", opacity: 100 }, patternOverlay: {}, bevelEmboss: { size: 10, angle: 120, altitude: 30 },
};

/** Estilos da camada: a lista liga e desliga; à direita, os campos do que está escolhido. */
export function EstilosDialog({ camada, atuais, comeco, prever, aplicar, cancelar }) {
  const { descricoes } = useContext(Contexto);
  const camposDe = (tipo) => lerParametros(descricoes.get(`layer.layerStyle.${tipo}`)).filter((c) => c.chave !== "add" && !(tipo === "stroke" && DO_DEGRADE.has(c.chave)) && (tipo === "gradientOverlay" || !["from", "to"].includes(c.chave)));
  const [estilos, setEstilos] = useState(() => Object.fromEntries(atuais.map(({ tipo, params }) => [tipo, params])));
  const [aberto, setAberto] = useState(comeco || atuais[0]?.tipo || "dropShadow");
  const [mostrar, setMostrar] = useState(true);
  const passos = (lista) => Object.entries(lista).map(([tipo, params]) => [`layer.layerStyle.${tipo}`, { layer: camada, ...params }]);
  const ligar = (tipo, enabled) => {
    setAberto(tipo);
    setEstilos((e) => ({ ...e, [tipo]: { ...(e[tipo] || { ...valoresPadrao(camposDe(tipo)), ...COMECO[tipo] }), enabled } }));
  };
  useEffect(() => {
    if (comeco && !estilos[comeco]?.enabled) ligar(comeco, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prever(mostrar ? passos(estilos) : null); }, [estilos, mostrar]); // eslint-disable-line react-hooks/exhaustive-deps
  const atual = estilos[aberto];
  return (
    <form className="gqf-dialogo" aria-label="Estilos da camada" onSubmit={(e) => { e.preventDefault(); aplicar(passos(estilos)); }}>
      <h2>Estilos da camada</h2>
      <div className="gqf-rolagem">
        <ul className="gqf-estilos">
          {ESTILOS.map(([tipo, nome]) => (
            <li key={tipo} className={tipo === aberto ? "ativo" : ""}>
              <input type="checkbox" aria-label={nome} checked={Boolean(estilos[tipo]?.enabled)} onChange={(e) => ligar(tipo, e.target.checked)} />
              <button type="button" onClick={() => (estilos[tipo]?.enabled ? setAberto(tipo) : ligar(tipo, true))}>{nome}</button>
            </li>
          ))}
        </ul>
        {atual?.enabled && camposDe(aberto).map((campo) => (
          <Campo key={`${aberto}${campo.chave}`} campo={campo} valor={atual[campo.chave]} aoMudar={(v) => setEstilos((e) => ({ ...e, [aberto]: { ...e[aberto], [campo.chave]: v } }))} />
        ))}
      </div>
      <Pe mostrar={mostrar} setMostrar={setMostrar} cancelar={cancelar} />
    </form>
  );
}

const ALINHAR = [["left", "À esquerda"], ["center", "No centro"], ["right", "À direita"], ["justify", "Justificado"]];
export const ARCOS = [["none", "Sem curva"], ["arc", "Arco"], ["arch", "Arcada"], ["bulge", "Saliência"], ["flag", "Bandeira"], ["wave", "Onda"], ["fish", "Peixe"], ["rise", "Subida"], ["fisheye", "Olho de peixe"], ["inflate", "Inflar"], ["squeeze", "Apertar"], ["twist", "Torcer"]];

/** Texto novo ou já existente. inicial: { texto, fonte, tamanho, cor… }; passos vem de textoEmPassos. */
export function TextoDialog({ inicial, passos, fontes, aoEscolherFonte, prever, aplicar, cancelar }) {
  const [valores, setValores] = useState(inicial);
  const mudar = (parte) => setValores((v) => ({ ...v, ...parte }));
  const vazio = !valores.texto.trim();
  useEffect(() => { prever(vazio ? null : passos(valores)); }, [valores]); // eslint-disable-line react-hooks/exhaustive-deps
  const trocarFonte = async (fonte) => {
    await aoEscolherFonte(fonte);
    mudar({ fonte });
  };
  return (
    <form className="gqf-dialogo" aria-label="Texto" onSubmit={(e) => { e.preventDefault(); if (vazio) cancelar(); else aplicar(passos(valores)); }}>
      <h2>Texto</h2>
      <div className="gqf-rolagem">
        <textarea autoFocus rows={3} aria-label="Escreva o texto" placeholder="Escreva aqui" value={valores.texto} onChange={(e) => mudar({ texto: e.target.value })} />
        <Escolha rotulo="Fonte" valor={valores.fonte} opcoes={fontes.map((f) => [f, f])} aoMudar={trocarFonte} />
        <Faixa rotulo="Tamanho" valor={valores.tamanho} min={4} max={1500} un="px" aoMudar={(tamanho) => mudar({ tamanho })} />
        <Cor rotulo="Cor" valor={valores.cor} aoMudar={(cor) => mudar({ cor })} />
        <div className="gqf-ligas">
          <Liga rotulo="Negrito" valor={valores.negrito} aoMudar={(negrito) => mudar({ negrito })} />
          <Liga rotulo="Itálico" valor={valores.italico} aoMudar={(italico) => mudar({ italico })} />
          <Liga rotulo="Sublinhado" valor={valores.sublinhado} aoMudar={(sublinhado) => mudar({ sublinhado })} />
          <Liga rotulo="Riscado" valor={valores.riscado} aoMudar={(riscado) => mudar({ riscado })} />
        </div>
        <Escolha rotulo="Alinhar" valor={valores.alinhar} opcoes={ALINHAR} aoMudar={(alinhar) => mudar({ alinhar })} />
        <Faixa rotulo="Espaço entre letras" valor={valores.espaco} min={-200} max={1000} aoMudar={(espaco) => mudar({ espaco })} />
        <Faixa rotulo="Entre linhas" valor={valores.entrelinha} min={50} max={300} un="%" aoMudar={(entrelinha) => mudar({ entrelinha })} />
        <Escolha rotulo="Curvar" valor={valores.arco} opcoes={ARCOS} aoMudar={(arco) => mudar({ arco })} />
        {valores.arco !== "none" && <Faixa rotulo="Curvatura" valor={valores.curvatura} min={-100} max={100} un="%" aoMudar={(curvatura) => mudar({ curvatura })} />}
      </div>
      <Pe cancelar={cancelar} />
    </form>
  );
}
