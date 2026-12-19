"""HOPE Atlas weekly update: IOM records, safety checks, then hotspots.

Builds the new incidents.json in a temporary folder and replaces the published
one only if the change looks normal. Stops (exit code 2, nothing replaced) when
more than 20 records disappear or the total of dead and missing falls by more
than 10%: IOM may have changed its file, or the download may be broken.

Usage: python weekly_update.py PUBLIC_DATA_DIR
"""
import csv, json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from prepare_data import build  # noqa: E402

MAX_REMOVED = 20
MAX_DROP = 0.10


def write_flagged(incidents, out):
    """Records whose coordinates contradict their route: counted in totals, left off the map, listed here for checking with IOM."""
    rows = [r for r in json.load(open(incidents, encoding="utf-8"))["rows"] if r["coord_flag"]]
    cols = ["id", "date", "route", "country", "location", "lat", "lon", "total", "url"]
    with open(out, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def main(pub):
    current = os.path.join(pub, "incidents.json")
    with tempfile.TemporaryDirectory() as tmp:
        c = build(tmp, current if os.path.exists(current) else None)
        removed, before = len(c.get("removed", [])), c.get("victims_before")
        summary = {"incidents": c["incidents"], "victims": c["victims"], "added": len(c.get("added", [])),
                   "removed": removed, "revised": len(c.get("revised", [])), "victims_before": before}
        print(json.dumps(summary))
        if removed > MAX_REMOVED or (before and c["victims"] < before * (1 - MAX_DROP)):
            print("STOPPED: the change is larger than expected; the published data were not replaced.", file=sys.stderr)
            return 2
        for f in ("incidents.json", "changes.json"):
            shutil.copyfile(os.path.join(tmp, f), os.path.join(pub, f))
    write_flagged(current, os.path.join(pub, "position_errors.csv"))
    subprocess.run([sys.executable, os.path.join(HERE, "hotspots.py"), current, os.path.join(pub, "hotspots.json")], check=True)
    return 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["--flagged-only"]:
        write_flagged(os.path.join(sys.argv[2], "incidents.json"), os.path.join(sys.argv[2], "position_errors.csv"))
        sys.exit(0)
    sys.exit(main(sys.argv[1]))
