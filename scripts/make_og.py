#!/usr/bin/env python3
"""Draw the link-preview image (Open Graph, 1200x630) used when a group invite or the site is shared.

  python3 scripts/make_og.py      writes platform/og/invite.png (Spanish) and platform/og/invite-en.png (English)

The important part sits in the middle 630x630 square, because WhatsApp crops it to a square thumbnail.
Needs Pillow and the Inter font (Linux: fonts-inter). Run it again only if you change the design.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
W, H = 1200, 630
FONT_DIRS = [Path("/usr/share/fonts/opentype/inter"), Path("/usr/share/fonts/truetype/inter")]


def font(weight: str, size: int) -> ImageFont.FreeTypeFont:
    for d in FONT_DIRS:
        for ext in ("otf", "ttf"):
            p = d / f"Inter-{weight}.{ext}"
            if p.exists():
                return ImageFont.truetype(str(p), size)
    raise SystemExit("make_og: Inter font not found")


TEXTS = {
    "invite.png": ("¡Te han", "invitado!", "Únete a tu grupo de estudio en Estudiapp"),
    "invite-en.png": ("You're", "invited!", "Join your study group on Estudiapp"),
}


def draw(name, l1, l2, sub):
    img = Image.new("RGB", (W, H), "#06080d")
    glow = Image.new("RGB", (W, H), "#06080d")
    g = ImageDraw.Draw(glow)
    for (x, y, r, c) in [(150, 90, 330, "#3b82f6"), (1060, 110, 320, "#ec4899"), (230, 600, 300, "#8b5cf6"),
                         (1000, 590, 320, "#f97316"), (600, 330, 220, "#14b8a6")]:
        g.ellipse((x - r, y - r, x + r, y + r), fill=c)
    glow = glow.filter(ImageFilter.GaussianBlur(150))
    img = Image.blend(img, glow, 0.55).convert("RGBA")

    # the app icon as installed (framed "Claro" tile, the book without the old ring), with a soft shadow
    S = 168
    x0, y0 = (W - S) // 2, 52
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x0 + 6, y0 + 14, x0 + S - 6, y0 + S + 8), radius=40, fill=(0, 0, 0, 150))
    img = Image.alpha_composite(img, shadow.filter(ImageFilter.GaussianBlur(18)))
    icon = Image.open(ROOT / "platform/icons/icon-512.png").convert("RGBA").resize((S, S), Image.LANCZOS)
    img.alpha_composite(icon, (x0, y0))

    d = ImageDraw.Draw(img)

    def center(text, y, f, fill):
        w = d.textlength(text, font=f)
        d.text(((W - w) / 2, y), text, font=f, fill=fill)

    center(l1, 250, font("Black", 104), "#ffffff")
    center(l2, 362, font("Black", 104), "#ffffff")
    center(sub, 500, font("SemiBold", 34), "#cbd5e1")

    out = ROOT / "platform/og" / name
    img.convert("RGB").save(out, optimize=True)
    print("make_og:", out.relative_to(ROOT), out.stat().st_size // 1024, "KB")


for name, t in TEXTS.items():
    draw(name, *t)
