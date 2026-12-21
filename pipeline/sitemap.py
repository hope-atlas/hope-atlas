"""Write web/public/sitemap.xml: the main pages plus every incident with a full record or an investigation."""
import json
from pathlib import Path

PUB = Path(__file__).resolve().parent.parent / "web" / "public"
SITE = "https://hopeatlas.info/"


def main():
    tl = [e["incident_id"] for e in json.loads((PUB / "data/timelines.json").read_text())["entries"]]
    inv = [i for it in json.loads((PUB / "data/investigations.json").read_text())["items"] for i in it["incidents"]]
    urls = [SITE, SITE + "about.html", SITE + "methods.html", SITE + "privacy.html"]
    urls += [SITE + "incident.html?id=" + i for i in sorted(set(tl + inv))]
    body = "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls)
    (PUB / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                                     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + "</urlset>\n")
    print(f"sitemap: {len(urls)} addresses")


if __name__ == "__main__":
    main()
