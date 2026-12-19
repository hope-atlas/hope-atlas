"""HOPE Atlas: sea-state outlook per corridor and a met-ocean grid for drift forecasts.

Data: Open-Meteo Marine and Forecast APIs (free, no key; https://open-meteo.com).
Writes two files:
  outlook.json  - next 4 days, daily, for fixed points along each corridor:
                  max wave height, max wind, max gusts, min air temperature,
                  and a hazard level (rules below).
  metgrid.json  - next 72 hours, hourly, on a 0.5-degree grid over the Central
                  Mediterranean: surface current (u, v) and 10 m wind (u, v),
                  for the console's drift forecast.

Hazard levels for small, overloaded boats (thresholds are HOPE Atlas choices,
based on the WMO sea-state code and the Beaufort scale; there is no "safe" level):
  Extreme   - waves >= 2.5 m (sea state 5, rough) or gusts >= 62 km/h (Beaufort 8)
  Severe    - waves >= 1.25 m (sea state 4, moderate) or wind >= 29 km/h (Beaufort 5)
  Hazardous - all other conditions
  Cold flag - minimum air temperature <= 12 C (hypothermia risk for wet people)

Usage: python forecast.py OUTDIR [PUBLIC_DATA_DIR]
  OUTDIR gets both files (protected, served to the console only).
  PUBLIC_DATA_DIR, if given, also gets outlook.json for the public site (corridor-level, not sensitive).
"""
import json, math, os, sys, time, urllib.parse, urllib.request, datetime as dt

MARINE = "https://marine-api.open-meteo.com/v1/marine"
FORECAST = "https://api.open-meteo.com/v1/forecast"

POINTS = [  # corridor, label, lon, lat
    ("Western Libya–Italy, Malta", "Off Zuwara–Sabratha", 12.3, 33.3),
    ("Western Libya–Italy, Malta", "Mid-route south of Lampedusa", 12.6, 34.4),
    ("Approaches to Italy, Malta", "Lampedusa approaches", 12.6, 35.3),
    ("Approaches to Italy, Malta", "Strait of Sicily", 12.4, 36.5),
    ("Tunisia–Italy", "Off Sfax–Kerkennah", 11.4, 34.7),
    ("Eastern Libya–Italy", "Ionian Sea, open water", 18.0, 35.5),
    ("Libya–Crete", "Off Tobruk", 23.9, 32.4),
    ("Libya–Crete", "South of Crete", 24.8, 34.5),
    ("Türkiye–Greece (Aegean)", "Off Lesvos", 26.4, 39.1),
    ("Türkiye–Greece (Aegean)", "Dodecanese", 27.3, 36.8),
    ("Lebanon, Syria–Cyprus", "Between Lebanon and Cyprus", 34.4, 34.5),
    ("Morocco–Spain (Alboran, Strait)", "Alboran Sea", -3.0, 35.9),
    ("Algeria–Spain", "Off Oran towards Almería", -0.8, 36.5),
    ("Algeria–Balearics, Sardinia", "Algeria to the Balearics", 3.5, 37.6),
]


def get(url, params, tries=4):
    q = url + "?" + urllib.parse.urlencode(params, safe=",")
    for k in range(tries):
        try:
            with urllib.request.urlopen(q, timeout=90) as r:
                return json.loads(r.read())
        except Exception as e:  # noqa: BLE001 - report and retry
            err = e
            time.sleep(10 * (k + 1))
    raise RuntimeError(f"request failed: {err}")


def as_list(x):
    return x if isinstance(x, list) else [x]


def hazard(wave, wind, gust):
    if (wave or 0) >= 2.5 or (gust or 0) >= 62:
        return "Extreme"
    if (wave or 0) >= 1.25 or (wind or 0) >= 29:
        return "Severe"
    return "Hazardous"


def outlook():
    lons = ",".join(str(p[2]) for p in POINTS)
    lats = ",".join(str(p[3]) for p in POINTS)
    m = as_list(get(MARINE, {"latitude": lats, "longitude": lons, "daily": "wave_height_max",
                             "forecast_days": 4, "timezone": "UTC"}))
    a = as_list(get(FORECAST, {"latitude": lats, "longitude": lons,
                               "daily": "wind_speed_10m_max,wind_gusts_10m_max,temperature_2m_min",
                               "forecast_days": 4, "timezone": "UTC"}))
    rows = []
    for (corr, label, lon, lat), mm, aa in zip(POINTS, m, a):
        for i, day in enumerate(aa["daily"]["time"]):
            wave = mm["daily"]["wave_height_max"][i]
            wind = aa["daily"]["wind_speed_10m_max"][i]
            gust = aa["daily"]["wind_gusts_10m_max"][i]
            tmin = aa["daily"]["temperature_2m_min"][i]
            rows.append({"corridor": corr, "point": label, "lon": lon, "lat": lat, "date": day,
                         "wave_max_m": wave, "wind_max_kmh": wind, "gust_max_kmh": gust, "tmin_c": tmin,
                         "hazard": hazard(wave, wind, gust), "cold": tmin is not None and tmin <= 12})
    return rows


def metgrid(lon0=10.0, lon1=20.0, lat0=31.0, lat1=38.0, step=0.5, hours=72):
    lons = [round(lon0 + i * step, 2) for i in range(int((lon1 - lon0) / step) + 1)]
    lats = [round(lat0 + j * step, 2) for j in range(int((lat1 - lat0) / step) + 1)]
    pts = [(lo, la) for la in lats for lo in lons]
    cu, cv, wu, wv, times = [], [], [], [], None
    for s in range(0, len(pts), 60):
        chunk = pts[s:s + 60]
        p = {"latitude": ",".join(str(la) for _, la in chunk), "longitude": ",".join(str(lo) for lo, _ in chunk),
             "forecast_hours": hours, "timezone": "UTC"}
        m = as_list(get(MARINE, {**p, "hourly": "ocean_current_velocity,ocean_current_direction"}))
        a = as_list(get(FORECAST, {**p, "hourly": "wind_speed_10m,wind_direction_10m", "wind_speed_unit": "ms"}))
        for mm, aa in zip(m, a):
            times = times or aa["hourly"]["time"]
            sp = mm["hourly"].get("ocean_current_velocity") or [None] * hours
            di = mm["hourly"].get("ocean_current_direction") or [None] * hours
            ws, wd = aa["hourly"]["wind_speed_10m"], aa["hourly"]["wind_direction_10m"]
            # currents: km/h, direction the water flows TOWARDS; wind: m/s, direction it blows FROM
            cu.append([None if a_ is None or d_ is None else round(a_ / 3.6 * math.sin(math.radians(d_)), 3) for a_, d_ in zip(sp, di)])
            cv.append([None if a_ is None or d_ is None else round(a_ / 3.6 * math.cos(math.radians(d_)), 3) for a_, d_ in zip(sp, di)])
            wu.append([None if a_ is None or d_ is None else round(-a_ * math.sin(math.radians(d_)), 2) for a_, d_ in zip(ws, wd)])
            wv.append([None if a_ is None or d_ is None else round(-a_ * math.cos(math.radians(d_)), 2) for a_, d_ in zip(ws, wd)])
    return {"lons": lons, "lats": lats, "times": times, "units": "m/s", "current_u": cu, "current_v": cv, "wind_u": wu, "wind_v": wv,
            "note": "Row-major by latitude then longitude. Currents flow towards; wind vectors point downwind."}


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    json.dump({"issued": now, "source": "Open-Meteo Marine and Forecast APIs", "rows": outlook()},
              open(os.path.join(out, "outlook.json"), "w"), separators=(",", ":"))
    g = metgrid()
    g["issued"] = now
    json.dump(g, open(os.path.join(out, "metgrid.json"), "w"), separators=(",", ":"))
    if len(sys.argv) > 2:
        import shutil
        shutil.copyfile(os.path.join(out, "outlook.json"), os.path.join(sys.argv[2], "outlook.json"))
    print("ok", now)
