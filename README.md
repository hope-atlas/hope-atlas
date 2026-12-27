# HOPE Atlas

**Humanitarian Open Platform for Evidence on Mediterranean crossings**

An open, non-commercial atlas of recorded migrant deaths in the Mediterranean since 2014: routes and corridors, hotspots, seasons, data quality and unrecorded deaths, the law of rescue at sea, and emergency contacts. In English, Italian, French, Spanish and Arabic.

Live at **https://hopeatlas.info**. [![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25502696.svg)](https://doi.org/10.5281/zenodo.25502696)

The site is static: it is served by Cloudflare (Workers static assets, settings in `wrangler.jsonc`, which publishes only `web/public/`) and runs on any static host with no server, no cookies and no third-party services. On hopeatlas.info, visits are counted with Cloudflare Web Analytics (cookie-free, aggregate; see the privacy page).

| Folder | Contents |
|---|---|
| `web/public/` | The atlas (`index.html`), About, Methods and Privacy pages, data, translations (`i18n/`) |
| `web/public/demo/` | A demo of the responder console, running on **invented** sea-state, current and case data and the real public IOM records |
| `pipeline/` | `weekly_update.py` (IOM records → corridors, flags, hotspots, with safety checks), `forecast.py` (Open-Meteo sea-state outlook), `make_demo.py` (demo data) |
| `.github/workflows/update.yml` | Weekly data update and daily sea-state outlook, committed automatically |

## What it contains

- An interactive map and timeline of every incident recorded by the IOM Missing Migrants Project in the Mediterranean since 2014, with search, filters and a page for each incident (`/i/<IOM id>.html`).
- Where and when people die, why crossings are so deadly, what happens after the sea (rescue, reception, the law of rescue at sea), where the chain of help broke down in reconstructed wrecks, and who else helps at sea.
- A planning view of trends, sea conditions and context, and questions and answers in five languages.
- `pipeline/build_pages.py` rebuilds the language pages, incident pages, questions pages and sitemap after each data update.

## Run it locally

```bash
cd web/public && python3 -m http.server 8000
```

Open http://localhost:8000 and http://localhost:8000/demo/.

## Update the data

```bash
pip install pandas numpy
python pipeline/weekly_update.py web/public/data      # IOM records and hotspots; stops if the change looks wrong
python pipeline/forecast.py /tmp/private web/public/data   # sea-state outlook (the hourly grid in /tmp/private is for the console only)
```

## Principles

Nothing on this site can locate a boat at sea today. No photos or videos of victims are shown; links to original reports stay hidden until the reader chooses to see them. Every figure is a minimum. Translations are drafts until reviewed by native speakers; English is authoritative. Not legal advice. See `web/public/about.html` and `web/public/methods.html`.

## Licences and citation

Code: MIT (`LICENSE`). Derived data and texts: CC BY 4.0 (`LICENSE-DATA.md`). Underlying records: IOM Missing Migrants Project. Citation: `CITATION.cff`. DOI (all versions): [10.5281/zenodo.25502696](https://doi.org/10.5281/zenodo.25502696). Each GitHub release is archived on Zenodo with its own DOI by `.github/workflows/zenodo.yml`.
