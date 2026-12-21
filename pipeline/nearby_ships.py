"""HOPE Atlas: ships near each incident in the hours before it, from Global Fishing Watch.

For every placed, at-sea incident from 2017 onward, looks at a circle of RADIUS_KM around
the recorded position, from two days before the incident date to the end of that day:
  - AIS presence: vessels that broadcast their position there (any type), grouped by vessel;
  - Sentinel-1 radar detections: all detected vessels, and those NOT matched to any AIS
    signal ("not broadcasting").
Data: Global Fishing Watch 4Wings API (public-global-presence, public-global-sar-presence),
via the official client gfw-api-python-client. Free for non-commercial use with a token.
Credit: "Global Fishing Watch, www.globalfishingwatch.org".

Outputs
  PUBLIC  data/nearby_ships.json - per incident, counts only: vessels by broad type and by flag
          state. To avoid pointing at individual ships, a type or flag group is shown only when it
          holds at least MIN_GROUP vessels; smaller groups are merged into "other".
          No names, MMSI, IMO, call signs, positions or times.
  PRIVATE (only with --private DIR, for the protected console): the same plus each vessel's
          name, MMSI, IMO, flag, type, hours present, first and last time in the circle.

Limits (stated on the site): a 10 m radar image detects most vessels over ~25-50 m, not small
boats; Sentinel-1 does not pass every day; AIS can be switched off or spoofed; the IOM date can be
the day bodies were found, not the day of the sinking; positions can be approximate. Being near
an incident does not mean a ship saw the boat or received a distress call.

Usage
  GFW_API_ACCESS_TOKEN=... python nearby_ships.py web/public/data [--private DIR] [--max 150]
Resumable: incidents already in nearby_ships.json are skipped (newest first).
"""
import argparse, asyncio, datetime as dt, json, math, os, sys

RADIUS_KM = 30
DAYS_BEFORE = 2
MIN_GROUP = 3
FIRST_DATE = "2017-01-01"  # Sentinel-1 vessel detections start in 2017
TYPE_GROUPS = {"fishing": "fishing", "cargo": "cargo", "carrier": "cargo", "tanker": "tanker",
               "bunker": "tanker", "passenger": "passenger"}  # everything else -> "other"
CREDIT = "Global Fishing Watch, www.globalfishingwatch.org"


def circle(lon, lat, km, n=36):
    pts = []
    for i in range(n + 1):
        a = 2 * math.pi * i / n
        dlat = km / 111.32 * math.sin(a)
        dlon = km / (111.32 * math.cos(math.radians(lat))) * math.cos(a)
        pts.append([round(lon + dlon, 5), round(lat + dlat, 5)])
    return {"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": [pts]}}


def coarse(counter):
    """Keep groups with at least MIN_GROUP vessels; merge the rest into 'other'."""
    out, other = {}, 0
    for k, v in sorted(counter.items(), key=lambda kv: -kv[1]):
        if v >= MIN_GROUP and k != "other":
            out[k] = v
        else:
            other += v
    if other:
        out["other"] = other
    return out


async def one(client, r):
    day = dt.date.fromisoformat(r["date"])
    start, end = (day - dt.timedelta(days=DAYS_BEFORE)).isoformat(), (day + dt.timedelta(days=1)).isoformat()
    area = circle(r["lon"], r["lat"], RADIUS_KM)
    common = dict(spatial_resolution="HIGH", temporal_resolution="ENTIRE", start_date=start, end_date=end, geojson=area)
    ais = await client.fourwings.create_ais_presence_report(group_by="VESSEL_ID", **common)
    sar_all = await client.fourwings.create_sar_presence_report(**common)
    sar_dark = await client.fourwings.create_sar_presence_report(filters=["matched='false'"], **common)
    vessels = {}
    for it in ais.data():
        k = it.vessel_id or it.mmsi
        v = vessels.setdefault(k, {"name": it.ship_name, "mmsi": it.mmsi, "imo": it.imo, "callsign": it.call_sign,
                                   "flag": it.flag, "type": it.vessel_type, "hours": 0.0, "first": None, "last": None})
        v["hours"] += it.hours or 0
        for f, t in (("first", it.entry_timestamp), ("last", it.exit_timestamp)):
            if t:
                s = t.isoformat()
                v[f] = s if v[f] is None else (min if f == "first" else max)(v[f], s)
    types, flags = {}, {}
    for v in vessels.values():
        g = TYPE_GROUPS.get((v["type"] or "").lower(), "other")
        types[g] = types.get(g, 0) + 1
        fl = v["flag"] or "unknown"
        flags[fl] = flags.get(fl, 0) + 1
    n = len(vessels)
    public = {"window": [start, end], "radius_km": RADIUS_KM, "ais_vessels": n,
              "by_type": coarse(types) if n >= MIN_GROUP else {},
              "by_flag": coarse(flags) if n >= MIN_GROUP else {},
              "radar_detections": sum(it.detections or 0 for it in sar_all.data()),
              "radar_not_broadcasting": sum(it.detections or 0 for it in sar_dark.data())}
    return public, sorted(vessels.values(), key=lambda v: -v["hours"])


async def main(a):
    try:
        import gfwapiclient as gfw
    except ImportError:
        sys.exit("pip install gfw-api-python-client")
    if not os.environ.get("GFW_API_ACCESS_TOKEN"):
        sys.exit("GFW_API_ACCESS_TOKEN is not set (store it as a GitHub secret)")
    client = gfw.Client()
    inc = json.load(open(os.path.join(a.data, "incidents.json")))["rows"]
    pub_path = os.path.join(a.data, "nearby_ships.json")
    pub = json.load(open(pub_path)) if os.path.exists(pub_path) else {}
    if not isinstance(pub.get("about"), dict):  # the placeholder file holds a sentence here
        pub["about"] = {}
    for k, v in {"source": CREDIT, "radius_km": RADIUS_KM, "days_before": DAYS_BEFORE, "min_group": MIN_GROUP, "first_date": FIRST_DATE}.items():
        pub["about"].setdefault(k, v)
    done = pub.setdefault("incidents", {})
    priv = {}
    if a.private:
        os.makedirs(a.private, exist_ok=True)
        pp = os.path.join(a.private, "nearby_ships_private.json")
        priv = json.load(open(pp)) if os.path.exists(pp) else {}
    latest = (dt.date.today() - dt.timedelta(days=5)).isoformat()  # radar data arrive with a delay
    todo = [r for r in inc if r.get("at_sea") and not r.get("coord_flag") and r.get("lat") is not None
            and FIRST_DATE <= r["date"] <= latest and r["id"] not in done]
    todo.sort(key=lambda r: r["date"], reverse=True)
    print(len(todo), "incidents to process; this run:", min(len(todo), a.max))
    errors = 0
    for r in todo[:a.max]:
        try:
            p, vessels = await one(client, r)
        except Exception as e:  # noqa: BLE001 - keep going, report at the end
            errors += 1
            print("failed", r["id"], type(e).__name__, str(e)[:200])
            if errors >= 10:
                print("too many failures, stopping this run")
                break
            continue
        done[r["id"]] = p
        if a.private:
            priv[r["id"]] = {"window": p["window"], "vessels": vessels}
    if done:
        pub["about"]["updated"] = dt.date.today().isoformat()
    json.dump(pub, open(pub_path, "w"), separators=(",", ":"))
    if a.private:
        json.dump(priv, open(os.path.join(a.private, "nearby_ships_private.json"), "w"), separators=(",", ":"))
    print("done:", len(done), "incidents in file;", errors, "failures")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("--private")
    ap.add_argument("--max", type=int, default=150)
    asyncio.run(main(ap.parse_args()))
