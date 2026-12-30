//! Ponte entre o gQuadro e o motor do PhotoCraft.
//!
//! O JavaScript escreve os argumentos na memória (`alocar`), chama uma função e lê a resposta:
//! um ponteiro para `[ok: u32][tamanho: u32][bytes]`, que vale até a próxima chamada.
//! Textos são UTF-8; parâmetros e respostas estruturadas são JSON.

mod efeitos;

use std::cell::RefCell;

use photocraft_algo::resample::{Resample, resize_surface_in_canvas, translate_surface};
use photocraft_codecs::{ChannelLayout, Format, Image};
use photocraft_doc::{Document, Layer, LayerContent, LayerId};
use photocraft_engine::{Session, command_specs, inspect};
use photocraft_geom::Rect;
use photocraft_io::ExportOptions;
use serde_json::{Value, json};

type Resultado = Result<Vec<u8>, String>;

thread_local! {
    static SESSAO: RefCell<Session> = RefCell::new(Session::new());
    static RESPOSTA: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static FALHA: RefCell<String> = const { RefCell::new(String::new()) };
}

fn responder(resultado: Resultado) -> *const u8 {
    let (ok, bytes) = match resultado {
        Ok(bytes) => (1u32, bytes),
        Err(texto) => (0u32, texto.into_bytes()),
    };
    RESPOSTA.with(|r| {
        let mut r = r.borrow_mut();
        // Uma imagem grande não fica presa na memória depois de uma resposta pequena
        *r = Vec::with_capacity(bytes.len() + 8);
        r.extend_from_slice(&ok.to_le_bytes());
        r.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
        r.extend_from_slice(&bytes);
        r.as_ptr()
    })
}

fn em_json(valor: &Value) -> Resultado {
    serde_json::to_vec(valor).map_err(|e| e.to_string())
}

/// Lê um argumento escrito pelo JavaScript e fica dono da memória dele.
fn receber(ptr: *mut u8, len: usize) -> Vec<u8> {
    if len == 0 {
        return Vec::new();
    }
    // SAFETY: `ptr` veio de `alocar(len)`, que reservou exatamente `len` bytes, e é lido uma vez só.
    unsafe { Vec::from_raw_parts(ptr, len, len) }
}

fn texto(ptr: *mut u8, len: usize) -> Result<String, String> {
    String::from_utf8(receber(ptr, len)).map_err(|e| e.to_string())
}

fn sessao<R>(f: impl FnOnce(&mut Session) -> Result<R, String>) -> Result<R, String> {
    SESSAO.with(|s| {
        // Uma falha no meio de um comando deixa a sessão presa: o JavaScript recomeça com outra
        let mut s = s.try_borrow_mut().map_err(|_| "O motor precisa ser reiniciado.".to_string())?;
        f(&mut s)
    })
}

fn com_doc(f: impl FnOnce(&Document) -> Resultado) -> Resultado {
    sessao(|s| f(&s.active().ok_or("Nenhuma imagem aberta.")?.doc))
}

/// Guarda o texto das falhas internas, para o JavaScript mostrar com `falha`.
#[unsafe(no_mangle)]
pub extern "C" fn iniciar() {
    std::panic::set_hook(Box::new(|info| {
        let texto = info.to_string();
        FALHA.with(|f| {
            if let Ok(mut f) = f.try_borrow_mut() {
                *f = texto;
            }
        });
    }));
}

#[unsafe(no_mangle)]
pub extern "C" fn falha() -> *const u8 {
    let texto = FALHA.with(|f| f.try_borrow().map(|f| f.clone()).unwrap_or_default());
    responder(Ok(texto.into_bytes()))
}

#[unsafe(no_mangle)]
pub extern "C" fn alocar(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()).cast()
}

/// Registra uma fonte (TTF, OTF ou TTC) e devolve os nomes das famílias.
#[unsafe(no_mangle)]
pub extern "C" fn registrar_fonte(ptr: *mut u8, len: usize) -> *const u8 {
    let bytes = receber(ptr, len);
    let mut motor = photocraft_text::shared().lock().unwrap_or_else(|e| e.into_inner());
    responder(em_json(&json!(motor.fonts.register_font_data(bytes))))
}

/// Abre um arquivo (PSD, PNG, JPG, .pcraft…) no lugar do que estava aberto.
#[unsafe(no_mangle)]
pub extern "C" fn abrir(nome: *mut u8, nome_len: usize, dados: *mut u8, dados_len: usize) -> *const u8 {
    let bytes = receber(dados, dados_len);
    responder(texto(nome, nome_len).and_then(|nome| {
        let (doc, avisos) = if nome.to_lowercase().ends_with(".pcraft") {
            (photocraft_format::load_from_bytes(&bytes).map_err(|e| e.to_string())?, Vec::new())
        } else {
            let r = photocraft_io::import(&nome, &bytes).map_err(|e| e.to_string())?;
            (r.document, r.warnings)
        };
        sessao(|s| {
            while !s.documents().is_empty() {
                s.close(0);
            }
            s.add_document(doc, None);
            em_json(&json!({ "avisos": avisos }))
        })
    }))
}

/// Põe outra imagem como camada nova, acima da camada ativa: inteira, centralizada e do maior
/// tamanho que cabe na área de edição, sem deformar.
#[unsafe(no_mangle)]
pub extern "C" fn colocar(nome: *mut u8, nome_len: usize, dados: *mut u8, dados_len: usize) -> *const u8 {
    let bytes = receber(dados, dados_len);
    responder(texto(nome, nome_len).and_then(|nome| {
        let outro = photocraft_io::import(&nome, &bytes).map_err(|e| e.to_string())?.document;
        let (formato, tela) = sessao(|s| {
            let doc = &s.active().ok_or("Nenhuma imagem aberta.")?.doc;
            Ok((doc.pixel_format(), [doc.size.width, doc.size.height].map(f64::from)))
        })?;
        let mut pixels = photocraft_compose::flatten_to_surface(&outro, formato, None);
        let lados = [outro.size.width, outro.size.height].map(f64::from);
        let k = (tela[0] / lados[0]).min(tela[1] / lados[1]);
        // Lados inteiros: a imagem encosta na borda sem deixar uma linha transparente
        let novos = lados.map(|l| (l * k).round().max(1.0));
        if novos != lados {
            let todo = Rect::new(0, 0, outro.size.width as i32, outro.size.height as i32);
            pixels = resize_surface_in_canvas(&pixels, novos[0] / lados[0], novos[1] / lados[1], Resample::Bicubic, todo);
        }
        let [dx, dy] = [0, 1].map(|i| ((tela[i] - novos[i]) / 2.0).floor() as i32);
        if (dx, dy) != (0, 0) {
            pixels = translate_surface(&pixels, dx, dy);
        }
        sessao(|s| {
            let id = s
                .edit("Place", |doc, ativa| {
                    let id = doc.insert_above(*ativa, Layer::new(nome.clone(), LayerContent::Raster(pixels)));
                    *ativa = Some(id);
                    Ok(id)
                })
                .map_err(|e| e.to_string())?;
            em_json(&json!({ "layer": id.0 }))
        })
    }))
}

/// Roda um comando do motor. Os parâmetros são o JSON do comando.
#[unsafe(no_mangle)]
pub extern "C" fn executar(id: *mut u8, id_len: usize, params: *mut u8, params_len: usize) -> *const u8 {
    let params = receber(params, params_len);
    responder(texto(id, id_len).and_then(|id| {
        let params: Value = serde_json::from_slice(&params).map_err(|e| e.to_string())?;
        let valor = sessao(|s| s.execute(&id, params).map_err(|e| e.to_string()))?;
        em_json(&valor)
    }))
}

/// Lista de comandos: id, nome, menu, atalho e descrição dos parâmetros.
#[unsafe(no_mangle)]
pub extern "C" fn comandos() -> *const u8 {
    let lista: Vec<Value> = command_specs()
        .iter()
        .map(|c| json!({ "id": c.id, "label": c.label, "menu": c.menu, "shortcut": c.shortcut, "params": c.params }))
        .collect();
    responder(em_json(&Value::Array(lista)))
}

/// Estado do documento, com a área mexida por último e quais dos comandos pedidos não valem agora.
#[unsafe(no_mangle)]
pub extern "C" fn estado(ids: *mut u8, ids_len: usize) -> *const u8 {
    let ids = receber(ids, ids_len);
    responder(sessao(|s| {
        let ids: Vec<String> = serde_json::from_slice(&ids).map_err(|e| e.to_string())?;
        let doc = s.active().ok_or("Nenhuma imagem aberta.")?;
        let mut v = inspect::document(doc);
        v["dano"] = match doc.last_damage {
            Some(r) if !tem_filtro(&doc.doc.layers) => {
                let r = if r.is_empty() { r } else { r.inflate(alcance(&doc.doc.layers)) };
                json!([r.x0, r.y0, r.x1, r.y1])
            }
            _ => Value::Null,
        };
        v["frente"] = json!(s.tools.foreground);
        v["fundo"] = json!(s.tools.background);
        v["indisponiveis"] = ids.iter().filter(|id| !s.is_enabled(id)).map(|id| json!(id)).collect();
        em_json(&v)
    }))
}

/// Quanto sombra, brilho e contorno passam da área mexida.
fn alcance(camadas: &[Layer]) -> i32 {
    camadas
        .iter()
        .filter(|l| l.visible)
        .map(|l| {
            let dela = if photocraft_compose::effects::has_effects(l) { photocraft_compose::effects::margin(l) } else { 0 };
            dela + match &l.content {
                LayerContent::Group(g) => alcance(&g.children),
                _ => 0,
            }
        })
        .max()
        .unwrap_or(0)
}

/// Um filtro inteligente pode mexer em qualquer ponto: nesse caso redesenha tudo.
fn tem_filtro(camadas: &[Layer]) -> bool {
    camadas.iter().any(|l| match &l.content {
        LayerContent::Group(g) => tem_filtro(&g.children),
        LayerContent::Smart(s) => !s.smart_filters.is_empty(),
        _ => false,
    })
}

/// Desenho reduzido a `w`×`h` → `[x][y][w][h]` (i32) e RGBA8. Com `parcial`, só o que a área afeta.
#[unsafe(no_mangle)]
pub extern "C" fn desenhar(w: u32, h: u32, parcial: u32, x0: i32, y0: i32, x1: i32, y1: i32) -> *const u8 {
    responder(com_doc(|doc| {
        let b = if parcial == 1 {
            photocraft_compose::render_reduced_damage(doc, w, h, Rect::new(x0, y0, x1, y1))
        } else {
            photocraft_compose::render_reduced(doc, w, h)
        };
        let r = b.rect;
        let pixels = b.to_rgba8().pixels;
        let mut out = Vec::with_capacity(16 + pixels.len());
        for n in [r.x0, r.y0, r.width() as i32, r.height() as i32] {
            out.extend_from_slice(&n.to_le_bytes());
        }
        out.extend_from_slice(&pixels);
        Ok(out)
    }))
}

/// Seleção como cobertura de 8 bits em `w`×`h` amostras do documento. Vazio = sem seleção.
#[unsafe(no_mangle)]
pub extern "C" fn selecao(w: u32, h: u32) -> *const u8 {
    responder(com_doc(|doc| Ok(doc.selection.as_ref().map(|s| amostrar(s, doc.bounds(), w, h)).unwrap_or_default())))
}

fn amostrar(s: &photocraft_raster::Surface, area: Rect, w: u32, h: u32) -> Vec<u8> {
    let pos = |i: u32, n: u32, total: u32| ((f64::from(i) + 0.5) * f64::from(total) / f64::from(n)) as i32;
    let mut out = Vec::with_capacity(w as usize * h as usize);
    for y in 0..h {
        for x in 0..w {
            let v = s.sample_channel(area.x0 + pos(x, w, area.width()), area.y0 + pos(y, h, area.height()), 0);
            out.push((v.clamp(0.0, 1.0) * 255.0 + 0.5) as u8);
        }
    }
    out
}

/// Miniatura de uma camada (ou da máscara dela) em PNG, no enquadramento do documento.
#[unsafe(no_mangle)]
pub extern "C" fn miniatura(camada: f64, mascara: u32, lado: u32) -> *const u8 {
    responder(com_doc(|doc| {
        let l = doc.layer(LayerId(camada as u64)).ok_or("Camada não encontrada.")?;
        let area = doc.bounds();
        let k = f64::from(lado) / f64::from(area.width().max(area.height()).max(1));
        let w = ((f64::from(area.width()) * k) as u32).clamp(1, area.width().max(1));
        let h = ((f64::from(area.height()) * k) as u32).clamp(1, area.height().max(1));
        let pixels: Vec<u8> = if mascara == 1 {
            let m = l.mask.as_ref().ok_or("A camada não tem máscara.")?;
            amostrar(&m.surface, area, w, h).into_iter().flat_map(|v| [v, v, v, 255]).collect()
        } else {
            let mut l = l.clone();
            l.visible = true;
            l.clipped = false;
            let mut sozinha = doc.clone();
            sozinha.layers = vec![l];
            photocraft_compose::render_reduced(&sozinha, w, h).to_rgba8().pixels
        };
        let img = Image::from_u8(w, h, ChannelLayout::Rgba, pixels).map_err(|e| e.to_string())?;
        photocraft_codecs::encode(&img, Format::Png, &Default::default()).map_err(|e| e.to_string())
    }))
}

/// Parâmetros atuais do ajuste e dos estilos de uma camada, para continuar de onde pararam.
#[unsafe(no_mangle)]
pub extern "C" fn detalhes(camada: f64) -> *const u8 {
    responder(com_doc(|doc| em_json(&efeitos::detalhes(doc.layer(LayerId(camada as u64)).ok_or("Camada não encontrada.")?))))
}

/// Grava o documento: "pcraft" e "psd" guardam as camadas; "png", "jpg", "webp"… saem achatados.
#[unsafe(no_mangle)]
pub extern "C" fn gravar(formato: *mut u8, formato_len: usize, qualidade: u32) -> *const u8 {
    responder(texto(formato, formato_len).and_then(|formato| {
        com_doc(|doc| {
            if formato == photocraft_format::EXTENSION {
                return photocraft_format::save_to_bytes(doc, &Default::default()).map_err(|e| e.to_string());
            }
            let mut opts = ExportOptions::default();
            opts.encode.jpeg_quality = qualidade.clamp(1, 100) as u8;
            photocraft_io::export(doc, &formato, &opts).map(|r| r.bytes).map_err(|e| e.to_string())
        })
    }))
}

/// Depois de uma falha no meio de um comando: o documento como estava, em .pcraft.
#[unsafe(no_mangle)]
pub extern "C" fn resgatar() -> *const u8 {
    responder(SESSAO.with(|s| {
        // SAFETY: só há uma linha de execução, e a que segurava o empréstimo morreu na falha. Os
        // comandos trocam o documento de uma vez (`Session::edit`), então o que está aqui é inteiro.
        let s = unsafe { &*s.as_ptr() };
        let doc = &s.active().ok_or("Nenhuma imagem aberta.")?.doc;
        photocraft_format::save_to_bytes(doc, &Default::default()).map_err(|e| e.to_string())
    }))
}
