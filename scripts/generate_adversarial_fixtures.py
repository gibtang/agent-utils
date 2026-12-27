#!/usr/bin/env python3
"""generate_adversarial_fixtures.py — regenerate the adversarial QA battery
fixtures for structured-data-check.py (agent-utils#57).

Six mutation rounds (A–F) + a precedence round (P) derived from 4 base
hostile pages of www.check-mcc.sg, keyed by the real loader's netloc naming
(`www-check-mcc-sg__{page_key}.html`, page_key per structured-data-check.page_key):

  A  base pages, untouched            -> exit 0, silent under --quiet
  B  duplicate Organization @id (home) -> duplicate-entity
  C  ghost breadcrumb (mcc-shopee)     -> breadcrumb-label-mismatch + breadcrumb-url-mismatch
  D  raw `<script>` inside JSON-LD name (home, only JSON-LD node)
                                       -> unescaped-markup + invalid-json + missing-expected-type
  E  FAQ question not visibly rendered (mcc-code-5411) -> faq-not-visible
  F  expected FAQPage absent (mcc-code-5411)            -> missing-json-ld
  P  one fetch-error site + one defect site in one config -> exit 2 (errors beat defects)

Expected verdicts / defect kinds / exit codes live in MANIFEST.json and are
asserted by TestAdversarialBattery in test_structured_data_check.py.

Usage: python3 scripts/generate_adversarial_fixtures.py   (idempotent)
"""

import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "fixtures" / "adversarial"
BASE_URL = "https://www.check-mcc.sg"

PAGE_KEYS = ["home", "mcc-shopee", "mcc-airbnb", "mcc-code-5411"]

EXPECTED = {
    "home": ["Organization", "WebSite"],
    "mcc-shopee": ["WebPage", "BreadcrumbList"],
    "mcc-airbnb": ["WebPage", "BreadcrumbList"],
    "mcc-code-5411": ["FAQPage"],
}

NAV = '<nav><a href="/">Home</a> <a href="/mcc">MCC Lookup</a> <a href="/mcc-code/5411">MCC 5411</a></nav>'

SHOPEE_BREADCRUMB = [
    {"@type": "ListItem", "position": 1, "name": "Home", "item": f"{BASE_URL}/"},
    {"@type": "ListItem", "position": 2, "name": "MCC Lookup", "item": f"{BASE_URL}/mcc"},
    {"@type": "ListItem", "position": 3, "name": "Shopee"},
]
AIRBNB_BREADCRUMB = [
    {"@type": "ListItem", "position": 1, "name": "Home", "item": f"{BASE_URL}/"},
    {"@type": "ListItem", "position": 2, "name": "MCC Lookup", "item": f"{BASE_URL}/mcc"},
    {"@type": "ListItem", "position": 3, "name": "Airbnb"},
]
FAQ_5411 = [{"@type": "Question", "name": "What is MCC 5411?",
             "acceptedAnswer": {"@type": "Answer",
                                "text": "MCC 5411 is grocery stores, supermarkets, and other food retail."}}]

SHOPEE_FAQ = [{"@type": "Question", "name": "What is Shopee's MCC code?",
               "acceptedAnswer": {"@type": "Answer", "text": "Shopee's MCC code is 5262 (marketplaces)."}}]


def page(title, body, ld_nodes):
    ld = "".join(
        f'<script type="application/ld+json">{json.dumps(node)}</script>'
        for node in ld_nodes)
    return (f"<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
            f"<title>{title}</title></head><body>{NAV}{body}{ld}</body></html>")


def base_pages():
    home = page(
        "check-mcc.sg — Merchant Category Code lookup",
        "<h1>Merchant Category Codes</h1><p>Find the MCC for any merchant.</p>",
        [{"@context": "https://schema.org", "@type": "Organization",
          "@id": f"{BASE_URL}/#organization", "name": "check-mcc.sg",
          "url": BASE_URL},
         {"@context": "https://schema.org", "@type": "WebSite",
          "@id": f"{BASE_URL}/#website", "url": BASE_URL, "name": "check-mcc.sg"}])
    shopee = page(
        "Shopee MCC code",
        "<h1>Shopee MCC Code</h1>"
        "<p>What is Shopee's MCC code?</p>"
        "<details><summary>What is Shopee's MCC code?</summary><p>5262</p></details>",
        [{"@context": "https://schema.org", "@type": "WebPage",
          "@id": f"{BASE_URL}/mcc/shopee#webpage", "url": f"{BASE_URL}/mcc/shopee"},
         {"@context": "https://schema.org", "@type": "BreadcrumbList",
          "itemListElement": SHOPEE_BREADCRUMB},
         {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": SHOPEE_FAQ}])
    airbnb = page(
        "Airbnb MCC code",
        "<h1>Airbnb MCC Code</h1><p>Airbnb charges under MCC 7011 (hotels) or 7399.</p>",
        [{"@context": "https://schema.org", "@type": "WebPage",
          "@id": f"{BASE_URL}/mcc/airbnb#webpage", "url": f"{BASE_URL}/mcc/airbnb"},
         {"@context": "https://schema.org", "@type": "BreadcrumbList",
          "itemListElement": AIRBNB_BREADCRUMB}])
    code5411 = page(
        "MCC 5411",
        "<h1>MCC 5411</h1>"
        "<p>What is MCC 5411?</p>"
        "<details><summary>What is MCC 5411?</summary><p>Grocery stores and supermarkets.</p></details>",
        [{"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": FAQ_5411}])
    return {"home": home, "mcc-shopee": shopee, "mcc-airbnb": airbnb, "mcc-code-5411": code5411}


def round_b(base):
    """B — hydration duplicate: the Organization node appears twice (same @id)."""
    home = base["home"]
    org = json.dumps({"@context": "https://schema.org", "@type": "Organization",
                      "@id": f"{BASE_URL}/#organization", "name": "check-mcc.sg",
                      "url": BASE_URL})
    dup = home.replace("</body>",
                       f'<script type="application/ld+json">{org}</script></body>')
    return {"home": dup}


def round_c(base):
    """C — ghost breadcrumb: schema labels/URLs absent from the visible nav."""
    ghost = json.dumps({"@context": "https://schema.org", "@type": "BreadcrumbList",
                        "itemListElement": [
                            {"@type": "ListItem", "position": 1, "name": "Deals Hub",
                             "item": f"{BASE_URL}/deals"},
                            {"@type": "ListItem", "position": 2, "name": "Shopee bargains",
                             "item": f"{BASE_URL}/mcc/shopee-bargains"}]})
    shopee = base["mcc-shopee"].replace("</body>",
                                        f'<script type="application/ld+json">{ghost}</script></body>')
    return {"mcc-shopee": shopee}


def round_d(base):
    """D — unsafe serialization: a raw <script> tag inside the Organization name
    breaks the JSON (invalid-json), trips unescaped-markup, and since the node
    fails to parse the expected types go missing (missing-expected-type)."""
    # hand-built serialization: the raw <script> and unescaped inner quotes make
    # the node both unsafe (unescaped-markup) and unparseable (invalid-json)
    poisoned = (f'{{"@context":"https://schema.org","@type":"Organization",'
                f'"@id":"{BASE_URL}/#organization",'
                f'"name":"check-mcc <script>alert(\\"x\\")</script>",'
                f'"url":"{BASE_URL}"}}')
    # the poisoned node is the page's ONLY JSON-LD, so with it unparseable the
    # expected Organization/WebSite types go missing too
    home = page("check-mcc.sg — Merchant Category Code lookup",
                "<h1>Merchant Category Codes</h1><p>Find the MCC for any merchant.</p>",
                [])
    home = home.replace("</body>",
                        f'<script type="application/ld+json">{poisoned}</script></body>')
    return {"home": home}


def round_e(base):
    """E — FAQ question in schema but rendered text diverges from the visible page."""
    visible = base["mcc-code-5411"]
    # strip the visible question so the schema question text has no visible twin
    visible = visible.replace("<p>What is MCC 5411?</p>", "<p>MCC 5411 explained</p>")
    visible = visible.replace("<summary>What is MCC 5411?</summary>",
                              "<summary>MCC 5411 explained</summary>")
    return {"mcc-code-5411": visible}


def round_f(base):
    """F — page expects FAQPage but ships no JSON-LD at all."""
    import re
    stripped = re.sub(r'<script type="application/ld\+json">.*?</script>', "", base["mcc-code-5411"],
                      flags=re.S)
    return {"mcc-code-5411": stripped}


ROUNDS = {
    "round-b-duplicate-entity": round_b,
    "round-c-ghost-breadcrumb": round_c,
    "round-d-unescaped-markup": round_d,
    "round-e-faq-not-visible": round_e,
    "round-f-missing-json-ld": round_f,
}

MANIFEST = {
    "generator": "scripts/generate_adversarial_fixtures.py",
    "regenerate": "python3 scripts/generate_adversarial_fixtures.py",
    "checker": "scripts/structured-data-check.py",
    "netloc": "www.check-mcc.sg",
    "loaderNaming": "www-check-mcc-sg__{page_key}.html",
    "rounds": [
        {"id": "A", "dir": "base",
         "pages": {"home": {"verdict": "pass", "defects": []},
                   "mcc-shopee": {"verdict": "pass", "defects": []},
                   "mcc-airbnb": {"verdict": "pass", "defects": []},
                   "mcc-code-5411": {"verdict": "pass", "defects": []}},
         "exitCode": 0, "quiet": "silent"},
        {"id": "B", "dir": "round-b-duplicate-entity",
         "pages": {"home": {"verdict": "defects", "defects": ["duplicate-entity"]}},
         "exitCode": 1},
        {"id": "C", "dir": "round-c-ghost-breadcrumb",
         "pages": {"mcc-shopee": {"verdict": "defects",
                                  "defects": ["breadcrumb-label-mismatch",
                                              "breadcrumb-url-mismatch",
                                              "breadcrumb-label-mismatch",
                                              "breadcrumb-url-mismatch"]}},
         "exitCode": 1},
        {"id": "D", "dir": "round-d-unescaped-markup",
         "pages": {"home": {"verdict": "defects",
                            "defects": ["unescaped-markup", "invalid-json",
                                        "missing-expected-type"]}},
         "exitCode": 1},
        {"id": "E", "dir": "round-e-faq-not-visible",
         "pages": {"mcc-code-5411": {"verdict": "defects", "defects": ["faq-not-visible"]}},
         "exitCode": 1},
        {"id": "F", "dir": "round-f-missing-json-ld",
         "pages": {"mcc-code-5411": {"verdict": "defects", "defects": ["missing-json-ld"]}},
         "exitCode": 1},
        {"id": "P", "dir": None,
         "desc": "one fetch-error site + one defect site (round B home) in one config",
         "exitCode": 2,
         "note": "errors take precedence over defects; both sites' findings stay in the report"},
    ],
}


def main():
    base = base_pages()
    OUT.mkdir(parents=True, exist_ok=True)

    base_dir = OUT / "base"
    base_dir.mkdir(exist_ok=True)
    for key, html in base.items():
        (base_dir / f"www-check-mcc-sg__{key}.html").write_text(html)

    for name, mutate in ROUNDS.items():
        d = OUT / name
        d.mkdir(exist_ok=True)
        for key, html in mutate(base).items():
            (d / f"www-check-mcc-sg__{key}.html").write_text(html)

    (OUT / "MANIFEST.json").write_text(json.dumps(MANIFEST, indent=2) + "\n")
    print(f"wrote {OUT} (base + {len(ROUNDS)} mutation rounds)")


if __name__ == "__main__":
    main()
