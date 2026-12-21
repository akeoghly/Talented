"""
Store screenshots (B14), step 2: puts each raw capture from
scripts/store-screenshots.cjs on a Royal Violet background with a headline.

    python3 -I scripts/store-frames.py

Writes apps/mobile/store/*.png at 1290 x 2796 (App Store 6.9", also accepted by
Google Play). Needs Pillow.
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, 'node_modules/@expo-google-fonts')
HEAD = os.path.join(FONTS, 'bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf')
BODY = os.path.join(FONTS, 'instrument-sans/500Medium/InstrumentSans_500Medium.ttf')
STORE = os.path.join(ROOT, 'apps/mobile/store')
VIOLET = (0x62, 0x36, 0xE8)
DEEP = (0x3F, 0x1D, 0xA0)
WHITE = (255, 255, 255)
LILAC = (0xE9, 0xE2, 0xFF)

W, H = 1290, 2796

FRAMES = [
    ('1-castings', 'Paid castings,\nfee up front', 'Rate, shoot dates and usage on every casting.'),
    ('2-casting', 'Know the job\nbefore you apply', 'Roles, ages, fittings and who will see you.'),
    ('3-thread', 'Callbacks in\none tap', 'Confirm a time, and your agency is copied in.'),
    ('4-roster', 'Your whole roster\nat a glance', 'Availability for the week, ready to submit.'),
    ('5-applicants', 'Shortlist\nin seconds', 'Every applicant, with their agency credited.'),
    ('6-profile', 'Talent never pay.\nEver.', 'Every business is checked against ACRA.'),
]


def rounded(img, radius):
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.width - 1, img.height - 1), radius, fill=255)
    out = Image.new('RGBA', img.size)
    out.paste(img, (0, 0), mask)
    return out


def frame(name, title, sub):
    shot = Image.open(os.path.join(STORE, 'raw', name + '.png')).convert('RGB')
    canvas = Image.new('RGB', (W, H), VIOLET)
    d = ImageDraw.Draw(canvas)
    # A soft coral spotlight behind the phone, like the mark's dot.
    glow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(glow).ellipse((W * 0.55, H * 0.18, W * 1.35, H * 0.62), fill=70)
    canvas.paste(Image.new('RGB', (W, H), DEEP), (0, 0), glow.resize((W // 8, H // 8)).resize((W, H), Image.BILINEAR))
    head = ImageFont.truetype(HEAD, 112)
    body = ImageFont.truetype(BODY, 50)
    y = 170
    d.multiline_text((96, y), title, font=head, fill=WHITE, spacing=10)
    y += d.multiline_textbbox((96, y), title, font=head, spacing=10)[3] - y + 40
    d.text((96, y), sub, font=body, fill=LILAC)
    # The phone screen, scaled to leave the headline room, with a dark bezel.
    sw = 1010
    sh = round(shot.height * sw / shot.width)
    screen = rounded(shot.resize((sw, sh), Image.LANCZOS), 70)
    bezel = 22
    top = y + 200
    bx = (W - sw) // 2 - bezel
    d.rounded_rectangle((bx, top - bezel, bx + sw + bezel * 2, top + sh + bezel), 92, fill=(0x17, 0x13, 0x2A))
    canvas.paste(screen, (bx + bezel, top), screen)
    canvas.save(os.path.join(STORE, name + '.png'), optimize=True)


for f in FRAMES:
    frame(*f)
    print('wrote', f[0])
