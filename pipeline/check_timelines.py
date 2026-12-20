"""Check data/timelines.json before publication. Exit 1 on any error.

Entry: incident_id (in incidents.json), title, detected_before_landing (true/false/null),
alert_to_authorities ("yes"/"no"/"unknown"), updated (YYYY-MM-DD), steps (list).
Step: when (text, or "unknown"), who, what, src (list of [label, https url]).
facts: {question id from dossier_fields.json: {status: known|unknown|not_public, value, src, note}}.
A known fact needs a value and a source; console-only questions may not appear here.
A step other than an "unknown" placeholder must have at least one source.
"""
import json, os, re, sys


def main(data_dir):
    tl = json.load(open(os.path.join(data_dir, "timelines.json")))
    ids = {r["id"] for r in json.load(open(os.path.join(data_dir, "incidents.json")))["rows"]}
    F = json.load(open(os.path.join(data_dir, "dossier_fields.json")))
    fields = {f["id"]: f for f in F["fields"]}
    err = []
    for i, e in enumerate(tl.get("entries", [])):
        tag = f"entry {i} ({e.get('incident_id')})"
        if e.get("incident_id") not in ids:
            err.append(f"{tag}: incident id not in incidents.json")
        if e.get("detected_before_landing") not in (True, False, None):
            err.append(f"{tag}: detected_before_landing must be true, false or null")
        if e.get("alert_to_authorities") not in ("yes", "no", "unknown"):
            err.append(f"{tag}: alert_to_authorities must be yes, no or unknown")
        if not re.fullmatch(r"\d{4}-\d\d-\d\d", str(e.get("updated", ""))):
            err.append(f"{tag}: updated must be YYYY-MM-DD")
        for j, s in enumerate(e.get("steps", [])):
            if not s.get("what"):
                err.append(f"{tag} step {j}: empty")
            if s.get("when") != "unknown" and not s.get("src"):
                err.append(f"{tag} step {j}: no source")
            for src in s.get("src", []):
                if len(src) != 2 or not str(src[1]).startswith("https://"):
                    err.append(f"{tag} step {j}: source must be [label, https url]")
        for k, fct in (e.get("facts") or {}).items():
            if k not in fields:
                err.append(f"{tag}: unknown question '{k}' (not in dossier_fields.json)")
                continue
            if not fields[k]["public"]:
                err.append(f"{tag}: '{k}' is console-only and must not be in the public file")
            if fct.get("status") not in ("known", "unknown", "not_public"):
                err.append(f"{tag}: '{k}' status must be known, unknown or not_public")
            if fct.get("status") == "known" and (not fct.get("value") or not fct.get("src")):
                err.append(f"{tag}: '{k}' is known but has no value or no source")
            for src in fct.get("src", []):
                if len(src) != 2 or not str(src[1]).startswith("https://"):
                    err.append(f"{tag}: '{k}' source must be [label, https url]")
    for m in err:
        print("ERROR", m)
    print(f"{len(tl.get('entries', []))} timelines, {len(err)} errors")
    sys.exit(1 if err else 0)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "web/public/data")
