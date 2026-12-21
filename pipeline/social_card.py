"""Draw web/public/og.png (1200x630), the picture shown when a link to the atlas is shared.
No figures on it: they change every week, and the page itself gives them with their sources."""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import Polygon
from shapely.geometry import box, shape
from shapely.validation import make_valid

PUB = Path(__file__).resolve().parent.parent / "web" / "public"
COL = {"Central": "#2f6f9f", "Eastern": "#c0762b", "Western": "#6b8e4e"}


def main():
    land = json.loads((PUB / "data/land.json").read_text())["geometry"]["coordinates"]
    inc = [r for r in json.loads((PUB / "data/incidents.json").read_text())["rows"] if r["lat"] is not None and not r.get("coord_flag")]
    k = np.cos(np.radians(36))
    fig = plt.figure(figsize=(12, 6.3), dpi=100)
    fig.patch.set_facecolor("#ffffff")
    ax = fig.add_axes([0.0, 0.0, 1.0, 0.66])
    ax.set_facecolor("#eef4f8")
    # the land outline is one world-wide shape: repair it and clip it to the Mediterranean before drawing
    view = box(-20, 20, 50, 52)
    geom = make_valid(shape({"type": "MultiPolygon", "coordinates": land})).intersection(view)
    for g in getattr(geom, "geoms", [geom]):
        if g.geom_type != "Polygon":
            continue
        ring = np.array(g.exterior.coords)
        ax.add_patch(Polygon(np.c_[ring[:, 0] * k, ring[:, 1]], closed=True, fc="#f6f5f2", ec="#b9b6ac", lw=0.5))
        for h in g.interiors:
            hole = np.array(h.coords)
            ax.add_patch(Polygon(np.c_[hole[:, 0] * k, hole[:, 1]], closed=True, fc="#eef4f8", ec="#b9b6ac", lw=0.5))
    inc.sort(key=lambda r: -r["total"])
    ax.scatter([r["lon"] * k for r in inc], [r["lat"] for r in inc], s=[min(260, 1.6 * r["total"]) for r in inc],
               c=[COL.get(r["route"], "#2f6f9f") for r in inc], alpha=0.45, lw=0.3, edgecolors="white")
    ax.set_ylim(29.8, 45.5); ax.set_xlim(15 * k - 1, 15 * k + 1); ax.set_aspect("equal", adjustable="datalim"); ax.set_xticks([]); ax.set_yticks([]); [sp.set_visible(False) for sp in ax.spines.values()]
    t = fig.add_axes([0, 0.66, 1, 0.34]); t.set_xlim(0, 1); t.set_ylim(0, 1); t.axis("off")
    t.text(0.04, 0.56, "HOPE Atlas", fontsize=44, family="DejaVu Serif", color="#1d1d1b", va="bottom")
    t.text(0.04, 0.47, "Recorded migrant deaths and disappearances\nin the Mediterranean, 2014 to today", fontsize=19, color="#1d1d1b", va="top", linespacing=1.3)
    t.text(0.96, 0.16, "hopeatlas.info · open data, CC BY 4.0\nRecords: IOM Missing Migrants Project", fontsize=12, color="#5e5d59", va="bottom", ha="right", linespacing=1.35)
    fig.savefig(PUB / "og.png", dpi=100, facecolor=fig.get_facecolor())
    print("og.png written")


if __name__ == "__main__":
    main()
