"""HOPE Atlas: departure points stated in IOM incident descriptions.

Reads data/incidents.json and keeps only explicit departure wording in the IOM
"Location of Incident" text ("departed from Zuwara", "left from Sabratha",
"set off from Bodrum", "after departure from Tobruk", "sailed from Misrata").
The named place is matched against a list of departure towns and ports
(coordinates are the town centre, approximate). If only a country is named
("departed from Libya"), the country is kept and no point is drawn.
Nothing is guessed from the incident position.

Writes data/departures.json: {id: {place, country, lon, lat, quote}}
Usage: python departures.py web/public/data
"""
import json, os, re, sys, unicodedata

# name, aliases, country, lon, lat
PLACES = [
    ("Zuwara", ["zuwarah", "zuara", "zwara"], "Libya", 12.08, 32.93),
    ("Sabratha", ["sabratah", "sabrata"], "Libya", 12.49, 32.79),
    ("Zawiya", ["zawia", "az zawiyah", "zawiyah", "zawya", "azzawiyah"], "Libya", 12.73, 32.76),
    ("Tripoli", [], "Libya", 13.19, 32.90),
    ("Garabulli", ["garabouli", "garabouli", "castelverde", "al qarabulli"], "Libya", 13.73, 32.77),
    ("Tajoura", ["tajura"], "Libya", 13.36, 32.88),
    ("Khoms", ["al khums", "homs"], "Libya", 14.27, 32.65),
    ("Zliten", [], "Libya", 14.57, 32.47),
    ("Misrata", ["misurata", "misratah"], "Libya", 15.09, 32.38),
    ("Sirte", [], "Libya", 16.59, 31.21),
    ("Benghazi", [], "Libya", 20.07, 32.12),
    ("Derna", [], "Libya", 22.64, 32.77),
    ("Tobruk", ["tubruq"], "Libya", 23.96, 32.08),
    ("Abu Kammash", ["abu kamash"], "Libya", 11.82, 33.08),
    ("Zarzis", [], "Tunisia", 11.11, 33.50),
    ("Sfax", [], "Tunisia", 10.76, 34.74),
    ("Kerkennah", ["kerkenah", "kerkenna"], "Tunisia", 11.25, 34.70),
    ("Mahdia", [], "Tunisia", 11.06, 35.50),
    ("Monastir", [], "Tunisia", 10.83, 35.77),
    ("Sousse", [], "Tunisia", 10.64, 35.83),
    ("Nabeul", [], "Tunisia", 10.74, 36.45),
    ("Kelibia", [], "Tunisia", 11.09, 36.85),
    ("Bizerte", [], "Tunisia", 9.87, 37.27),
    ("Gabes", ["gabès"], "Tunisia", 10.10, 33.88),
    ("Annaba", [], "Algeria", 7.77, 36.90),
    ("Chetaibi", [], "Algeria", 7.38, 37.07),
    ("Skikda", [], "Algeria", 6.91, 36.88),
    ("Algiers", ["alger"], "Algeria", 3.06, 36.75),
    ("Boumerdes", ["boumerdès"], "Algeria", 3.48, 36.76),
    ("Tipaza", [], "Algeria", 2.45, 36.59),
    ("Cherchell", [], "Algeria", 2.19, 36.61),
    ("Tenes", ["ténès"], "Algeria", 1.31, 36.51),
    ("Mostaganem", ["mosteganem", "mostganem"], "Algeria", 0.09, 35.93),
    ("Dellys", [], "Algeria", 3.91, 36.91),
    ("Béjaïa", ["bejaia", "bejaïa", "bougie"], "Algeria", 5.06, 36.75),
    ("Boudouaou El Bahri", ["boudouaou-el-bahri", "boudouaou el bahri"], "Algeria", 3.43, 36.77),
    ("Réghaïa", ["reghaia", "réghaia"], "Algeria", 3.34, 36.74),
    ("Ceuta", [], "Spain (Ceuta)", -5.32, 35.89),
    ("Bni Chiker", ["beni chiker"], "Morocco", -2.98, 35.31),
    ("Salloum", ["sallum", "as sallum"], "Egypt", 25.15, 31.55),
    ("Oran", [], "Algeria", -0.64, 35.70),
    ("Ain Temouchent", ["aïn témouchent", "ain témouchent"], "Algeria", -1.14, 35.30),
    ("Ghazaouet", [], "Algeria", -1.86, 35.09),
    ("Nador", [], "Morocco", -2.93, 35.17),
    ("Boudinar", [], "Morocco", -3.64, 35.15),
    ("Bouyafar", ["bouyafer"], "Morocco", -3.04, 35.29),
    ("Al Hoceima", ["alhucemas", "al-hoceima", "hoceima"], "Morocco", -3.93, 35.25),
    ("Tetouan", ["tétouan"], "Morocco", -5.37, 35.57),
    ("Tangier", ["tangiers", "tanger", "cap spartel", "cape spartel"], "Morocco", -5.81, 35.77),
    ("Asilah", ["assilah"], "Morocco", -6.03, 35.47),
    ("Larache", [], "Morocco", -6.16, 35.19),
    ("Bodrum", [], "Türkiye", 27.43, 37.03),
    ("Çeşme", ["cesme"], "Türkiye", 26.30, 38.32),
    ("Izmir", ["i̇zmir"], "Türkiye", 27.14, 38.42),
    ("Ayvalık", ["ayvalik"], "Türkiye", 26.69, 39.32),
    ("Dikili", [], "Türkiye", 26.89, 39.07),
    ("Kuşadası", ["kusadasi"], "Türkiye", 27.26, 37.86),
    ("Didim", [], "Türkiye", 27.27, 37.37),
    ("Marmaris", [], "Türkiye", 28.27, 36.85),
    ("Datça", ["datca"], "Türkiye", 27.69, 36.73),
    ("Fethiye", [], "Türkiye", 29.12, 36.62),
    ("Antalya", [], "Türkiye", 30.71, 36.88),
    ("Mersin", [], "Türkiye", 34.64, 36.80),
    ("Tartus", ["tartous"], "Syria", 35.89, 34.89),
    ("Latakia", [], "Syria", 35.78, 35.52),
    ("Tripoli (Lebanon)", [], "Lebanon", 35.83, 34.44),
    ("Alexandria", [], "Egypt", 29.92, 31.20),
    ("Damietta", [], "Egypt", 31.81, 31.42),
    ("Rosetta", ["rashid"], "Egypt", 30.42, 31.40),
    ("Patras", [], "Greece", 21.73, 38.25),
    ("Igoumenitsa", [], "Greece", 20.27, 39.50),
]
COUNTRIES = {"libya": "Libya", "tunisia": "Tunisia", "algeria": "Algeria", "morocco": "Morocco", "turkey": "Türkiye",
             "türkiye": "Türkiye", "turkiye": "Türkiye", "egypt": "Egypt", "lebanon": "Lebanon", "syria": "Syria", "syrian arab republic": "Syria",
             "greece": "Greece", "cyprus": "Cyprus"}
VERB = re.compile(r"\b(?:departed|departing|departure|left|leaving|set off|set sail|sailed|embarked|setting off)\b"
                  r"(?:[^.;()]{0,45}?\b(?:from|out of|off)\b)?\s+(?:the\s+(?:port|coasts?|beach|shores?)\s+(?:of\s+)?)?([^.;()–]+)", re.I)
UNSURE = re.compile(r"\b(?:potentially|possibly|likely|probably|assumed|believed|reportedly)\b", re.I)


def norm(s):
    s = unicodedata.normalize("NFKD", s.lower())
    return "".join(c for c in s if not unicodedata.combining(c))


INDEX = []
for name, aliases, country, lon, lat in PLACES:
    for a in [name] + aliases:
        INDEX.append((norm(a.split(" (")[0]), name, country, lon, lat))
INDEX.sort(key=lambda x: -len(x[0]))  # longest names first


def find(text):
    for m in VERB.finditer(text or ""):
        tail = norm(m.group(1))
        tail = re.split(r"\b(?:on \d|en route|bound|heading|towards|toward|for|to|and|but|with|after|at around|at about|before|where)\b", tail)[0]
        for key, name, country, lon, lat in INDEX:
            if re.search(r"\b" + re.escape(key) + r"\b", tail):
                if name == "Tripoli" and "lebanon" in tail:
                    continue
                if key == "tripoli" and "lebanon" in tail:
                    name, country, lon, lat = "Tripoli (Lebanon)", "Lebanon", 35.83, 34.44
                return {"place": name, "country": country, "lon": lon, "lat": lat, "quote": m.group(0).strip()[:120],
                        "uncertain": bool(UNSURE.search(m.group(0)))}
        for key, country in COUNTRIES.items():
            if re.search(r"\b" + key + r"\b", tail):
                return {"place": None, "country": country, "lon": None, "lat": None, "quote": m.group(0).strip()[:120],
                        "uncertain": bool(UNSURE.search(m.group(0)))}
    return None


def main(data_dir):
    rows = json.load(open(os.path.join(data_dir, "incidents.json")))["rows"]
    out = {}
    for r in rows:
        d = find(r.get("location"))
        if d:
            out[r["id"]] = d
    pts = sum(1 for d in out.values() if d["place"])
    json.dump({"about": "Departure points stated in IOM incident descriptions; town coordinates are approximate. Built by pipeline/departures.py.",
               "incidents": out}, open(os.path.join(data_dir, "departures.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out)} incidents with a stated departure: {pts} with a town, {len(out) - pts} with a country only")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "web/public/data")
