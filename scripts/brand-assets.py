"""
Draws talented's app icon, splash and favicons from the brand tokens
(packages/core/src/tokens.ts): Royal Violet, white, a coral spotlight, and the
heading font, Bricolage Grotesque. Run from the repository root after `pnpm install`:

    python3 -I scripts/brand-assets.py

Needs Pillow. Writes into apps/mobile/assets and apps/web/app.
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.path.join(ROOT, 'node_modules/@expo-google-fonts/bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf')
VIOLET = (0x62, 0x36, 0xE8)
INK = (0x17, 0x13, 0x2A)
PAPER = (0xF5, 0xF3, 0xEF)
CORAL = (0xFF, 0x6B, 0x57)
WHITE = (255, 255, 255)
SS = 4  # draw at 4x and scale down, for smooth edges


def mark(size, fg=WHITE, dot=CORAL, bg=None, scale=1.0):
    """The mark: a lowercase t with a coral spotlight above its right arm."""
    big = size * SS
    img = Image.new('RGBA', (big, big), bg + (255,) if bg else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, int(big * 0.74 * scale))
    box = d.textbbox((0, 0), 't', font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    x = (big - w) / 2 - box[0] - big * 0.03 * scale
    y = (big - h) / 2 - box[1] + big * 0.04 * scale
    d.text((x, y), 't', font=font, fill=fg)
    if dot:
        r = big * 0.075 * scale
        cx = x + box[0] + w + r * 0.85
        cy = y + box[1] + r * 0.55
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=dot)
    return img.resize((size, size), Image.LANCZOS)


def wordmark(width, color=VIOLET):
    big_w = width * SS
    font = ImageFont.truetype(FONT, int(big_w * 0.2))
    probe = ImageDraw.Draw(Image.new('RGBA', (1, 1)))
    box = probe.textbbox((0, 0), 'talented', font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    pad = int(h * 0.25)
    img = Image.new('RGBA', (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(img).text((pad - box[0], pad - box[1]), 'talented', font=font, fill=color)
    side = max(img.size)
    square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    square.paste(img, ((side - img.size[0]) // 2, (side - img.size[1]) // 2))
    return square.resize((width, width), Image.LANCZOS)


def save(img, rel, mode='RGBA'):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    (img.convert(mode) if mode != img.mode else img).save(path, optimize=True)
    print('wrote', rel, img.size)


mobile = 'apps/mobile/assets'
# iOS refuses icons with transparency: solid violet, RGB.
save(mark(1024, bg=VIOLET), f'{mobile}/icon.png', 'RGB')
# Android adaptive icon: the system crops to a shape, so the mark sits in the middle 66%.
save(Image.new('RGB', (512, 512), VIOLET), f'{mobile}/android-icon-background.png', 'RGB')
save(mark(512, scale=0.62), f'{mobile}/android-icon-foreground.png')
save(mark(432, fg=WHITE, dot=WHITE, scale=0.62), f'{mobile}/android-icon-monochrome.png')
save(wordmark(1024), f'{mobile}/splash-icon.png')
save(mark(48, bg=VIOLET), f'{mobile}/favicon.png', 'RGB')
# Website (Next.js file conventions): browser tab and home-screen icons.
save(mark(512, bg=VIOLET), 'apps/web/app/icon.png', 'RGB')
save(mark(180, bg=VIOLET), 'apps/web/app/apple-icon.png', 'RGB')
