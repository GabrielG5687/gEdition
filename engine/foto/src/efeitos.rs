//! Lê de volta os ajustes e estilos de uma camada, no formato dos parâmetros dos comandos.

use photocraft_color::{BlendMode, Color};
use photocraft_doc::{BevelStyle, BevelTechnique, Effect, FxCommon, FxPaint, GlowSource, GlowTechnique, Gradient, GradientStyle, Layer, LayerContent, StrokePosition};
use photocraft_engine::adjust_params;
use serde_json::{Value, json};

fn cor(c: &Color) -> String {
    let [r, g, b] = c.to_rgb();
    adjust_params::hex([r, g, b])
}

fn pct(v: f32) -> f32 {
    (v * 1000.0).round() / 10.0
}

fn comum(c: &FxCommon) -> Value {
    json!({ "enabled": c.enabled, "blend": mistura(c.blend), "opacity": pct(c.opacity) })
}

fn mistura(m: BlendMode) -> &'static str {
    m.label()
}

fn juntar(mut a: Value, b: Value) -> Value {
    if let (Some(a), Value::Object(b)) = (a.as_object_mut(), b) {
        a.extend(b);
    }
    a
}

fn degrade(g: &Gradient) -> Value {
    let ponta = |s: Option<&(f32, Color)>| s.map(|s| cor(&s.1));
    json!({
        "from": ponta(g.stops.first()),
        "to": ponta(g.stops.last()),
        "style": match g.style {
            GradientStyle::Radial => "radial",
            GradientStyle::Angle => "angle",
            GradientStyle::Reflected => "reflected",
            GradientStyle::Diamond => "diamond",
            _ => "linear",
        },
        "angle": g.angle,
        "scale": pct(g.scale),
        "reverse": g.reverse,
    })
}

fn tinta(p: &FxPaint) -> Value {
    match p {
        FxPaint::Color(c) => json!({ "color": cor(c) }),
        FxPaint::Gradient(g) => degrade(g),
        _ => json!({}),
    }
}

/// `(nome do comando, parâmetros)`
fn efeito(e: &Effect) -> (&'static str, Value) {
    let sombra = |s: &photocraft_doc::Shadow, folga: &str| {
        let mut v = juntar(
            comum(&s.common),
            json!({ "color": cor(&s.color), "angle": s.angle, "useGlobalLight": s.use_global_light, "distance": s.distance, "size": s.size, "noise": pct(s.noise) }),
        );
        v[folga] = json!(pct(s.spread));
        v
    };
    let brilho = |g: &photocraft_doc::Glow, folga: &str| {
        let mut v = juntar(
            juntar(comum(&g.common), tinta(&g.paint)),
            json!({
                "technique": if matches!(g.technique, GlowTechnique::Precise) { "precise" } else { "softer" },
                "source": if matches!(g.source, GlowSource::Center) { "center" } else { "edge" },
                "size": g.size, "range": pct(g.range),
            }),
        );
        v[folga] = json!(pct(g.spread));
        v
    };
    match e {
        Effect::DropShadow(s) => ("dropShadow", juntar(sombra(s, "spread"), json!({ "knocksOut": s.knocks_out }))),
        Effect::InnerShadow(s) => ("innerShadow", sombra(s, "choke")),
        Effect::OuterGlow(g) => ("outerGlow", brilho(g, "spread")),
        Effect::InnerGlow(g) => ("innerGlow", brilho(g, "choke")),
        Effect::Stroke(s) => (
            "stroke",
            juntar(
                juntar(comum(&s.common), tinta(&s.paint)),
                json!({ "size": s.size, "position": match s.position { StrokePosition::Inside => "inside", StrokePosition::Center => "center", _ => "outside" } }),
            ),
        ),
        Effect::ColorOverlay { common, color } => ("colorOverlay", juntar(comum(common), json!({ "color": cor(color) }))),
        Effect::GradientOverlay { common, gradient, .. } => ("gradientOverlay", juntar(comum(common), degrade(gradient))),
        Effect::PatternOverlay { common, name, scale, angle, link, .. } => {
            ("patternOverlay", juntar(comum(common), json!({ "pattern": name, "scale": pct(*scale), "angle": angle, "link": link })))
        }
        Effect::Satin(s) => (
            "satin",
            juntar(comum(&s.common), json!({ "color": cor(&s.color), "angle": s.angle, "distance": s.distance, "size": s.size, "invert": s.invert })),
        ),
        Effect::BevelEmboss(b) => (
            "bevelEmboss",
            json!({
                "enabled": b.enabled,
                "style": match b.style {
                    BevelStyle::OuterBevel => "outer",
                    BevelStyle::Emboss => "emboss",
                    BevelStyle::PillowEmboss => "pillow",
                    BevelStyle::StrokeEmboss => "stroke",
                    _ => "inner",
                },
                "technique": match b.technique { BevelTechnique::ChiselHard => "chiselHard", BevelTechnique::ChiselSoft => "chiselSoft", _ => "smooth" },
                "depth": pct(b.depth), "direction": if b.up { "up" } else { "down" }, "size": b.size, "soften": b.soften,
                "angle": b.angle, "altitude": b.altitude, "useGlobalLight": b.use_global_light, "contour": b.contour.is_some(),
            }),
        ),
    }
}

pub fn detalhes(l: &Layer) -> Value {
    json!({
        "ajuste": match &l.content { LayerContent::Adjustment(a) => adjust_params::to_params(a), _ => Value::Null },
        "efeitos": l.effects.items.iter().map(efeito).map(|(tipo, params)| json!({ "tipo": tipo, "params": params })).collect::<Vec<_>>(),
        "densidadeMascara": l.mask.as_ref().map(|m| pct(m.density)),
    })
}
