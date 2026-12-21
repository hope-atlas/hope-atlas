"""Archive a GitHub release of HOPE Atlas on Zenodo and get its DOI.

Runs from .github/workflows/zenodo.yml when a release is published.
Uses the HOPE Atlas Zenodo account through a personal access token kept in
the GitHub secret ZENODO_TOKEN (scopes: deposit:write, deposit:actions).
The token is read from the environment only; it is never printed.

The first run creates the Zenodo record. Later runs add a new version to the
same record, so all versions share one "concept" DOI that always points to the
latest version.

Usage: python pipeline/zenodo_release.py --tag v1.0.0 --file hope-atlas-v1.0.0.zip [--dry-run]
"""
import argparse
import datetime as dt
import json
import os
import sys
from pathlib import Path

import requests

API = "https://zenodo.org/api"
ROOT = Path(__file__).resolve().parent.parent


def fail(msg, r=None):
    detail = ""
    if r is not None:
        detail = f" (HTTP {r.status_code}: {r.text[:500]})"
    sys.exit(f"Zenodo: {msg}{detail}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    ap.add_argument("--file", required=True)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    meta = json.loads((ROOT / ".zenodo.json").read_text())
    meta["version"] = a.tag
    meta["publication_date"] = dt.date.today().isoformat()
    meta.setdefault("related_identifiers", []).append({
        "identifier": f"https://github.com/hope-atlas/hope-atlas/tree/{a.tag}",
        "relation": "isSupplementTo",
        "resource_type": "software",
    })
    archive = Path(a.file)
    if not archive.is_file():
        fail(f"archive {archive} not found")

    if a.dry_run:
        print(json.dumps({"metadata": meta, "file": archive.name, "bytes": archive.stat().st_size}, indent=2))
        return

    token = os.environ.get("ZENODO_TOKEN", "").strip()
    if not token:
        fail("the secret ZENODO_TOKEN is not set in GitHub")
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {token}"

    # Find an earlier published HOPE Atlas record in this account.
    r = s.get(f"{API}/deposit/depositions", params={"size": 100, "sort": "mostrecent"}, timeout=60)
    if r.status_code != 200:
        fail("could not list the account's records; check the token's scopes", r)
    earlier = [d for d in r.json()
               if d.get("submitted") and d.get("metadata", {}).get("title") == meta["title"]]

    if earlier:
        r = s.post(f"{API}/deposit/depositions/{earlier[0]['id']}/actions/newversion", timeout=60)
        if r.status_code not in (200, 201):
            fail("could not start a new version (an unpublished draft may be open on Zenodo; delete it there)", r)
        r = s.get(r.json()["links"]["latest_draft"], timeout=60)
        if r.status_code != 200:
            fail("could not open the new draft", r)
        draft = r.json()
        for f in draft.get("files", []):  # files copied from the last version
            d = s.delete(f["links"]["self"], timeout=60)
            if d.status_code not in (200, 204):
                fail("could not remove the previous version's file from the draft", d)
        print(f"New version of record {earlier[0]['id']}")
    else:
        r = s.post(f"{API}/deposit/depositions", json={}, timeout=60)
        if r.status_code != 201:
            fail("could not create the record", r)
        draft = r.json()
        print("First HOPE Atlas record in this account")

    with archive.open("rb") as fh:
        r = s.put(f"{draft['links']['bucket']}/{archive.name}", data=fh, timeout=600)
    if r.status_code not in (200, 201):
        fail("file upload failed", r)

    r = s.put(draft["links"]["self"], json={"metadata": meta}, timeout=60)
    if r.status_code != 200:
        fail("the metadata was refused (the draft stays unpublished on Zenodo)", r)

    r = s.post(draft["links"]["publish"], timeout=120)
    if r.status_code != 202:
        fail("publishing failed (the draft stays unpublished on Zenodo)", r)
    rec = r.json()
    doi, concept = rec.get("doi"), rec.get("conceptdoi")
    print(f"Published {a.tag}: DOI {doi}; all versions: {concept}")
    out = os.environ.get("GITHUB_STEP_SUMMARY")
    if out:
        with open(out, "a") as fh:
            fh.write(f"Zenodo: {a.tag} → https://doi.org/{doi} (all versions: https://doi.org/{concept})\n")


if __name__ == "__main__":
    main()
