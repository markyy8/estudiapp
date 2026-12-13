#!/usr/bin/env python3
"""Draws the Android launcher icons for the looks you can pick in Ajustes → Icono de la app
(Claro, Oscuro, Cristal, Cuarzo) into mobile/icons/. mobile/patch_android.py copies them into the APK.

For each look:
- ic_launcher_<v>_fg.png: 432 px adaptive-icon foreground (108 dp at xxxhdpi). The artwork from
  platform/icons/logo-<v>.svg is scaled so the book sits inside the 66 dp safe zone, and its square
  background fades out into the background colour, so no edge shows whatever mask the launcher uses.
- ic_launcher_<v>.png: 192 px rounded-square icon for Android 7 (no adaptive icons).
- Cuarzo (quartz): the glass book on soft, milky rose-quartz glass (a smooth pale-pink gradient, no facets).
  It used to be an almost transparent veil on a transparent background, and launchers filled that with black,
  so every pixel is opaque now and the background colour matches the stone.
- BG[v]: the adaptive icon's background colour. Cristal's glass book sits on a sky-to-violet gradient: launchers
  fill a transparent icon background with black, which made it look like Oscuro.

Run it again (needs Pillow) only when the logos change.
"""
import base64, re
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "mobile" / "icons"
BG = {"light": (244, 247, 253, 255), "dark": (5, 7, 14, 255), "clear": (99, 102, 241, 255), "quartz": (242, 214, 226, 255)}
CLEAR_GRAD = ((56, 189, 248), (99, 102, 241), (168, 85, 247))   # diagonal, top-left to bottom-right
QUARTZ_GRAD = ((253, 242, 246), (242, 214, 226), (222, 184, 206))  # rose quartz, light top-left to deeper rose
SIZE, ART = 432, 296              # canvas and artwork size: the whole book fits the 66 dp safe circle
R0, R1 = 105, 141
SPLASH, SPLASH_ART = 1152, 640    # launch splash: 288 dp at xxxhdpi, book about as wide as the 192 dp safe circle allows                 # radial fade: fully opaque inside R0, gone at R1


def logo(v):
    svg = (ROOT / "platform" / "icons" / f"logo-{v}.svg").read_text(encoding="utf-8")
    raw = base64.b64decode(re.search(r'base64,([^"]+)"', svg).group(1))
    from io import BytesIO
    return Image.open(BytesIO(raw)).convert("RGBA")


def fade_mask(n):
    m = Image.new("L", (n, n))
    px = m.load(); c = (n - 1) / 2
    for y in range(n):
        for x in range(n):
            r = ((x - c) ** 2 + (y - c) ** 2) ** .5
            t = min(1, max(0, (r - R0) / (R1 - R0)))
            px[x, y] = round(255 * (1 - t * t * (3 - 2 * t)))
    return m


def gradient(n, stops):
    im = Image.new("RGBA", (n, n)); px = im.load()
    for y in range(n):
        for x in range(n):
            t = (x + y) / (2 * n - 2)
            a, b, u = (stops[0], stops[1], t * 2) if t < .5 else (stops[1], stops[2], (t - .5) * 2)
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * u) for i in range(3)) + (255,)
    return im


def tint(n, rgb, a):
    """One-colour layer whose alpha is the mask a (blurring an RGBA layer over transparent black leaves grey fringes)."""
    w = Image.new("RGBA", (n, n), rgb + (0,)); w.putalpha(a); return w


def quartz_stone(n):
    """Soft rose-quartz glass: a smooth pale-pink gradient with a milky glow, no facets or sparkles. Opaque, since
    launchers fill transparent pixels with black, but reads as translucent pink glass behind the book."""
    from PIL import ImageFilter
    top, mid, bot = QUARTZ_GRAD
    im = Image.new("RGB", (n, n)); px = im.load()
    for y in range(n):
        for x in range(n):
            t = (x * .55 + y * .45) / (n - 1)
            a, b, u = (top, mid, t * 2) if t < .5 else (mid, bot, (t - .5) * 2)
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * u) for i in range(3))
    im = im.convert("RGBA")
    milk = Image.new("L", (n, n)); dm = ImageDraw.Draw(milk)
    for x, y, r, a in ((.5, .48, .34, 120), (.28, .25, .22, 70)):   # light through the glass: centre and top-left
        dm.ellipse(((x - r) * n, (y - r) * n, (x + r) * n, (y + r) * n), fill=a)
    im.alpha_composite(tint(n, (255, 250, 253), milk.filter(ImageFilter.GaussianBlur(n * .12))))
    return im


def book_shadow(art):
    """Soft plum shadow under the glass book, so its pale edges read on the pale stone."""
    from PIL import ImageFilter
    a = art.getchannel("A").point(lambda v: 255 if v > 120 else int(v * 1.6))
    return tint(art.size[0], (120, 70, 110), a.filter(ImageFilter.GaussianBlur(8)).point(lambda v: v * 100 // 255))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    mask = fade_mask(SIZE)
    off = (SIZE - ART) // 2
    for v, bg in BG.items():
        art = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        art.alpha_composite(logo("clear" if v == "quartz" else v).resize((ART, ART), Image.LANCZOS), (off, off))
        if v == "clear":   # the glass artwork is already transparent around the book
            fg = gradient(SIZE, CLEAR_GRAD); fg.alpha_composite(art)
        elif v == "quartz":
            fg = quartz_stone(SIZE); fg.alpha_composite(book_shadow(art), (0, 6)); fg.alpha_composite(art)
            # a second, fainter pass of the glass book so its outline and colours stand out a little on the pale stone
            extra = art.copy(); extra.putalpha(art.getchannel("A").point(lambda v: v * 50 // 100)); fg.alpha_composite(extra)
        else:              # the artwork's own square background melts into the background colour
            a = art.getchannel("A")
            art.putalpha(Image.composite(a, Image.new("L", a.size, 0), mask))
            fg = Image.new("RGBA", (SIZE, SIZE), bg); fg.alpha_composite(art)
        fg.save(OUT / f"ic_launcher_{v}_fg.png", optimize=True)
        # Android 7: a plain rounded square with the safe zone filled
        legacy = fg.crop((54, 54, SIZE - 54, SIZE - 54)).resize((192, 192), Image.LANCZOS)
        rr = Image.new("L", (192, 192), 0)
        ImageDraw.Draw(rr).rounded_rectangle((0, 0, 191, 191), radius=40, fill=255)
        from PIL import ImageChops
        legacy.putalpha(ImageChops.multiply(rr, legacy.getchannel("A")))
        legacy.save(OUT / f"ic_launcher_{v}.png", optimize=True)
        if v == "quartz":  # Ajustes → icon picker shows the real stone, not a CSS imitation (platform/native.js)
            fg.crop((54, 54, SIZE - 54, SIZE - 54)).resize((156, 156), Image.LANCZOS).save(
                ROOT / "platform" / "icons" / "icon-quartz-preview.png", optimize=True)
    # launch splash (Android 12 splash API, core-splashscreen below 12): the book alone on a 288 dp canvas, inside
    # the 192 dp circle the system keeps; dark = the glass book on #06080d, light = the light logo melting into #eef1f7
    for name, v in (("splash_book_dark.png", "clear"), ("splash_book_light.png", "light")):
        art = logo(v).resize((SPLASH_ART, SPLASH_ART), Image.LANCZOS)
        if v == "light":
            a = art.getchannel("A")
            o = (SIZE - ART) // 2   # the same fade as the launcher icon, relative to the artwork
            m = fade_mask(SIZE).crop((o, o, o + ART, o + ART)).resize((SPLASH_ART, SPLASH_ART), Image.LANCZOS)
            art.putalpha(Image.composite(a, Image.new("L", a.size, 0), m))
        sp = Image.new("RGBA", (SPLASH, SPLASH), (0, 0, 0, 0))
        sp.alpha_composite(art, ((SPLASH - SPLASH_ART) // 2,) * 2)
        sp.save(OUT / name, optimize=True)
    print("make_android_icons: wrote", ", ".join(sorted(p.name for p in OUT.glob("*.png"))))


if __name__ == "__main__":
    main()
