import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Blend, Brush, Check, ChevronRight, Circle, Crop, Download, Droplet, Eraser, Hand, Image as ImageIcon, Lasso, Maximize,
  Minus, Move, PaintBucket, PenTool, Pencil, Pipette, Plus, Redo2, RefreshCw, Replace, Scissors, Slash, Sparkles, Square, SquareDashed,
  Stamp, Star, Sun, SunDim, Triangle, Type, Undo2, Wand, WandSparkles, Waves, X, ZoomIn, Bandage, CircleDashed, Hexagon, Heart, Focus,
  History, Pointer, Palette, SwatchBook, Triangle as Nitido, Scaling, Clover,
} from "lucide-react";
import { downloadBlob } from "../../desktop/bridge.js";
import { appNotify } from "../../desktop/notify.js";
import { Pop } from "../ContextBar.jsx";
import { Campo, Contexto, Escolha } from "./Campos.jsx";
import catalogo from "./catalogo.json";
import { EstilosDialog, FotoDialog, TextoDialog, temEditor, valoresNovos } from "./FotoDialog.jsx";
import { Camadas, Historico, Rapido } from "./FotoPaineis.jsx";
import { FERRAMENTAS, daTecla, opcoesIniciais, porId as ferramentaPorId } from "./ferramentas.logic.js";
import { abrirMotor, fontesDoComputador } from "./motor.js";
import { sobraCamada, temCamadas } from "./camadas.logic.js";
import { criarNomes, erroEmPortugues } from "./nomes.logic.js";
import { lerParametros } from "./parametros.logic.js";
import Tela from "./Tela.jsx";
import { emLista, paraHex } from "./tela.logic.js";
import { textoDaCamada, textoEmPassos, textoNovo } from "./texto.logic.js";
import "./foto.css";

const ICONES = {
  mover: Move, transformar: Scaling, retangulo: SquareDashed, elipse: CircleDashed, laco: Lasso, poligonal: Clover, rapida: Wand, objeto: Focus, varinha: WandSparkles,
  cortar: Crop, contagotas: Pipette, manchas: Bandage, recuperar: Sparkles, remendo: Scissors, pincel: Brush, lapis: Pencil, trocarCor: Replace, misturador: Palette,
  carimbo: Stamp, voltar: History, borracha: Eraser, borrachaFundo: Eraser, borrachaMagica: Eraser, balde: PaintBucket, degrade: SwatchBook, desfocar: Droplet, nitidez: Nitido,
  borrar: Pointer, dissolver: Waves, clarear: Sun, escurecer: SunDim, esponja: Blend, caneta: PenTool, texto: Type, formaRetangulo: Square, formaElipse: Circle,
  formaPoligono: Hexagon, formaEstrela: Star, formaLinha: Slash, formaPronta: Heart, mao: Hand, zoom: ZoomIn,
};
const GRUPOS = [...new Set(FERRAMENTAS.map((f) => f.grupo))].map((g) => FERRAMENTAS.filter((f) => f.grupo === g));

// ---------------- catálogo: menus, nomes e descrições dos comandos
const itens = [];
const juntar = (lista) => lista.forEach((m) => m && (m.sub ? juntar(m.sub) : itens.push(m)));
juntar(catalogo.menus);
const comandoPorId = new Map(itens.map((m) => [m.id, m]));
const COMANDOS = itens.map((m) => m.id);
const nomeDe = criarNomes(catalogo.nomes);
/** Estes têm parâmetros, mas funcionam bem sem perguntar nada. */
const DIRETO = /^layer\.(new\.|align\.|groupLayers|combineShapes)|^select\.(subject|sky|grow|similar|convertToShape)$|^layer\.matting\.color|^edit\.autoAlign/;
const SEM_PINCEL = "";
const FORMATOS = [["PNG", "png", "image/png"], ["JPG", "jpg", "image/jpeg"], ["WebP", "webp", "image/webp"], ["TIFF", "tiff", "image/tiff"], ["Photoshop (PSD, com camadas)", "psd", "image/vnd.adobe.photoshop"]];

const bytesDe = async (dataUrl) => new Uint8Array(await (await fetch(dataUrl)).arrayBuffer());
const dataUrlDe = (bytes, tipo) =>
  new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(new Blob([bytes], { type: tipo }));
  });
/** O motor lê PNG, JPG e WebP; o resto (SVG, GIF, AVIF…) passa pelo navegador. */
async function paraAbrir(dataUrl) {
  const tipo = dataUrl.match(/^data:image\/([\w.+-]+)/)?.[1];
  if (tipo === "x-pcraft") return { nome: "imagem.pcraft", dados: await bytesDe(dataUrl) };
  if (["png", "jpeg", "webp"].includes(tipo)) return { nome: `imagem.${tipo}`, dados: await bytesDe(dataUrl) };
  const imagem = new Image();
  imagem.src = dataUrl;
  await imagem.decode();
  const tela = document.createElement("canvas");
  tela.width = imagem.naturalWidth || 1000;
  tela.height = imagem.naturalHeight || 1000;
  tela.getContext("2d").drawImage(imagem, 0, 0, tela.width, tela.height);
  const blob = await new Promise((r) => { tela.toBlob(r); });
  return { nome: "imagem.png", dados: new Uint8Array(await blob.arrayBuffer()) };
}
const lerArquivo = async (arquivo) => {
  if (/\.(psd|psb|tiff?|pcraft)$/i.test(arquivo.name)) return { nome: arquivo.name, dados: new Uint8Array(await arquivo.arrayBuffer()) };
  const { dados, nome } = await paraAbrir(await dataUrlDe(await arquivo.arrayBuffer(), arquivo.type));
  return { nome: `${arquivo.name.replace(/\.[^.]*$/, "")}${nome.slice(nome.lastIndexOf("."))}`, dados };
};

/**
 * Editor de foto: camadas, seleções, pincéis, ajustes e filtros sobre uma imagem do quadro.
 * src: a imagem como aparece no quadro; camadas: o documento com camadas da última edição.
 * onConcluir({ src, camadas, w, h, antes }) recebe a imagem nova; onFechar desiste.
 * onSemMudanca: Concluir sem ter mudado nada; sem ele, vale onFechar.
 */
function Editor({ src, camadas, nome = "imagem", onMudou, onConcluir, onFechar, onSemMudanca = onFechar }) {
  const [estado, setEstado] = useState(null);
  const [erro, setErro] = useState(null);
  const [ferramentaId, setFerramentaId] = useState("mover");
  const [opcoes, setOpcoes] = useState(null);
  const [frente, setFrente] = useState("#7c3aed");
  const [fundo, setFundo] = useState("#ffffff");
  const [alvo, setAlvo] = useState(null);
  const [aba, setAba] = useState("rapido");
  const [dialogo, setDialogo] = useState(null);
  const [erroPrevia, setErroPrevia] = useState(null);
  const [ocupadoCom, setOcupadoCom] = useState("Abrindo a imagem…");
  const [origem, setOrigem] = useState(null);
  const [historico, setHistorico] = useState({ passado: [], futuro: [] });
  const [listas, setListas] = useState({ pinceis: [], padroes: [], formas: [], fontes: ["Inter", "JetBrains Mono"] });
  const [guardar, setGuardar] = useState(true);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [caixaMexida, setCaixaMexida] = useState(false); // transformação livre ainda não aplicada
  const tela = useRef(null);
  const motor = useRef(null);
  const base = useRef(1);
  const inicial = useRef(null); // tamanho ao abrir
  const estadoRef = useRef(null);
  const historiaInteira = useRef([]);
  const modoRef = useRef("replace");
  const fila = useRef({ proxima: undefined, andando: null, tem: false, feita: null, vez: 0 });
  const registradas = useRef(new Map());
  const ocupados = useRef(0);
  const arquivoRef = useRef(null);
  estadoRef.current = estado;

  const pedir = useCallback((...args) => motor.current.pedir(...args), []);
  const receber = useCallback((r) => {
    if (!r?.estado) return r;
    tela.current?.pintar(r);
    setEstado(r.estado);
    if (!r.previa) {
      const agora = r.estado.history;
      const inteira = historiaInteira.current;
      const voltou = r.estado.canRedo && inteira.length > agora.length && agora.every((h, i) => h === inteira[i]);
      if (!voltou) historiaInteira.current = agora;
      setHistorico({ passado: agora.slice(base.current - 1), futuro: voltou ? inteira.slice(agora.length) : [] });
    }
    return r;
  }, []);
  /** Mostra que está trabalhando só quando demora. */
  const ocupar = useCallback(async (texto, trabalho) => {
    ocupados.current += 1;
    const aviso = setTimeout(() => setOcupadoCom(texto), 300);
    try {
      return await trabalho();
    } finally {
      clearTimeout(aviso);
      ocupados.current -= 1;
      if (!ocupados.current) setOcupadoCom(null);
    }
  }, []);
  const falhar = useCallback((err) => {
    if (!motor.current) return; // o editor já foi fechado
    receber(err.resultado);
    if (err.parou) appNotify.error("Esta operação falhou", err.resultado ? "A imagem continua como estava antes dela." : "O motor de foto precisou parar. Feche e abra o editor de novo.");
    else appNotify.error("Não foi possível aplicar", erroEmPortugues(err.message));
  }, [receber]);

  /** O motor descarta a prévia antes de um comando de verdade: nada aqui pode contar com ela. */
  const largarPrevia = useCallback(() => {
    Object.assign(fila.current, { proxima: undefined, tem: false, feita: null, vez: fila.current.vez + 1 });
    return tela.current?.largarCaixa() || [];
  }, []);
  /**
   * Roda comandos que valem de verdade. Devolve null quando não deu.
   * Uma transformação ainda aberta é aplicada antes; só desfazer e refazer desistem dela.
   */
  const rodar = useCallback((pedidos, texto = "Aplicando…", calado = false) => {
    if (pedidos[0]?.[0] === "layer.delete" && !sobraCamada(estadoRef.current.layers)) {
      appNotify.info("A imagem precisa ter uma camada", "Para apagar só um pedaço, selecione-o antes e aperte Delete.");
      return Promise.resolve(null);
    }
    const aberta = largarPrevia();
    const passos = /^edit\.(un|re)do$/.test(pedidos[0]?.[0]) ? pedidos : [...aberta, ...pedidos];
    return ocupar(texto, async () => {
      try {
        const r = receber(await pedir("executar", { passos }));
        if (r.erro && !calado) falhar(new Error(r.erro));
        return r;
      } catch (err) {
        if (!calado || err.parou) falhar(err);
        return null;
      }
    });
  }, [falhar, largarPrevia, ocupar, pedir, receber]);

  /** Prévia: só a última pedida importa. null tira a prévia da tela. */
  const prever = useCallback((passos) => {
    const f = fila.current;
    f.proxima = passos;
    if (f.andando) return f.andando;
    f.andando = ocupar("Calculando…", async () => {
      await null; // sem isto, terminar na hora deixaria andando preso
      while (f.proxima !== undefined) {
        const { proxima: agora, vez } = f;
        f.proxima = undefined;
        if (!agora && !f.tem) continue;
        try {
          const r = receber(await (agora ? pedir("previa", { passos: agora }) : pedir("cancelarPrevia")));
          if (vez !== f.vez) continue; // um comando já descartou esta prévia
          f.tem = Boolean(r.previa);
          f.feita = agora && !r.erro ? JSON.stringify(agora) : null;
          setErroPrevia(agora && r.erro ? erroEmPortugues(r.erro) : null);
        } catch (err) {
          f.tem = false;
          f.feita = null;
          falhar(err);
        }
      }
      f.andando = null;
    });
    return f.andando;
  }, [falhar, ocupar, pedir, receber]);
  /** O que foi visto na prévia passa a valer, sem calcular de novo quando dá. */
  const aplicar = useCallback(async (passos) => {
    const f = fila.current;
    f.proxima = undefined;
    await f.andando;
    const pronta = f.tem && f.feita === JSON.stringify(passos);
    f.tem = false;
    f.feita = null;
    if (!pronta) return rodar(passos);
    try {
      return receber(await pedir("aceitarPrevia"));
    } catch (err) {
      return void falhar(err);
    }
  }, [falhar, pedir, receber, rodar]);

  // ---------------- abrir e fechar
  const garantirFonte = useCallback((familia) => {
    if (["Inter", "JetBrains Mono"].includes(familia)) return Promise.resolve();
    const feitas = registradas.current;
    if (!feitas.has(familia))
      feitas.set(familia, (async () => {
        const faces = ((await fontesDoComputador()).get(familia) || []).filter((x, i) => !i || /^(regular|normal|bold|italic|bold italic|negrito|itálico|negrito itálico)$/i.test(x.style));
        for (const face of faces.slice(0, 5)) await pedir("fonte", { dados: new Uint8Array(await (await face.blob()).arrayBuffer()) });
      })().catch(() => { feitas.delete(familia); }));
    return feitas.get(familia);
  }, [pedir]);

  useEffect(() => {
    const m = abrirMotor(COMANDOS);
    motor.current = m;
    let vale = true;
    ocupados.current = 1;
    (async () => {
      try {
        const r = await m.pedir("abrir", await paraAbrir(camadas || src));
        if (!vale) return;
        base.current = r.base;
        const { width: w, height: h, layers, frente: f, resolution } = r.estado;
        inicial.current = { w, h, resolution };
        setOpcoes(opcoesIniciais(Math.max(w, h)));
        receber(r);
        const fontesUsadas = new Set(emLista(layers).map((c) => c.text?.font).filter(Boolean));
        for (const familia of fontesUsadas) await garantirFonte(familia);
        const [pinceis, padroes, formas] = await Promise.all(
          ["brush.presets.list", "pattern.list", "shape.presets.list"].map((comando) => m.pedir("consultar", { comando, params: {} }))
        );
        if (!vale || !f) return;
        setListas((l) => ({
          ...l, pinceis: pinceis.presets.map((p) => p.name), padroes: padroes.map((p) => p.name), formas: formas.groups.flatMap((g) => g.shapes.map((s) => s.name)),
        }));
      } catch (err) {
        if (vale) setErro(err.message);
      } finally {
        if (vale) {
          ocupados.current -= 1;
          setOcupadoCom(null);
        }
      }
    })();
    return () => {
      vale = false;
      motor.current = null;
      m.fechar();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // As cores também valem para os comandos do motor que pintam com elas
  const cores = useCallback((novas) => {
    if (novas.frente) setFrente(novas.frente);
    if (novas.fundo) setFundo(novas.fundo);
  }, []);
  useEffect(() => {
    if (estadoRef.current) pedir("consultar", { comando: "tools.setColors", params: { foreground: frente, background: fundo } }).catch(() => {});
  }, [frente, fundo, Boolean(estado)]); // eslint-disable-line react-hooks/exhaustive-deps

  const mudou = historico.passado.length > 1;
  useEffect(() => { if (mudou) onMudou?.(); }, [mudou]); // eslint-disable-line react-hooks/exhaustive-deps
  const sair = () => (mudou || caixaMexida ? setConfirmarSaida(true) : onFechar());
  const concluir = () => {
    if (!mudou && !caixaMexida) return onSemMudanca();
    return ocupar("Salvando a imagem…", async () => {
      try {
        await aplicar([]);
        const quadro = tela.current.quadro();
        const { data } = quadro.getContext("2d").getImageData(0, 0, quadro.width, quadro.height);
        let opaca = true;
        for (let i = 3; opaca && i < data.length; i += 4) opaca = data[i] === 255;
        const jpg = opaca && /^data:image\/(jpeg|webp)/.test(src);
        const nova = await dataUrlDe(await pedir("gravar", { formato: jpg ? "jpg" : "png", qualidade: 93 }), jpg ? "image/jpeg" : "image/png");
        const { layers, width: w, height: h } = estadoRef.current;
        const documento = guardar && temCamadas(layers) ? await dataUrlDe(await pedir("gravar", { formato: "pcraft" }), "image/x-pcraft") : null;
        onConcluir({ src: nova, camadas: documento, w, h, antes: inicial.current });
      } catch (err) {
        falhar(err);
      }
    });
  };
  /** Antes do que não passa por rodar: a transformação aberta entra na imagem. */
  const firmarCaixa = () => { if (caixaMexida) rodar([]); };
  const exportar = (formato, tipo) => {
    firmarCaixa();
    return ocupar("Exportando…", async () => {
      try {
        downloadBlob(new Blob([await pedir("gravar", { formato, qualidade: 93 })], { type: tipo }), `${nome}.${formato}`);
      } catch (err) {
        falhar(err);
      }
    });
  };
  const colocar = async (arquivo) => {
    if (!arquivo) return;
    firmarCaixa();
    await ocupar("Colocando a imagem…", async () => {
      try {
        receber(await pedir("colocar", await lerArquivo(arquivo)));
        trocarFerramenta("transformar");
      } catch (err) {
        falhar(err);
      }
    });
  };

  // ---------------- ferramentas e painéis
  const ferramenta = ferramentaPorId.get(ferramentaId);
  const op = opcoes?.[ferramentaId] || {};
  const mudarOp = (parte) => setOpcoes((o) => ({ ...o, [ferramentaId]: { ...o[ferramentaId], ...parte } }));
  const trocarFerramenta = (id) => {
    if (id !== ferramentaId) {
      if (ferramenta.gesto === "transformar") tela.current?.terminar();
      setFerramentaId(id);
    }
  };
  const fecharDialogo = () => {
    setDialogo(null);
    setErroPrevia(null);
  };
  const cancelarDialogo = () => {
    fecharDialogo();
    prever(null);
  };
  const aplicarDialogo = (passos) => {
    fecharDialogo();
    if (passos.length) aplicar(passos);
  };
  const abrirEstilos = async (comeco = null) => {
    const camada = estadoRef.current.activeLayer;
    if (camada === null) return void appNotify.info("Escolha uma camada primeiro.");
    firmarCaixa();
    try {
      const { efeitos } = await pedir("detalhes", { camada });
      setDialogo({ tipo: "estilos", camada, atuais: efeitos, comeco: typeof comeco === "string" ? comeco : null });
    } catch (err) {
      falhar(err);
    }
  };
  const abrirComando = (item) => {
    const { id, params, nome: titulo } = item;
    const efeito = id.match(/^layer\.layerStyle\.(\w+)$/)?.[1];
    if (efeito && !["globalLight", "scaleEffects"].includes(efeito) && params && efeito !== "copyLayerStyle") return void abrirEstilos(efeito);
    const campos = lerParametros(params || "{}");
    if (DIRETO.test(id) || (!campos.length && !temEditor(id))) return void rodar([[id, {}]]);
    firmarCaixa();
    let comeco = valoresNovos(id, params, catalogo.galeria);
    const { width, height } = estadoRef.current;
    if (id === "image.imageSize" || id === "image.canvasSize") comeco = { ...comeco, width, height };
    if (id === "edit.contentAwareScale") comeco = { ...comeco, scaleX: 80 };
    if (id === "edit.transform.warp") comeco = { style: "arc", bend: 40 };
    setDialogo({ tipo: "comando", chave: `${id}${Date.now()}`, titulo, id, params, inicial: comeco, passos: (v) => [[id, v]] });
  };
  const editarAjuste = async (c) => {
    const tipo = (typeof c.adjustment === "string" ? c.adjustment : Object.keys(c.adjustment || {})[0] || "").replace(/^./, (l) => l.toLowerCase());
    const item = comandoPorId.get(`layer.newAdjustmentLayer.${tipo}`);
    if (!item?.params && !temEditor(tipo)) return;
    firmarCaixa();
    try {
      const { ajuste } = await pedir("detalhes", { camada: c.id });
      setDialogo({ tipo: "comando", chave: `${c.id}${Date.now()}`, titulo: item.nome, id: `ajuste.${tipo}`, params: item.params, inicial: ajuste, passos: (v) => [["layer.setAdjustment", { layer: c.id, ...v }]] });
    } catch (err) {
      falhar(err);
    }
  };
  const abrirTexto = async (inicialTexto, lugar) => {
    firmarCaixa();
    fontesDoComputador()
      .then((f) => setListas((l) => ({ ...l, fontes: ["Inter", "JetBrains Mono", ...[...f.keys()].sort((a, b) => a.localeCompare(b))] })))
      .catch(() => {});
    await garantirFonte(inicialTexto.fonte);
    const pxPorPt = estadoRef.current.resolution / 72;
    setDialogo({ tipo: "texto", chave: Date.now(), inicial: inicialTexto, passos: (v) => textoEmPassos(v, lugar, pxPorPt) });
  };
  const editarTexto = async (camada) => {
    try {
      const info = await pedir("consultar", { comando: "type.info", params: { layer: camada } });
      await abrirTexto(textoDaCamada(info), { camada });
    } catch (err) {
      falhar(err);
    }
  };
  const irPara = (n) => n && rodar(Array.from({ length: Math.abs(n) }, () => [n < 0 ? "edit.undo" : "edit.redo", {}]));
  const podeDesfazer = (caixaMexida || historico.passado.length > 1) && !dialogo;
  const podeRefazer = historico.futuro.length > 0 && !dialogo && !caixaMexida;
  const desfazer = () => tela.current?.desfazerCaixa() || irPara(-1);

  const ed = {
    estado, ferramenta, op, frente, fundo, alvo, origem, ocupadoCom, pedir, rodar, prever, aplicar, editarAjuste, editarTexto,
    travada: Boolean(dialogo) || !estado,
    historico: { ...historico, irPara },
    modoAgora: modoRef.current,
    fixarModo: (modo) => { modoRef.current = modo; },
    avisar: (texto) => appNotify.info(texto),
    escolherAlvo: setAlvo,
    aoMexerCaixa: setCaixaMexida,
    voltarFerramenta: () => setFerramentaId("mover"),
    marcarOrigem: (p) => setOrigem({ marca: p, params: { source: p } }),
    alinharOrigem: (offset) => setOrigem((o) => o && { ...o, params: { offset } }),
    escolherEm: (p, somar) => rodar([["layer.pickAt", { x: p[0], y: p[1], mode: somar ? "toggle" : "replace" }]], undefined, true),
    pegarCor: async ([x, y], noFundo) => {
      const cor = await pedir("consultar", { comando: "document.pixel", params: { x, y } }).catch(() => null);
      if (Array.isArray(cor)) cores({ [noFundo ? "fundo" : "frente"]: paraHex(cor) });
    },
    escrever: async (p, cor) => {
      const [x, y] = p.map(Math.round);
      const achada = await pedir("consultar", { comando: "layer.pickAt", params: { x, y, select: false } }).catch(() => null);
      const camada = emLista(estadoRef.current.layers).find((c) => c.id === achada?.layer && c.kind === "Type");
      if (camada) return editarTexto(camada.id);
      return abrirTexto(textoNovo(Math.max(12, Math.round(estadoRef.current.height / 12)), cor), { x, y });
    },
  };
  // Máscara só vale enquanto a camada ativa tiver uma
  const ativa = useMemo(() => estado && emLista(estado.layers).find((c) => c.id === estado.activeLayer), [estado]);
  useEffect(() => { if (alvo === "mask" && !ativa?.hasMask) setAlvo(null); }, [alvo, ativa?.hasMask]);

  // ---------------- teclado e área de transferência
  const teclas = useRef(null);
  teclas.current = (e) => {
    const campo = e.target.closest?.("input:not([type=range]):not([type=checkbox]):not([type=color]), textarea, select");
    const ctrl = e.ctrlKey || e.metaKey;
    const tecla = e.key.toLowerCase();
    const fazer = (acao) => { e.preventDefault(); e.stopPropagation(); acao(); };
    if (document.querySelector(".modal.show")) return;
    if (e.key === "Escape") {
      if (confirmarSaida) return void fazer(() => setConfirmarSaida(false));
      if (dialogo) return void fazer(cancelarDialogo);
      if (!campo && tela.current?.desistir()) return void fazer(() => {});
      return;
    }
    if (campo || !estado) return;
    if (ctrl && tecla === "z") return void fazer(() => (e.shiftKey ? podeRefazer && irPara(1) : podeDesfazer && desfazer()));
    if (ctrl && tecla === "y") return void fazer(() => podeRefazer && irPara(1));
    if (dialogo) return;
    const atalhos = {
      a: () => rodar([["select.all", {}]]), d: () => rodar([[e.shiftKey ? "select.reselect" : "select.deselect", {}]]), t: () => trocarFerramenta("transformar"),
      j: () => rodar([[estado.hasSelection ? "layer.new.layerViaCopy" : "layer.duplicate", {}]]), e: () => rodar([["layer.mergeLayers", {}]]), g: () => rodar([[e.shiftKey ? "layer.ungroupLayers" : "layer.groupLayers", {}]]),
      0: () => tela.current.encaixar(), 1: () => tela.current.ampliar(() => 1), "+": () => tela.current.ampliar(1.25), "=": () => tela.current.ampliar(1.25), "-": () => tela.current.ampliar(0.8),
      l: () => abrirComando(comandoPorId.get("image.adjustments.levels")), m: () => abrirComando(comandoPorId.get("image.adjustments.curves")), u: () => abrirComando(comandoPorId.get("image.adjustments.hueSaturation")),
    };
    if (ctrl && e.shiftKey && tecla === "i") return void fazer(() => rodar([["select.inverse", {}]]));
    if (ctrl && !e.altKey && Object.hasOwn(atalhos, tecla)) return void fazer(atalhos[tecla]);
    if (ctrl || e.altKey) return;
    if (e.key === "Enter") return void (tela.current?.terminar() && fazer(() => {}));
    const setas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (setas && ferramentaId === "mover" && !e.target.closest?.("input, [role=option]")) {
      const k = e.shiftKey ? 10 : 1;
      return void fazer(() => rodar([["layer.translate", { dx: setas[0] * k, dy: setas[1] * k, coalesce: "setas" }]]));
    }
    if (e.key === "Delete" || e.key === "Backspace") return void fazer(() => rodar([[estado.hasSelection ? "edit.clear" : "layer.delete", {}]]));
    if (tecla === "x") return void fazer(() => cores({ frente: fundo, fundo: frente }));
    if (tecla === "d") return void fazer(() => cores({ frente: "#000000", fundo: "#ffffff" }));
    if ((tecla === "[" || tecla === "]") && op.size) return void fazer(() => mudarOp({ size: Math.max(1, Math.min(2000, Math.round(tecla === "]" ? op.size * 1.15 + 1 : op.size / 1.15 - 1))) }));
    const proxima = daTecla(tecla, ferramentaId);
    if (proxima) fazer(() => trocarFerramenta(proxima));
  };
  useEffect(() => {
    const ouvir = (e) => teclas.current(e);
    window.addEventListener("keydown", ouvir, true);
    return () => window.removeEventListener("keydown", ouvir, true);
  }, []);
  const copiarColar = useRef(null);
  copiarColar.current = (e) => {
    if (!estado || dialogo || e.target.closest?.("input, textarea, select") || document.querySelector(".modal.show")) return;
    e.preventDefault();
    if (e.type !== "paste") return void rodar([[e.type === "cut" ? "edit.cut" : "edit.copy", {}]]);
    const imagem = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
    if (imagem) colocar(imagem);
    else rodar([["edit.paste", {}]]);
  };
  useEffect(() => {
    const ouvir = (e) => copiarColar.current(e);
    for (const tipo of ["copy", "cut", "paste"]) document.addEventListener(tipo, ouvir);
    return () => { for (const tipo of ["copy", "cut", "paste"]) document.removeEventListener(tipo, ouvir); };
  }, []);

  const contexto = useMemo(() => ({
    nomeDe, rotulos: catalogo.rotulos, galeria: catalogo.galeria, frente, padroes: listas.padroes, formas: listas.formas.length ? listas.formas : ["Heart"],
    descricoes: new Map(itens.map((m) => [m.id, m.params || "{}"])),
    menus: { ajustes: itens.filter((m) => m.id.startsWith("layer.newAdjustmentLayer.")) },
  }), [frente, listas]);

  return (
    <Contexto.Provider value={contexto}>
      <div
        className="gqf" role="region" aria-label="Editor de foto"
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.stopPropagation(); } }}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); colocar(e.dataTransfer.files[0]); } }}
      >
        <header className="gqf-topo">
          <Menus menus={catalogo.menus} estado={estado} travado={Boolean(dialogo) || !estado} abrir={abrirComando} />
          <span className="gqf-espaco" />
          <button type="button" className="gqf-icone" disabled={!podeDesfazer} onClick={desfazer} aria-label="Desfazer" title="Desfazer (Ctrl+Z)"><Undo2 size={17} aria-hidden="true" /></button>
          <button type="button" className="gqf-icone" disabled={!podeRefazer} onClick={() => irPara(1)} aria-label="Refazer" title="Refazer (Ctrl+Y)"><Redo2 size={17} aria-hidden="true" /></button>
          <Pop label="Exportar" className="gqf-btn" button={<><Download size={16} aria-hidden="true" /> Exportar</>}>
            {(fechar) => <div className="gqf-menu-pop">{FORMATOS.map(([rotulo, formato, tipo]) => <button key={formato} type="button" disabled={!estado} onClick={() => { fechar(); exportar(formato, tipo); }}>{rotulo}</button>)}</div>}
          </Pop>
          <button type="button" className="gqf-btn" onClick={sair}><X size={16} aria-hidden="true" /> Cancelar</button>
          <button type="button" className="gqf-btn gqf-btn--forte" disabled={!estado || Boolean(dialogo)} onClick={concluir}><Check size={16} aria-hidden="true" /> Concluir</button>
        </header>
        <div className="gqf-opcoes" role="toolbar" aria-label={`Opções: ${ferramenta.nome}`}>
          <strong>{ferramenta.nome}</strong>
          {ferramenta.presets && <Escolha rotulo="Ponta" valor={op.preset ?? SEM_PINCEL} opcoes={[[SEM_PINCEL, "Redonda"], ...listas.pinceis.map((p) => [p, nomeDe(p)])]} aoMudar={(preset) => mudarOp({ preset: preset || undefined })} />}
          {opcoes && ferramenta.opcoes.filter((c) => !(op.preset && c.chave === "hardness")).map((campo) => <Campo key={`${ferramentaId}${campo.chave}`} campo={campo} valor={op[campo.chave]} aoMudar={(v) => mudarOp({ [campo.chave]: v })} />)}
          {alvo === "mask" && <span className="gqf-etiqueta">Pintando na máscara</span>}
          {ferramenta.dica && <small>{ferramenta.dica}</small>}
        </div>
        <Ferramentas atual={ferramentaId} escolher={trocarFerramenta} travadas={Boolean(dialogo)} frente={frente} fundo={fundo} cores={cores} />
        <main className="gqf-meio">
          {!erro && <Tela ref={tela} ed={ed} />}
          {erro && <div className="gqf-palco gqf-erro" role="alert"><ImageIcon size={32} aria-hidden="true" /><p>Não foi possível abrir esta imagem.</p><small>{erroEmPortugues(erro)}</small><button type="button" className="gqf-btn" onClick={onFechar}>Voltar ao quadro</button></div>}
          {estado && (
            <div className="gqf-zoom">
              <button type="button" className="gqf-icone" onClick={() => tela.current.ampliar(0.8)} aria-label="Diminuir zoom"><Minus size={15} aria-hidden="true" /></button>
              <button type="button" className="gqf-icone" onClick={() => tela.current.ampliar(1.25)} aria-label="Aumentar zoom"><Plus size={15} aria-hidden="true" /></button>
              <button type="button" className="gqf-icone" onClick={() => tela.current.encaixar()} aria-label="Ver a imagem inteira" title="Ver a imagem inteira (Ctrl+0)"><Maximize size={15} aria-hidden="true" /></button>
              <span>{estado.width} × {estado.height} px</span>
            </div>
          )}
        </main>
        <aside className="gqf-lado">
          {erroPrevia && dialogo && <p className="gqf-aviso" role="alert">{erroPrevia}</p>}
          {dialogo?.tipo === "comando" && <FotoDialog key={dialogo.chave} dialogo={dialogo} prever={prever} aplicar={aplicarDialogo} cancelar={cancelarDialogo} />}
          {dialogo?.tipo === "estilos" && <EstilosDialog camada={dialogo.camada} atuais={dialogo.atuais} comeco={dialogo.comeco} prever={prever} aplicar={aplicarDialogo} cancelar={cancelarDialogo} />}
          {dialogo?.tipo === "texto" && <TextoDialog key={dialogo.chave} inicial={dialogo.inicial} passos={dialogo.passos} fontes={listas.fontes} aoEscolherFonte={garantirFonte} prever={prever} aplicar={aplicarDialogo} cancelar={cancelarDialogo} />}
          {!dialogo && (
            <>
              <div className="gqf-abas" role="tablist">
                {[["rapido", "Rápido"], ["camadas", "Camadas"], ["historico", "Histórico"]].map(([id, rotulo]) => <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}>{rotulo}</button>)}
              </div>
              {estado && aba === "rapido" && <Rapido ed={ed} abrirComando={abrirComando} porId={comandoPorId} />}
              {estado && aba === "camadas" && <Camadas ed={ed} abrirComando={abrirComando} abrirEstilos={abrirEstilos} aoAbrirImagem={() => arquivoRef.current.click()} />}
              {estado && aba === "historico" && <Historico ed={ed} />}
              {estado && temCamadas(estado.layers) && (
                <label className="gqf-liga gqf-guardar" title="O arquivo do quadro fica maior, mas as camadas continuam editáveis">
                  <input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} />
                  <span>Guardar camadas para editar depois</span>
                </label>
              )}
            </>
          )}
        </aside>
        <input ref={arquivoRef} type="file" hidden accept="image/*,.psd,.tif,.tiff" onChange={(e) => { colocar(e.target.files[0]); e.target.value = ""; }} />
        {confirmarSaida && (
          <div className="gqf-pergunta" role="alertdialog" aria-label="Descartar as mudanças?">
            <div>
              <p>Descartar as mudanças feitas nesta imagem?</p>
              <button type="button" className="gqf-btn" onClick={() => setConfirmarSaida(false)}>Continuar editando</button>
              <button type="button" className="gqf-btn gqf-btn--forte" autoFocus onClick={onFechar}>Descartar</button>
            </div>
          </div>
        )}
      </div>
    </Contexto.Provider>
  );
}

/** Uma falha aqui fecha só o editor de foto: o quadro, com o que ainda não foi salvo, continua. */
export default class FotoEditor extends Component {
  state = { erro: null };
  static getDerivedStateFromError(erro) {
    return { erro };
  }
  render() {
    if (!this.state.erro) return <Editor {...this.props} />;
    return (
      <div className="gqf gqf-erro" role="alert">
        <p>O editor de foto encontrou um problema.</p>
        <small>A imagem do quadro continua como estava.</small>
        <button type="button" className="gqf-btn" onClick={this.props.onFechar}>Voltar ao quadro</button>
      </div>
    );
  }
}

function Ferramentas({ atual, escolher, travadas, frente, fundo, cores }) {
  const [ultimas, setUltimas] = useState({});
  const [aberto, setAberto] = useState(null);
  const ref = useRef(null);
  const { grupo } = ferramentaPorId.get(atual);
  useEffect(() => setUltimas((u) => ({ ...u, [grupo]: atual })), [atual, grupo]);
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = (e) => { if (!ref.current?.contains(e.target)) setAberto(null); };
    window.addEventListener("pointerdown", fora, true);
    return () => window.removeEventListener("pointerdown", fora, true);
  }, [aberto]);
  const dica = (f) => (f.tecla ? `${f.nome} (${f.tecla.toUpperCase().replace("CTRL", "Ctrl")})` : f.nome);
  return (
    <div className="gqf-caixa" role="toolbar" aria-label="Ferramentas" aria-orientation="vertical" ref={ref}>
      {GRUPOS.map((lista) => {
        const g = lista[0].grupo;
        const f = ferramentaPorId.get(ultimas[g]) || lista[0];
        const Icone = ICONES[f.id];
        return (
          <div className="gqf-ferramenta" key={g}>
            <button
              type="button" disabled={travadas} aria-label={f.nome} title={dica(f)} aria-pressed={grupo === g} className={grupo === g ? "ativa" : ""}
              onClick={() => { escolher(f.id); setAberto(null); }}
              onContextMenu={(e) => { e.preventDefault(); setAberto(g); }}
            >
              <Icone size={18} aria-hidden="true" />
            </button>
            {lista.length > 1 && <button type="button" className="gqf-mais" disabled={travadas} aria-label={`Mais: ${lista.map((x) => x.nome).join(", ")}`} aria-expanded={aberto === g} onClick={() => setAberto(aberto === g ? null : g)} />}
            {aberto === g && (
              <div className="gqf-menu-pop gqf-variantes">
                {lista.map((x) => {
                  const I = ICONES[x.id];
                  return <button key={x.id} type="button" className={x.id === atual ? "ativa" : ""} onClick={() => { escolher(x.id); setAberto(null); }}><I size={16} aria-hidden="true" /> {x.nome}</button>;
                })}
              </div>
            )}
          </div>
        );
      })}
      <div className="gqf-cores">
        <input type="color" className="gqf-cor-fundo" aria-label="Cor de fundo" title="Cor de fundo: pinta com o botão direito" value={fundo} onChange={(e) => cores({ fundo: e.target.value })} />
        <input type="color" className="gqf-cor-frente" aria-label="Cor de frente" title="Cor de frente: pinta com o botão esquerdo" value={frente} onChange={(e) => cores({ frente: e.target.value })} />
        <button type="button" className="gqf-icone" aria-label="Trocar as cores" title="Trocar as cores (X)" onClick={() => cores({ frente: fundo, fundo: frente })}><RefreshCw size={12} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

function Menus({ menus, estado, travado, abrir }) {
  const [aberto, setAberto] = useState(null);
  const ref = useRef(null);
  const fora = useMemo(() => new Set(estado?.indisponiveis || []), [estado?.indisponiveis]);
  useEffect(() => {
    if (aberto === null) return undefined;
    const clique = (e) => { if (!ref.current?.contains(e.target)) setAberto(null); };
    const esc = (e) => { if (e.key === "Escape") { e.stopPropagation(); setAberto(null); } };
    window.addEventListener("pointerdown", clique, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", clique, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [aberto]);
  const lista = (nivel) => nivel.map((m, i) => {
    if (!m) return <hr key={`-${i}`} />;
    if (m.sub)
      return (
        <div className="gqf-submenu" key={m.nome}>
          <button type="button" aria-haspopup="true">{m.nome}<ChevronRight size={14} aria-hidden="true" /></button>
          <div className="gqf-menu-pop">{lista(m.sub)}</div>
        </div>
      );
    const pergunta = m.params && !DIRETO.test(m.id) && (lerParametros(m.params).length || temEditor(m.id));
    return (
      <button key={m.id} type="button" disabled={fora.has(m.id)} onClick={() => { setAberto(null); abrir(m); }}>
        {m.nome}{pergunta ? "…" : ""}
      </button>
    );
  });
  return (
    <nav className="gqf-menus" aria-label="Menus da foto" ref={ref}>
      {menus.map((m, i) => (
        <div key={m.nome}>
          <button
            type="button" disabled={travado} aria-haspopup="true" aria-expanded={aberto === i}
            onClick={() => setAberto(aberto === i ? null : i)} onPointerEnter={() => aberto !== null && setAberto(i)}
          >
            {m.nome}
          </button>
          {aberto === i && <div className="gqf-menu-pop">{lista(m.sub)}</div>}
        </div>
      ))}
    </nav>
  );
}
