"""Builds web/public/data/response.json: who acts before, during and after a crossing,
outcomes at sea per year, arrival-country procedures with dated policies, recognition rates.
Every statement carries source ids; every source was retrieved and read when this file was written.
Run: python pipeline/build_response.py"""
import json
S = {
 "iom_ly25": ["Agenzia Nova (IOM Libya maritime update), Jan 2026","https://www.agenzianova.com/en/news/libia-oltre-27-100-migranti-intercettati-e-riportati-a-terra-nel-corso-del-2025/"],
 "iom_ly24": ["Libya Observer (IOM), Jan 2025","https://libyaobserver.ly/inbrief/libyan-coast-guard-intercepted-about-28000-immigrants-during-2024-iom-says"],
 "aida_it_sea": ["AIDA Italy: access to territory (2025 update)","https://asylumineurope.org/reports/country/italy/asylum-procedure/access-procedure-and-registration/access-territory-and-push-backs/"],
 "bl_jun26": ["borderline-europe, Central Mediterranean Info, July 2026","https://www.borderline-europe.de/sites/default/files/projekte_files/July_2026_CMI..pdf"],
 "bl_aug26": ["borderline-europe, Central Mediterranean Info, August 2026","https://www.borderline-europe.de/sites/default/files/projekte_files/2026_CMI_August_ENG.pdf"],
 "sw_fs": ["Sea-Watch factsheet, July–December 2025","https://sea-watch.org/wp-content/uploads/2026/02/Sea-Watch-Factsheet-July-December-2025.pdf"],
 "fra26": ["EU Fundamental Rights Agency, SAR update June 2026","https://fra.europa.eu/ga/publication/2026/search-and-rescue-operations-central-mediterranean-and-fundamental-rights-june?page=3"],
 "mma26": ["Malta Migration Archive, press release 13 May 2026","https://maltamigrationarchive.org/ArchivePressReleaseMay2026.pdf"],
 "aida_mt": ["AIDA Malta: access to territory (2026)","https://asylumineurope.org/reports/country/malta/asylum-procedure/access-procedure-and-registration/access-territory-and-push-backs/"],
 "iom_vhr": ["IOM release, 12 June 2025 (via HumanitarianWeb)","https://humanitarianweb.org/?p=24707"],
 "iom_tn25": ["IOM Tunisia, Jan 2026 (via Webdo)","https://webdo.tn/en/?p=400090"],
 "mmc_q2": ["MMC North Africa update Q2 2025 (ReliefWeb)","https://reliefweb.int/report/libya/quarterly-mixed-migration-update-north-africa-quarter-2-2025"],
 "avsi": ["AVSI, BARA+ project","https://www.avsi.org/en/news-and-press/news/project-to-prevent-irregular-migration-in-cote-divoire"],
 "aida_it_rec": ["AIDA Italy: types of accommodation (2025)","https://asylumineurope.org/reports/country/italy/reception-conditions/housing/types-accommodation/"],
 "aida_it_cond": ["AIDA Italy: conditions in reception facilities","https://asylumineurope.org/reports/country/italy/reception-conditions/housing/conditions-reception-facilities/"],
 "aida_it_upd": ["AIDA Italy, update on 2025 (PDF)","https://asylumineurope.org/wp-content/uploads/2026/07/AIDA-IT_2025-Update.pdf"],
 "loc_it": ["Library of Congress, Aug 2026: Italy implements the EU Pact","https://www.loc.gov/item/global-legal-monitor/2026-08-05/italy-implementation-of-the-eu-pact-on-migration-and-asylum-and-other-eu-directives-on-immigration/"],
 "aida_it_pact": ["AIDA Italy, Annex II: EU Pact (ASGI)","https://asylumineurope.org/reports/country/italy/annex-ii-eu-pact-on-migration-and-asylum/"],
 "euaa_gr_susp": ["EUAA, Greece: suspension of asylum applications (July 2025)","https://dip.euaa.europa.eu/node/10427"],
 "euaa_gr_omb": ["EUAA, Greek Ombudsman on the suspension","https://dip.euaa.europa.eu/node/10443"],
 "gcr": ["Greek Council for Refugees, 2026","https://gcr.gr/en/nea-apo-to-pedio/item/nea-apo-to-pedio-8/"],
 "euaa_gr_pact": ["EUAA, Greek Ministry Q&A on the Pact, 12 June 2026","https://dip.euaa.europa.eu/developments/greece/ministry-migration-and-asylum-publishes-qas-pact"],
 "cidob": ["CIDOB, Feb 2026: Spain's extraordinary regularisation","https://www.cidob.org/en/publications/extraordinary-regularisation-spain-achievements-and-shortcomings"],
 "compas": ["COMPAS (Oxford), Apr 2026","https://www.compas.ox.ac.uk/article/stability-for-now-what-spains-approval-of-mass-regularisation-means-for-irregular-migrants"],
 "cear": ["CEAR input to the EUAA Asylum Report 2026","https://euaa.europa.eu/sites/default/files/2026-03/13_comision_espanola_de_ayuda_al_refugiado_cear.pdf"],
 "ec_pact": ["European Commission, COM(2026) 196, May 2026","https://home-affairs.ec.europa.eu/document/download/8a0aa873-859c-48b4-9f14-29674238393a_en"],
 "euaa_rr": ["EUAA, Latest Asylum Trends 2025: recognition rates","https://www.euaa.europa.eu/latest-asylum-trends-annual-analysis/recognition-rates"],
 "euaa_ar26": ["EUAA, Asylum Report 2026, section 8","https://www.euaa.europa.eu/asylum-report-2026/section-8-rights-beneficiaries-international-protection-inclusion-and-integration"],
 "ec_rr26": ["European Commission news, June 2026 (EUAA data for March 2026)","https://home-affairs.ec.europa.eu/news/euaa-publishes-latest-asylum-trends-eu-countries-2026-06-03_en"],
 "dl1": ["Italy, Decree-Law 1/2023 (consolidated text)","https://www.normattiva.it/eli/id/2023/01/02/23G00001/CONSOLIDATED/20230303"],
 "unhcr_libya": ["IOM and UNHCR: Libya cannot be considered a safe place for disembarkation","https://www.unhcr.org/uk/node/20609"],
 "iom_unhcr25": ["IOM and UNHCR, Central Mediterranean sea movements: joint annual overview 2025","https://data.unhcr.org/en/documents/download/124566"],
 "ap_data": ["AP via Arab News, Mar 2026: authorities withholding information","https://www.arabnews.com/node/2636650/world"],
 "mh_obs": ["Mediterranean Hope, Migration Observatory","https://mediterraneanhope.com/en/migration-observatory"],
 "ilpost_molo": ["Il Post, Jan 2023: the Lampedusa pier","https://www.ilpost.it/2023/01/24/molo-lampedusa/"],
 "epd_mh": ["evangelisch.de (epd), Jul 2025","https://www.evangelisch.de/inhalte/245717/21-07-2025/das-menschliche-gesicht-europas-kirche-hilft-lampedusa-bootsfluechtlingen"],
 "euaa_agia": ["EUAA, visit to the Agia first reception centre, Crete","https://dip.euaa.europa.eu/node/13503"],
 "unhcr_crete": ["UNHCR Greece, 3 Dec 2026","https://www.unhcr.org/gr/en/node/1333"],
 "gdp_crete": ["Global Detention Project, 2025","https://www.globaldetentionproject.org/suspensions-to-asylum-applications-and-extending-detention-greeces-increasingly-hardline-approach-to-migration"],
 "mit1530": ["Italian Ministry of Infrastructure and Transport: 1530","https://www.mit.gov.it/index.php/come-fare-per/sicurezza/sicurezza-mare/1530-emergenza-mare"],
 "irc_it": ["IRC Italy protection monitoring, Apr–Jun 2025","https://www.rescue.org/sites/default/files/2025-08/IRC%20Italy%20Protection%20Monitoring%20Report%20(April-June%202025).pdf"],
}
A = lambda name, what, *src: {"name": name, "what": what, "src": list(src)}
stages = [
 {"id": "before", "name": "Before departure: origin and transit countries", "actors": [
   A("IOM (UN migration agency)", "Runs 'voluntary humanitarian return' from Libya: more than 100,000 people helped home since the programme began (by June 2025). In Tunisia, 8,853 assisted returns in 2025, up 28% on 2024.", "iom_vhr", "iom_tn25"),
   A("European governments", "Fund return and prevention programmes, for example Italy's €20 million programme to return about 3,300 people from Algeria, Tunisia and Libya. Civil society organisations warn that returns from Libya and Tunisia are rarely voluntary in practice.", "mmc_q2"),
   A("NGOs in countries of origin", "Youth-employment and information projects, for example the BARA+ project in Côte d'Ivoire, funded by the Italian Interior Ministry.", "avsi"),
 ]},
 {"id": "sea", "name": "At sea", "actors": [
   A("Italian Coast Guard and Guardia di Finanza", "Emergency number at sea in Italy: 1530 (free, 24 hours). Rescued most of the people who reached Italy by sea: 65% and 52% of arrivals in the months covered by borderline-europe's July and August 2026 reports.", "bl_jun26", "bl_aug26"),
   A("NGO rescue ships, aircraft and hotlines", "Brought in about 11% of the people who disembarked in Italy in 2025. Under Italian rules since 2023, ships have been detained 36 times (around ten vessels, more than 800 days ashore in total); across the EU, 105 administrative or criminal proceedings have targeted civil rescue since 2017.", "aida_it_sea", "fra26"),
   A("Frontex (EU border agency)", "Aerial surveillance and some rescues: involved in rescuing 8% and 3% of arrivals in Italy in the same two months.", "bl_jun26", "bl_aug26"),
   A("Merchant ships", "Rescue when sent by a rescue centre or when passing, for example 97 people rescued by the Port Fukuoka in late 2025 (3 died).", "sw_fs"),
   A("Libyan coast guard and other Libyan forces", "Intercept boats and return people to Libya: 27,116 in 2025, 21,762 in 2024, 17,190 in 2023. IOM and UNHCR say Libya cannot be considered a place of safety.", "iom_ly25", "iom_ly24", "unhcr_libya"),
   A("Armed Forces of Malta", "According to the Malta Migration Archive, in 2025 more than 23,500 people were in distress in Malta's rescue zone; of 565 cases, Malta's armed forces rescued three boats, and Libyan forces entered the zone at least 34 times to take people back.", "mma26"),
 ]},
 {"id": "arrival", "name": "At arrival", "actors": [
   A("Hotspots and first reception", "Italy runs 13 hotspots. The Lampedusa hotspot, managed by the Italian Red Cross since May 2023, has an official capacity of 389 places and is often over capacity.", "aida_it_upd", "aida_it_cond"),
   A("Screening under the EU Pact", "Since 12 June 2026 everyone arriving irregularly is registered and screened at the border; people unlikely to receive protection go through a border procedure.", "ec_pact", "euaa_gr_pact"),
   A("Mediterranean Hope and Forum Lampedusa Solidale (Lampedusa)", "Church and citizen volunteers who give the first welcome at the landing pier (a hot drink, food, a thermal blanket). Mediterranean Hope is the only group outside the authorities and international organisations allowed at landings; its observatory counted about 42,000 people landing at the pier in 2024, less than half the year before.", "mh_obs", "ilpost_molo", "epd_mh"),
   A("Agia first reception site (Chania, Crete)", "A temporary site for registration and identification, meant to move people quickly to the mainland. Crete has no permanent reception centre; in December 2026 UNHCR called for more funding, staff and facilities as arrivals rose.", "euaa_agia", "gdp_crete", "unhcr_crete"),
   A("UNHCR at landing", "Present at disembarkations to monitor registration, for example at every disembarkation in Malta in 2025.", "aida_mt"),
 ]},
 {"id": "after", "name": "After arrival: protection, reception, return", "actors": [
   A("National reception systems", "Italy hosted 142,581 asylum applicants and protection holders at the end of 2025: about 101,000 in emergency centres (CAS) and about 41,500 in the SAI system.", "aida_it_rec"),
   A("Asylum authorities", "Decide who receives protection. In 2025 the EU-wide first-instance recognition rate fell to 29%; it varies widely by nationality.", "euaa_ar26"),
   A("Regions", "In Spain a compulsory solidarity mechanism transfers unaccompanied children between regions.", "cear"),
   A("Return and detention", "Pre-removal detention centres, including Gjadër in Albania used by Italy since 2025.", "aida_it_upd", "irc_it"),
 ]},
]
outcomes = {"years": [2023, 2024, 2025],
  "italy_arrivals": [157651, 66617, 66296], "italy_arrivals_src": ["aida_it_sea"],
  "libya_returns": [17190, 21762, 27116], "libya_returns_src": ["iom_ly24", "iom_ly25"],
  "tunisia_returns": [None, 37015, 12000], "tunisia_more_than": [False, False, True], "tunisia_returns_src": ["iom_unhcr25"],
  "tunisia_gap_src": ["ap_data", "iom_unhcr25"],
  "libya_conflict": "For 2025, the IOM–UNHCR joint overview gives 23,450 people disembarked in western Libya, against 27,116 in IOM's Libya updates.",
  "libya_conflict_src": ["iom_unhcr25", "iom_ly25"],
  "dead_check_src": ["iom_unhcr25"]}
P = lambda label, start, end, *src: {"label": label, "from": start, "to": end, "src": list(src)}
arrival = [
 {"id": "IT", "name": "Italy", "procedures": [
   ["Arrivals are taken to hotspots for identification, then to first reception (CAS or government centres); people granted protection, unaccompanied children and vulnerable applicants can enter the SAI network.", ["aida_it_rec"]],
   ["Since 12 June 2026, Decree-Law 100/2026 applies the EU Pact: screening and border procedures, including in designated maritime border areas.", ["loc_it", "aida_it_pact"]]],
  "policies": [
   P("Decree-Law 1/2023: rules for NGO rescue ships; ships detained for breaches", "2023-01-02", None, "dl1", "aida_it_sea"),
   P("Gjadër centre in Albania used by Italy for pre-removal detention (first return operation 23 April 2025)", "2025-04-23", None, "irc_it", "aida_it_upd"),
   P("EU Pact on Migration and Asylum (Decree-Law 100/2026)", "2026-06-12", None, "loc_it")]},
 {"id": "GR", "name": "Greece", "procedures": [
   ["Arrivals on the islands go to reception and identification centres; on Crete there were no organised reception facilities in 2025 and people were placed in makeshift accommodation.", ["gcr"]],
   ["Under the EU Pact from 12 June 2026, screening takes up to 7 days at the border and 3 days inland.", ["euaa_gr_pact"]],
   ["19,775 people reached Greece from Libya in 2025, against 4,895 in 2024.", ["iom_unhcr25"]]],
  "policies": [
   P("Asylum applications suspended for three months, as adopted, for people arriving by sea from North Africa (Law 5218/2025, art. 79); the Ombudsman questioned its legality", "2025-07-11", "2025-10-11", "euaa_gr_susp", "euaa_gr_omb"),
   P("EU Pact on Migration and Asylum", "2026-06-12", None, "euaa_gr_pact")]},
 {"id": "ES", "name": "Spain", "procedures": [
   ["Unaccompanied children are distributed between regions under a compulsory solidarity mechanism.", ["cear"]]],
  "policies": [
   P("Extraordinary regularisation that could benefit about 500,000 people already living in Spain, in force from 15 April 2026 with a time-limited application window", "2026-04-15", None, "cidob", "compas"),
   P("EU Pact on Migration and Asylum", "2026-06-12", None, "ec_pact")]},
 {"id": "MT", "name": "Malta", "procedures": [
   ["In 2025, 246 people reached Malta by sea, of whom 105 sought asylum; UNHCR attended all disembarkations.", ["aida_mt"]]],
  "policies": [
   P("Non-assistance and returns to Libya from Malta's rescue zone, as documented for 2025", "2025-01-01", None, "mma26"),
   P("EU Pact on Migration and Asylum", "2026-06-12", None, "ec_pact")]},
]
recognition = {"year": 2025, "eu_rate": 29, "src": ["euaa_ar26"], "rows": [
  ["Eritrea", 76, "euaa_rr"], ["Sudan", 70, "euaa_rr"], ["Pakistan", 12, "euaa_rr"], ["Bangladesh", 3, "euaa_rr"]],
  "note": "First-instance decisions granting refugee status or subsidiary protection, EU+ countries. Egyptians were at 2% in March 2026.", "note_src": ["ec_rr26"]}
out = {"checked": "2026-12-19", "sources": S, "stages": stages, "outcomes": outcomes, "arrival": arrival, "recognition": recognition}
bad = [s for st in stages for a in st["actors"] for s in a["src"] if s not in S] + [s for c in arrival for _, ss in c["procedures"] for s in ss if s not in S] + [s for c in arrival for p in c["policies"] for s in p["src"] if s not in S]
assert not bad, bad
json.dump(out, open("web/public/data/response.json", "w"), ensure_ascii=False, indent=1)
print("ok")
