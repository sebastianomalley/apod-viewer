"""Contact sheets for checking the people scan by eye (not part of the site):
data/people.json scores -> people-sheets/flagged-N.jpg (hidden photos) and
people-sheets/borderline-N.jpg (scores just under the cutoff, still shown).
Run from the repo root after tools/scan-people.py."""
import glob, json, sys
from pathlib import Path
from io import BytesIO
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
sys.path.insert(0, 'tools')
import importlib.util
spec = importlib.util.spec_from_file_location('sp', 'tools/scan-people.py'); sp = importlib.util.module_from_spec(spec); spec.loader.exec_module(sp)

scores = json.loads(Path('data/people.json').read_text())
entries = {}
for p in glob.glob('data/apod-*.json'):
    for d, e in json.loads(Path(p).read_text()).items():
        if isinstance(e, dict): entries[d] = e
flagged = sorted(d for d, e in entries.items() if e.get('p') == 1)
border = sorted(d for d, s in scores.items() if 0.2 <= s < sp.THRESHOLD and entries.get(d, {}).get('p') == 0)
out = Path('people-sheets'); out.mkdir(exist_ok=True)

def tile(d):
    img = sp.fetch(entries[d]['u'])
    try:
        im = Image.open(BytesIO(img)).convert('RGB'); im.thumbnail((300, 220))
    except Exception:
        im = Image.new('RGB', (300, 220), (60, 0, 0))
    c = Image.new('RGB', (300, 250), (20, 20, 20)); c.paste(im, ((300 - im.width) // 2, 0))
    ImageDraw.Draw(c).text((4, 228), f"{d} {scores.get(d, '?')}", fill=(255, 255, 0))
    return c

groups = (('flagged', flagged), ('borderline', border))
if len(sys.argv) > 1:   # Specific days to look at: python3 tools/people-sheet.py 2024-09-13 2018-05-29
    groups = (('check', [d for d in sys.argv[1:] if d in entries]),)
for name, days in groups:
    with ThreadPoolExecutor(8) as pool:
        tiles = list(pool.map(tile, days))
    for n in range(0, len(tiles), 48):
        chunk = tiles[n:n + 48]
        sheet = Image.new('RGB', (300 * 8, 250 * ((len(chunk) + 7) // 8)), (0, 0, 0))
        for i, t in enumerate(chunk):
            sheet.paste(t, ((i % 8) * 300, (i // 8) * 250))
        sheet.save(out / f'{name}-{n // 48 + 1}.jpg', quality=80)
    print(name, len(days))
