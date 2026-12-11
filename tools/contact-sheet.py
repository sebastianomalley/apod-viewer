"""Makes contact sheets of sample photos for checking the skip lists by eye.
Writes review/<name>.jpg: a grid of thumbnails labeled with date and score.
Run from the repo root: python3 tools/contact-sheet.py
"""
import io, json, random, urllib.request
from pathlib import Path
from PIL import Image, ImageDraw

UA = {'User-Agent': 'apod-viewer-review/1.0'}
arch = {}
for f in Path('data').glob('apod-*.json'):
    arch.update(json.loads(f.read_text()))
edges = json.loads(Path('data/edges.json').read_text())
ocr = json.loads(Path('data/ocr.json').read_text())

def thumb(day):
    u = arch[day]['u'].split('?')[0]
    if '/content/dam/' in u:
        u = u.replace('/content/dam/', '/dynamicimage/assets/')
    for src in (u + '?w=320', arch[day]['u']):
        try:
            with urllib.request.urlopen(urllib.request.Request(src, headers=UA), timeout=40) as r:
                im = Image.open(io.BytesIO(r.read())).convert('RGB')
                im.thumbnail((320, 220))
                return im
        except Exception:
            pass
    return None

def sheet(name, days, label):
    W, H, cols = 330, 250, 6
    rows = (len(days) + cols - 1) // cols
    out = Image.new('RGB', (W * cols, H * rows), (40, 40, 40))
    d = ImageDraw.Draw(out)
    for i, day in enumerate(days):
        im = thumb(day)
        x, y = (i % cols) * W, (i // cols) * H
        if im:
            out.paste(im, (x + 5, y + 5))
        d.text((x + 6, y + 228), f'{day} {label(day)}', fill=(255, 255, 0))
    Path('review').mkdir(exist_ok=True)
    out.save(f'review/{name}.jpg', quality=80)
    print('wrote', name, len(days))

random.seed(11)
imgs = [d for d, e in arch.items() if e.get('m') == 'image']
band = lambda lo, hi: [d for d in imgs if lo <= edges.get(d, -1) < hi]
sheet('gaps-low', random.sample(band(0.06, 0.2), 36), lambda d: f'{edges[d]:.2f}')
sheet('gaps-mid', random.sample(band(0.2, 0.6), 36), lambda d: f'{edges[d]:.2f}')
sheet('gaps-high', random.sample(band(0.6, 1.01), 24), lambda d: f'{edges[d]:.2f}')
sheet('text-one-word', random.sample([d for d in ocr if len(ocr[d]) == 1], 24), lambda d: ocr[d][0][:12])
