"""HOPE Atlas: aircraft over the sea near an incident, from the OpenSky Network's historical database.

For each detailed case (alert timelines and the chain of help), looks at a box of BOX_DEG degrees
around the recorded position, from HOURS_BEFORE hours before the incident date to the end of that
day, for aircraft below MAX_ALT_M metres, and keeps those that flew a surveillance-like pattern:
  - at least MIN_MINUTES in the box, at least MIN_SEA_SHARE of their positions over the sea, and
  - a loitering track: straight-line distance between first and last position less than
    MAX_STRAIGHTNESS of the path flown (a patrol or search turns; a transit flies straight).
Optionally, aircraft whose transponder codes are in the secret OPENSKY_STATE_ICAO24 (codes of
state aircraft taken only from public sources) are kept even without the pattern.

Rules (OpenSky terms of use, and the atlas's own):
  - Never live: an incident is queried only when at least MIN_DAYS_AFTER days have passed.
  - Nothing raw is kept or published. The public file holds anonymised results only: aircraft
    are labelled A, B, C... afresh for each incident (no transponder code, call sign,
    registration, operator or track), times rounded to 15 minutes, distances to 5 km.
  - A missing aircraft does not mean no flight: receiver coverage over open sea is limited,
    and state aircraft can fly with their transponder off or not broadcasting position.
Efficient use (https://openskynetwork.github.io/opensky-api/trino.html): one query at a time,
each over QUERY_HOURS hours with the hour partition bounded (pyopensky's history() adds it),
results cached for the run; incidents already in the public file are not queried again.
Credit: "The OpenSky Network, https://opensky-network.org"; cite Schäfer et al. (2014),
"Bringing up OpenSky: A large-scale ADS-B sensor network for research", IPSN 2014.

Usage
  OPENSKY_USERNAME=... OPENSKY_PASSWORD=... python air_presence.py web/public/data [--max 3]
"""
import argparse, datetime as dt, json, math, os, sys

BOX_DEG = 1.5            # half-size of the box, degrees (about 165 km north-south)
HOURS_BEFORE = 48
QUERY_HOURS = 6
MAX_ALT_M = 7000
MIN_MINUTES = 45
MIN_SEA_SHARE = 0.8
MAX_STRAIGHTNESS = 0.5
MIN_DAYS_AFTER = 14
CREDIT = "The OpenSky Network, https://opensky-network.org"
CITATION = ("Schäfer, M., Strohmeier, M., Lenders, V., Martinovic, I. and Wilhelm, M. (2014). "
            "Bringing up OpenSky: A large-scale ADS-B sensor network for research. "
            "ACM/IEEE IPSN 2014.")


def km(lat1, lon1, lat2, lon2):
    p = math.pi / 180
    a = (math.sin((lat2 - lat1) * p / 2) ** 2
         + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2)
    return 12742 * math.asin(math.sqrt(a))


def r15(t):
    t = t.replace(second=0, microsecond=0)
    return (t - dt.timedelta(minutes=t.minute % 15)).strftime("%Y-%m-%dT%H:%MZ")


def cases(data):
    ids = [e["incident_id"] for e in json.load(open(os.path.join(data, "timelines.json")))["entries"]]
    hc = json.load(open(os.path.join(data, "help_chain.json")))
    for c in hc.get("cases", []):
        cid = c.get("incident_id") or c.get("id")
        if cid and cid not in ids:
            ids.append(cid)
    return ids


def summarise(df, lat0, lon0, sea, watch):
    """Per aircraft: keep those with a surveillance-like pattern (or on the public list)."""
    from shapely.geometry import Point
    out, low_any = [], df["icao24"].nunique()
    for code, g in df.sort_values("time").groupby("icao24"):
        g = g.dropna(subset=["lat", "lon"])
        if len(g) < 3:
            continue
        t0, t1 = g["time"].min(), g["time"].max()
        minutes = (t1 - t0).total_seconds() / 60
        lats, lons = g["lat"].to_numpy(), g["lon"].to_numpy()
        path = sum(km(lats[i], lons[i], lats[i + 1], lons[i + 1]) for i in range(len(g) - 1))
        straight = km(lats[0], lons[0], lats[-1], lons[-1])
        step = max(1, len(g) // 200)
        pts = [(lons[i], lats[i]) for i in range(0, len(g), step)]
        sea_share = sum(sea(Point(p)) for p in pts) / len(pts)
        listed = code.lower() in watch
        pattern = (minutes >= MIN_MINUTES and sea_share >= MIN_SEA_SHARE and path > 0
                   and straight / path < MAX_STRAIGHTNESS)
        if not (pattern or listed):
            continue
        closest = min(km(lat0, lon0, lats[i], lons[i]) for i in range(0, len(g), step))
        out.append({"first": r15(t0), "last": r15(t1), "hours": round(minutes / 15) / 4,
                    "closest_km": int(5 * round(closest / 5)),
                    "basis": "public list of state aircraft" if listed else "surveillance-like pattern"})
    out.sort(key=lambda a: a["first"])
    for i, a in enumerate(out):
        a["label"] = chr(65 + i) if i < 26 else str(i + 1)
    return out, low_any


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("--max", type=int, default=3, help="incidents to query in one run")
    a = ap.parse_args()
    if not (os.environ.get("OPENSKY_USERNAME") and os.environ.get("OPENSKY_PASSWORD")):
        print("no OpenSky credentials, skipped")
        return
    import pandas as pd
    from shapely.geometry import shape
    from shapely.prepared import prep
    from pyopensky.trino import Trino
    from pyopensky.schema import StateVectorsData4 as SV

    land = prep(shape(json.load(open(os.path.join(a.data, "land.json")))["geometry"]))
    sea = lambda p: not land.contains(p)
    watch = {c.strip().lower() for c in os.environ.get("OPENSKY_STATE_ICAO24", "").split(",") if c.strip()}
    rows = {r["id"]: r for r in json.load(open(os.path.join(a.data, "incidents.json")))["rows"]}
    pub_path = os.path.join(a.data, "air_presence.json")
    pub = json.load(open(pub_path)) if os.path.exists(pub_path) else {}
    pub.setdefault("incidents", {})
    today = dt.datetime.now(dt.timezone.utc)
    trino, done = Trino(), 0
    for iid in cases(a.data):
        r = rows.get(iid)
        if not r or iid in pub["incidents"] or r.get("lat") is None or r.get("coord_flag"):
            continue
        day = dt.datetime.fromisoformat(r["date"]).replace(tzinfo=dt.timezone.utc)
        stop = day + dt.timedelta(days=1)
        if (today - stop).days < MIN_DAYS_AFTER:
            print(iid, "too recent, waits", MIN_DAYS_AFTER, "days")
            continue
        if done >= a.max:
            break
        start = stop - dt.timedelta(hours=HOURS_BEFORE + 24)
        bounds = (r["lon"] - BOX_DEG, r["lat"] - BOX_DEG, r["lon"] + BOX_DEG, r["lat"] + BOX_DEG)
        parts, t = [], start
        try:
            while t < stop:
                u = min(stop, t + dt.timedelta(hours=QUERY_HOURS))
                df = trino.history(t, u, SV.baroaltitude < MAX_ALT_M, SV.onground == False,  # noqa: E712
                                   bounds=bounds, selected_columns=("time", "icao24", "lat", "lon"))
                if df is not None and len(df):
                    parts.append(df)
                t = u
        except Exception as e:  # one failed incident must not stop the update
            print(iid, "query failed:", type(e).__name__, str(e)[:200])
            continue
        df = pd.concat(parts) if parts else pd.DataFrame(columns=["time", "icao24", "lat", "lon"])
        if len(df):
            df["time"] = pd.to_datetime(df["time"], utc=True)
        found, low_any = summarise(df, r["lat"], r["lon"], sea, watch) if len(df) else ([], 0)
        pub["incidents"][iid] = {
            "window": [start.strftime("%Y-%m-%dT%H:%MZ"), stop.strftime("%Y-%m-%dT%H:%MZ")],
            "box_deg": BOX_DEG, "max_alt_m": MAX_ALT_M,
            "low_aircraft_seen": int(low_any),   # any aircraft below MAX_ALT_M: a rough sign of coverage
            "aircraft": found, "queried": today.strftime("%Y-%m-%d")}
        done += 1
        print(iid, "low aircraft", low_any, "kept", len(found))
        del df, parts
    pub.update({"credit": CREDIT, "citation": CITATION, "version": 1,
                "rules": {"min_minutes": MIN_MINUTES, "min_sea_share": MIN_SEA_SHARE,
                          "max_straightness": MAX_STRAIGHTNESS, "min_days_after": MIN_DAYS_AFTER}})
    json.dump(pub, open(pub_path, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
