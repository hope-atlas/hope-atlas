"""Check data/imagery.json before publication. Exit 1 on any error.

Each entry links one image to one IOM incident:
  incident_id          IOM Main ID, must exist in incidents.json
  provider, sensor     e.g. "Maxar", "WorldView-3"; "Planet", "SkySat"
  captured_utc         "YYYY-MM-DDTHH:MMZ"
  resolution_m         number, metres per pixel
  licence              short name of the licence, e.g. "CC BY 4.0" or "Maxar Open Data"
  licence_url          https link to the licence text (required)
  public_display       true only if the licence explicitly allows showing it on a public website
  people_identifiable  must be false for the image to be shown (decided by a person who looked at it)
  credit               credit line required by the licence
  link                 https link to the image on the provider's own page (required). Images are never stored on this site.
  alt, note            optional: description for screen readers; context
  reviewed_by, reviewed_on   who checked licence and content, and when
"""
import json, os, re, sys

REQUIRED = ["incident_id", "provider", "captured_utc", "licence", "licence_url",
            "public_display", "people_identifiable", "credit", "link", "reviewed_by", "reviewed_on"]


def main(data_dir):
    reg = json.load(open(os.path.join(data_dir, "imagery.json")))
    ids = {r["id"] for r in json.load(open(os.path.join(data_dir, "incidents.json")))["rows"]}
    errors = []
    for i, e in enumerate(reg.get("entries", [])):
        tag = f"entry {i} ({e.get('incident_id')})"
        for k in REQUIRED:
            if k not in e or e[k] in ("", None):
                errors.append(f"{tag}: missing {k}")
        if e.get("incident_id") not in ids:
            errors.append(f"{tag}: incident id not in incidents.json")
        if not str(e.get("licence_url", "")).startswith("https://"):
            errors.append(f"{tag}: licence_url must be an https link")
        if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\dZ", str(e.get("captured_utc", ""))):
            errors.append(f"{tag}: captured_utc must look like 2026-12-18T09:40Z")
        if not isinstance(e.get("public_display"), bool) or not isinstance(e.get("people_identifiable"), bool):
            errors.append(f"{tag}: public_display and people_identifiable must be true or false")
        if e.get("file"):
            errors.append(f"{tag}: images are not stored on this site; remove 'file' and give the provider's link")
        if not str(e.get("link", "")).startswith("https://"):
            errors.append(f"{tag}: link must be an https link to the provider's page")
        if e.get("public_display") and e.get("people_identifiable") is not False:
            errors.append(f"{tag}: will not be shown while people_identifiable is not false")
    if os.path.isdir(os.path.join(data_dir, "imagery")) and os.listdir(os.path.join(data_dir, "imagery")):
        errors.append("data/imagery/ holds files: images are linked, never stored; remove them")
    for m in errors:
        print("ERROR", m)
    print(f"{len(reg.get('entries', []))} entries, {len(errors)} errors")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "web/public/data")
