"""Runs text recognition (Tesseract) on APOD photos to find ones with words on
them, and records what it read in data/ocr.json so results can be reviewed.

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
UA = {'User-Agent': 'apod-viewer-scan/1.0 (+https://github.com/sebastianomalley/apod-viewer)'}
WORD = re.compile(r'^[A-Za-z]{4,}$')


def sources(url):
    bare = re.sub(r'^https?://', '', url)
    archived = 'web.archive.org/web/2025id_/https://' + bare
    q = '&w=1200&we&output=jpg&q=90'
    return [
        ('cdn', 'https://images.weserv.nl/?url=' + urllib.parse.quote('ssl:' + bare, safe='') + q),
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


def scan(day, url):
    data = fetch(url)
    if data is None:
        return day, None
    try:
        return day, read_words(data)
    except Exception as e:
        print(f'  {day}: {type(e).__name__}')
        return day, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--minutes', type=float, default=300)
    ap.add_argument('--workers', type=int, default=os.cpu_count() or 2)
    args = ap.parse_args()
    stop = time.time() + args.minutes * 60

    done = json.loads(OCR.read_text()) if OCR.exists() else {}
    todo = []
    for f in sorted(DATA.glob('apod-*.json')):
        for day, e in json.loads(f.read_text()).items():
            if e.get('m') == 'image' and str(e.get('u', '')).startswith('http') and day not in done:
                todo.append((day, e['u']))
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
            day, words = fut.result()
            if words is not None:
                done[day] = words
                n += 1
                if words:
                    print(f'  {day}: {" ".join(words[:12])}')
            if n and n % 200 == 0:
                print(f'  sources used so far: {used}')
                OCR.write_text(json.dumps(dict(sorted(done.items())), separators=(',', ':')))
                print(f'  saved, {n} scanned this run')
            refill()
    OCR.write_text(json.dumps(dict(sorted(done.items())), separators=(',', ':')))
    print(f'scanned {n} this run, {len(done)} total, {len(todo) - n} left; sources used: {used}')


if __name__ == '__main__':
    main()
