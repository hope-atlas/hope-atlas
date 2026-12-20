"""Historical patterns for planning: where deaths have been recorded, in this calendar month and recently.

This is an informative summary of IOM Missing Migrants records, not a prediction. For each sea cell
(1° on the public site, 0.5° for the console) it gives:
  - dead and missing recorded in the same calendar month in all earlier years,
  - dead and missing in the last 12 months, and the average 12 months over the 3 years before,
  - the nearest main landing port and its straight-line distance.
Weather is shown beside it from the daily sea-state outlook; dated policy and enforcement events are
listed with their sources for the reader to interpret. Nothing here estimates a chance or a level of risk.

Writes web/public/data/patterns.json and, with --console DIR, DIR/patterns_fine.json.
Run: python pipeline/patterns.py [--console DIR]
"""
import argparse, datetime as dt, json, math, os

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'web', 'public', 'data')
PORTS = {'Lampedusa': (35.50, 12.61), 'Pozzallo': (36.72, 14.85), 'Augusta': (37.23, 15.22), 'Crotone': (39.08, 17.13), 'Roccella Ionica': (38.32, 16.40),
         'Cagliari': (39.21, 9.11), 'Valletta': (35.90, 14.51), 'Kalamata': (37.02, 22.11), 'Chania': (35.52, 24.02), 'Lesvos (Mytilene)': (39.10, 26.56),
         'Samos': (37.75, 26.98), 'Kos': (36.89, 27.29), 'Rhodes': (36.45, 28.23), 'Larnaca': (34.92, 33.64), 'Almería': (36.83, -2.46), 'Motril': (36.72, -3.52),
         'Algeciras': (36.13, -5.44), 'Cartagena': (37.60, -0.98), 'Palma': (39.57, 2.65), 'Melilla': (35.29, -2.94), 'Ceuta': (35.89, -5.32)}
# dated policy and enforcement events, each with a public source, listed for the reader (not used in any calculation)
EVENTS = [
    {'date': '2016-03-20', 'route': 'Eastern', 'label': 'EU–Turkey statement: new arrivals on the Greek islands to be returned to Turkey',
     'src': ['European Council, 18 Mar 2016', 'https://www.consilium.europa.eu/en/press/press-releases/2016/03/18/eu-turkey-statement/']},
    {'date': '2017-02-02', 'route': 'Central', 'label': 'Italy–Libya memorandum on migration and border control signed',
     'src': ['ANSA, 2 Feb 2017', 'https://www.ansa.it/english/news/2017/02/02/gentiloni-serraj-sign-memorandum-on-migrants-3_3843da2f-f67d-4710-a6ff-ab48bb64173d.html']},
    {'date': '2023-01-02', 'route': 'Central', 'label': 'Italy, Decree-Law 1/2023: rules for NGO rescue ships',
     'src': ['Italy, Decree-Law 1/2023 (consolidated text)', 'https://www.normattiva.it/eli/id/2023/01/02/23G00001/CONSOLIDATED/20230303']},
    {'date': '2023-07-16', 'route': 'Central', 'label': 'EU–Tunisia memorandum of understanding, including migration',
     'src': ['European Commission, 16 Jul 2023', 'https://north-africa-middle-east-gulf.ec.europa.eu/news/european-union-and-tunisia-political-agreement-comprehensive-partnership-package-2023-07-16_en']},
    {'date': '2025-07-11', 'route': 'Eastern', 'label': 'Greece suspends asylum applications for sea arrivals from North Africa for three months',
     'src': ['EUAA, July 2025', 'https://dip.euaa.europa.eu/node/10427']},
    {'date': '2026-06-12', 'route': 'all', 'label': 'EU Pact on Migration and Asylum applies',
     'src': ['European Commission, COM(2026) 196', 'https://home-affairs.ec.europa.eu/document/download/8a0aa873-859c-48b4-9f14-29674238393a_en']},
]


def hav(a, b):
    p = math.radians
    return 6371 * 2 * math.asin(math.sqrt(math.sin(p(b[0] - a[0]) / 2) ** 2 + math.cos(p(a[0])) * math.cos(p(b[0])) * math.sin(p(b[1] - a[1]) / 2) ** 2))


def cells(m, size, today):
    m = m.copy()
    m['la'] = (np.floor(m.lat / size) * size).round(2); m['lo'] = (np.floor(m.lon / size) * size).round(2)
    this_month = today.month
    past = m[m.date < pd.Timestamp(today.year, today.month, 1)]
    same = past[past.date.dt.month == this_month]
    last12 = m[m.date >= pd.Timestamp(today) - pd.DateOffset(months=12)]
    prev = m[(m.date < pd.Timestamp(today) - pd.DateOffset(months=12)) & (m.date >= pd.Timestamp(today) - pd.DateOffset(months=48))]
    key = ['la', 'lo']
    out = pd.DataFrame(index=pd.MultiIndex.from_frame(m[key].drop_duplicates()))
    out['route'] = m.groupby(key).route.agg(lambda s: s.value_counts().index[0])
    out['same_v'] = same.groupby(key).total.sum(); out['same_n'] = same.groupby(key).size()
    out['last12_v'] = last12.groupby(key).total.sum()
    out['prev_avg12_v'] = prev.groupby(key).total.sum() / 3
    out = out.fillna(0).reset_index()
    out = out[(out.same_v > 0) | (out.last12_v > 0) | (out.prev_avg12_v > 0)]
    rows = []
    for r in out.itertuples():
        ctr = (r.la + size / 2, r.lo + size / 2); port, km = min(((n, hav(ctr, xy)) for n, xy in PORTS.items()), key=lambda x: x[1])
        rows.append({'lat': r.la, 'lon': r.lo, 'route': r.route, 'same_month': int(r.same_v), 'same_month_incidents': int(r.same_n),
                     'last12': int(r.last12_v), 'prev_avg12': round(float(r.prev_avg12_v), 1), 'port': port, 'port_km': int(round(km))})
    return rows


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--console', default=''); a = ap.parse_args()
    inc = pd.DataFrame(json.load(open(os.path.join(DATA, 'incidents.json')))['rows']); inc['date'] = pd.to_datetime(inc['date'])
    m = inc[inc.lat.notna() & ~inc.coord_flag & inc.at_sea.fillna(True)]
    today = dt.date.today()
    base = {'issued': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'month': today.month, 'years': f'2014–{today.year - 1}',
            'data_to': str(inc.date.max().date()),
            'about': 'Recorded dead and missing per sea cell (IOM Missing Migrants Project). A summary of the past, not a prediction.'}
    json.dump({**base, 'cell_deg': 1.0, 'cells': cells(m, 1.0, today), 'events': EVENTS}, open(os.path.join(DATA, 'patterns.json'), 'w'), ensure_ascii=False, indent=0)
    if a.console:
        os.makedirs(a.console, exist_ok=True)
        json.dump({**base, 'cell_deg': 0.5, 'cells': cells(m, 0.5, today)}, open(os.path.join(a.console, 'patterns_fine.json'), 'w'), ensure_ascii=False, indent=0)


if __name__ == '__main__':
    main()
