"""HOPE Atlas data pipeline.

Downloads the IOM Missing Migrants Project incident file, keeps the Mediterranean
region, adds analysis fields (corridor, data-quality flags) and writes
incidents.json for the HOPE Atlas page. Also reports what changed since the
previous release (new incidents, revised counts, removed records).

Usage:  python prepare_data.py OUTDIR [PREVIOUS_incidents.json]
Reads:  https://missingmigrants.iom.int/sites/g/files/tmzbdl601/files/report-migrant-incident/Missing_Migrants_Global_Figures_allData.csv
Writes: OUTDIR/incidents.json, OUTDIR/changes.json
No other network access, no other files.
"""
import json, math, os, sys, urllib.request, urllib.error, datetime as dt
import pandas as pd

IOM_URL = ("https://missingmigrants.iom.int/sites/g/files/tmzbdl601/files/"
           "report-migrant-incident/Missing_Migrants_Global_Figures_allData.csv")


def num(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    f = float(v)
    return int(f) if f.is_integer() else f


def http_url(u):
    if not isinstance(u, str) or not u.strip():
        return None
    u = u.strip().split()[0]
    return u if u.startswith(("https://", "http://")) else None


def qmax(q):
    try:
        return max(int(x) for x in str(q).split(",") if x.strip())
    except ValueError:
        return None


def coord_flag(route, lat, lon):
    """True when the recorded position contradicts the IOM route (a data-entry error)."""
    egypt = lat < 33.2 and 24 < lon < 35
    if route == "Eastern Mediterranean":
        return lon < 19.5
    if route == "Central Mediterranean":
        return (lon > 25.5 and not egypt) or lon < 2
    if route == "Western Mediterranean":
        return lon > 8.5
    return False


def corridor(route, country, lat, lon, flagged):
    """Sub-route ('corridor') from IOM route, country of incident and position. Rules are ours."""
    if flagged:
        return "Unplaced (position error)"
    if route == "Western Mediterranean":
        if lon < -1.0:
            return "Morocco–Spain (Alboran, Strait)"
        if lon > 3.0:
            return "Algeria–Balearics, Sardinia"
        return "Algeria–Spain"
    if route == "Eastern Mediterranean":
        if lon > 32:
            return "Lebanon, Syria–Cyprus"
        if lat < 35 and lon < 30:
            return "Libya–Crete"
        return "Türkiye–Greece (Aegean)"
    # Central
    if country == "Tunisia":
        return "Tunisia–Italy"
    if country == "Libya":
        return "Western Libya–Italy, Malta" if lon < 15.5 else "Eastern Libya–Italy"
    if country == "Egypt":
        return "Egypt–Italy"
    if country == "Algeria":
        return "Algeria–Sardinia"
    if country in ("Italy", "Malta"):
        return "Approaches to Italy, Malta"
    return "Central, open sea"


def build(outdir, previous=None):
    os.makedirs(outdir, exist_ok=True)
    raw_path = os.path.join(outdir, "_iom_raw.csv")
    # an honest User-Agent and a few patient retries: the IOM site sometimes refuses a request (HTTP 403) for a while
    import time
    req = urllib.request.Request(IOM_URL, headers={"User-Agent": "HOPE-Atlas-data-update/1.1 (+https://hopeatlas.info; hopeatlas@proton.me)"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r, open(raw_path, "wb") as fh:
                fh.write(r.read())
            break
        except urllib.error.HTTPError as e:
            if attempt == 3 or e.code not in (403, 429, 500, 502, 503, 504):
                raise
            print(f"IOM download refused (HTTP {e.code}); retrying in {60 * (attempt + 1)} s")
            time.sleep(60 * (attempt + 1))
    raw = pd.read_csv(raw_path)
    med = raw[raw["Region of Incident"] == "Mediterranean"].copy()
    med["date"] = pd.to_datetime(med["Incident Date"], errors="coerce")
    med = med.dropna(subset=["date"]).sort_values(["date", "Main ID"])
    rows = []
    for r in med.to_dict("records"):
        try:
            lat, lon = [float(x) for x in str(r["Coordinates"]).split(",")[:2]]
        except ValueError:
            lat, lon = None, None
        route = r["Migration Route"]
        flagged = lat is None or coord_flag(route, lat, lon)
        cause = r["Cause of Death"] if isinstance(r["Cause of Death"], str) else ""
        rows.append({
            "id": r["Main ID"], "date": r["date"].strftime("%Y-%m-%d"),
            "year": int(r["date"].year), "month": int(r["date"].month),
            "route": str(route).replace(" Mediterranean", ""),
            "corridor": corridor(route, r["Country of Incident"], lat or 0, lon or 0, flagged),
            "lat": round(lat, 3) if lat is not None else None,
            "lon": round(lon, 3) if lon is not None else None,
            "coord_flag": bool(flagged),
            "cumulative": "Cumulative" in str(r["Incident Type"]),
            "dead": num(r["Number of Dead"]), "missing": num(r["Minimum Estimated Number of Missing"]),
            "total": int(r["Total Number of Dead and Missing"]), "survivors": num(r["Number of Survivors"]),
            "females": num(r["Number of Females"]), "males": num(r["Number of Males"]),
            "children": num(r["Number of Children"]), "cause": cause,
            "at_sea": ("Drowning" in cause) or cause == "Mixed or unknown",
            "country": r["Country of Incident"] if isinstance(r["Country of Incident"], str) else None,
            "location": str(r["Location of Incident"])[:180] if isinstance(r["Location of Incident"], str) else None,
            "origin": (r["Region of Origin"] if isinstance(r["Region of Origin"], str) else "Unknown").replace(" (P)", ""),
            "source": str(r["Information Source"])[:80] if isinstance(r["Information Source"], str) else None,
            "url": http_url(r["URL"]), "quality": str(r["Source Quality"]), "quality_max": qmax(r["Source Quality"]),
        })
    os.remove(raw_path)
    code = open(os.path.abspath(__file__), encoding="utf-8").read()
    out = {"rows": rows, "meta": [
        {"label": "Source", "value": "IOM Missing Migrants Project, Missing_Migrants_Global_Figures_allData.csv"},
        {"label": "Downloaded", "value": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")},
        {"label": "prepare_data.py", "value": code, "type": "code", "lang": "python"}]}
    with open(os.path.join(outdir, "incidents.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, separators=(",", ":"), ensure_ascii=False)

    changes = {"incidents": len(rows), "victims": sum(r["total"] for r in rows)}
    if previous and os.path.exists(previous):
        old = {r["id"]: r for r in json.load(open(previous, encoding="utf-8"))["rows"]}
        new = {r["id"]: r for r in rows}
        changes["added"] = sorted(set(new) - set(old))
        changes["removed"] = sorted(set(old) - set(new))
        changes["revised"] = sorted(i for i in set(new) & set(old) if new[i]["total"] != old[i]["total"])
        changes["victims_before"] = sum(r["total"] for r in old.values())
    with open(os.path.join(outdir, "changes.json"), "w") as fh:
        json.dump(changes, fh, indent=1)
    return changes


if __name__ == "__main__":
    c = build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    print(json.dumps({k: (v if not isinstance(v, list) else len(v)) for k, v in c.items()}))
