"""Collect public MacBook ads from Bikroy search pages into a dated JSON snapshot.

    python3 scripts/collect_bikroy.py                # writes data/market/snapshots/bikroy-YYYY-MM-DD.json
    python3 scripts/collect_bikroy.py --details      # also opens each Apple-silicon ad for its full text

Reads only public search and ad pages, one request per second. Seller names and
phone numbers are not stored. Re-running on later dates gives the weekly
snapshots needed for time-to-sell and demand estimates.
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import re
import sys
import time
import urllib.request

BASE = 'https://bikroy.com'
QUERIES = {
    'macbook m1': 7, 'macbook m2': 3, 'macbook m3': 2, 'macbook m4': 2, 'macbook m5': 1,
    'macbook air': 6, 'macbook pro': 6, 'macbook pro m1': 2, 'macbook pro m2': 1,
    'macbook pro m3': 1, 'macbook pro m4': 1, 'macbook air m2': 2, 'macbook air m3': 1, 'macbook air m4': 1,
}
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'
ROOT = pathlib.Path(__file__).resolve().parent.parent


def get(url: str) -> str | None:
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read().decode('utf-8', 'replace')
    except Exception as e:  # 404 past the last page, timeouts
        print('  skip', url, e, file=sys.stderr)
        return None
    finally:
        time.sleep(1)


def nuxt_data(html: str):
    m = re.search(r'id="__NUXT_DATA__">(.*?)</script>', html, re.S)
    if not m:
        return None
    a = json.loads(m.group(1))
    wrappers = {'Reactive', 'ShallowReactive', 'Ref', 'ShallowRef', 'EmptyRef', 'Set', 'Map', 'Date'}

    def r(i):
        v = a[i]
        if isinstance(v, dict):
            return {k: r(x) for k, x in v.items()}
        if isinstance(v, list):
            if v and isinstance(v[0], str) and v[0] in wrappers:
                return r(v[1]) if len(v) > 1 else None
            return [r(x) for x in v]
        return v

    return r(0)


def walk(o, test):
    if isinstance(o, dict):
        if test(o):
            yield o
            return
        for v in o.values():
            yield from walk(v, test)
    elif isinstance(o, list):
        for v in o:
            yield from walk(v, test)


def slim(ad: dict) -> dict:
    return {
        'guid': ad['guid'],
        'title': ad['title'],
        'price': (ad.get('price_obj') or {}).get('value'),
        'region': ad.get('region_item_text'),
        'attrs': {x['name']: x['value'] for x in ad.get('attrs') or [] if x.get('value')},
        'short_description': ad.get('short_description'),
        'url': BASE + ad['url'].split('?')[0],
        'status': ad.get('status'),
    }


def main():
    today = dt.date.today().isoformat()
    ads: dict[str, dict] = {}
    for q, pages in QUERIES.items():
        for p in range(1, pages + 1):
            html = get(f'{BASE}/computers-and-laptops?query={q.replace(" ", "+")}&page={p}')
            data = html and nuxt_data(html)
            if not data:
                break
            found = [slim(a) for a in walk(data, lambda o: 'short_description' in o and 'guid' in o)]
            new = sum(1 for a in found if a['guid'] not in ads)
            for a in found:
                ads.setdefault(a['guid'], {**a, 'query': q})
            print(f'{q!r} page {p}: {len(found)} ads, {new} new, total {len(ads)}')
            if not found:
                break

    if '--details' in sys.argv:
        silicon = [a for a in ads.values() if re.search(r'\bM[1-6]\b', a['title'] + ' ' + json.dumps(a['attrs']))]
        for i, a in enumerate(silicon, 1):
            data = (html := get(a['url'])) and nuxt_data(html)
            if not data:
                continue
            for d in walk(data, lambda o: o.get('guid') == a['guid'] and 'description' in o):
                a['description'] = re.sub(r'(\+?88)?0?1\d[\d*\s-]{7,}', '[phone]', d.get('description') or '')
                a['posted'] = d.get('date_created')
                a['views'] = d.get('count_views')
                a['favourites'] = d.get('fav_count')
                a['price_history'] = d.get('price_history')
                a['bikroy_market_price'] = d.get('market_price')
                a['sold_reported'] = d.get('sold_reported')
                break
            if i % 20 == 0:
                print(f'details {i}/{len(silicon)}')

    out = ROOT / 'data/market/snapshots' / f'bikroy-{today}.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({'collected_on': today, 'source': BASE, 'ads': list(ads.values())}, ensure_ascii=False, indent=1))
    print(f'Saved {len(ads)} ads to {out.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
