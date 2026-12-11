"""Points every archive entry at NASA's current APOD site (science.nasa.gov)
instead of the old apod.nasa.gov image links, which stopped working in 2026.

NASA moved the whole APOD archive into WordPress "image-article" posts. This
lists those posts through the site's REST API, matches each to its date from
the post address (apod-2015-march-3-...), looks up the post's image, and
saves the new image address in data/apod-YYYY.json. Days it can't match keep
their old entry and are listed at the end.

Run from the repo root: python3 tools/remap-archive.py [--limit N]
"""
import argparse, html, json, re, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

DATA = Path('data')
API = 'https://science.nasa.gov/wp-json/wp/v2/'
UA = {'User-Agent': 'apod-viewer-archive/1.0 (+https://github.com/sebastianomalley/apod-viewer)'}
MONTHS = {m: i for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july',
                                       'august', 'september', 'october', 'november', 'december'], 1)}


def get(url, tries=4, as_json=False):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                body = r.read().decode('utf-8', 'replace')
                total = r.headers.get('X-WP-TotalPages')
                return (json.loads(body), total) if as_json else body
        except urllib.error.HTTPError as e:
            if e.code in (400, 404):
                return (None, None) if as_json else None
            print(f'  HTTP {e.code} {url[:120]}')
        except Exception as e:
            print(f'  {type(e).__name__} {url[:120]}')
        time.sleep(3 * (i + 1))
    return (None, None) if as_json else None


def date_from_slug(s):
    m = re.search(r'apod-(\d{4})-([a-z]+)-(\d{1,2})', s or '')
    if m and m.group(2) in MONTHS:
        try:
            return date(int(m.group(1)), MONTHS[m.group(2)], int(m.group(3))).isoformat()
        except ValueError:
            return None
    return None


def list_posts():
    """{date: {'link':..., 'media': id}} for every APOD image article."""
    posts = {}
    page, pages = 1, None
    while True:
        rows, total = get(f'{API}image-article?search=apod&per_page=100&page={page}'
                          '&_fields=id,link,slug,featured_media', as_json=True)
        if pages is None and total:
            pages = int(total)
            print(f'{pages} pages of posts')
        if not rows:
            break
        for r in rows:
            d = date_from_slug(r.get('slug')) or date_from_slug(r.get('link'))
            if d and d not in posts:
                posts[d] = {'link': r.get('link'), 'media': r.get('featured_media') or 0}
        if page % 10 == 0:
            print(f'  page {page}: {len(posts)} dated posts')
        page += 1
        if pages and page > pages:
            break
    return posts


def media_urls(ids):
    """{media id: image url} using the media endpoint, 100 at a time."""
    out = {}
    ids = [i for i in ids if i]
    for k in range(0, len(ids), 100):
        chunk = ids[k:k + 100]
        rows, _ = get(f'{API}media?include={",".join(map(str, chunk))}&per_page=100&_fields=id,source_url,mime_type',
                      as_json=True)
        for r in rows or []:
            if str(r.get('mime_type', '')).startswith('image/') and r.get('source_url'):
                out[r['id']] = r['source_url']
    return out


def image_from_page(link):
    page = get(link)
    if not page:
        return None
    m = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', page)
    url = html.unescape(m.group(1)).split('?')[0] if m else None
    return url if url and '/apod/' in url and not re.search(r'nasa-logo|placeholder', url, re.I) else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--limit', type=int, default=0, help='only remap this many days (testing)')
    args = ap.parse_args()

    files = {f: json.loads(f.read_text()) for f in sorted(DATA.glob('apod-*.json'))}
    need = sorted(d for data in files.values() for d, e in data.items()
                  if e.get('m') == 'image' and 'apod.nasa.gov' in str(e.get('u', '')))
    if args.limit:
        need = need[-args.limit:]
    print(f'{len(need)} days still use old apod.nasa.gov links')
    if not need:
        return

    posts = list_posts()
    print(f'{len(posts)} dated APOD posts found on science.nasa.gov')
    found = {d: posts[d] for d in need if d in posts}
    media = media_urls([p['media'] for p in found.values()])
    new = {}
    for d, p in found.items():
        url = media.get(p['media'])
        if url and '/apod/' in url:
            new[d] = url
    rest = [d for d in found if d not in new]
    print(f'{len(new)} images from the media list, {len(rest)} to read from their pages')
    with ThreadPoolExecutor(6) as pool:
        for d, url in zip(rest, pool.map(lambda d: image_from_page(found[d]['link']), rest)):
            if url:
                new[d] = url

    changed = 0
    for f, data in files.items():
        for d, e in data.items():
            if d in new:
                # NASA resizes images on its "dynamicimage" path; keep the
                # full-size original in 'h'.
                e['u'] = new[d].replace('/content/dam/', '/dynamicimage/assets/') + '?w=1280'
                e['h'] = new[d]
                changed += 1
        f.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    missing = [d for d in need if d not in new]
    print(f'remapped {changed} days; {len(missing)} not found on the new site')
    if missing:
        print('  first missing:', missing[:20])


if __name__ == '__main__':
    main()
