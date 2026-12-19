"""HOPE Atlas: statistical hotspots of migrant deaths (Getis-Ord Gi*).

Bins mapped incidents (position errors excluded) into a hexagonal grid
(about 30 km across), weights each cell by dead and missing, and computes
Getis-Ord Gi* with a fixed distance band (the cell and its two rings of
neighbours). Cells are classed hot at 90, 95 and 99% confidence (z >= 1.645,
1.96, 2.576). Two periods: all years, and the last three calendar years.

Usage:  python hotspots.py incidents.json OUT_hotspots.json
"""
import json, math, sys
import numpy as np

R_KM = 15.0                      # hex circumradius; cell is ~30 km across
LAT0 = 36.0                      # projection reference latitude
KX = 111.32 * math.cos(math.radians(LAT0))
KY = 110.57
BAND = 2 * math.sqrt(3) * R_KM * 1.01   # two rings of neighbours
PAD_RINGS = 3                   # empty cells kept around occupied ones


def to_xy(lon, lat):
    return lon * KX, lat * KY


def to_lonlat(x, y):
    return x / KX, y / KY


def axial(x, y):
    q = (math.sqrt(3) / 3 * x - y / 3) / R_KM
    r = (2 / 3 * y) / R_KM
    # cube rounding
    cx, cz = q, r
    cy = -cx - cz
    rx, ry, rz = round(cx), round(cy), round(cz)
    dx, dy, dz = abs(rx - cx), abs(ry - cy), abs(rz - cz)
    if dx > dy and dx > dz:
        rx = -ry - rz
    elif dy > dz:
        ry = -rx - rz
    else:
        rz = -rx - ry
    return int(rx), int(rz)


def center(q, r):
    return R_KM * math.sqrt(3) * (q + r / 2), R_KM * 1.5 * r


def corners(q, r):
    cx, cy = center(q, r)
    out = []
    for i in range(6):
        a = math.radians(60 * i - 30)
        lon, lat = to_lonlat(cx + R_KM * math.cos(a), cy + R_KM * math.sin(a))
        out.append([round(lon, 4), round(lat, 4)])
    return out


def gi_star(cells, values):
    keys = list(cells)
    xy = np.array([center(*k) for k in keys])
    x = np.array([values.get(k, 0.0) for k in keys], dtype=float)
    n = len(x)
    xbar, s = x.mean(), math.sqrt((x ** 2).mean() - x.mean() ** 2)
    out = {}
    if s == 0:
        return {k: 0.0 for k in keys}
    for i, k in enumerate(keys):
        d = np.hypot(xy[:, 0] - xy[i, 0], xy[:, 1] - xy[i, 1])
        w = (d <= BAND).astype(float)          # includes the cell itself (Gi*)
        sw, sw2 = w.sum(), (w ** 2).sum()
        num = (w * x).sum() - xbar * sw
        den = s * math.sqrt(max((n * sw2 - sw ** 2) / (n - 1), 1e-12))
        out[k] = num / den
    return out


def run(rows):
    occupied = {}
    for r in rows:
        if r.get("coord_flag") or r.get("lat") is None:
            continue
        k = axial(*to_xy(r["lon"], r["lat"]))
        occupied[k] = occupied.get(k, 0.0) + float(r["total"])
    cells = set()
    for (q, rr) in occupied:
        for dq in range(-PAD_RINGS, PAD_RINGS + 1):
            for dr in range(-PAD_RINGS, PAD_RINGS + 1):
                if abs(dq + dr) <= PAD_RINGS:
                    cells.add((q + dq, rr + dr))
    z = gi_star(cells, occupied)
    out = []
    for k in cells:
        zz = z[k]
        cls = 3 if zz >= 2.576 else 2 if zz >= 1.96 else 1 if zz >= 1.645 else 0
        if cls == 0:
            continue
        lon, lat = to_lonlat(*center(*k))
        out.append({"lon": round(lon, 3), "lat": round(lat, 3), "z": round(zz, 2), "confidence": {1: 90, 2: 95, 3: 99}[cls],
                    "victims": int(occupied.get(k, 0)), "hex": corners(*k)})
    return sorted(out, key=lambda c: -c["z"])


if __name__ == "__main__":
    rows = json.load(open(sys.argv[1], encoding="utf-8"))["rows"]
    last = max(r["year"] for r in rows)
    recent = [r for r in rows if r["year"] >= last - 2]
    res = {"method": "Getis-Ord Gi*, hexagons ~30 km across, distance band = 2 rings, weights = dead and missing",
           "periods": {"all": {"label": f"{min(r['year'] for r in rows)}–{last}", "cells": run(rows)},
                       "recent": {"label": f"{last-2}–{last}", "cells": run(recent)}}}
    json.dump(res, open(sys.argv[2], "w"), separators=(",", ":"))
    print({k: len(v["cells"]) for k, v in res["periods"].items()})
