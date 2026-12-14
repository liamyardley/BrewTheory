"""Frame raw phone screenshots for Google Play: 1080 x 1920, a short caption on top.

    python scripts/make_play_screenshots.py <folder of raw 900 x 1890 PNGs>

Writes branding/play-screenshots/. Use sample data only, never a real log.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

RAW = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'branding' / 'play-screenshots'
OUT.mkdir(parents=True, exist_ok=True)

SHOTS = [
    ('home', 'Log every brew', 'and make the good ones again'),
    ('dialin', 'Dial in, step by step', 'one change at a time, with the reason'),
    ('ideas', 'Ideas for any bean', 'from sensible to surprising'),
    ('taste', 'Taste it properly', 'and see your cup’s shape'),
    ('cafes', 'Rate coffee out, too', 'and find your favourite cafés'),
    ('drinks', 'A drinks menu to explore', 'from flat white to egg coffee'),
    ('map', 'Your coffee on a map', 'every origin you’ve tried'),
    ('badges', 'Collect the badges', 'some are terrible puns'),
]
W, H = 1080, 1920
CREAM, BROWN, MUTED, DARK = '#f6f1ea', '#2a1f19', '#7a6a5e', '#3b2a20'
bold = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 74)
light = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 42)


def rounded(img, r):
    mask = Image.new('L', (img.width * 2, img.height * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.width * 2 - 1, img.height * 2 - 1), r * 2, fill=255)
    return mask.resize(img.size, Image.LANCZOS)


for n, (name, title, sub) in enumerate(SHOTS, 1):
    page = Image.new('RGB', (W, H), CREAM)
    d = ImageDraw.Draw(page)
    d.text((W / 2, 112), title, font=bold, fill=BROWN, anchor='mm')
    d.text((W / 2, 190), sub, font=light, fill=MUTED, anchor='mm')
    shot = Image.open(RAW / f'{name}.png').convert('RGB')
    h = 1570
    shot = shot.resize((round(shot.width * h / shot.height), h), Image.LANCZOS)
    pad = 18
    frame = Image.new('RGB', (shot.width + pad * 2, shot.height + pad * 2), DARK)
    frame.paste(shot, (pad, pad), rounded(shot, 52))
    page.paste(frame, ((W - frame.width) // 2, 272), rounded(frame, 70))
    page.save(OUT / f'{n}-{name}.png', optimize=True)
print(len(SHOTS), 'screenshots in', OUT)
