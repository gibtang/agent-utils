#!/usr/bin/env python3
"""structured-data-check.py — server-rendered JSON-LD validator for all launched sites.

Operationalization of the check semantics in gibtang/check-mcc#588 for the
weekly-structured-data-check cron (agent-utils#53). Raw HTML only — no headless
browser, no JS execution: the whole point is verifying what crawlers see.

Usage:
  python3 scripts/structured-data-check.py [--config PATH] [--out PATH]
      [--quiet] [--fixture-dir PATH] [--timeout SECONDS]

Exit codes: 0 = all pass (including informational "no structured data"),
            1 = defects found,
            2 = run error (site unreachable / fetch failure).

Config (scripts/structured-data-sites.json): {"sites": [{key, name, base_url,
  pages: [{path, expect: ["Organization", ...] | []}]}]}. An empty `expect`
  means the site ships no JSON-LD today — reported as INFORMATION, never a
  defect (monitor law: silent when clean, one digest on defects).
"""

import argparse
import html
import json
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone

UA = "structured-data-check/1.0 (site QA bot; contact admin@a2z-soft.com)"
DEFAULT_TIMEOUT = 30

# ---------------------------------------------------------------- fetching

class FetchError(Exception):
    pass


def _curl_fetch(url: str, timeout: int):
    """Fallback via curl subprocess (macOS python.org builds often lack CA
    certs for urllib; curl uses the system trust store)."""
    import subprocess
    proc = subprocess.run(
        ["curl", "-sSL", "--max-time", str(timeout), "-A", UA,
         "--output", "-", "-w", "\n%(url_effective)", url],
        capture_output=True, timeout=timeout + 5)
    if proc.returncode != 0:
        raise FetchError(f"curl rc={proc.returncode}: {proc.stderr[:120].decode(errors='replace')}")
    out = proc.stdout
    # curl appends "\n<final_url>" after the body via -w
    sep = out.rfind(b"\n", 0, len(out) - 1)
    body, final_url = out[:sep], out[sep + 1:].decode(errors="replace").strip()
    return final_url or url, body.decode("utf-8", errors="replace")


def http_fetch(url: str, timeout: int = DEFAULT_TIMEOUT):
    """Fetch raw HTML, following redirects; returns (final_url, body).
    urllib first, curl subprocess fallback on TLS errors."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            final = resp.geturl()
            raw = resp.read(2_000_000)  # bounded read: huge pages truncated
    except urllib.error.URLError as e:
        reason = str(getattr(e, "reason", e))
        if "SSL" in reason or "CERTIFICATE" in reason.upper():
            return _curl_fetch(url, timeout)
        raise FetchError(f"URLError: {reason}") from e
    except Exception as e:  # noqa: BLE001 — cron wants the reason in the report
        raise FetchError(f"{type(e).__name__}: {e}") from e
    try:
        return final, raw.decode("utf-8")
    except UnicodeDecodeError:
        return final, raw.decode("utf-8", errors="replace")


def robots_txt_allows(robots_body: str, url: str) -> bool:
    """Minimal User-Agent group parser. CPython's RobotFileParser has two
    traps (verified live, agent-utils#54 QA): it treats a 401/403 robots
    fetch as disallow-all, and it DROPS groups containing only Allow: lines
    (entries=[], can_fetch() → False). This parser: only `Disallow:` rules
    for the `*` group block; anything else (Allow-only groups, 403 HTML
    error pages that curl happily returns, garbage) = allowed. Longest-match
    Allow/Disallow precedence is deliberately not implemented — none of our
    sites use mixed rules; revisit if one appears."""
    path = urllib.parse.urlparse(url).path or "/"
    disallows = []
    in_star_group = False
    for line in robots_body.splitlines():
        line = line.split("#", 1)[0].strip()
        if not line:
            continue
        key, _, val = line.partition(":")
        key = key.strip().lower()
        val = val.strip()
        if key == "user-agent":
            in_star_group = val == "*"
        elif in_star_group and key == "disallow" and val:
            disallows.append(val)
    return not any(path.startswith(d) for d in disallows)


def robots_allows(base_url: str, url: str, timeout: int = 10) -> bool:
    """Fail-open: robots.txt unreachable OR a 4xx/5xx error page counts as
    no restrictions (QA Finding 1 — never page the cron for robots edges
    that 403 our UA; pages themselves are fetched and judged on their own)."""
    parsed = urllib.parse.urlparse(base_url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    try:
        _final, body = http_fetch(robots_url, timeout=timeout)
    except FetchError:
        return True
    # 4xx/5xx responses come back as the error page's body via curl/rc=0 —
    # an HTML page parses to zero Disallow rules → allow (fail-open).
    return robots_txt_allows(body, url)


# ------------------------------------------------------------ HTML helpers

SCRIPT_RE = re.compile(
    r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', re.S | re.I)
HREF_RE = re.compile(r'href=["\']([^"\']+)["\']', re.I)
SCRIPT_STYLE_RE = re.compile(r"<(script|style)\b.*?</\1>", re.S | re.I)
TAG_RE = re.compile(r"<[^>]+>")


def visible_text(raw_html: str) -> str:
    stripped = SCRIPT_STYLE_RE.sub(" ", raw_html)
    stripped = TAG_RE.sub(" ", stripped)
    return re.sub(r"\s+", " ", html.unescape(stripped))


def visible_hrefs(raw_html: str):
    # keep raw values — trailing-slash normalization happens after URL resolution
    return {html.unescape(h) for h in HREF_RE.findall(raw_html)}


def iter_entities(node: dict):
    """Yield entities from a JSON-LD node, flattening @graph."""
    if not isinstance(node, dict):
        return
    graph = node.get("@graph")
    if isinstance(graph, list):
        for entity in graph:
            if isinstance(entity, dict):
                yield entity
    else:
        yield node


def entity_key(entity: dict):
    return (entity.get("@type"), entity.get("@id"))


# ----------------------------------------------------------------- checks

def check_page(raw_html: str, expect_types, base_url: str = None):
    """Run #588 checks on one page's raw HTML. Returns (verdict, findings, actual_types)."""
    findings = []

    nodes_raw = SCRIPT_RE.findall(raw_html)
    if not nodes_raw:
        if expect_types:
            findings.append({"kind": "missing-json-ld", "severity": "defect",
                             "message": f"no ld+json nodes but expected {expect_types}"})
            return "defects", findings, []
        return "no_structured_data", [{"kind": "no-structured-data", "severity": "info",
                                       "message": "no JSON-LD on this page (site ships none today)"}], []

    parsed_nodes = []
    for i, node_text in enumerate(nodes_raw):
        body = node_text.strip()
        if "<" in body:
            findings.append({"kind": "unescaped-markup", "severity": "defect",
                             "message": f"raw '<' inside JSON-LD node {i} — unsafe serialization",
                             "snippet": body[max(0, body.find("<") - 40):body.find("<") + 40]})
        try:
            parsed_nodes.append(json.loads(body))
        except json.JSONDecodeError as e:
            findings.append({"kind": "invalid-json", "severity": "defect",
                             "message": f"JSON-LD node {i} does not parse: {e}",
                             "snippet": body[:120]})

    entities = [e for node in parsed_nodes for e in iter_entities(node)]
    actual_types = sorted({e.get("@type") for e in entities if e.get("@type")})

    # entity uniqueness per (@type, @id) — catches hydration duplicates
    keys = [entity_key(e) for e in entities if e.get("@id")]
    seen, dupes = set(), []
    for k in keys:
        if k in seen and k not in dupes:
            dupes.append(k)
        seen.add(k)
    for dt, did in dupes:
        findings.append({"kind": "duplicate-entity", "severity": "defect",
                         "message": f"duplicate entity @type={dt} @id={did}"})

    # expected vs actual types
    missing = [t for t in expect_types if t not in actual_types]
    if missing:
        findings.append({"kind": "missing-expected-type", "severity": "defect",
                         "message": f"expected types missing: {missing}; actual: {actual_types}"})

    vtext = visible_text(raw_html)
    # resolve relative hrefs against the page URL so breadcrumb item URLs
    # (absolute by schema.org convention) compare against what's really linked
    hrefs = {urllib.parse.urljoin(base_url or "https://page.invalid", h).rstrip("/")
             for h in visible_hrefs(raw_html)}

    # BreadcrumbList: URLs/labels must match visible HTML
    for node in parsed_nodes:
        for entity in iter_entities(node):
            if entity.get("@type") == "BreadcrumbList":
                for item in entity.get("itemListElement", []):
                    name = item.get("name", "")
                    url = item.get("item")
                    if name and name not in vtext:
                        findings.append({"kind": "breadcrumb-label-mismatch", "severity": "defect",
                                         "message": f"breadcrumb label not in visible HTML: {name!r}"})
                    if url and url.rstrip("/") not in hrefs:
                        findings.append({"kind": "breadcrumb-url-mismatch", "severity": "defect",
                                         "message": f"breadcrumb URL not an on-page link: {url}"})

    # FAQPage: every question must be visibly present
    for node in parsed_nodes:
        for entity in iter_entities(node):
            if entity.get("@type") == "FAQPage":
                for q in entity.get("mainEntity", []):
                    qname = q.get("name", "")
                    if qname and qname not in vtext:
                        findings.append({"kind": "faq-not-visible", "severity": "defect",
                                         "message": f"FAQ question not visibly rendered: {qname!r}"})

    if any(f["severity"] == "defect" for f in findings):
        return "defects", findings, actual_types
    return "pass", findings, actual_types


# ---------------------------------------------------------------- runner

def run_check(sites, fetcher=None, robots_checker=None, timeout=DEFAULT_TIMEOUT):
    """sites: list of config dicts. Returns (report_dict, exit_code)."""
    fetcher = fetcher or http_fetch
    robots_checker = robots_checker or robots_allows
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    report = {"generatedAt": now, "sites": []}
    any_defects = any_errors = False

    for site in sites:
        site_entry = {"key": site["key"], "name": site.get("name", site["key"]),
                      "baseUrl": site["base_url"], "pages": []}
        pages = site.get("pages", [])
        site_error = False
        for page in pages:
            url = urllib.parse.urljoin(site["base_url"], page["path"])
            entry = {"path": page["path"], "url": url}
            if not robots_checker(site["base_url"], url):
                entry.update(verdict="robots_blocked", findings=[
                    {"kind": "robots-blocked", "severity": "error",
                     "message": "robots.txt disallows this URL for our UA"}])
                site_error = True
            else:
                try:
                    _final, body = fetcher(url)
                    verdict, findings, actual = check_page(body, page.get("expect", []), base_url=url)
                    entry.update(verdict=verdict, findings=findings, actualTypes=actual)
                    if verdict == "defects":
                        any_defects = True
                except FetchError as e:
                    entry.update(verdict="fetch_error", findings=[
                        {"kind": "fetch-error", "severity": "error", "message": str(e)}])
                    site_error = any_errors = True
            site_entry["pages"].append(entry)

        defects = [f for p in site_entry["pages"] for f in p["findings"] if f["severity"] == "defect"]
        site_entry["defectCount"] = len(defects)
        site_entry["verdict"] = ("error" if site_error else
                                 "defects" if defects else
                                 "no_structured_data" if all(
                                     p["verdict"] == "no_structured_data" for p in site_entry["pages"])
                                 else "pass")
        report["sites"].append(site_entry)

    exit_code = 2 if any_errors else (1 if any_defects else 0)
    report["exitCode"] = exit_code
    return report, exit_code


def summarize(report) -> str:
    lines = []
    for s in report["sites"]:
        detail = []
        for p in s["pages"]:
            marks = [f["kind"] for f in p["findings"] if f["severity"] == "defect"]
            detail.append(f"{p['path']}:{p['verdict']}" + (f"[{','.join(marks)}]" if marks else ""))
        lines.append(f"{s['name']}: {s['verdict']} ({s['defectCount']} defects) — " + "; ".join(detail))
    return "\n".join(lines)


def page_key(path: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", path.strip("/").lower()).strip("-") or "home"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--config", default="scripts/structured-data-sites.json")
    ap.add_argument("--out", default=None, help="write JSON report to this path")
    ap.add_argument("--quiet", action="store_true", help="summary only on defects/errors")
    ap.add_argument("--fixture-dir", default=None,
                    help="read pages from local fixture files instead of HTTP "
                         "(files named {netloc-with-dashes}__{page_key}.html, "
                         "e.g. www-check-mcc-sg__mcc-shopee.html)")
    ap.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT)
    args = ap.parse_args(argv)

    with open(args.config) as f:
        sites = json.load(f)["sites"]

    if args.fixture_dir:
        import pathlib

        def fetcher(url):
            p = urllib.parse.urlparse(url)
            key = p.netloc.split(":")[0].replace(".", "-")
            fname = pathlib.Path(args.fixture_dir) / f"{key}__{page_key(p.path)}.html"
            if not fname.exists():
                raise FetchError(f"fixture missing: {fname.name}")
            return url, fname.read_text(errors="replace")

        def no_robots(base_url, url):
            return True

        report, code = run_check(sites, fetcher=fetcher, robots_checker=no_robots, timeout=args.timeout)
    else:
        report, code = run_check(sites, timeout=args.timeout)

    summary = summarize(report)
    if not args.quiet or code != 0:
        print(summary)
    if args.out:
        with open(args.out, "w") as f:
            json.dump(report, f, indent=1, sort_keys=True)
            f.write("\n")
    return code


if __name__ == "__main__":
    sys.exit(main())
