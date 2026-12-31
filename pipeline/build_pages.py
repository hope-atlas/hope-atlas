"""Build the pages that search engines read, from the data and the interface texts.

Run after each data update (see .github/workflows/update.yml). It writes, under web/public/:
  - index.html (English) with the interface text and the opening figures written into the page,
  - it.html, fr.html, es.html, ar.html: the same page in each language, at hopeatlas.info/it etc.,
  - i/<IOM id>.html: one page per recorded incident, with its facts written in (the interactive
    record then loads on the same page),
  - questions.html (+ questions-it.html etc.): plain answers to common questions, figures from the data,
  - sitemap.xml.
The JavaScript still renders everything as before; the written-in text is what a reader without
JavaScript, or a search engine, sees first. Nothing here invents content: every figure is computed
from data/incidents.json, every sentence comes from the interface texts or the questions file.
"""
import html
import json
import re
from datetime import date
from pathlib import Path

PUB = Path(__file__).resolve().parent.parent / "web" / "public"
SITE = "https://hopeatlas.info/"
LANGS = ["en", "it", "fr", "es", "ar"]
PAGE = {"en": "", "it": "it", "fr": "fr", "es": "es", "ar": "ar"}          # URL of each language's main page
QPAGE = {"en": "questions", "it": "questions-it", "fr": "questions-fr", "es": "questions-es", "ar": "questions-ar"}
LOCALE_SEP = {"en": (",", "."), "it": (".", ","), "fr": ("\u202f", ","), "es": (".", ","), "ar": (",", ".")}
MONTHS = {
    "en": "January February March April May June July August September October November December",
    "it": "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre",
    "fr": "janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
    "es": "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre",
    "ar": "يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر",
}

esc = lambda s: html.escape(str(s), quote=True)


def nf(n, lang):
    s = f"{int(round(n)):,}"
    th, _ = LOCALE_SEP[lang]
    if lang == "es" and abs(n) < 10000:
        return s.replace(",", "")
    return s.replace(",", th)


def pct(x, lang):
    v = f"{round(100 * x)}"
    return v + ("\u202f%" if lang in ("fr", "es") else "%")


def dlong(d, lang):
    y, m, dd = d.split("-")
    mon = MONTHS[lang].split()[int(m) - 1]
    dd = str(int(dd))
    if lang == "en":
        return f"{mon} {dd}, {y}"
    if lang == "es":  # Spanish writes "30 de diciembre de 2026", as the browser's own date format does
        return f"{dd} de {mon} de {y}"
    return f"{dd} {mon} {y}"


def fill(t, v):
    return re.sub(r"\{(\w+)\}", lambda m: str(v.get(m.group(1), m.group(0))), t)


def bake(page, d):
    """Write each plain data-i18n text into the element (only elements without child tags)."""
    def rep(m):
        key = m.group(4)
        val = d.get(key)
        if not isinstance(val, str) or "{" in val:
            return m.group(0)
        return m.group(1) + esc(val) + m.group(7)
    return re.sub(r'(<(\w+)([^>]*?)\sdata-i18n="([^"]+)"([^>]*)>)([^<]*)(</\2>)', rep, page)


def alternates(kind):
    """hreflang links: kind 'main' or 'questions'."""
    out = []
    for L in LANGS:
        url = SITE + (PAGE[L] if kind == "main" else QPAGE[L])
        out.append(f'<link rel="alternate" hreflang="{L}" href="{url}">')
    out.append(f'<link rel="alternate" hreflang="x-default" href="{SITE if kind == "main" else SITE + QPAGE["en"]}">')
    return "\n".join(out)


def set_head(page, lang, d, title, desc, canonical, alt):
    page = re.sub(r'<html lang="[^"]*" dir="[^"]*"(?: data-lang="[^"]*")?', f'<html lang="{lang}" dir="{d.get("dir", "ltr")}"' + (f' data-lang="{lang}"' if lang != "en" else ""), page, count=1)
    page = re.sub(r"<title>.*?</title>", f"<title>{esc(title)}</title>", page, count=1, flags=re.S)
    page = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{esc(desc)}">', page, count=1)
    page = re.sub(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{esc(title)}">', page, count=1)
    page = re.sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{esc(desc)}">', page, count=1)
    page = re.sub(r'<meta property="og:url" content="[^"]*">\n?', "", page)
    page = re.sub(r'<link rel="canonical" href="[^"]*">\n?', "", page)
    page = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', "", page)
    page = re.sub(r'<script type="application/ld\+json" id="ld">.*?</script>\n?', "", page, flags=re.S)
    head = f'<link rel="canonical" href="{canonical}">\n<meta property="og:url" content="{canonical}">\n' + (alt + "\n" if alt else "")
    return page.replace("</title>", "</title>\n" + head.rstrip("\n"), 1)


def stats(inc):
    tot = sum(r["total"] for r in inc)
    miss = sum(r["missing"] or 0 for r in inc)
    last = max(r["date"] for r in inc)
    return {"victims": tot, "incidents": len(inc), "missing_share": miss / tot if tot else 0, "last": last}


def main_pages(inc, dicts, st, ver):
    src = (PUB / "index.html").read_text()
    titles = {
        "en": "HOPE Atlas: migrant deaths and shipwrecks in the Mediterranean since 2014",
        "it": "HOPE Atlas: migranti morti e naufragi nel Mediterraneo dal 2014",
        "fr": "HOPE Atlas : migrants morts et naufrages en Méditerranée depuis 2014",
        "es": "HOPE Atlas: migrantes muertos y naufragios en el Mediterráneo desde 2014",
        "ar": "أطلس HOPE: وفيات المهاجرين وحوادث الغرق في البحر المتوسط منذ 2014",
    }
    for L in LANGS:
        d = dict(dicts["en"]); d.update(dicts[L])
        v = {"victims": nf(st["victims"], L), "incidents": nf(st["incidents"], L), "missing_share": pct(st["missing_share"], L),
             "last_year": st["last"][:4], "version": ver, "last_date": dlong(st["last"], L), "checked_date": dlong(st["checked"], L)}
        lede = fill(d["lede"], v)
        desc = lede if len(lede) < 300 else lede[:297] + "…"
        url = SITE + PAGE[L]
        page = set_head(src, L, d, titles[L], desc, url, alternates("main"))
        page = bake(page, d)
        page = page.replace('href="questions.html"', f'href="{QPAGE[L]}.html"')
        for k in ("tagline", "version", "lede"):
            page = re.sub(rf'(<[^>]*data-t="{k}"[^>]*>)[^<]*(</)', lambda m: m.group(1) + esc(fill(d[k], v)) + m.group(2), page, count=1)
        ld = {
            "@context": "https://schema.org", "@type": "Dataset",
            "name": "HOPE Atlas: Humanitarian Open Platform for Evidence on Mediterranean crossings",
            "description": dicts["en"]["lede"] and fill(dicts["en"]["lede"], {"victims": nf(st["victims"], "en"), "incidents": nf(st["incidents"], "en"), "missing_share": pct(st["missing_share"], "en")}),
            "url": SITE, "sameAs": "https://doi.org/10.5281/zenodo.25502696", "identifier": "https://doi.org/10.5281/zenodo.25502696",
            "inLanguage": LANGS, "license": "https://creativecommons.org/licenses/by/4.0/", "isAccessibleForFree": True,
            "creator": {"@type": "Organization", "name": "HOPE Atlas", "url": SITE},
            "isBasedOn": "https://missingmigrants.iom.int/",
            "keywords": ["migrant deaths", "Mediterranean", "shipwrecks", "search and rescue", "missing migrants", "migration"],
            "temporalCoverage": f"2014-01-01/{st['last']}",
            "spatialCoverage": {"@type": "Place", "name": "Mediterranean Sea"},
            "distribution": [{"@type": "DataDownload", "encodingFormat": "application/json", "contentUrl": SITE + "data/incidents.json"}],
        }
        page = page.replace("</head>", f'<script type="application/ld+json" id="ld">{json.dumps(ld, ensure_ascii=False)}</script>\n</head>', 1)
        (PUB / ("index.html" if L == "en" else f"{PAGE[L]}.html")).write_text(page)


def short_place(r):
    return (r.get("location") or "").split(" - ")[0].split(". ")[0].split(" (")[0][:90].strip()


def incident_pages(inc, dicts):
    src = (PUB / "incident.html").read_text()
    d = dicts["en"]
    out = PUB / "i"
    out.mkdir(exist_ok=True)
    keep = set()
    tpl = bake(src, d)
    tpl = tpl.replace("<head>", '<head>\n<base href="/">', 1)
    for r in inc:
        place = short_place(r)
        tot = r["total"]
        title = f"{dlong(r['date'], 'en')}: {nf(tot, 'en')} migrants dead or missing" + (f" · {place}" if place else "") + " · HOPE Atlas"
        bits = [f"IOM record {r['id']}: {nf(r['dead'] or 0, 'en')} dead and {nf(r['missing'] or 0, 'en')} missing"]
        if r.get("survivors"):
            bits.append(f"{nf(r['survivors'], 'en')} survivors")
        desc = ", ".join(bits) + f". {r.get('location') or r['corridor']}. {r['route']} Mediterranean route."
        if len(desc) > 300:
            desc = desc[:297] + "…"
        canon = f"{SITE}i/{r['id']}.html"
        page = set_head(tpl, "en", d, title, desc, canon, "")
        page = page.replace('<body class="incident-page">', f'<body class="incident-page" data-id="{esc(r["id"])}">', 1)
        page = page.replace('<span class="tag" id="inc-tag"></span>', f'<span class="tag" id="inc-tag">{esc(r["route"])} route · {esc(r["corridor"] or "")}</span>', 1)
        page = page.replace('<h1 id="inc-title"></h1>', f'<h1 id="inc-title">{esc(dlong(r["date"], "en"))}' + (f" · {esc(place)}" if place else "") + "</h1>", 1)
        sub = f"IOM record {r['id']} · source quality {r.get('quality_max') or '?'}/5" + (f" · {r['source']}" if r.get("source") else "")
        page = page.replace('<p class="m" id="inc-sub"></p>', f'<p class="m" id="inc-sub">{esc(sub)}</p>', 1)
        cells = "".join(f'<div><div class="v">{"–" if val is None else nf(val, "en")}</div><div class="l">{lab}</div></div>'
                        for val, lab in [(r["dead"], "dead"), (r["missing"], "missing"), (r.get("survivors"), "survivors"), (r.get("children"), "children")])
        page = page.replace('<div class="sel card" id="inc-stats"></div>', f'<div class="sel card" id="inc-stats">{cells}</div>', 1)
        story = (f"On {dlong(r['date'], 'en')}, the IOM Missing Migrants Project recorded {nf(r['dead'] or 0, 'en')} people dead and "
                 f"{nf(r['missing'] or 0, 'en')} missing in the Mediterranean: {r.get('location') or r['corridor']}. "
                 f"Route: {r['route']} Mediterranean ({r['corridor']}).")
        if r.get("cause"):
            story += f" Recorded cause: {r['cause']}."
        if r.get("source"):
            story += f" Reported by: {r['source']}."
        page = page.replace('<p id="inc-story"></p>', f'<p id="inc-story">{esc(story)}</p>', 1)
        (out / f"{r['id']}.html").write_text(page)
        keep.add(f"{r['id']}.html")
    for f in out.glob("*.html"):
        if f.name not in keep:
            f.unlink()
    return len(keep)


def question_pages(inc, st, dicts):
    Q = json.loads((PUB.parent.parent / "pipeline" / "questions.json").read_text())
    src = (PUB.parent.parent / "pipeline" / "templates" / "questions.html").read_text()
    from collections import Counter, defaultdict
    route = defaultdict(int); corr = defaultdict(int); month = defaultdict(int)
    for r in inc:
        route[r["route"]] += r["total"]; corr[r["corridor"]] += r["total"]; month[r["month"]] += r["total"]
    tot = st["victims"]
    cen = route["Central"] / tot
    top3 = sorted(corr.items(), key=lambda x: -x[1])[:3]
    wrecks = sorted(inc, key=lambda r: -r["total"])[:5]
    unk_origin = sum(1 for r in inc if not r.get("origin") or set(x.strip().lower() for x in r["origin"].split(",")) <= {"unknown", "mixed"}) / len(inc)
    hi_q = sum(r["total"] for r in inc if int(r.get("quality_max") or 0) >= 4) / tot
    years = defaultdict(int)
    for r in inc:
        years[r["year"]] += r["total"]
    worst_year = max(years.items(), key=lambda x: x[1])
    for L in LANGS:
        q = Q[L]
        v = {"victims": nf(tot, L), "incidents": nf(st["incidents"], L), "missing_share": pct(st["missing_share"], L),
             "last_date": dlong(st["last"], L), "central_share": pct(cen, L), "central": nf(route["Central"], L),
             "eastern": nf(route["Eastern"], L), "western": nf(route["Western"], L),
             "corr1": q.get("corr", {}).get(top3[0][0], top3[0][0]), "corr1_n": nf(top3[0][1], L),
             "corr2": q.get("corr", {}).get(top3[1][0], top3[1][0]), "corr2_n": nf(top3[1][1], L),
             "corr3": q.get("corr", {}).get(top3[2][0], top3[2][0]), "corr3_n": nf(top3[2][1], L),
             "worst_year": worst_year[0], "worst_year_n": nf(worst_year[1], L),
             "unk_origin": pct(unk_origin, L), "hi_q": pct(hi_q, L), "home": (PAGE[L] + ".html") if PAGE[L] else "./"}
        items, faq = [], []
        for it in q["items"]:
            ans = fill(it["a"], v)
            body = "".join(f"<p>{p}</p>" for p in ans.split("\n\n"))
            if it.get("list") == "wrecks":
                body += "<ol>" + "".join(
                    f'<li><a href="i/{esc(r["id"])}.html">{esc(dlong(r["date"], L))}</a>: {nf(r["total"], L)} {esc(q["dead_missing"])} · {esc(short_place(r))}</li>' for r in wrecks) + "</ol>"
            if it.get("more"):
                body += f'<p class="m"><a href="{esc(fill(it["more"][1], v))}">{esc(it["more"][0])} →</a></p>'
            items.append(f'<section class="sec card" id="{esc(it["id"])}"><h2>{esc(it["q"])}</h2>{body}</section>')
            faq.append({"@type": "Question", "name": it["q"], "acceptedAnswer": {"@type": "Answer", "text": re.sub(r"<[^>]+>", "", ans)}})
        page = src
        page = set_head(page, L, {"dir": "rtl" if L == "ar" else "ltr"}, q["title"], q["desc"], SITE + QPAGE[L], alternates("questions"))
        page = page.replace("<!--H1-->", esc(q["h1"])).replace("<!--INTRO-->", fill(q["intro"], v))
        page = page.replace("<!--ITEMS-->", "\n".join(items)).replace("<!--NOTE-->", fill(q["note"], v))
        page = page.replace("<!--NAV-->", " · ".join(f'<a href="{QPAGE[x]}.html" hreflang="{x}" lang="{x}">{n}</a>' for x, n in
                                                         [("en", "English"), ("it", "Italiano"), ("fr", "Français"), ("es", "Español"), ("ar", "العربية")]))
        page = page.replace("<!--BACK-->", f'<a href="{(PAGE[L] + ".html") if PAGE[L] else "./"}">{esc(q["back"])}</a>')
        page = page.replace("</head>", f'<script type="application/ld+json" id="ld">{json.dumps({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": faq}, ensure_ascii=False)}</script>\n</head>', 1)
        (PUB / f"{QPAGE[L]}.html").write_text(page)


def data_texts(inc):
    """data/tr/en.json: every English text shown from the data files, so pages in other languages can
    mark the ones that are not translated yet (see H.trPass in common.js)."""
    skip = {"src", "url", "sources", "id", "ids", "incident_id", "re", "k", "s", "label", "when", "date"}
    out = []
    def walk(o):
        if isinstance(o, str):
            t = o.strip()
            if len(t) >= 4 and " " in t and not t.startswith("http"):
                out.append(t)
        elif isinstance(o, list):
            for x in o: walk(x)
        elif isinstance(o, dict):
            for k, v in o.items():
                if k not in skip: walk(v)
    for f in ("help_chain", "ngos", "response", "law_actors", "countries", "investigations", "timelines", "departures"):
        p = PUB / "data" / f"{f}.json"
        if p.exists(): walk(json.loads(p.read_text()))
    for r in inc:
        for k in ("location", "cause"):
            if r.get(k): walk(r[k])
    (PUB / "data" / "tr").mkdir(exist_ok=True)
    texts = sorted(set(out))
    (PUB / "data" / "tr" / "en.json").write_text(json.dumps(texts, ensure_ascii=False))
    return len(texts)


def sitemap(inc):
    urls = [SITE + PAGE[L] for L in LANGS] + [SITE + QPAGE[L] for L in LANGS]
    urls += [SITE + p for p in ("about.html", "methods.html", "privacy.html")]
    urls += [f"{SITE}i/{r['id']}.html" for r in sorted(inc, key=lambda r: r["date"], reverse=True)]
    body = "".join(f"  <url><loc>{esc(u)}</loc></url>\n" for u in urls)
    (PUB / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + "</urlset>\n")
    return len(urls)


def main():
    incf = json.loads((PUB / "data/incidents.json").read_text())
    inc = incf["rows"]
    # the date the IOM file was last downloaded, shown next to the latest incident date
    checked = next((m["value"][:10] for m in incf.get("meta", []) if m.get("label") == "Downloaded"), None)
    dicts = {L: json.loads((PUB / f"i18n/{L}.json").read_text()) for L in LANGS}
    ver = "1.0"
    m = re.search(r"version:\s*'([\d.]+)'", (PUB / "site.js").read_text())
    if m:
        ver = m.group(1)
    st = stats(inc)
    st["checked"] = checked or st["last"]
    main_pages(inc, dicts, st, ver)
    n = incident_pages(inc, dicts)
    question_pages(inc, st, dicts)
    u = sitemap(inc)
    nt = data_texts(inc)
    print(f"pages: 5 main, {n} incidents, 5 question pages; sitemap {u} addresses; {nt} data texts listed")


if __name__ == "__main__":
    main()
