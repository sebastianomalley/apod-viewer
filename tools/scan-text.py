"""Checks APOD photos for two things that make poor game backgrounds:
- words on them (Tesseract text recognition), saved in data/ocr.json
- flat black gaps along the edges, like ragged telescope mosaics, saved in
  data/edges.json as the share of the border that is pure black (0 to 1)

Resumable: days already in data/ocr.json are skipped, and it stops after
--minutes so a CI job can commit progress and pick up next time.

Needs the `tesseract` command (apt-get install tesseract-ocr).
Run from the repo root: python3 tools/scan-text.py --minutes 300
"""
import argparse, json, os, re, subprocess, tempfile, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

DATA = Path('data')
OCR = DATA / 'ocr.json'
EDGES = DATA / 'edges.json'
UA = {'User-Agent': 'apod-viewer-scan/1.0 (+https://github.com/sebastianomalley/apod-viewer)'}
WORD = re.compile(r'^[A-Za-z]{4,}$')


def sources(url):
    bare = re.sub(r'^https?://', '', url)
    q = '&w=1200&we&output=jpg&q=90'
    if 'assets.science.nasa.gov/dynamicimage/' in url:
        # NASA's current site: straight from NASA, resized by NASA.
        base = url.split('?')[0]
        return [('nasa', base + '?w=1200&fit=clip'),
                ('cdn', 'https://images.weserv.nl/?url=' + urllib.parse.quote('ssl:' + bare.split('?')[0], safe='') + q)]
    archived = 'web.archive.org/web/2025id_/https://' + bare
    return [
        ('cdn-archive', 'https://images.weserv.nl/?url=' + urllib.parse.quote('ssl:' + archived, safe='') + q),
        ('archive', 'https://' + archived),
        ('direct', url),
    ]


used = {}


def fetch(url):
    for name, src in sources(url):
        try:
            with urllib.request.urlopen(urllib.request.Request(src, headers=UA), timeout=60) as r:
                ctype = r.headers.get('Content-Type', '')
                data = r.read()
                # Only real images count; NASA's old server now answers with a web page.
                if ctype.startswith('image/') and len(data) > 2000:
                    used[name] = used.get(name, 0) + 1
                    return data
        except Exception:
            pass
    return None


def read_words(img_bytes):
    with tempfile.NamedTemporaryFile(suffix='.img', delete=False) as f:
        f.write(img_bytes)
        path = f.name
    try:
        out = subprocess.run(['tesseract', path, 'stdout', '--psm', '11', 'tsv'],
                             capture_output=True, text=True, timeout=90,
                             env={**os.environ, 'OMP_THREAD_LIMIT': '1'}).stdout
    except subprocess.TimeoutExpired:
        return None
    finally:
        os.unlink(path)
    words = []
    for line in out.splitlines()[1:]:
        cols = line.split('\t')
        if len(cols) == 12 and cols[11].strip():
            try:
                conf = float(cols[10])
            except ValueError:
                continue
            w = cols[11].strip()
            if conf >= 80 and WORD.match(w):
                words.append(w)
    return words


def edge_gap(img_bytes):
    """Share of the outer border that is flat, pure black (mosaic gaps, frames)."""
    from PIL import Image
    import io
    im = Image.open(io.BytesIO(img_bytes)).convert('L')
    w, h = im.size
    if w > 400:
        im = im.resize((400, max(1, round(h * 400 / w))), Image.NEAREST)
        w, h = im.size
    px = im.load()
    bw, bh = max(2, w // 16), max(2, h // 16)
    total = black = 0
    for y in range(h):
        for x in range(w):
            if x < bw or x >= w - bw or y < bh or y >= h - bh:
                total += 1
                if px[x, y] <= 4:
                    black += 1
    return round(black / total, 3) if total else 0.0


def scan(day, url, need_words=True, need_edges=True):
    data = fetch(url)
    if data is None:
        return day, None, None
    words = edges = None
    try:
        if need_words:
            words = read_words(data)
        if need_edges:
            edges = edge_gap(data)
    except Exception as e:
        print(f'  {day}: {type(e).__name__}')
    return day, words, edges


def save(done, edges):
    OCR.write_text(json.dumps(dict(sorted(done.items())), separators=(',', ':')))
    EDGES.write_text(json.dumps(dict(sorted(edges.items())), separators=(',', ':')))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--minutes', type=float, default=300)
    ap.add_argument('--workers', type=int, default=os.cpu_count() or 2)
    args = ap.parse_args()
    stop = time.time() + args.minutes * 60

    done = json.loads(OCR.read_text()) if OCR.exists() else {}
    edges = json.loads(EDGES.read_text()) if EDGES.exists() else {}
    todo = []
    for f in sorted(DATA.glob('apod-*.json')):
        for day, e in json.loads(f.read_text()).items():
            if e.get('m') == 'image' and str(e.get('u', '')).startswith('http') and (day not in done or day not in edges):
                todo.append((day, e['u'], day not in done, day not in edges))
    todo.sort(reverse=True)  # newest first
    print(f'{len(done)} already scanned, {len(todo)} to go')

    n = 0
    with ThreadPoolExecutor(args.workers) as pool:
        pending = set()
        it = iter(todo)
        def refill():
            while len(pending) < args.workers * 2 and time.time() < stop:
                nxt = next(it, None)
                if nxt is None:
                    return
                pending.add(pool.submit(scan, *nxt))
        refill()
        while pending:
            fut = next(as_completed(pending))
            pending.discard(fut)
            day, words, gap = fut.result()
            if words is not None:
                done[day] = words
                if words:
                    print(f'  {day}: {" ".join(words[:12])}')
            if gap is not None:
                edges[day] = gap
                if gap >= 0.08:
                    print(f'  {day}: black edges {gap:.0%}')
            if words is not None or gap is not None:
                n += 1
            if n and n % 200 == 0:
                print(f'  sources used so far: {used}')
                save(done, edges)
                print(f'  saved, {n} scanned this run')
            refill()
    save(done, edges)
    print(f'scanned {n} this run, {len(done)} total, {len(todo) - n} left; sources used: {used}')


if __name__ == '__main__':
    main()
