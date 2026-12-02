"""Builds the bird icons from the original dark logo artwork.

Crops the bird out of the brand JPG, pads it with the artwork's own dark
background, then writes a rounded tile (mark.png 128px, icon-32.png) and a
full-bleed square for iOS (apple-touch-icon.png 180px; iOS rounds it).

  python3 docs/og/build-icons.py "<path to tattletale-logo-2026-12-02.jpg>"
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

src = Path(sys.argv[1] if len(sys.argv) > 1 else
           Path.home() / "Projects/Side Gigs/Tattletale/Brand/tattletale-logo-2026-12-02.jpg")
assets = Path(__file__).resolve().parents[2] / "site/assets"

art = Image.open(src).convert("RGB")
crop = art.crop((690, 160, 1290, 760))  # the bird, clear of the wordmark below
bg = (32, 35, 39)                        # mean of the crop's edge strips

S = 840                                  # 600px crop + cushion
canvas = Image.new("RGB", (S, S), bg)
feather = Image.new("L", crop.size, 0)
ImageDraw.Draw(feather).rectangle((40, 40, 560, 560), fill=255)
canvas.paste(crop, ((S - 600) // 2, (S - 600) // 2), feather.filter(ImageFilter.GaussianBlur(30)))
tile = ImageEnhance.Contrast(ImageEnhance.Color(canvas.resize((512, 512), Image.LANCZOS)).enhance(1.2)).enhance(1.1)

def rounded(size):
    img = tile.resize((size, size), Image.LANCZOS).convert("RGBA")
    m = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=size * 4 * 112 // 512, fill=255)
    img.putalpha(m.resize((size, size), Image.LANCZOS))
    return img

rounded(128).save(assets / "mark.png", optimize=True)
rounded(32).save(assets / "icon-32.png", optimize=True)
tile.resize((180, 180), Image.LANCZOS).save(assets / "apple-touch-icon.png", optimize=True)
print("wrote mark.png, icon-32.png, apple-touch-icon.png")
