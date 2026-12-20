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
  file                 data/imagery/<name>.jpg|png|webp, stored on this site (never hot-linked); only with public_display
  credit               credit line required by the licence
  link                 optional: the provider's own record or catalogue entry
  alt, note            optional: description for screen readers; context
  reviewed_by, reviewed_on   who checked licence and content, and when
"""
import json, os, re, sys

MAX_BYTES = 600_000
REQUIRED = ["incident_id", "provider", "captured_utc", "licence", "licence_url",
            "public_display", "people_identifiable", "credit", "reviewed_by", "reviewed_on"]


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
        f = e.get("file")
        if f:
            if not e.get("public_display"):
                errors.append(f"{tag}: a file is stored but the licence does not allow public display; remove it")
            if not re.fullmatch(r"data/imagery/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)", f):
                errors.append(f"{tag}: file must be data/imagery/<name>.jpg|png|webp")
            else:
                p = os.path.join(data_dir, f[len("data/"):])
                if not os.path.isfile(p):
                    errors.append(f"{tag}: file not found: {f}")
                elif os.path.getsize(p) > MAX_BYTES:
                    errors.append(f"{tag}: file larger than {MAX_BYTES // 1000} kB; export a smaller version")
        if e.get("public_display") and e.get("people_identifiable") is not False:
            errors.append(f"{tag}: will not be shown while people_identifiable is not false")
    stored = set(os.listdir(os.path.join(data_dir, "imagery"))) if os.path.isdir(os.path.join(data_dir, "imagery")) else set()
    used = {os.path.basename(e["file"]) for e in reg.get("entries", []) if e.get("file")}
    for extra in sorted(stored - used):
        errors.append(f"data/imagery/{extra}: stored but not listed in imagery.json; remove it")
    for m in errors:
        print("ERROR", m)
    print(f"{len(reg.get('entries', []))} entries, {len(errors)} errors")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "web/public/data")
