"""Adds new Astronomy Picture of the Day entries to data/apod-YYYY.json.

Since 2026 APOD lives on science.nasa.gov as WordPress "image-article" posts
(e.g. /image-article/apod-2026-december-3-the-dragons-egg/). This reads the
APOD RSS feed (and its older pages) to find every post newer than the archive,
opens each post, and saves title, explanation, image and credit in the same
compact format as the older years: {"t","e","u","h","m","c"}.

Run from the repo root: python3 tools/update-archive.py
Standard library only, so it runs anywhere with Python 3.
"""
import html, json, re, sys, time, urllib.request, urllib.error
from datetime import date, datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path

DATA = Path('data')
FEEDS = ['https://science.nasa.gov/feed/apod-basic/', 'https://science.nasa.gov/feed/apod/']
UA = {'User-Agent': 'apod-viewer-archive/1.0 (+https://github.com/sebastianomalley/apod-viewer)'}
MONTHS = {m: i for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july',
                                       'august', 'september', 'october', 'november', 'december'], 1)}


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return r.read().decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            print(f'  HTTP {e.code} on {url}, retrying')
        except Exception as e:
            print(f'  {type(e).__name__} on {url}, retrying')
        time.sleep(3 * (i + 1))
    return None


def load_archive():
    arch = {}
    for f in sorted(DATA.glob('apod-*.json')):
        arch.update(json.loads(f.read_text()))
    return arch


def date_from_slug(url):
    m = re.search(r'apod-(\d{4})-([a-z]+)-(\d{1,2})', url)
    if m and m.group(2) in MONTHS:
        return date(int(m.group(1)), MONTHS[m.group(2)], int(m.group(3))).isoformat()
    return None


def add_link(found, link, since, d=None):
    link = html.unescape(link.strip())
    if 'apod-' not in link:
        return None
    d = date_from_slug(link) or d
    if d and d > since:
        found.setdefault(d, link)
    return d


def feed_links(since, found):
    """Newest ~30 days from the APOD RSS feed."""
    xml = get(FEEDS[0])
    for item in re.findall(r'<item>(.*?)</item>', xml or '', re.S):
        link = re.search(r'<link>\s*(.*?)\s*</link>', item, re.S)
        pub = re.search(r'<pubDate>(.*?)</pubDate>', item)
        d = parsedate_to_datetime(pub.group(1)).date().isoformat() if pub else None
        if link:
            add_link(found, link.group(1), since, d)
    print(f'feed: {len(found)} new')


def api_links(since, found):
    """Older days through the WordPress REST API (image-article posts)."""
    base = 'https://science.nasa.gov/wp-json/wp/v2/'
    for kind in ('image-article', 'image_article', 'posts'):
        got = 0
        for page in range(1, 60):
            js = get(f'{base}{kind}?search=apod&per_page=100&page={page}&after={since}T23:59:59&_fields=link,date,slug')
            try:
                rows = json.loads(js) if js else []
            except ValueError:
                rows = []
            if not isinstance(rows, list) or not rows:
                break
            for r in rows:
                if add_link(found, r.get('link', ''), since, (r.get('date') or '')[:10] or None):
                    got += 1
            if len(rows) < 100:
                break
        print(f'wp-json {kind}: {got} links, {len(found)} new total')
        if got:
            return


def sitemap_links(since, found):
    """Fallback: the site's XML sitemaps list every image article."""
    index = get('https://science.nasa.gov/sitemap_index.xml') or get('https://science.nasa.gov/sitemap.xml') or ''
    maps = [m for m in re.findall(r'<loc>\s*(.*?)\s*</loc>', index) if 'image' in m or 'apod' in m]
    print(f'sitemaps to check: {len(maps)}')
    for sm in maps:
        xml = get(html.unescape(sm)) or ''
        for loc in re.findall(r'<loc>\s*(.*?)\s*</loc>', xml):
            add_link(found, loc, since)
    print(f'sitemaps: {len(found)} new total')


def find_links(since):
    found = {}
    feed_links(since, found)
    have = set(found)
    # If the feed doesn't reach back to the archive's end, look further.
    start = date.fromisoformat(since)
    need = {(start + timedelta(days=i)).isoformat() for i in range(1, (date.today() - start).days + 1)}
    if need - have:
        api_links(since, found)
    if need - set(found):
        sitemap_links(since, found)
    missing = sorted(need - set(found))
    print(f'{len(found)} days found, {len(missing)} still missing' + (f' (first: {missing[:5]})' if missing else ''))
    return found


def meta(page, prop):
    m = re.search(r'<meta[^>]+(?:property|name)=["\']%s["\'][^>]+content=["\']([^"\']*)' % re.escape(prop), page) \
        or re.search(r'<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']%s["\']' % re.escape(prop), page)
    return html.unescape(m.group(1)).strip() if m else ''


def clean(text):
    text = re.sub(r'<[^>]+>', ' ', text)
    text = re.sub(r'\s+', ' ', html.unescape(text)).strip()
    # Links inside a sentence leave stray spaces before punctuation; tidy them.
    text = re.sub(r'([(\[])\s+', r'\1', text)
    text = re.sub(r'\s+([.,;:!?)\]])', r'\1', text)
    return re.sub(r"\s+(['\u2019]s\b)", r'\1', text)


def parse_article(url, d):
    page = get(url)
    if not page:
        return None
    title = meta(page, 'og:title') or clean((re.search(r'<title>(.*?)</title>', page, re.S) or [None, ''])[1])
    title = re.sub(r'^APOD:\s*\d{4}\s+\w+\s+\d{1,2}\s*[–—:-]+\s*', '', title)
    title = re.sub(r'\s*[-|–]\s*NASA Science\s*$', '', title).strip()

    body = page
    m = re.search(r'<(article|main)\b.*?</\1>', page, re.S)
    if m:
        body = m.group(0)
    # Explanation: the longest paragraph in the article body.
    paras = [clean(p) for p in re.findall(r'<p\b[^>]*>(.*?)</p>', body, re.S)]
    paras = [p for p in paras if len(p) > 120 and 'cookie' not in p.lower()]
    explanation = max(paras, key=len) if paras else meta(page, 'og:description')
    explanation = re.sub(r'^Explanation:\s*', '', explanation)

    credit = ''
    cm = re.search(r'(Image Credit[^<]{0,20}(?:&amp;|&|and)?[^<]{0,20}(?:Copyright)?\s*:?\s*)(.*?)</p>', body, re.S | re.I)
    if cm:
        credit = clean(cm.group(2))[:200]

    video = re.search(r'<iframe[^>]+src=["\']([^"\']*(?:youtube|vimeo)[^"\']*)', body, re.I)
    image = meta(page, 'og:image')
    if not image:
        im = re.search(r'<img[^>]+src=["\'](https://assets\.science\.nasa\.gov/[^"\']+)', body)
        image = im.group(1) if im else ''
    image = html.unescape(image).split('?')[0]

    if video:
        src = html.unescape(video.group(1))
        return {'t': title, 'e': explanation, 'u': src, 'h': src, 'm': 'video', 'c': credit}
    if image and '/apod/' in image and not re.search(r'nasa-logo|nasa_logo|placeholder', image, re.I):
        return {'t': title, 'e': explanation, 'u': image + '?w=1280', 'h': image, 'm': 'image', 'c': credit}
    return {'t': title, 'e': explanation, 'u': 'NA', 'h': 'NA', 'm': 'other', 'c': credit}


MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
               'September', 'October', 'November', 'December']
CREDIT = re.compile(r'((?:Image|Images|Video|Illustration|Animation|Photo)?\s*Credits?\s*(?:(?:&|and)\s*Copyright)?)\s*:\s*(.*?)'
                    r'(?:Explanation|Text:|Authors\s*&\s*editors|NASA Official|A service of|Tomorrow\'s picture|$)', re.I | re.S)


def holder_from_text(text):
    """Who holds the copyright according to an APOD credit line: a name, 'NA'
    when the line claims no copyright, or None when there is no credit line."""
    cm = CREDIT.search(text)
    if not cm:
        return None
    label, credit = cm.group(1), cm.group(2).strip(' ;')
    if 'copyright' in label.lower():
        return credit[:200] or 'Copyrighted'
    hm = re.search(r'Copyright\s*:?\s*(.*)', credit, re.I)
    if hm:
        return (hm.group(1).strip(' ;') or credit)[:200]
    return 'NA'


def copyright_holder(d, article=None):
    """Copyright status for day d, from the classic page on apod.nasa.gov (only
    if that page really is day d, since missing days redirect to today's
    picture) and the day's article on science.nasa.gov. If either names a
    copyright holder, that wins; 'NA' (free to use) only when every page that
    could be read says so. None means it couldn't be checked."""
    y, m, dd = d.split('-')
    results = []
    page = get(f'https://apod.nasa.gov/apod/ap{y[2:]}{m}{dd}.html', tries=2)
    if page and f'{y} {MONTH_NAMES[int(m) - 1]} {int(dd)}' in clean(page):
        results.append(holder_from_text(clean(page)))
    if article:
        page = get(article, tries=2)
        if page:
            body = re.search(r'<(article|main)\b.*?</\1>', page, re.S)
            results.append(holder_from_text(clean(body.group(0) if body else page)))
    results = [r for r in results if r]
    if not results:
        return None
    owned = [r for r in results if r != 'NA']
    return owned[0] if owned else 'NA'


def needs_copyright_check(d, e):
    """2025 onward: entries saved from NASA's new site have no reliable copyright
    field (blank, or a page footer picked up by mistake)."""
    c = e.get('c') or ''
    return d >= '2025-01-01' and e.get('m') == 'image' and not c


def fill_copyrights(limit=600):
    """Checks every photo whose copyright status is unknown. Unknown photos stay
    blank, so the gallery keeps them hidden until they can be checked."""
    done = 0
    unknown = sorted(d for f in DATA.glob('apod-*.json') for d, e in json.loads(f.read_text()).items() if needs_copyright_check(d, e))
    if not unknown:
        return
    since = (date.fromisoformat(unknown[0]) - timedelta(days=1)).isoformat()
    links = find_links(since) if unknown[0] >= '2026-01-01' else {}
    for f in sorted(DATA.glob('apod-*.json')):
        data = json.loads(f.read_text())
        changed = False
        for d, e in sorted(data.items()):
            if done >= limit or not needs_copyright_check(d, e):
                continue
            done += 1
            holder = copyright_holder(d, links.get(d))
            if holder is None:
                print('  copyright: could not check', d)
                continue
            e['c'] = holder; changed = True
            print('  copyright', d, holder[:60])
            time.sleep(0.3)
        if changed:
            f.write_text(json.dumps(dict(sorted(data.items())), ensure_ascii=False, separators=(',', ':')))


def main():
    arch = load_archive()
    last = max(arch)
    print('archive ends', last)
    links = find_links(last)
    if not links:
        print('nothing new')
        return
    added = 0
    for d in sorted(links):
        entry = parse_article(links[d], d)
        if not entry or not entry['t']:
            print('  could not read', d, links[d])
            continue
        # Copyright status comes from the classic page ('NA' = free to use);
        # blank means not checked yet, and the photo stays hidden until it is.
        if entry['m'] == 'image':
            entry['c'] = copyright_holder(d, links[d]) or ''
        year = d[:4]
        f = DATA / f'apod-{year}.json'
        data = json.loads(f.read_text()) if f.exists() else {}
        data[d] = entry
        f.write_text(json.dumps(dict(sorted(data.items())), ensure_ascii=False, separators=(',', ':')))
        added += 1
        print(f'  added {d} [{entry["m"]}] {entry["t"][:60]}')
        time.sleep(0.5)
    if added:
        newest = max(load_archive())
        y, m, dd = map(int, newest.split('-'))
        p = Path('scripts/storage.js')
        s = p.read_text()
        s = re.sub(r'export const LATEST_APOD_DATE = new Date\(\d+, \d+, \d+, 12\); // [\d-]+',
                   f'export const LATEST_APOD_DATE = new Date({y}, {m - 1}, {dd}, 12); // {newest}', s)
        p.write_text(s)
        print('archive now ends', newest)


if __name__ == '__main__':
    main()
    fill_copyrights()
