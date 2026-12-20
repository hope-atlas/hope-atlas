"""Context for the Planning tab: sea arrivals per month (UNHCR) and deaths in organised violence per month (UCDP).

Both are shown beside the IOM records for the reader to interpret. Nothing here estimates a chance or a level of risk.

UNHCR Operational Data Portal, Europe sea arrivals (situation 100), population group 4797 = Mediterranean sea
arrivals (Spain's figure therefore leaves out the Atlantic route to the Canary Islands, group 5634). Countries:
Italy, Greece, Spain, Cyprus. Malta's page is not public on the portal, so Malta is not included.
  https://data.unhcr.org/en/situations/europe-sea-arrivals

UCDP Georeferenced Event Dataset (GED, final, yearly) plus the UCDP Candidate Events Dataset (monthly, preliminary)
for the months after the GED ends. "best" estimate of deaths, all three types of organised violence.
  https://ucdp.uu.se/downloads/   (Davies, Pettersson, Sollenberg & Öberg 2025; Hegre et al. 2020 for Candidate)

Also writes, per route and month, dead and missing (IOM) per 1,000 recorded arrivals, where both exist.

Writes web/public/data/context.json.   Run: python pipeline/context.py [--cache DIR]
"""
import argparse, datetime as dt, io, json, os, re, urllib.request, zipfile

import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'web', 'public', 'data')
UA = {'User-Agent': 'HOPE-Atlas data update (non-commercial humanitarian atlas)'}
UNHCR = 'https://data.unhcr.org/population/get/timeseries?widget_id=0&sv_id=100&population_group=4797&frequency=month&fromDate=2014-01-01&geo_id={g}'
UNHCR_PAGE = 'https://data.unhcr.org/en/situations/europe-sea-arrivals/location/{p}'
ARRIVALS = {'Italy': (656, 24521, 'Central'), 'Greece': (640, 24489, 'Eastern'), 'Spain': (729, 24567, 'Western'), 'Cyprus': (616, 24473, 'Eastern')}
UCDP_PAGE = 'https://ucdp.uu.se/downloads/'
# countries with a card in the atlas (departure, transit and main origin), by UCDP's names
CONFLICT = {'Libya': 'Libya', 'Tunisia': 'Tunisia', 'Algeria': 'Algeria', 'Morocco': 'Morocco', 'Egypt': 'Egypt', 'Türkiye': 'Turkey',
            'Syria': 'Syria', 'Sudan': 'Sudan', 'Eritrea': 'Eritrea', 'Ethiopia': 'Ethiopia', 'Somalia': 'Somalia', 'Mali': 'Mali',
            'Guinea': 'Guinea', "Côte d'Ivoire": 'Ivory Coast', 'Afghanistan': 'Afghanistan', 'Pakistan': 'Pakistan', 'Iran': 'Iran',
            'Bangladesh': 'Bangladesh'}


def get(url, binary=False):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
        b = r.read()
    return b if binary else b.decode('utf-8', 'replace')


def arrivals():
    out = {}
    for name, (geo, page, route) in ARRIVALS.items():
        ts = json.loads(get(UNHCR.format(g=geo)))['data']['timeseries']
        out[name] = {'route': route, 'page': UNHCR_PAGE.format(p=page),
                     'months': [[f"{t['year']}-{t['month']:02d}", int(t['individuals'])] for t in ts]}
    return out


def conflict(cache):
    page = get(UCDP_PAGE)
    ged = sorted(set(re.findall(r'https://ucdp\.uu\.se/downloads/ged/ged\d+-csv\.zip', page)))[-1]
    cand = sorted(set(re.findall(r'https://ucdp\.uu\.se/downloads/candidateged/GEDEvent_v[\w]+\.csv', page)))
    def cached(url):
        p = os.path.join(cache, os.path.basename(url))
        if not os.path.exists(p):
            open(p, 'wb').write(get(url, binary=True))
        return p
    cols = ['id', 'country', 'date_start', 'best']
    with zipfile.ZipFile(cached(ged)) as z:
        g = pd.read_csv(z.open([n for n in z.namelist() if n.endswith('.csv')][0]), usecols=cols, low_memory=False)
    g['date'] = pd.to_datetime(g.date_start.str[:10]); last_final = g.date.max()
    c = pd.concat([pd.read_csv(cached(u), usecols=cols, low_memory=False) for u in cand]).drop_duplicates('id', keep='last')
    c['date'] = pd.to_datetime(c.date_start.str[:10]); c = c[c.date > last_final]
    out, both = {}, pd.concat([g.assign(prelim=False), c.assign(prelim=True)])
    both = both[(both.date >= '2014-01-01') & both.country.isin(CONFLICT.values())]
    both['ym'] = both.date.dt.strftime('%Y-%m')
    for card, u in CONFLICT.items():
        s = both[both.country == u].groupby('ym').best.sum()
        out[card] = {'ucdp_name': u, 'months': [[k, int(v)] for k, v in s.items()]}
    return out, {'final_to': last_final.strftime('%Y-%m-%d'), 'prelim_to': c.date.max().strftime('%Y-%m-%d') if len(c) else None,
                 'files': [ged] + cand}


def per_1000(arr):
    inc = pd.DataFrame(json.load(open(os.path.join(DATA, 'incidents.json')))['rows'])
    inc['ym'] = pd.to_datetime(inc['date']).dt.strftime('%Y-%m')
    dead = inc.groupby(['route', 'ym']).total.sum()
    out = {}
    for route in ['Central', 'Eastern', 'Western']:
        a = {}
        for v in arr.values():
            if v['route'] == route:
                for ym, n in v['months']:
                    a[ym] = a.get(ym, 0) + n
        out[route] = [[ym, int(dead.get((route, ym), 0)), n] for ym, n in sorted(a.items())]
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--cache', default=os.path.join(ROOT, '.cache', 'ucdp'))
    a = ap.parse_args(); os.makedirs(a.cache, exist_ok=True)
    arr = arrivals()
    con, meta = conflict(a.cache)
    json.dump({'made': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%d %H:%M UTC'),
               'arrivals': arr, 'arrivals_source': 'UNHCR Operational Data Portal, Europe sea arrivals: Mediterranean sea arrivals (Canary Islands route not included)',
               'arrivals_url': 'https://data.unhcr.org/en/situations/europe-sea-arrivals',
               'per_1000': per_1000(arr),
               'conflict': con, 'conflict_meta': meta,
               'conflict_source': 'UCDP Georeferenced Event Dataset (final) and UCDP Candidate Events Dataset (preliminary), best estimate, all organised violence',
               'conflict_url': 'https://ucdp.uu.se/downloads/'},
              open(os.path.join(DATA, 'context.json'), 'w'), separators=(',', ':'))
    print('arrivals', {k: v['months'][-1] for k, v in arr.items()}, 'conflict', meta['final_to'], meta['prelim_to'])


if __name__ == '__main__':
    main()
