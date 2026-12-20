"""HOPE Atlas: check the source links of IOM incident records.

Many IOM records link to news through short links (bit.ly, reut.rs, apne.ws) or to
pages that have since moved. This script follows each link and records whether it
still answers, with the date of the check, in data/link_status.json:

    {"checked": "2026-12-22", "links": {"<url>": {"ok": true|false, "code": 200, "final": "<url>", "checked": "2026-12-22"}}}

The site then marks dead links as "no longer online (checked <date>)" and always
offers the Internet Archive's copies. Links are checked politely (one host at a
time, a short pause between requests) and at most MAX_PER_RUN per run, oldest
checks first, so the whole list is refreshed over a few weeks.

Usage: python check_links.py PUBLIC_DATA_DIR
"""
import datetime as dt, json, os, re, sys, time, urllib.request, urllib.error

MAX_PER_RUN = 600
UA = "HOPE-Atlas-linkcheck/1.0 (+non-commercial humanitarian atlas)"


def split_urls(s):
    return [u for u in re.split(r"[,\s]+", s or "") if re.match(r"https?://", u)]


def check(url):
    for method in ("HEAD", "GET"):
        req = urllib.request.Request(url, method=method, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return {"ok": r.status < 400, "code": r.status, "final": r.geturl()}
        except urllib.error.HTTPError as e:
            if method == "HEAD" and e.code in (403, 405, 429, 501):
                continue  # some sites refuse HEAD: try GET
            return {"ok": e.code not in (404, 410), "code": e.code, "final": url}  # 403/429 = blocked, not proven dead
        except Exception as e:  # DNS failure, timeout, TLS: the host is gone or unreachable
            if method == "HEAD":
                continue
            return {"ok": False, "code": None, "final": url, "error": type(e).__name__}
    return {"ok": None, "code": None, "final": url}


def main(pub):
    rows = json.load(open(os.path.join(pub, "incidents.json"), encoding="utf-8"))["rows"]
    path = os.path.join(pub, "link_status.json")
    old = json.load(open(path)) if os.path.exists(path) else {"links": {}}
    links = old.get("links", {})
    urls = sorted({u for r in rows for u in split_urls(r.get("url"))}, key=lambda u: links.get(u, {}).get("checked", ""))
    today = dt.date.today().isoformat()
    for i, u in enumerate(urls[:MAX_PER_RUN]):
        links[u] = {**check(u), "checked": today}
        time.sleep(0.5)
    keep = {u for r in rows for u in split_urls(r.get("url"))}
    out = {"checked": today, "links": {u: v for u, v in links.items() if u in keep}}
    json.dump(out, open(path, "w"), separators=(",", ":"))
    dead = sum(1 for v in out["links"].values() if v.get("ok") is False)
    print(json.dumps({"checked_now": min(len(urls), MAX_PER_RUN), "known": len(out["links"]), "dead": dead}))


if __name__ == "__main__":
    main(sys.argv[1])
