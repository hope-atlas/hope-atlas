"""Free satellite views around incidents, for the incident-page image viewer.

Nothing is stored: the site shows each view straight from the open archive's own image service
(Planetary Computer data API), and this script only records which scene and area to ask for, and
whether anything can be seen in it. A view is listed only when something is visible: a coastline, or
bright points on the water that may be vessels. Open sea with nothing in it is skipped.

Searches the open Sentinel archives of Microsoft's Planetary Computer (anonymous access token, no account):
  - Sentinel-2 L2A true colour (10 m), from 2016,
  - Sentinel-1 GRD radar (10 m, VV), from 2014, through Microsoft's Planetary Computer (anonymous
    access token, no account): radar works through cloud and at night.
For each incident it takes the pass closest to the incident date within a window (3 days before to
1 day after), reads a square around the recorded position into memory to check what is visible, and
writes an entry in web/public/data/satcrops.json with the scene id, capture time, pixel size, bounds,
the image-service address and what can be seen. The pixels are then discarded.

Each entry also carries the uncertainty radius of the recorded position (see radius_km) and the boat
type when a record states it, so the viewer can draw the boat symbol and the uncertainty boundary.

Run:  python pipeline/sat_crops.py [--ids ID,ID] [--top N] [--max N]
Copernicus Sentinel data are free and open (Legal notice on the use of Copernicus Sentinel Data).
"""
import argparse, datetime as dt, io, json, math, os, re, sys, urllib.parse, urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'web', 'public', 'data')
OUT_DIR = os.path.join(DATA, 'sat')
INDEX = os.path.join(DATA, 'satcrops.json')
STAC = 'https://earth-search.aws.element84.com/v1/search'
PC_STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1/search'
PC_TOKEN = 'https://planetarycomputer.microsoft.com/api/sas/v1/token/'
PC_RENDER = 'https://planetarycomputer.microsoft.com/api/data/v1/item/bbox/'
LICENCE = ['Contains modified Copernicus Sentinel data, free and open',
           'https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice']
MAX_PX = 900          # longest side of a saved crop
MAX_BYTES = 450_000


# --------------------------------------------------------------------------- uncertainty of a position
def radius_km(r):
    """Rule-based radius of the recorded position, in km. Not a statistical confidence interval:
    it reads how precisely IOM describes the place."""
    loc = (r.get('location') or '').lower()
    if 'unspecified' in loc:
        return 30.0
    m = re.search(r'(\d+(?:\.\d+)?)\s*(nautical miles|miles|nm|km|kilometers|kilometres|m|meters|metres)\b', loc)
    if m:
        u = m.group(2)
        d = float(m.group(1)) * (1.852 if u in ('nautical miles', 'nm') else 1.609 if u == 'miles' else 0.001 if u in ('m', 'meters', 'metres') else 1.0)
        return round(max(1.0 if d < 2 else 5.0, d * 0.25), 1)
    if re.search(r'hours? (off|from)', loc):
        return 20.0
    if re.search(r'\b(off the coast|off the shore|offshore)\b', loc):
        return 15.0                      # at sea off a stretch of coast, distance not given
    if re.search(r'\b(north|south|east|west)(east|west)? of\b', loc):
        return 20.0                      # a direction from a town, distance not given
    if re.search(r'\b(beach|shore|harbou?r|port of|pier|cove|cala|rocks?)\b', loc):
        return 3.0
    dec = min(len(str(r['lat']).split('.')[-1]), len(str(r['lon']).split('.')[-1]))
    return 10.0 if dec <= 1 else 5.0 if dec == 2 else 2.0


BOAT_WORDS = [('rubber', r'rubber|dinghy|inflatable|gommone'), ('wooden', r'wooden|fishing boat|fishing vessel|trawler|caicco|sailboat|sailing'),
              ('metal', r'metal|iron|steel')]


def boat_type(r, tl):
    txt = ' '.join([(r.get('location') or ''), json.dumps((tl or {}).get('facts', {}).get('boat', {}))]).lower()
    for k, pat in BOAT_WORDS:
        if re.search(pat, txt):
            return 'sail' if re.search(r'sailboat|sailing|caicco', txt) else k
    return None


# --------------------------------------------------------------------------- archive search and crop
def get(url, data=None, timeout=60):
    req = urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json', 'User-Agent': 'hope-atlas'})
    with urllib.request.urlopen(req, timeout=timeout) as f:
        return f.read()


def search(collection, lon, lat, start, end, url=STAC):
    body = {'collections': [collection], 'intersects': {'type': 'Point', 'coordinates': [lon, lat]},
            'datetime': f'{start}T00:00:00Z/{end}T23:59:59Z', 'limit': 50}
    return json.loads(get(url, json.dumps(body).encode()))['features']


_tok = {}
def signed(href, coll):
    # Planetary Computer files open with a short-lived anonymous token, one per collection
    now = dt.datetime.now(dt.timezone.utc)
    if coll not in _tok or _tok[coll][1] < now:
        _tok[coll] = (json.loads(get(PC_TOKEN + coll))['token'], now + dt.timedelta(minutes=30))
    return href + ('&' if '?' in href else '?') + _tok[coll][0]


def crop(href, lon, lat, half_km):
    import rasterio
    from rasterio.warp import transform as wtransform, transform_bounds
    from rasterio.windows import from_bounds
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', AWS_NO_SIGN_REQUEST='YES', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif,.TIF,.tiff', **({'CURL_CA_BUNDLE': os.environ['CURL_CA_BUNDLE']} if os.environ.get('CURL_CA_BUNDLE') else {})):
        with rasterio.open(href) as raw:
            src = raw
            if raw.crs is None:   # Sentinel-1 GRD files have ground control points instead of a projection
                from rasterio.vrt import WarpedVRT
                gcps, gcrs = raw.gcps
                src = WarpedVRT(raw, src_crs=gcrs, crs=f'EPSG:{32600 + int((lon + 180) // 6) + 1}', resampling=rasterio.enums.Resampling.bilinear)
            xs, ys = wtransform('EPSG:4326', src.crs, [lon], [lat])
            h = half_km * 1000
            from rasterio.windows import Window
            win = from_bounds(xs[0] - h, ys[0] - h, xs[0] + h, ys[0] + h, src.transform)
            try:   # keep the part of the square that lies inside this scene
                win = win.intersection(Window(0, 0, src.width, src.height))
            except Exception:
                return None
            if win.width < 50 or win.height < 50:
                return None
            scale = min(1.0, MAX_PX / max(win.width, win.height))
            shape = (src.count, max(32, int(win.height * scale)), max(32, int(win.width * scale)))
            arr = src.read(window=win, out_shape=shape)
            l, b, r_, t = src.window_bounds(win)
            bounds = transform_bounds(src.crs, 'EPSG:4326', l, b, r_, t)
            full = (2 * h / abs(src.transform.a)) ** 2
            return arr, bounds, (r_ - l) / shape[2], (win.width * win.height) / full



def visible(arr, kind):
    """What can be seen in the crop: a coastline, and bright points on the water that may be vessels.
    Returns (things, cloud_share) or (None, cloud_share) when nothing is visible."""
    from scipy import ndimage
    if kind == 's2':
        rgb = np.stack(arr[:3], -1).astype('float32'); valid = rgb.sum(-1) > 0
        if valid.mean() < 0.3:
            return None, 1.0
        bright = rgb.min(-1)
        cloud = (bright > 170) & valid                       # white in all three bands
        land = (rgb[..., 0] > rgb[..., 2] + 8) & ~cloud & valid  # redder than the sea
        sea = valid & ~cloud & ~land
    else:
        v = arr[0].astype('float32'); valid = v > 0
        if valid.mean() < 0.3:
            return None, 0.0
        db = 10 * np.log10(np.maximum(v, 1)); cloud = np.zeros_like(valid)
        smooth = ndimage.uniform_filter(db, 15)
        land = (smooth > np.percentile(db[valid], 50) + 6) & valid
        sea = valid & ~land; bright = db
    things = []
    lshare = land.sum() / valid.sum()
    if 0.03 < lshare < 0.97:
        things.append('coast')
    if sea.sum() > 1000:
        ref = bright[sea]; thr = np.median(ref) + 8 * (np.percentile(ref, 75) - np.percentile(ref, 25) + 1e-3)
        pts = (bright > thr) & sea
        if kind == 's2':
            pts &= ~ndimage.binary_dilation(cloud, iterations=4)   # not cloud edges
        lab, n = ndimage.label(pts)
        if n:
            sizes = ndimage.sum(pts, lab, range(1, n + 1))
            k = int(((sizes >= 1) & (sizes <= 60)).sum())        # small, compact: ship-sized at 10-60 m
            if 0 < k <= 40:
                things.append(f'points:{k}')
    cshare = float(cloud.sum() / valid.sum())
    if kind == 's2' and cshare > 0.7:
        return None, cshare
    return (things or None), cshare

def to_jpeg(arr, kind):
    if kind == 's2':
        rgb = np.stack(arr[:3], -1).astype('float32')
        valid = rgb.sum(-1) > 0
        if valid.mean() < 0.3:
            return None
        # stretch on the darker sea pixels too, so the water is not flat black
        lo, hi = np.percentile(rgb[valid], 0.5), np.percentile(rgb[valid], 99.5)
        img = np.clip((rgb - lo) / max(1, hi - lo), 0, 1) ** 0.75
    else:
        v = arr[0].astype('float32'); valid = v > 0
        if valid.mean() < 0.3:
            return None
        db = 10 * np.log10(np.maximum(v, 1))
        lo, hi = np.percentile(db[valid], 2), np.percentile(db[valid], 99.5)
        g = np.clip((db - lo) / max(1e-6, hi - lo), 0, 1)
        img = np.stack([g, g, g], -1)
    im = Image.fromarray((img * 255).astype('uint8'))
    for q in (82, 72, 62, 52):
        b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True)
        if b.tell() <= MAX_BYTES:
            return b.getvalue()
    return None


def best_scene(r, kind):
    d = dt.date.fromisoformat(r['date'])
    start, end = (d - dt.timedelta(days=3)).isoformat(), (d + dt.timedelta(days=1)).isoformat()
    if kind == 's2':
        feats = [f for f in search('sentinel-2-l2a', r['lon'], r['lat'], start, end, PC_STAC) if f['properties'].get('eo:cloud_cover', 100) <= 80]
    else:
        feats = search('sentinel-1-grd', r['lon'], r['lat'], start, end, PC_STAC)
    feats.sort(key=lambda f: abs((dt.datetime.fromisoformat(f['properties']['datetime'].replace('Z', '+00:00')).date() - d).days))
    return feats


def make(r, tl, kind):
    """Among the passes closest in time, take the one that covers the area best (a pass can end at the
    point), so the recorded position sits inside the image rather than on its edge."""
    half = min(40.0, max(6.0, 2.5 * radius_km(r)))
    best = None
    d0 = dt.date.fromisoformat(r['date'])
    for f in best_scene(r, kind)[:6]:
        a = f['assets']
        try:
            if kind == 's2':
                res = crop(signed(a['visual']['href'], 'sentinel-2-l2a'), r['lon'], r['lat'], half)   # true-colour image, 3 bands
            else:
                res = crop(signed(a['vv']['href'], 'sentinel-1-grd'), r['lon'], r['lat'], half) if 'vv' in a else None
        except Exception as e:   # one bad file should not stop the others
            print('  skip', f['id'], type(e).__name__, str(e)[:120]); continue
        if res is None:
            continue
        arr, bounds, px, cover = res
        days = abs((dt.date.fromisoformat(f['properties']['datetime'][:10]) - d0).days)
        score = cover - 0.15 * days      # one day closer is worth 15% more coverage
        if best is None or score > best[0]:
            best = (score, f, arr, bounds, px, cover)
        if cover > 0.97 and days <= 1:
            break
    if not best:
        return None
    _, f, arr, bounds, px, cover = best
    things, cloud = visible(arr, kind)
    if not things:
        return {'incident_id': r['id'], 'kind': kind, 'skip': 'nothing visible', 'scene': f['id']}
    p = f['properties']
    coll = 'sentinel-2-l2a' if kind == 's2' else 'sentinel-1-grd'
    q = (f'collection={coll}&item={f["id"]}&assets=visual&format=png&max_size=900' if kind == 's2'
         else f'collection={coll}&item={f["id"]}&assets=vv&rescale=0,600&format=png&max_size=900')
    b = [round(x, 5) for x in bounds]
    return {'incident_id': r['id'], 'kind': kind, 'scene': f['id'],
            'url': f'{PC_RENDER}{b[0]},{b[1]},{b[2]},{b[3]}.png?{q}',
            'viewer': f'https://planetarycomputer.microsoft.com/api/data/v1/item/map?collection={coll}&item={f["id"]}',
            'captured_utc': p['datetime'][:19] + 'Z', 'cloud_pct': round(100 * cloud), 'visible': things,
            'pixel_m': round(px, 1), 'bounds': b, 'centre': [r['lon'], r['lat']],
            'radius_km': radius_km(r), 'boat': boat_type(r, tl), 'licence': LICENCE}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ids', default='')
    ap.add_argument('--top', type=int, default=0, help='also do the N deadliest mapped incidents')
    ap.add_argument('--max', type=int, default=60)
    a = ap.parse_args()
    rows = {r['id']: r for r in json.load(open(os.path.join(DATA, 'incidents.json')))['rows']}
    tls = {t['incident_id']: t for t in json.load(open(os.path.join(DATA, 'timelines.json'))).get('entries', [])}
    want = [i for i in a.ids.split(',') if i] + list(tls)
    if a.top:
        ok = [r for r in rows.values() if r['lat'] is not None and not r['coord_flag'] and r['date'] >= '2016-01-01']
        want += [r['id'] for r in sorted(ok, key=lambda r: -r['total'])[:a.top]]
    idx = json.load(open(INDEX)) if os.path.exists(INDEX) else {'about': __doc__.split('\n\n')[0], 'entries': []}
    have = {(e['incident_id'], e['kind']) for e in idx['entries'] + idx.get('skipped', [])}
    done = 0
    for i in dict.fromkeys(want):
        r = rows.get(i)
        if not r or r['lat'] is None or r['coord_flag']:
            continue
        for kind in ('s2', 's1'):
            if (i, kind) in have or (kind == 's2' and r['date'] < '2016-01-01') or done >= a.max:
                continue
            e = make(r, tls.get(i), kind); done += 1
            print(i, kind, 'no image' if not e else e.get('skip') or ('visible: ' + ', '.join(e['visible'])))
            if e:   # skipped scenes are remembered so they are not checked again every week
                (idx.setdefault('skipped', []) if e.get('skip') else idx['entries']).append(e)
    idx['updated'] = dt.date.today().isoformat()
    json.dump(idx, open(INDEX, 'w'), indent=1)


if __name__ == '__main__':
    main()
