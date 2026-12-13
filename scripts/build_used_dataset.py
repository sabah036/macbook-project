"""Turn a Bikroy snapshot into the used-MacBook dataset (Apple silicon only).

    python3 scripts/build_used_dataset.py data/market/snapshots/bikroy-2026-12-12.json

Writes data/market/used_listings_bikroy.csv. Rules (also described in the report):
- keep MacBook ads (by title) whose condition is Used or Refurbished and whose chip is M1 or later;
  titles dated before 2020 and "Intel Core m3" are Intel machines and are left out;
- the chip comes from the seller's own text when it names one, otherwise from Bikroy's
  Processor field; an Air never has a Pro/Max chip, so that combination falls back to the base chip;
- RAM and storage come from the ad title (Bikroy builds it from the seller's choices),
  corrected by the text when it says e.g. "16GB RAM" or "512GB SSD";
- battery health and cycle count are read from the text when stated;
- an ad is marked faulty when the text mentions a fault (display issue, iCloud lock, ...);
- reposts of the same ad (same title, price and opening text) are kept once.
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FAULT = re.compile(
    r'display (issue|problem|line)|vertical line|line on (the )?display|ribbon|not working|does ?n.t work|turn(ed|s) off|'
    r'won.t turn on|not turning on|icloud lock|locked|for parts|damaged|broken|crack|camera freez|keyboard (problem|issue)|'
    r'needs? (repair|service|replacement)|(?<!no )repair(ed)? needed|no battery|battery (service|problem)|motherboard|liquid damage|water damage',
    re.I,
)
NOT_MACBOOK = re.compile(r'\b(imac|mac ?mini|ipad|mac studio|iphone)\b', re.I)
CHIP = re.compile(r'(?<![Cc]ore )(?<![Cc]ore)\bM([1-6])(?:\s*chip)?\s*(Pro|Max|Ultra)?\b', re.I)
YEAR_BY_CHIP = {'M1': 2020, 'M1 Pro': 2021, 'M1 Max': 2021, 'M2': 2022, 'M2 Pro': 2023, 'M2 Max': 2023,
                'M3': 2023, 'M3 Pro': 2023, 'M3 Max': 2023, 'M4': 2024, 'M4 Pro': 2024, 'M4 Max': 2024,
                'M5': 2025, 'M5 Pro': 2026, 'M5 Max': 2026}


def clean(text: str | None) -> str:
    t = re.sub(r'\s+', ' ', text or '').strip()
    t = re.sub(r'(\+?88)?0?1\d[\d*\s-]{7,}', '[phone]', t)  # masked or not, drop phone numbers
    return t


def chip_of(ad: dict, text: str) -> str | None:
    """The seller's own words first (Bikroy's Processor dropdown is often wrong), then the dropdown."""
    proc = (ad['attrs'].get('Processor') or '').replace('Apple ', '')
    found = [f"M{m.group(1)}{' ' + m.group(2).title() if m.group(2) else ''}" for m in CHIP.finditer(text)]
    if found:
        return next((c for c in found if ' ' in c), found[0])
    if proc.startswith('M') and proc[1:2].isdigit():
        year = re.search(r'\b(20\d\d)\b', ad['title'])
        if year and int(year.group(1)) < 2020:
            return None  # e.g. "MacBook Pro 2015 ... Apple M1 Pro": an Intel machine with the wrong dropdown
        return proc
    return None


def family_of(ad: dict, text: str, chip: str) -> str:
    t = (ad['title'] + ' ' + text).lower()
    if 'air' in t and not re.search(r'macbook pro', t):
        return 'MacBook Air'
    if 'pro' in t:
        return 'MacBook Pro'
    return 'MacBook Pro' if any(x in chip for x in ('Pro', 'Max')) else 'MacBook Air'


def display_of(ad: dict, text: str, family: str, chip: str) -> float | None:
    m = re.search(r'\b(13|13\.3|13\.6|14|14\.2|15|15\.3|16|16\.2)\s*(?:"|”|″|inch|-inch| inch)', ad['title'] + ' ' + text)
    size = float(m.group(1)) if m else None
    if size is None:
        attr = ad['attrs'].get('Display Size') or ''
        size = {'13': 13.0, '14': 14.0, '15': 15.0, '16': 16.0}.get(attr[:2])
    base = chip.split()[0]
    if family == 'MacBook Air':
        if size and size >= 15:
            return 15.3
        return 13.3 if base == 'M1' else 13.6
    if size is None:
        return 13.3 if chip in ('M1', 'M2') else None
    if size < 14:
        return 13.3
    return 16.2 if size >= 15.5 else 14.2


def memory_of(ad: dict, text: str) -> tuple[int | None, int | None]:
    m = re.search(r'(\d+)\s*GB\b.*?(?:SSD|HDD|eMMC|SSHD|Hybrid)[^\d]*(\d+)\s*(GB|T)', ad['title'], re.I)
    ram = int(m.group(1)) if m else None
    storage = (int(m.group(2)) * (1024 if m.group(3).upper() == 'T' else 1)) if m else None
    pair = re.search(r'\b(8|16|18|24|32|36|48)\s*GB\s*[-–/|,]\s*(\d{3,4}|[124])\s*(GB|TB)', ad['title'] + ' ' + text, re.I)
    if pair:
        ram, n = int(pair.group(1)), int(pair.group(2))
        storage = n * 1024 if pair.group(3).upper() == 'TB' else n
    r = re.search(r'(\d{1,2})\s*GB\s*(?:unified\s*)?(?:RAM|memory)|RAM[:\s-]*(\d{1,2})\s*GB|\b(8|16|18|24|32|36|48)\s*/\s*(\d{3,4}|[12])\s*(GB|TB)?', text, re.I)
    if r:
        if r.group(1) or r.group(2):
            ram = int(r.group(1) or r.group(2))
        else:
            ram = int(r.group(3))
            s = int(r.group(4))
            storage = s * 1024 if s < 8 else s
    s = re.search(r'(\d{3,4}|[124])\s*(GB|TB)\s*(?:SSD|storage)', text, re.I)
    if s:
        n = int(s.group(1))
        storage = n * 1024 if s.group(2).upper() == 'TB' else n
    if storage in (250, 251):
        storage = 256
    if storage == 500:
        storage = 512
    if storage == 1000:
        storage = 1024
    if ram not in (8, 16, 18, 24, 32, 36, 48, 64, 96, 128):
        ram = None
    if storage not in (128, 256, 512, 1024, 2048, 4096, 8192):
        storage = None
    return ram, storage


def battery_of(text: str) -> tuple[int | None, int | None]:
    b = re.search(r'(?:battery\s*(?:health|condition)?|BH|max(?:imum)? capacity)\s*[:\-–]?\s*(?:is\s*)?(\d{2,3})\s*%|(\d{2,3})\s*%\s*battery', text, re.I)
    c = re.search(r'(?:cycle\s*count|charge\s*cycles?|cycles?|cucle\s*count)\s*[:\-–]?\s*(?:only\s*)?(\d{1,4})|(\d{1,4})\s*(?:battery\s*)?cycles?\b', text, re.I)
    pct = int(b.group(1) or b.group(2)) if b else None
    cyc = int(c.group(1) or c.group(2)) if c else None
    return (pct if pct and 60 <= pct <= 100 else None), (cyc if cyc is not None and cyc < 2000 else None)


def main(path: str):
    snap = json.loads(pathlib.Path(path).read_text())
    rows, seen = [], set()
    for ad in snap['ads']:
        text = clean(ad.get('description') or ad.get('short_description'))
        cond = ad['attrs'].get('Condition')
        if cond not in ('Used', 'Refurbished') or not ad.get('price'):
            continue
        if NOT_MACBOOK.search(ad['title'] + ' ' + text[:60]) or 'macbook' not in ad['title'].lower():
            continue
        title_year = re.search(r'\b(20\d\d)\b', ad['title'])
        if title_year and int(title_year.group(1)) < 2020:
            continue  # Apple silicon starts in 2020; older titles are Intel machines
        chip = chip_of(ad, text)
        if not chip or chip not in YEAR_BY_CHIP:
            continue
        family = family_of(ad, text, chip)
        display = display_of(ad, text, family, chip)
        if ' ' in chip and (family == 'MacBook Air' or (display or 14) < 14):
            chip = chip.split()[0]  # Pro/Max chips only exist in the 14- and 16-inch Pro
        if ' ' in chip and not display:
            display = 14.2
        key = (ad['title'], ad['price'], text[:80])
        if key in seen:
            continue
        seen.add(key)
        ram, storage = memory_of(ad, text)
        pct, cyc = battery_of(text)
        year = re.search(r'\b(20(?:2[0-6]))\b', ad['title'])
        posted = dt.datetime.strptime(ad['posted'], '%a, %d %b %Y %H:%M:%S %Z').date().isoformat() if ad.get('posted') else ''
        rows.append({
            'asking_price_bdt': ad['price'],
            'model_family': family,
            'display_in': display or '',
            'year': max(int(year.group(1)), YEAR_BY_CHIP[chip]) if year else YEAR_BY_CHIP[chip],
            'chip': chip,
            'ram_gb': ram or '',
            'storage_gb': storage or '',
            'battery_pct': pct or '',
            'cycle_count': '' if cyc is None else cyc,
            'condition': cond.lower(),
            'faulty': 'yes' if FAULT.search(text) else 'no',
            'location': ad.get('region') or '',
            'posted_on': posted,
            'views': ad.get('views') or '',
            'favourites': ad.get('favourites') if ad.get('favourites') is not None else '',
            'bikroy_estimate': ad.get('bikroy_market_price') or '',
            'notes': text[:220],
            'source': 'Bikroy',
            'url': ad['url'],
            'collected_on': snap['collected_on'],
        })
    order = ['M1', 'M1 Pro', 'M1 Max', 'M2', 'M2 Pro', 'M2 Max', 'M3', 'M3 Pro', 'M3 Max', 'M4', 'M4 Pro', 'M4 Max', 'M5', 'M5 Pro', 'M5 Max']
    rows.sort(key=lambda r: (order.index(r['chip']), r['model_family'], r['asking_price_bdt']))
    out = ROOT / 'data/market/used_listings_bikroy.csv'
    with out.open('w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['id', *rows[0].keys()])
        w.writeheader()
        for i, r in enumerate(rows, 1):
            w.writerow({'id': f'U{i:03d}', **r})
    print(f'{len(rows)} used Apple-silicon ads written to {out.relative_to(ROOT)}')


if __name__ == '__main__':
    main(sys.argv[1])
