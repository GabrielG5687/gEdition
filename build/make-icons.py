"""Ícones do gEdition (a partir de build/logo.webp) e de cada programa. Rode de novo só para mudar o desenho."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).parent / "icons"
OUT.mkdir(exist_ok=True)
S = 1024
W = (255, 255, 255, 255)


def base(color):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((40, 40, S - 40, S - 40), 210, fill=color)
    return img, d


def docs():
    img, d = base("#2563eb")
    for y, w in ((300, 460), (440, 460), (580, 460), (720, 290)):
        d.rounded_rectangle((282, y - 34, 282 + w, y + 34), 34, fill=W)
    return img


def sheets():
    img, d = base("#15803d")
    d.rounded_rectangle((250, 270, 774, 754), 48, outline=W, width=58)
    d.rectangle((270, 402, 754, 450), fill=W)
    d.rectangle((270, 566, 754, 614), fill=W)
    d.rectangle((452, 290, 500, 734), fill=W)
    return img


def slides():
    img, d = base("#c2410c")
    d.rounded_rectangle((226, 290, 798, 690), 48, outline=W, width=58)
    d.polygon(((448, 390), (448, 590), (622, 490)), fill=W)
    d.rounded_rectangle((388, 748, 636, 806), 29, fill=W)
    return img


def draw():
    img, d = base("#7c3aed")
    pen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    p = ImageDraw.Draw(pen)
    p.rounded_rectangle((424, 180, 600, 300), 40, fill=W)
    p.rectangle((424, 330, 600, 660), fill=W)
    p.polygon(((424, 690), (600, 690), (512, 860)), fill=W)
    return Image.alpha_composite(img, pen.rotate(-45, resample=Image.BICUBIC, center=(512, 512)))


def quadro():
    img, d = base("#be185d")
    d.rounded_rectangle((230, 230, 490, 490), 40, fill=W)
    d.ellipse((534, 230, 794, 490), fill=W)
    d.polygon(((360, 534), (500, 794), (220, 794)), fill=W)
    d.rounded_rectangle((559, 559, 769, 769), 30, outline=W, width=50)
    return img


SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
for make in (docs, sheets, slides, draw, quadro):
    big = make()
    images = [big.resize((n, n), Image.LANCZOS) for n in SIZES]
    images[-1].save(OUT / f"{make.__name__}.ico", sizes=[(n, n) for n in SIZES], append_images=images[:-1])


def logo():
    """Logo do gEdition num quadrado, sem a margem vazia da imagem original."""
    img = Image.open(Path(__file__).parent / "logo.webp").convert("RGBA")
    box = img.getchannel("A").point(lambda a: 255 if a > 100 else 0).getbbox()
    img = img.crop(box)
    side = round(max(img.size) * 1.03)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    return out


big = logo()
images = [big.resize((n, n), Image.LANCZOS) for n in SIZES]
for target in (OUT / "gedition.ico", OUT.parent / "icon.ico"):
    images[-1].save(target, sizes=[(n, n) for n in SIZES], append_images=images[:-1])
images[-1].save(OUT.parent / "icon.png")
big.resize((512, 512), Image.LANCZOS).save(OUT.parent.parent / "src/assets/logo.png", optimize=True)
