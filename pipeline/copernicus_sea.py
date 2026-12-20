"""HOPE Atlas: high-resolution sea data from the EU Copernicus Marine Service.

Replaces the coarse global data where Copernicus is better:
  - waves: Mediterranean wave model (Med-WAV), hourly, 1/24 degree (~4.6 km),
    analysis and forecast corrected with satellite wave heights
    (product MEDSEA_ANALYSISFORECAST_WAV_006_017, DOI 10.48670/mds-00373);
  - currents: Mediterranean physics model, hourly, 1/24 degree
    (product MEDSEA_ANALYSISFORECAST_PHY_006_013);
  - history: Mediterranean wave reanalysis, hourly, 1/24 degree, 1985 onward
    (product MEDSEA_MULTIYEAR_WAV_006_012, DOI 10.25423/cmcc/medsea_multiyear_wav_006_012).
Wind and air temperature still come from Open-Meteo (ECMWF): Copernicus Marine
does not forecast wind, and the wave reanalysis is itself driven by ERA5 winds.

Login: the Copernicus Marine Toolbox reads COPERNICUSMARINE_SERVICE_USERNAME and
COPERNICUSMARINE_SERVICE_PASSWORD from the environment. Keep them as GitHub
secrets or server environment variables. Never put them in this repository.

Modes
  python copernicus_sea.py forecast OUTDIR [PUBLIC_DATA_DIR]
      outlook.json (4 days per corridor point; waves from Med-WAV) and
      metgrid.json (72 h, 0.25-degree grid; currents from the Med physics model).
      Falls back to forecast.py (Open-Meteo) for anything Copernicus cannot give.
  python copernicus_sea.py history WEATHER_DAYS_CSV OUTDIR
      Daily maximum wave height from the 1/24-degree reanalysis for every
      incident day and control day, compared with ERA5. Resumable (cache file).
  python copernicus_sea.py check
      Confirms the login works and the dataset ids below still exist.

Credit line required by Copernicus: "E.U. Copernicus Marine Service Information".
"""
import json, math, os, sys, datetime as dt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forecast as om  # Open-Meteo fallback and shared corridor points / hazard rules

# Dataset ids. `check` verifies them against the live catalogue before any run.
WAV_FORECAST = ("MEDSEA_ANALYSISFORECAST_WAV_006_017", "cmems_mod_med_wav_anfc_4.2km_PT1H-i")
CUR_FORECAST = ("MEDSEA_ANALYSISFORECAST_PHY_006_013", "cmems_mod_med_phy-cur_anfc_4.2km_PT1H-m")
WAV_HISTORY = ("MEDSEA_MULTIYEAR_WAV_006_012", "cmems_mod_med_wav_my_4.2km_PT1H-i")
WAV_INTERIM = ("MEDSEA_MULTIYEAR_WAV_006_012", "cmems_mod_med_wav_myint_4.2km_PT1H-i")
CREDIT = "E.U. Copernicus Marine Service Information"
HALF = 0.06  # search half-width in degrees around a point, so coastal points find sea cells


def cm():
    try:
        import copernicusmarine
    except ImportError:
        sys.exit("install the toolbox: pip install copernicusmarine xarray")
    if not os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME"):
        raise RuntimeError("no Copernicus login in the environment")
    return copernicusmarine


def check():
    c = cm()
    bad = []
    for product, ds in (WAV_FORECAST, CUR_FORECAST, WAV_HISTORY, WAV_INTERIM):
        cat = c.describe(product_id=product, disable_progress_bar=True)
        ids = {d.dataset_id for p in cat.products for d in p.datasets}
        print(product, "OK" if ds in ids else "MISSING " + ds, "| available:", ", ".join(sorted(ids)))
        if ds not in ids:
            bad.append(ds)
    if bad:
        sys.exit("dataset ids changed: update the constants at the top of copernicus_sea.py")


def open_ds(ds_id, variables, box, t0, t1):
    lon0, lon1, lat0, lat1 = box
    return cm().open_dataset(dataset_id=ds_id, variables=variables,
                             minimum_longitude=lon0, maximum_longitude=lon1,
                             minimum_latitude=lat0, maximum_latitude=lat1,
                             start_datetime=t0, end_datetime=t1)


def daily_wave_max(ds, lon, lat, day):
    """Highest significant wave height (VHM0) in the 24 h of `day` near (lon, lat); None on land."""
    sub = ds["VHM0"].sel(longitude=slice(lon - HALF, lon + HALF), latitude=slice(lat - HALF, lat + HALF),
                         time=slice(f"{day}T00:00", f"{day}T23:59"))
    v = float(sub.max(skipna=True).values) if sub.size else float("nan")
    return None if math.isnan(v) else round(v, 2)


# ---------------------------------------------------------------- forecast
def forecast(out, public=None):
    now = dt.datetime.now(dt.timezone.utc)
    issued = now.strftime("%Y-%m-%dT%H:%MZ")
    rows = om.outlook()  # wind, gusts, cold from Open-Meteo; waves replaced below
    src = "Waves: Copernicus Marine Med-WAV 1/24 deg (" + CREDIT + "). Wind and temperature: Open-Meteo (ECMWF)."
    try:
        t0, t1 = now.strftime("%Y-%m-%dT00:00:00"), (now + dt.timedelta(days=4)).strftime("%Y-%m-%dT00:00:00")
        lons = [r["lon"] for r in rows]; lats = [r["lat"] for r in rows]
        box = (min(lons) - 0.2, max(lons) + 0.2, min(lats) - 0.2, max(lats) + 0.2)
        w = open_ds(WAV_FORECAST[1], ["VHM0"], box, t0, t1)
        for r in rows:
            r["wave_max_om_m"] = r["wave_max_m"]
            v = daily_wave_max(w, r["lon"], r["lat"], r["date"])
            if v is not None:
                r["wave_max_m"] = v
            r["hazard"] = om.hazard(r["wave_max_m"], r["wind_max_kmh"], r["gust_max_kmh"])
    except Exception as e:  # noqa: BLE001 - keep the site working on Open-Meteo alone
        print("Copernicus waves failed, keeping Open-Meteo:", e)
        src = "Open-Meteo Marine and Forecast APIs (Copernicus unavailable for this run)"
    os.makedirs(out, exist_ok=True)
    json.dump({"issued": issued, "source": src, "rows": rows},
              open(os.path.join(out, "outlook.json"), "w"), separators=(",", ":"))
    if public:
        import shutil
        shutil.copyfile(os.path.join(out, "outlook.json"), os.path.join(public, "outlook.json"))

    # metgrid: 0.25-degree grid (4x finer than before); currents averaged from the 1/24-degree model
    step = 0.25
    g = om.metgrid(step=step)  # wind from Open-Meteo at the same points; currents replaced below
    g["current_source"] = "Open-Meteo"
    try:
        lon0, lon1, lat0, lat1 = g["lons"][0], g["lons"][-1], g["lats"][0], g["lats"][-1]
        t0 = g["times"][0] + ":00"; t1 = g["times"][-1] + ":00"
        c = open_ds(CUR_FORECAST[1], ["uo", "vo"], (lon0 - step, lon1 + step, lat0 - step, lat1 + step), t0, t1)
        c = c.isel(depth=0) if "depth" in c.dims else c
        cu, cv = [], []
        for la in g["lats"]:
            for lo in g["lons"]:
                cell = c.sel(longitude=slice(lo - step / 2, lo + step / 2), latitude=slice(la - step / 2, la + step / 2))
                u = cell["uo"].mean(dim=["longitude", "latitude"], skipna=True).values
                v = cell["vo"].mean(dim=["longitude", "latitude"], skipna=True).values
                cu.append([None if math.isnan(x) else round(float(x), 3) for x in u][:len(g["times"])])
                cv.append([None if math.isnan(x) else round(float(x), 3) for x in v][:len(g["times"])])
        g["current_u"], g["current_v"] = cu, cv
        g["current_source"] = "Copernicus Marine Med physics 1/24 deg, averaged to 0.25 deg (" + CREDIT + ")"
    except Exception as e:  # noqa: BLE001
        print("Copernicus currents failed, keeping Open-Meteo:", e)
    g["issued"] = issued
    json.dump(g, open(os.path.join(out, "metgrid.json"), "w"), separators=(",", ":"))
    print("ok", issued, src)


# ---------------------------------------------------------------- history
def history(csv_path, out):
    import pandas as pd
    from scipy.stats import mannwhitneyu, spearmanr
    days = pd.read_csv(csv_path)
    cache = os.path.join(out, ".cmems_wave_cache.jsonl")
    done = {}
    if os.path.exists(cache):
        for line in open(cache):
            d = json.loads(line); done[(d["lat"], d["lon"], d["ymd"])] = d["wave_cmems"]
    todo = days[[(r.lat, r.lon, r.ymd) not in done for r in days.itertuples()]]
    print(len(days), "place-days,", len(todo), "to fetch")
    if len(todo):
        box = (-6.5, 36.5, 30.2, 46.0)
        ds_my = open_ds(WAV_HISTORY[1], ["VHM0"], box, "2014-01-01T00:00:00", None)
        last = str(ds_my.time.values[-1])[:10]
        ds_int = None
        with open(cache, "a") as f:
            for r in todo.itertuples():
                ds = ds_my
                if r.ymd > last:
                    ds_int = ds_int or open_ds(WAV_INTERIM[1], ["VHM0"], box, last, None)
                    ds = ds_int
                v = daily_wave_max(ds, r.lon, r.lat, r.ymd)
                done[(r.lat, r.lon, r.ymd)] = v
                f.write(json.dumps({"lat": r.lat, "lon": r.lon, "ymd": r.ymd, "wave_cmems": v}) + "\n"); f.flush()
    days["wave_cmems"] = [done.get((r.lat, r.lon, r.ymd)) for r in days.itertuples()]
    days.to_csv(os.path.join(out, "weather_days_cmems.csv"), index=False)

    ok = days.dropna(subset=["wave", "wave_cmems"])
    inc, ctl = ok[ok.kind == "inc"], ok[ok.kind != "inc"]
    rho = spearmanr(ok.wave, ok.wave_cmems).statistic
    med = lambda s: round(float(s.median()), 2)
    share = lambda s, lo, hi=99: round(100 * float(((s >= lo) & (s < hi)).mean()), 1)
    summary = {
        "source": "Copernicus Marine Mediterranean wave reanalysis, 1/24 degree (" + CREDIT + ")",
        "n_incident_days": int(len(inc)), "n_control_days": int(len(ctl)),
        "n_missing": int(len(days) - len(ok)),
        "median_wave_incident_m": med(inc.wave_cmems), "median_wave_control_m": med(ctl.wave_cmems),
        "mann_whitney_p": round(float(mannwhitneyu(inc.wave_cmems, ctl.wave_cmems).pvalue), 4),
        "waves_ge_1_25m_pct": {"incident": share(inc.wave_cmems, 1.25), "control": share(ctl.wave_cmems, 1.25)},
        "waves_ge_2_5m_pct": {"incident": share(inc.wave_cmems, 2.5), "control": share(ctl.wave_cmems, 2.5)},
        "agreement_with_era5": {"spearman_rho": round(float(rho), 3),
                                "median_difference_m": med(ok.wave_cmems - ok.wave),
                                "share_cmems_higher_pct": round(100 * float((ok.wave_cmems > ok.wave).mean()), 1)},
    }
    json.dump(summary, open(os.path.join(out, "weather_summary_cmems.json"), "w"), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "check":
        check()
    elif mode == "forecast":
        forecast(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
    elif mode == "history":
        history(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)
