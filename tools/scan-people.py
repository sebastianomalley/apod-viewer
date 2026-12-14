"""Checks the free-to-use APOD photos for people, so STARHALT never puts a
person in a game background (an astronaut, a photographer in the foreground,
a crowd watching an eclipse). Two checks:
- an object detector (MediaPipe EfficientDet-Lite2, Apache 2.0) looking for
  the "person" class on a 640-pixel copy of each photo
- a few clear wording cues in the title or description (spacewalks,
  astronauts floating or pictured, crowds and onlookers)

Each photo's best person score is saved in data/people.json (resumable:
days already there are skipped; -1 means the photo couldn't be loaded), and
every free photo gets 'p' in its archive entry: 1 = has a person (hidden),
0 = checked and clear. Photos without 'p' stay hidden until they're checked.

Needs: pip install mediapipe (the model file is downloaded on first run).
Run from the repo root: python3 tools/scan-people.py --minutes 120
"""
import argparse, glob, json, os, re, tempfile, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

DATA = Path('data')
SCORES = DATA / 'people.json'
MODEL = Path('tools/.models/efficientdet_lite2.tflite')
MODEL_URL = ('https://storage.googleapis.com/mediapipe-models/object_detector/'
             'efficientdet_lite2/float32/latest/efficientdet_lite2.tflite')
UA = {'User-Agent': 'apod-viewer-scan/1.0 (+https://github.com/sebastianomalley/apod-viewer)'}
# A photo is hidden when the detector is at least this sure it sees a person.
THRESHOLD = 0.2   # Set from a look at the review sheets: real people turned up down to about 0.2.
CUES = re.compile(
    r"\b(spacewalk\w*|untethered|EVA"
    r"|(?:astronauts?|cosmonauts?|taikonauts?|crew members?) (?:float\w*|pictured|seen|visible|appears?|stands?|standing|poses?|posing|works?|working)"
    r"|(?:people|person|figures?|someone|onlookers|spectators|skywatchers|stargazers|photographers?) "
    r"(?:in the foreground|stands?|standing|sits?|sitting|poses?|posing|watch\w*|looks? on|gazes?|gather\w*)"
    r"|crowds?)\b", re.I)


# Title cues: astronauts and spacewalks the detector can miss (a helmet
# close-up, a tiny figure against Earth), and astronaut selfies.
TITLE_CUES = re.compile(r"\b(astronauts?|cosmonauts?|taikonauts?|spacewalk\w*|lunar selfie)\b", re.I)
# Checked by eye: 1 = hide (has a person or a person-like figure), 0 = clear.
FORCE = {
    '2009-08-30': 0,   # "Candidate Astronauts" are bacteria.
    '2018-02-10': 1,   # Starman: a mannequin in a spacesuit, in a branded car.
    '2018-02-13': 1,   # The same car and mannequin orbiting Earth.
    '2024-09-13': 0,   # Level 4's photo: aurora and station parts, no people (a false alarm at 0.32).
}


def thumb(url):
    """A 640-pixel copy: straight from NASA when NASA can resize it, else through the image proxy."""
    bare = re.sub(r'^https?://', '', url.split('?')[0])
    if 'assets.science.nasa.gov/dynamicimage/' in url:
        yield url.split('?')[0] + '?w=640&fit=clip'
    yield 'https://images.weserv.nl/?url=' + urllib.parse.quote('ssl:' + bare, safe='') + '&w=640&output=jpg&q=85'
    yield 'https://images.weserv.nl/?url=' + urllib.parse.quote('ssl:web.archive.org/web/2025id_/https://' + bare, safe='') + '&w=640&output=jpg&q=85'


def fetch(url):
    for src in thumb(url):
        try:
            with urllib.request.urlopen(urllib.request.Request(src, headers=UA), timeout=60) as r:
                data = r.read()
                if r.headers.get('Content-Type', '').startswith('image/') and len(data) > 2000:
                    return data
        except Exception:
            pass
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--minutes', type=float, default=120)
    ap.add_argument('--workers', type=int, default=8)
    args = ap.parse_args()
    stop = time.time() + args.minutes * 60

    scores = json.loads(SCORES.read_text()) if SCORES.exists() else {}
    years = {}
    todo = []
    for path in sorted(glob.glob('data/apod-*.json')):
        data = json.loads(Path(path).read_text())
        years[path] = data
        for date, e in data.items():
            if isinstance(e, dict) and e.get('m') == 'image' and e.get('c') == 'NA' and date not in scores:
                todo.append((date, e['u']))
    print(len(todo), 'photos to check')
    if todo:
        import mediapipe as mp
        from mediapipe.tasks import python as mpt
        from mediapipe.tasks.python import vision
        if not MODEL.exists():
            MODEL.parent.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(MODEL_URL, MODEL)
        detector = vision.ObjectDetector.create_from_options(vision.ObjectDetectorOptions(
            base_options=mpt.BaseOptions(model_asset_path=str(MODEL)),
            score_threshold=0.15, category_allowlist=['person'], max_results=5))

    done = 0
    with ThreadPoolExecutor(args.workers) as pool:
        for i in range(0, len(todo), args.workers * 4):
            if time.time() > stop:
                break
            batch = todo[i:i + args.workers * 4]
            for (date, _), img in zip(batch, pool.map(lambda t: fetch(t[1]), batch)):
                if img is None:
                    scores[date] = -1
                    continue
                with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as f:
                    f.write(img)
                try:
                    result = detector.detect(mp.Image.create_from_file(f.name))
                    best = max((d.categories[0].score for d in result.detections), default=0.0)
                    scores[date] = round(float(best), 3)
                except Exception:
                    scores[date] = -1
                finally:
                    os.unlink(f.name)
                done += 1
            SCORES.write_text(json.dumps(dict(sorted(scores.items())), separators=(',', ':')))
    print(done, 'checked this run')

    # Mark every free photo: 1 = person (or a clear wording cue), 0 = clear.
    # Photos that couldn't be loaded (-1) or aren't scored yet get no mark,
    # so they stay hidden until a later run checks them.
    flagged = 0
    for path, data in years.items():
        changed = False
        for date, e in data.items():
            if not (isinstance(e, dict) and e.get('m') == 'image' and e.get('c') == 'NA'):
                continue
            s = scores.get(date)
            cue = bool(CUES.search(e.get('t', '') + ' . ' + e.get('e', ''))) or bool(TITLE_CUES.search(e.get('t', '')))
            if s is None or s < 0:
                p = 1 if cue else None
            else:
                p = 1 if (s >= THRESHOLD or cue) else 0
            p = FORCE.get(date, p)
            if p is None:
                if 'p' in e:
                    del e['p']; changed = True
            elif e.get('p') != p:
                e['p'] = p; changed = True
            flagged += p == 1
        if changed:
            Path(path).write_text(json.dumps(dict(sorted(data.items())), ensure_ascii=False, separators=(',', ':')))
    print(flagged, 'free photos have people')


if __name__ == '__main__':
    main()
