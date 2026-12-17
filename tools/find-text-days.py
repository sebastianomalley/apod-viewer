"""Lists APOD photo days that likely have text, labels or charts drawn on them,
judged from the file name, title and description. Writes data/text-days.json.
Run from the repo root: python3 tools/find-text-days.py"""
import json, re

FILE = re.compile(r'(?<!un)annot|(?<!no)(?<!no_)(?<!no-)label|caption|chart(?!32)|diagram|infograph|_map[_.]|lookup|table|u2g|universe2go', re.I)
TITLE = re.compile(r'\b(chart|diagram|infographic|illustrated|illustration|comic|cartoon|graph|labeled|labelled|annotated|poster|timeline|calendar|lookup table|map of|sky highlights|highlights of the)\b', re.I)
DESC = re.compile(
    r"\b(are|were|is) (all |also |each |clearly )?label(l)?ed (in|on|below|above|with)\b"
    r"|\blabel(l)?ed in the (image|scene|picture|photo|frame|panorama)"
    r"|\b(featured|this|above|the above) (chart|diagram|infographic|cartoon|poster|lookup table|illustrated map|sky map|star chart)\b"
    r"|\blabels (identify|mark|indicate|show|point)", re.I)

days = []
import glob
for path in sorted(glob.glob('data/apod-*.json')):
    data = json.load(open(path))
    for date, e in data.items():
        if e['m'] != 'image':
            continue
        name = e['u'].rsplit('/', 1)[-1]
        if FILE.search(name) or TITLE.search(e['t']) or DESC.search(e['e']):
            days.append(date)
# Add photos where text recognition read real words (tools/scan-text.py).
# Any confident word of 4+ letters (a label, logo or signature) counts as text.
try:
    ocr = json.load(open('data/ocr.json'))
except FileNotFoundError:
    ocr = {}
days = set(days)
# Checked by eye and hidden: text, charts, diagrams, logos, credit lines, or
# people the automatic checks missed. Add to data/hidden-days.json as
# {"YYYY-MM-DD": "reason"}.
try:
    days |= set(json.load(open('data/hidden-days.json')))
except FileNotFoundError:
    pass
for date, words in ocr.items():
    if len(words) >= 1:
        days.add(date)
days = sorted(days)
json.dump(days, open('data/text-days.json', 'w'), separators=(',', ':'))
print(len(days), 'days flagged')

# Mark each photo in the archive: x = 1 has writing on it (a label, chart, or
# a photographer's name or (c) stamped on the image) and is never shown;
# x = 0 checked and clean. Photos not yet read by tools/scan-text.py get no
# mark, so they stay hidden until they're checked.
flag = set(days)
for path in sorted(glob.glob('data/apod-*.json')):
    data = json.load(open(path))
    changed = False
    for date, e in data.items():
        if not isinstance(e, dict) or e.get('m') != 'image':
            continue
        x = 1 if date in flag else (0 if date in ocr else None)
        if x is None:
            if 'x' in e:
                del e['x']; changed = True
        elif e.get('x') != x:
            e['x'] = x; changed = True
    if changed:
        open(path, 'w').write(json.dumps(dict(sorted(data.items())), ensure_ascii=False, separators=(',', ':')))

# Photos with big flat black gaps along the edges (ragged mosaics, frames).
# Turned off: a look at samples showed this mostly caught good photos (the
# Moon or a planet on black space, silhouettes) and very few real mosaics.
# Scores stay in data/edges.json in case a better rule comes along.
GAP = 2.0  # Higher than any score, so nothing is skipped.
try:
    edges = json.load(open('data/edges.json'))
except FileNotFoundError:
    edges = {}
gaps = sorted(d for d, share in edges.items() if share >= GAP)
json.dump(gaps, open('data/gap-days.json', 'w'), separators=(',', ':'))
print(len(gaps), 'days with black edge gaps')
