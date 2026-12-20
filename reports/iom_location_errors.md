# Possible location errors in IOM Missing Migrants records

Draft for review. It is meant for IOM's Missing Migrants Project (contact form on missingmigrants.iom.int) and has not been sent.

The atlas flags 41 records whose coordinates contradict their own route or description. They are counted in all totals but left off the map. The two clearest cases are below; the full list is in web/public/data/position_errors.csv.

## 2021.MMP0311
- Description: "Unspecified location in the Strait of Gibraltar - departure from Ceuta, Spain" (Western route)
- Coordinates: 33.015, 12.549, which is off western Libya, about 1,700 km away

## 2023.MMP1341
- Description: "The boat set off from Zuwara, Libya and the death occurred on board on the way to Lampedusa, Italy" (Central route)
- Coordinates: 34.286, -12.347, in the Atlantic. With the longitude sign reversed (12.347) the point falls between Zuwara and Lampedusa, so the minus sign is the likely error.

We have not changed IOM's data; we only keep these points off the map until IOM confirms.
