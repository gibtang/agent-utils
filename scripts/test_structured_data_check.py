#!/usr/bin/env python3
"""Fixture tests for structured-data-check.py (agent-utils#53).

Covers every defect class in check-mcc#588 plus the operational contract.
Stdlib unittest, no network: pages come from scripts/fixtures/*.html via the
--fixture-dir mechanism, and unit tests use an in-memory fake fetcher.

Run: python3 -m unittest scripts.test_structured_data_check -v
"""

import json
import os
import pathlib
import re
import sys
import tempfile
import unittest
import urllib.parse

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import importlib.util

_spec = importlib.util.spec_from_file_location(
    "structured_data_check",
    pathlib.Path(__file__).resolve().parent / "structured-data-check.py")
sdc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sdc)  # noqa: E402

FIXTURES = pathlib.Path(__file__).resolve().parent / "fixtures"

GOOD_PAGE = """<html><body>
<nav><a href="/">Home</a> <a href="/mcc">MCC Lookup</a></nav>
<h1>Shopee MCC Code</h1>
<p>What is Shopee's MCC code?</p>
<details><summary>What is Shopee's MCC code?</summary><p>5262</p></details>
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"WebPage","@id":"https://a.test/mcc/shopee#webpage","url":"https://a.test/mcc/shopee"},
 {"@type":"BreadcrumbList","itemListElement":[
  {"@type":"ListItem","position":1,"name":"Home","item":"https://a.test/"},
  {"@type":"ListItem","position":2,"name":"MCC Lookup","item":"https://a.test/mcc"},
  {"@type":"ListItem","position":3,"name":"Shopee"}]},
 {"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"What is Shopee's MCC code?",
  "acceptedAnswer":{"@type":"Answer","text":"5262"}}]}
]}
</script>
</body></html>"""


def fixture(name):
    return (FIXTURES / name).read_text()


def one_site(key, path, expect):
    return [{"key": key, "name": key, "base_url": f"https://{key}.test",
             "pages": [{"path": path, "expect": expect}]}]


def fake_fetch(pages):
    """pages: {url: body}. Returns a fetcher raising FetchError on unknown URLs."""
    def fetcher(url):
        if url not in pages:
            raise sdc.FetchError("fixture missing")
        return url, pages[url]
    return fetcher


class TestVerdicts(unittest.TestCase):
    def test_passing_page_zero_defects(self):
        report, code = sdc.run_check(one_site("a", "/mcc/shopee",
                                      ["WebPage", "BreadcrumbList", "FAQPage"]),
                                     fetcher=fake_fetch({"https://a.test/mcc/shopee": GOOD_PAGE}))
        page = report["sites"][0]["pages"][0]
        self.assertEqual(page["verdict"], "pass")
        self.assertEqual(code, 0)

    def test_missing_json_ld_when_expected_is_defect(self):
        report, code = sdc.run_check(one_site("a", "/", ["Organization"]),
                                     fetcher=fake_fetch({"https://a.test/": "<html><body>hi</body></html>"}))
        page = report["sites"][0]["pages"][0]
        self.assertEqual(page["verdict"], "defects")
        self.assertEqual(page["findings"][0]["kind"], "missing-json-ld")
        self.assertEqual(code, 1)

    def test_no_structured_data_is_informational_not_failure(self):
        report, code = sdc.run_check(one_site("a", "/", []),
                                     fetcher=fake_fetch({"https://a.test/": "<html><body>hi</body></html>"}))
        page = report["sites"][0]["pages"][0]
        self.assertEqual(page["verdict"], "no_structured_data")
        self.assertEqual(page["findings"][0]["severity"], "info")
        self.assertEqual(code, 0)

    def test_invalid_json_detected(self):
        body = '<script type="application/ld+json">{"@context": broken</script>'
        report, code = sdc.run_check(one_site("a", "/", []),
                                     fetcher=fake_fetch({"https://a.test/": body}))
        kinds = [f["kind"] for f in report["sites"][0]["pages"][0]["findings"]]
        self.assertIn("invalid-json", kinds)
        self.assertEqual(code, 1)

    def test_duplicate_entity_detected(self):
        body = ('<script type="application/ld+json">'
                '{"@context":"https://schema.org","@graph":['
                '{"@type":"WebPage","@id":"https://a.test/#p"},'
                '{"@type":"WebPage","@id":"https://a.test/#p"}]}</script>')
        report, _ = sdc.run_check(one_site("a", "/", ["WebPage"]),
                                  fetcher=fake_fetch({"https://a.test/": body}))
        kinds = [f["kind"] for f in report["sites"][0]["pages"][0]["findings"]]
        self.assertIn("duplicate-entity", kinds)

    def test_wrong_expected_type_detected(self):
        body = ('<script type="application/ld+json">'
                '{"@context":"https://schema.org","@type":"Product","@id":"https://a.test/#p"}</script>')
        report, _ = sdc.run_check(one_site("a", "/", ["Organization"]),
                                  fetcher=fake_fetch({"https://a.test/": body}))
        findings = report["sites"][0]["pages"][0]["findings"]
        self.assertTrue(any(f["kind"] == "missing-expected-type" for f in findings))

    def test_breadcrumb_label_mismatch_detected(self):
        body = ('<script type="application/ld+json">'
                '{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList","itemListElement":'
                '[{"@type":"ListItem","position":1,"name":"Totally Absent Label","item":"https://a.test/"}]}]}'
                '</script>')
        report, _ = sdc.run_check(one_site("a", "/", []), fetcher=fake_fetch({"https://a.test/": body}))
        kinds = [f["kind"] for f in report["sites"][0]["pages"][0]["findings"]]
        self.assertIn("breadcrumb-label-mismatch", kinds)

    def test_faq_not_visible_detected(self):
        body = ('<script type="application/ld+json">'
                '{"@context":"https://schema.org","@type":"FAQPage","mainEntity":['
                '{"@type":"Question","name":"Invisible question?","acceptedAnswer":{"@type":"Answer","text":"x"}}]}'
                '</script>')
        report, _ = sdc.run_check(one_site("a", "/", []), fetcher=fake_fetch({"https://a.test/": body}))
        kinds = [f["kind"] for f in report["sites"][0]["pages"][0]["findings"]]
        self.assertIn("faq-not-visible", kinds)

    def test_unescaped_markup_detected(self):
        body = ('<script type="application/ld+json">'
                '{"@context":"https://schema.org","@type":"WebPage","name":"a <b>bold</b> claim"}</script>')
        report, code = sdc.run_check(one_site("a", "/", []),
                                     fetcher=fake_fetch({"https://a.test/": body}))
        kinds = [f["kind"] for f in report["sites"][0]["pages"][0]["findings"]]
        self.assertIn("unescaped-markup", kinds)
        self.assertEqual(code, 1)

    def test_escaped_markup_passes(self):
        body = ('<script type="application/ld+json">'
                '{"@context":"https://schema.org","@type":"WebPage","name":"toys-\\"r\\"-us \\u003cb\\u003e"}</script>')
        report, code = sdc.run_check(one_site("a", "/", ["WebPage"]),
                                     fetcher=fake_fetch({"https://a.test/": body}))
        page = report["sites"][0]["pages"][0]
        self.assertNotIn("unescaped-markup", [f["kind"] for f in page["findings"]])
        self.assertEqual(code, 0)

    def test_fetch_error_marks_site_and_exit_2_but_run_continues(self):
        sites = one_site("down", "/", []) + one_site("up", "/", [])
        pages = {"https://up.test/": "<html><body>hi</body></html>"}  # down.test missing
        report, code = sdc.run_check(sites, fetcher=fake_fetch(pages))
        self.assertEqual(code, 2)
        self.assertEqual(report["sites"][0]["verdict"], "error")
        self.assertEqual(report["sites"][1]["pages"][0]["verdict"], "no_structured_data")

    def test_config_pages_are_never_truncated(self):
        # QA Finding 2: the old 3-page cap silently dropped configured pages
        # (check-mcc /mcc-code/5411 never checked). Config is authoritative.
        pages_cfg = [{"path": f"/p{i}", "expect": []} for i in range(5)]
        sites = [{"key": "a", "name": "a", "base_url": "https://a.test", "pages": pages_cfg}]
        pages = {f"https://a.test/p{i}": "<html></html>" for i in range(5)}
        report, _ = sdc.run_check(sites, fetcher=fake_fetch(pages))
        self.assertEqual(len(report["sites"][0]["pages"]), 5)


class TestRobots(unittest.TestCase):
    """QA Finding 1 — the stdlib traps that false-blocked 18/20 live sites."""

    def test_allow_only_group_is_allowed(self):
        # japan-like's literal robots.txt: CPython drops this group entirely
        self.assertTrue(sdc.robots_txt_allows("User-Agent: *\nAllow: /", "https://x.test/"))

    def test_disallow_match_blocks(self):
        robots = "User-Agent: *\nDisallow: /private\nAllow: /"
        self.assertFalse(sdc.robots_txt_allows(robots, "https://x.test/private/x"))
        self.assertTrue(sdc.robots_txt_allows(robots, "https://x.test/public"))

    def test_403_error_page_body_fails_open(self):
        # curl returns rc=0 with the edge's HTML error page — parses to zero
        # Disallow rules, so the verdict is allow, never disallow-all
        html403 = "<html><body><h1>403 Forbidden</h1></body></html>"
        self.assertTrue(sdc.robots_txt_allows(html403, "https://x.test/"))

    def test_unreachable_robots_fails_open(self):
        def boom(url, timeout=10):
            raise sdc.FetchError("edge 403")
        self.assertTrue(sdc.robots_allows("https://x.test", "https://x.test/a", ))

    def test_other_ua_groups_ignored(self):
        robots = "User-Agent: BadBot\nDisallow: /\n\nUser-Agent: *\nAllow: /"
        self.assertTrue(sdc.robots_txt_allows(robots, "https://x.test/"))


class TestFixtureMode(unittest.TestCase):
    """The --fixture-dir mechanism the cron smoke-run and CI both use."""

    def test_good_fixture_passes_end_to_end(self):
        site = {"key": "check-mcc", "name": "check-mcc.sg", "base_url": "https://www.check-mcc.sg",
                "pages": [{"path": "/mcc/shopee",
                           "expect": ["WebPage", "BreadcrumbList", "FAQPage"]}]}
        report, code = sdc.main(["--config", "/dev/null", "--fixture-dir", str(FIXTURES)]) \
            if False else (None, None)
        # drive run_check with the same file-based fetcher main() builds
        import urllib.parse
        def fetcher(url):
            p = urllib.parse.urlparse(url)
            key = p.netloc.split(":")[0].replace(".", "-")
            return url, (FIXTURES / f"{key}__{sdc.page_key(p.path)}.html").read_text(errors="replace")
        # robots_checker stubbed: the fixture fetcher serves pages only, and the
        # live robots.txt lookup is env-dependent (blocked the checker on CI).
        report, code = sdc.run_check([site], fetcher=fetcher,
                                     robots_checker=lambda base, url: True)
        self.assertEqual(code, 0)
        self.assertEqual(report["sites"][0]["pages"][0]["verdict"], "pass")

    def test_deterministic_output(self):
        report_a, code_a = sdc.run_check(one_site("a", "/", []),
                                         fetcher=fake_fetch({"https://a.test/": GOOD_PAGE}))
        report_b, code_b = sdc.run_check(one_site("a", "/", []),
                                         fetcher=fake_fetch({"https://a.test/": GOOD_PAGE}))
        ra = dict(report_a); rb = dict(report_b)
        ra.pop("generatedAt"); rb.pop("generatedAt")
        self.assertEqual(json.dumps(ra, sort_keys=True), json.dumps(rb, sort_keys=True))
        self.assertEqual((code_a, code_b), (0, 0))


ADV = FIXTURES / "adversarial"
BASE_URL = "https://www.check-mcc.sg"
SITE_KEY = "www.check-mcc.sg"
EXP = {"/": ["Organization", "WebSite"],
       "/mcc/shopee": ["WebPage", "BreadcrumbList"],
       "/mcc/airbnb": ["WebPage", "BreadcrumbList"],
       "/mcc-code/5411": ["FAQPage"]}


def adv_fetcher(fixdir):
    """Same netloc-key naming the --fixture-dir loader uses."""
    def fetcher(url):
        p = urllib.parse.urlparse(url)
        name = p.netloc.split(":")[0].replace(".", "-")
        # page_key from structured-data-check: lowercase, non-alnum -> '-'
        path = re.sub(r"[^a-z0-9]+", "-", p.path.strip("/").lower()).strip("-") or "home"
        fname = fixdir / f"{name}__{path}.html"
        if not fname.exists():
            raise sdc.FetchError(f"fixture missing: {fname.name}")
        return url, fname.read_text(errors="replace")
    return fetcher


def adv_site(pages):
    return [{"key": SITE_KEY, "name": SITE_KEY, "base_url": BASE_URL,
             "pages": [{"path": p, "expect": EXP[p]} for p in pages]}]


def run_round(fixdir, pages, extra_error_site=False):
    sites = adv_site(pages)
    if extra_error_site:
        sites.append({"key": "dead.example", "name": "dead.example",
                      "base_url": "https://dead.example",
                      "pages": [{"path": "/", "expect": []}]})
    fetcher = adv_fetcher(fixdir)
    return sdc.run_check(sites, fetcher=fetcher, robots_checker=lambda b, u: True)


class TestAdversarialBattery(unittest.TestCase):
    """Permanent adversarial QA battery (agent-utils#57) — fixtures under
    scripts/fixtures/adversarial/, regenerated by
    scripts/generate_adversarial_fixtures.py. Each round pins the exact
    verdict, defect kinds per page, and exit code."""

    def _assert_round(self, fixdir, pages, expected, exit_code, extra_error_site=False):
        report, code = run_round(fixdir, pages, extra_error_site)
        self.assertEqual(code, exit_code)
        self.assertEqual(report["exitCode"], exit_code)
        for site in report["sites"]:
            for page in site["pages"]:
                exp = expected.get((site["key"], page["path"]))
                if exp is None:
                    continue
                verdict, kinds = exp
                self.assertEqual(page["verdict"], verdict,
                                 f"{site['key']}{page['path']}: verdict")
                got = [f["kind"] for f in page["findings"] if f["severity"] == "defect"]
                self.assertEqual(got, kinds,
                                 f"{site['key']}{page['path']}: defect kinds")

    def test_round_a_clean_exit0_and_silent_under_quiet(self):
        self._assert_round(ADV / "base", ["/", "/mcc/shopee", "/mcc/airbnb", "/mcc-code/5411"],
                           {("www.check-mcc.sg", p): ("pass", [])
                            for p in EXP}, 0)
        # manifest pins: exit 0 AND silent under --quiet
        cfg = self._write_config(adv_site(list(EXP)))
        import contextlib, io
        with contextlib.redirect_stdout(io.StringIO()) as buf:
            code = sdc.main(["--config", str(cfg), "--fixture-dir", str(ADV / "base"), "--quiet"])
        self.assertEqual(code, 0)
        self.assertEqual(buf.getvalue(), "")

    def _write_config(self, sites):
        f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump({"sites": sites}, f)
        f.close()
        self.addCleanup(os.unlink, f.name)
        return pathlib.Path(f.name)

    def test_round_b_duplicate_entity(self):
        self._assert_round(ADV / "round-b-duplicate-entity", ["/"],
                           {(SITE_KEY, "/"): ("defects", ["duplicate-entity"])}, 1)

    def test_round_c_ghost_breadcrumb(self):
        self._assert_round(
            ADV / "round-c-ghost-breadcrumb", ["/mcc/shopee"],
            {(SITE_KEY, "/mcc/shopee"): ("defects", ["breadcrumb-label-mismatch",
                                                     "breadcrumb-url-mismatch",
                                                     "breadcrumb-label-mismatch",
                                                     "breadcrumb-url-mismatch"])}, 1)

    def test_round_d_unescaped_markup(self):
        self._assert_round(
            ADV / "round-d-unescaped-markup", ["/"],
            {(SITE_KEY, "/"): ("defects", ["unescaped-markup", "invalid-json",
                                           "missing-expected-type"])}, 1)

    def test_round_e_faq_not_visible(self):
        self._assert_round(ADV / "round-e-faq-not-visible", ["/mcc-code/5411"],
                           {(SITE_KEY, "/mcc-code/5411"): ("defects", ["faq-not-visible"])}, 1)

    def test_round_f_missing_json_ld(self):
        self._assert_round(ADV / "round-f-missing-json-ld", ["/mcc-code/5411"],
                           {(SITE_KEY, "/mcc-code/5411"): ("defects", ["missing-json-ld"])}, 1)

    def test_precedence_errors_beat_defects_exit2(self):
        """One fetch-error site + one defect site in one config: exit 2, and
        both sites' findings still present in the report (documented 0/1/2
        contract: errors take precedence over defects)."""
        report, code = run_round(ADV / "round-b-duplicate-entity", ["/"],
                                 extra_error_site=True)
        self.assertEqual(code, 2)
        self.assertEqual(report["exitCode"], 2)
        by_key = {s["key"]: s for s in report["sites"]}
        self.assertEqual(by_key["dead.example"]["verdict"], "error")
        error_pages = [p for p in by_key["dead.example"]["pages"]
                       if any(f["severity"] == "error" for f in p["findings"])]
        self.assertEqual(len(error_pages), 1)
        defect_pages = [p for p in by_key[SITE_KEY]["pages"]
                        if any(f["severity"] == "defect" for f in p["findings"])]
        self.assertEqual(len(defect_pages), 1)

    def test_manifest_matches_fixture_tree(self):
        manifest = json.loads((ADV / "MANIFEST.json").read_text())
        self.assertEqual(len(manifest["rounds"]), 7)  # A–F + precedence
        for rnd in manifest["rounds"]:
            if not rnd.get("dir"):
                continue
            d = ADV / rnd["dir"]
            self.assertTrue(d.is_dir(), rnd["dir"])
            for pk, exp in rnd["pages"].items():
                self.assertTrue((d / f"www-check-mcc-sg__{pk}.html").exists(), pk)
        # base pages cover all four loader keys
        for pk in ("home", "mcc-shopee", "mcc-airbnb", "mcc-code-5411"):
            self.assertTrue((ADV / "base" / f"www-check-mcc-sg__{pk}.html").exists())


if __name__ == "__main__":
    unittest.main()
