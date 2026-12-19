"""HOPE Atlas: illustrative data for the public console demo.

The demo shows what the responder console can do without exposing any live
information. Everything this script writes is MADE UP and labelled as such:
  - metgrid_sample.json : a smooth, idealised current and wind field for the
                          Central Mediterranean (same format as forecast.py's
                          metgrid.json). It is not a forecast and not a past day.
  - outlook_sample.json : sea-state values for the corridor points, also invented.
  - cases_sample.json   : three fictional cases to show the case log.

Usage: python make_demo.py OUTDIR   (normally web/public/demo/data)
"""
import json, math, os, sys

from forecast import POINTS, hazard

NOTE = "ILLUSTRATIVE DATA FOR THE DEMO. Invented values: not a forecast, not a real day, not real cases."


def metgrid(lon0=10.0, lon1=20.0, lat0=31.0, lat1=38.0, step=0.5, hours=72):
    lons = [round(lon0 + i * step, 2) for i in range(int((lon1 - lon0) / step) + 1)]
    lats = [round(lat0 + j * step, 2) for j in range(int((lat1 - lat0) / step) + 1)]
    times = [f"2000-01-0{1 + h // 24}T{h % 24:02d}:00" for h in range(hours)]
    cu, cv, wu, wv = [], [], [], []
    for la in lats:
        for lo in lons:
            # an eastward jet along the Sicily Channel, a weaker eastward coastal flow off Libya, and one eddy
            jet = 0.25 * math.exp(-((la - 36.6 + 0.08 * (lo - 12)) / 0.6) ** 2)
            coast = 0.12 * math.exp(-((la - 33.2) / 0.5) ** 2)
            ex, ey = lo - 15.0, la - 34.5
            r2 = ex * ex + ey * ey
            eddy = 0.15 * math.exp(-r2 / 1.2)
            u = jet + coast - eddy * ey
            v = -0.05 * jet + eddy * ex
            cu.append([round(u, 3)] * hours)
            cv.append([round(v, 3)] * hours)
            row_u, row_v = [], []
            for h in range(hours):
                # north-westerly wind that freshens on day 2 and backs westerly on day 3
                speed = 6 + 5 * math.sin(math.pi * min(h, 48) / 48)
                frm = math.radians(315 - 45 * max(0, h - 48) / 24)
                row_u.append(round(-speed * math.sin(frm), 2))
                row_v.append(round(-speed * math.cos(frm), 2))
            wu.append(row_u)
            wv.append(row_v)
    return {"issued": "illustrative", "sample": True, "note_demo": NOTE, "lons": lons, "lats": lats, "times": times,
            "units": "m/s", "current_u": cu, "current_v": cv, "wind_u": wu, "wind_v": wv,
            "note": "Row-major by latitude then longitude. Currents flow towards; wind vectors point downwind."}


def outlook():
    rows = []
    days = ["2000-01-01", "2000-01-02", "2000-01-03", "2000-01-04"]
    for k, (corr, label, lon, lat) in enumerate(POINTS):
        for i, day in enumerate(days):
            wave = round(0.5 + 0.9 * math.sin(math.pi * (i + 0.3 * k) / 3.2) ** 2 + 0.6 * (i == 1), 1)
            wind = round(14 + 18 * math.sin(math.pi * (i + 0.2 * k) / 3.5) ** 2)
            gust = round(wind * 1.45)
            tmin = round(11 + 4 * math.cos(lat / 6) + 0.5 * i, 1)
            rows.append({"corridor": corr, "point": label, "lon": lon, "lat": lat, "date": day, "wave_max_m": wave,
                         "wind_max_kmh": wind, "gust_max_kmh": gust, "tmin_c": tmin, "hazard": hazard(wave, wind, gust), "cold": tmin <= 12})
    return {"issued": "illustrative", "sample": True, "note_demo": NOTE, "source": "invented for the demo", "rows": rows}


def cases():
    return {"sample": True, "note_demo": NOTE, "cases": [
        {"case": {"id": 1, "first_alert_at": "2000-01-01T03:10", "lat": 34.1, "lon": 12.5, "people": 45, "children": 6, "boat": "rubber",
                  "condition": "Engine stopped, water on board (fictional)", "status": "open", "outcome": None},
         "events": [{"at": "2000-01-01T03:10", "kind": "alert", "actor": "Sample hotline", "detail": "Call from the boat (fictional)", "lat": 34.1, "lon": 12.5},
                    {"at": "2000-01-01T03:25", "kind": "rcc_informed", "actor": "Sample hotline", "detail": "Rescue centre informed by e-mail and phone"},
                    {"at": "2000-01-01T05:40", "kind": "sighting", "actor": "Sample aircraft", "detail": "Boat seen drifting", "lat": 34.18, "lon": 12.62}]},
        {"case": {"id": 2, "first_alert_at": "2000-01-01T22:00", "lat": 35.0, "lon": 11.9, "people": 30, "children": 0, "boat": "metal",
                  "condition": "Overloaded, no life jackets (fictional)", "status": "open", "outcome": None},
         "events": [{"at": "2000-01-01T22:00", "kind": "alert", "actor": "Sample NGO", "detail": "Position relayed by a relative (fictional)", "lat": 35.0, "lon": 11.9}]},
        {"case": {"id": 3, "first_alert_at": "1999-12-30T10:00", "lat": 35.4, "lon": 12.7, "people": 52, "children": 9, "boat": "wooden",
                  "condition": "Fictional closed case", "status": "closed", "outcome": "rescued", "dead": 0, "missing": 0, "survivors": 52},
         "events": [{"at": "1999-12-30T10:00", "kind": "alert", "actor": "Sample hotline", "detail": "", "lat": 35.4, "lon": 12.7},
                    {"at": "1999-12-30T12:30", "kind": "asset_on_scene", "actor": "Sample vessel", "detail": ""},
                    {"at": "1999-12-30T13:15", "kind": "rescue", "actor": "Sample vessel", "detail": "All on board rescued"},
                    {"at": "1999-12-31T08:00", "kind": "disembarkation", "actor": "Sample vessel", "detail": "Port of safety"}]},
    ]}


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, obj in (("metgrid_sample.json", metgrid()), ("outlook_sample.json", outlook()), ("cases_sample.json", cases())):
        json.dump(obj, open(os.path.join(out, name), "w"), separators=(",", ":"), ensure_ascii=False)
    print("ok")
