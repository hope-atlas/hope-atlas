"""Check every source link cited by HOPE Atlas's own content (not the IOM incident links,
which check_links.py handles): law guide, alert timelines and incident records, country cards,
licensed-image register. Writes data/source_status.json; the site marks links that fail
twice in a row as "link down" next to an archived-copy link.

Usage: python check_sources.py web/public/data
A failure is recorded, never deleted: fixing or replacing a source is a human decision.
"""
import datetime as dt, json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_links import check  # same HEAD-then-GET logic and User-Agent

FILES = ["law_actors.json", "timelines.json", "countries.json", "imagery.json", "response.json"]
URL = re.compile(r"https?://[^\s\"'<>]+")


def main(data_dir):
    urls = set()
    for f in FILES:
        p = os.path.join(data_dir, f)
        if os.path.exists(p):
            urls |= set(URL.findall(open(p, encoding="utf-8").read()))
    path = os.path.join(data_dir, "source_status.json")
    prev = json.load(open(path)) if os.path.exists(path) else {"links": {}}
    today = dt.date.today().isoformat()
    out = {}
    for u in sorted(urls):
        r = check(u)
        bad = r.get("ok") is False
        fails = prev["links"].get(u, {}).get("fails", 0) + 1 if bad else 0
        out[u] = {"ok": fails < 2, "status": r.get("code"), "fails": fails, "checked": today}
        time.sleep(0.5)
    json.dump({"checked": today, "links": out}, open(path, "w"), indent=0)
    down = [u for u, v in out.items() if not v["ok"]]
    print(f"{len(out)} source links checked; {len(down)} down")
    for u in down:
        print("DOWN", out[u]["status"], u)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "web/public/data")
