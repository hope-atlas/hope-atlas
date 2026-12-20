"""Risk outlook: the chance of a deadly incident in each sea cell this month.

Model (chosen after testing, see web/public/methods.html#risk):
  logistic regression on lagged signals, per sea cell and month
    - deadly incidents in the cell in the previous 12 months, and its long-run monthly rate so far,
    - deadly incidents in the 8 neighbouring cells in the previous 12 months,
    - the route's seasonal share for the calendar month (from earlier years only),
    - deadly incidents on the whole route in the previous 3 months.
  Signals tested and left out because they did not improve the 2023-2026 test: crossings the year
  before, dated policy and enforcement events, daily waves and gusts (see methods).

Outcome: at least one recorded incident with confirmed deaths in the cell that month (IOM Missing
Migrants Project). It predicts RECORDED incidents, so it inherits IOM's reporting gaps.

Writes
  web/public/data/risk_outlook.json   1° cells, levels only (public)
  <console dir>/risk_outlook_fine.json 0.5° cells, with probabilities (console), when --console DIR

Run: python pipeline/risk.py [--console DIR] [--evaluate]
"""
import argparse, datetime as dt, json, math, os, sys

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'web', 'public', 'data')
FEATURES = ['lh12', 'lhall', 'lnb12', 'seas', 'msin', 'mcos', 'act3']


def load():
    inc = pd.DataFrame(json.load(open(os.path.join(DATA, 'incidents.json')))['rows'])
    inc['date'] = pd.to_datetime(inc['date'])
    m = inc[inc.lat.notna() & ~inc.coord_flag & inc.at_sea.fillna(True)].copy()
    return m


def panel(m, size, upto):
    """Cells of `size` degrees that had a deadly incident before `upto` (a Period), plus their neighbours."""
    m = m.copy()
    m['la'] = np.floor(m.lat / size).astype(int); m['lo'] = np.floor(m.lon / size).astype(int)
    m['cell'] = m.la.astype(str) + '_' + m.lo.astype(str); m['ym'] = m.date.dt.to_period('M')
    deadly = m[m.dead > 0]
    seen = deadly[deadly.ym < upto]
    base = set(seen.cell)
    nb = lambda c: [f'{int(c.split("_")[0]) + i}_{int(c.split("_")[1]) + j}' for i in (-1, 0, 1) for j in (-1, 0, 1)]
    cells = sorted({n for c in base for n in nb(c)})
    mode = seen.groupby('cell').route.agg(lambda s: s.value_counts().index[0]).to_dict()
    keys = list(mode); arr = np.array([[int(k.split('_')[0]), int(k.split('_')[1])] for k in keys])
    route = {c: mode.get(c) or mode[keys[int(np.argmin(((arr - [int(c.split('_')[0]), int(c.split('_')[1])]) ** 2).sum(1)))]] for c in cells}
    months = pd.period_range('2014-01', upto, freq='M')
    idx = pd.MultiIndex.from_product([cells, months], names=['cell', 'ym'])
    P = pd.DataFrame(index=idx).reset_index()
    P['y'] = deadly.groupby(['cell', 'ym']).size().reindex(idx).fillna(0).values > 0
    P['victims'] = deadly.groupby(['cell', 'ym']).total.sum().reindex(idx).fillna(0).values
    P['route'] = P.cell.map(route)
    P = P.sort_values(['cell', 'ym']).reset_index(drop=True)
    g = P.groupby('cell').y
    P['h12'] = g.transform(lambda s: s.shift(1).rolling(12, min_periods=1).sum()).fillna(0)
    P['hall'] = g.transform(lambda s: s.shift(1).expanding().mean()).fillna(0)
    Y = P.pivot(index='ym', columns='cell', values='y').astype(float)
    R12 = Y.shift(1).rolling(12, min_periods=1).sum().fillna(0)
    NB = pd.DataFrame({c: R12[[n for n in nb(c) if n != c and n in R12.columns]].sum(axis=1) for c in cells})
    P['nb12'] = NB.stack().reindex(pd.MultiIndex.from_frame(P[['ym', 'cell']])).values
    ra = deadly.groupby(['route', 'ym']).size().unstack(0).reindex(months).fillna(0)
    ra3 = ra.shift(1).rolling(3, min_periods=1).sum().fillna(0)
    P['act3'] = np.log1p([ra3.at[p, r] if r in ra3 else 0 for p, r in zip(P.ym, P.route)])
    P['month'] = P.ym.dt.month; P['year'] = P.ym.dt.year
    seas = {}
    for yr in range(2014, upto.year + 1):
        d = deadly[deadly.date.dt.year < yr]
        for r in ('Central', 'Eastern', 'Western'):
            s = d[d.route == r].date.dt.month.value_counts().reindex(range(1, 13)).fillna(0) + 1
            seas[(yr, r)] = (s / s.sum() * 12).to_dict()
    P['seas'] = [seas[(yy, r)][mm] for yy, r, mm in zip(P.year, P.route, P.month)]
    P['msin'] = np.sin(2 * np.pi * P.month / 12); P['mcos'] = np.cos(2 * np.pi * P.month / 12)
    P['lh12'] = np.log1p(P.h12); P['lnb12'] = np.log1p(P.nb12); P['lhall'] = np.log(P.hall + 0.002)
    return P


def fit(P, until):
    tr = P[P.ym < until]
    return make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=2000)).fit(tr[FEATURES], tr.y)


def evaluate(m):
    """Train on 2014-2022, test on 2023 to the last full month: the scores shown on the site."""
    last = pd.Timestamp(m.date.max()).to_period('M') - 1
    P = panel(m, 1.0, pd.Period('2023-01', 'M'))   # cells fixed from training years only
    full = panel(m, 1.0, last)
    full = full[full.cell.isin(set(P.cell))]
    tr, te = full[full.ym < pd.Period('2023-01', 'M')], full[full.ym >= pd.Period('2023-01', 'M')]
    mdl = make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=2000)).fit(tr[FEATURES], tr.y)
    p = mdl.predict_proba(te[FEATURES])[:, 1]
    k = int(math.ceil(len(p) * 0.10)); top = np.argsort(-p)[:k]
    te = te.assign(p=p)
    # month by month: the share of that month's deadly incidents that fell in its 10% highest-risk cells
    monthly = []
    for ym, g in te.groupby('ym'):
        kk = max(1, int(math.ceil(len(g) * 0.10))); hit = g.nlargest(kk, 'p')
        monthly.append({'m': str(ym), 'n': int(g.y.sum()), 'hit': int(hit.y.sum()), 'v': int(g.victims.sum()), 'vhit': int(hit.victims.sum())})
    # the reference: each cell's share of months with a deadly incident in 2014-2022, fixed
    ref = te.cell.map(tr.groupby('cell').y.mean()).fillna(0).values
    rtop = np.argsort(-ref)[:k]
    return {'reference': {'auc': round(roc_auc_score(te.y, ref), 3), 'brier': round(brier_score_loss(te.y, ref), 4),
                          'top10_deaths': round(te.victims.values[rtop].sum() / te.victims.sum(), 3)},
            'monthly': monthly, 'n_test': int(len(te)), 'pos_test': int(te.y.sum()), 'victims_test': int(te.victims.sum()),'auc': round(roc_auc_score(te.y, p), 3), 'brier': round(brier_score_loss(te.y, p), 4),
            'top10_deaths': round(te.victims.values[top].sum() / te.victims.sum(), 3), 'test_months': f'2023-01 to {last}'}


def outlook(m, size, now):
    P = panel(m, size, now)
    mdl = fit(P, now)
    cur = P[P.ym == now].copy()
    cur['p'] = mdl.predict_proba(cur[FEATURES])[:, 1]
    # levels by rank among this month's cells: the same thresholds every month
    q = cur.p.rank(pct=True)
    cur['level'] = np.select([q >= 0.95, q >= 0.85, q >= 0.6], ['very high', 'high', 'raised'], 'lower')
    cur['lat'] = cur.cell.str.split('_').str[0].astype(int) * size
    cur['lon'] = cur.cell.str.split('_').str[1].astype(int) * size
    drivers = pd.DataFrame(mdl[0].transform(cur[FEATURES]) * mdl[-1].coef_[0], columns=FEATURES, index=cur.index)
    names = {'lh12': 'recent incidents here', 'lhall': 'long-run record here', 'lnb12': 'recent incidents nearby',
             'seas': 'season on this route', 'msin': 'season on this route', 'mcos': 'season on this route', 'act3': 'recent activity on the route'}
    cur['why'] = [names[drivers.loc[i].idxmax()] for i in cur.index]
    return cur, mdl


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--console', default=''); ap.add_argument('--evaluate', action='store_true')
    a = ap.parse_args()
    m = load()
    today = dt.date.today(); now = pd.Period(today.strftime('%Y-%m'), 'M')
    pub, mdl = outlook(m, 1.0, now)
    out = {'issued': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'month': str(now), 'cell_deg': 1.0,
           'about': 'Chance of a recorded deadly incident in each 1° sea cell this month, as levels by rank. From IOM records only; not a forecast of where boats are.',
           'cells': [{'lat': int(r.lat), 'lon': int(r.lon), 'route': r.route, 'level': r.level, 'why': r.why} for r in pub.itertuples()]}
    if a.evaluate:
        out['test'] = evaluate(m)
    else:
        old = os.path.join(DATA, 'risk_outlook.json')
        if os.path.exists(old):
            out['test'] = json.load(open(old)).get('test')
    # distance from each higher-risk cell centre to the nearest main landing port (geographic, for planning)
    ports = {'Lampedusa': (35.50, 12.61), 'Pozzallo': (36.72, 14.85), 'Augusta': (37.23, 15.22), 'Crotone': (39.08, 17.13), 'Valletta': (35.90, 14.51),
             'Kalamata': (37.02, 22.11), 'Chania': (35.52, 24.02), 'Lesvos (Mytilene)': (39.10, 26.56), 'Almería': (36.83, -2.46), 'Motril': (36.72, -3.52),
             'Algeciras': (36.13, -5.44), 'Cagliari': (39.21, 9.11), 'Roccella Ionica': (38.32, 16.40), 'Rhodes': (36.45, 28.23),
             'Kos': (36.89, 27.29), 'Samos': (37.75, 26.98), 'Larnaca': (34.92, 33.64), 'Cartagena': (37.60, -0.98), 'Palma': (39.57, 2.65), 'Melilla': (35.29, -2.94), 'Ceuta': (35.89, -5.32)}
    hav = lambda a, b: 6371 * 2 * math.asin(math.sqrt(math.sin(math.radians(b[0] - a[0]) / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2))
    for c in out['cells']:
        if c['level'] in ('very high', 'high'):
            ctr = (c['lat'] + 0.5, c['lon'] + 0.5); name, d = min(((n, hav(ctr, xy)) for n, xy in ports.items()), key=lambda x: x[1])
            c['port'] = name; c['port_km'] = int(round(d))
    json.dump(out, open(os.path.join(DATA, 'risk_outlook.json'), 'w'), indent=0)
    print('public cells', len(out['cells']), {k: int((pub.level == k).sum()) for k in ('very high', 'high', 'raised')})
    if a.console:
        fine, _ = outlook(m, 0.5, now)
        os.makedirs(a.console, exist_ok=True)
        json.dump({'issued': out['issued'], 'month': out['month'], 'cell_deg': 0.5,
                   'cells': [{'lat': r.lat, 'lon': r.lon, 'route': r.route, 'p': round(float(r.p), 4), 'level': r.level, 'why': r.why} for r in fine.itertuples()]},
                  open(os.path.join(a.console, 'risk_outlook_fine.json'), 'w'), indent=0)
        print('console cells', len(fine))


if __name__ == '__main__':
    main()
