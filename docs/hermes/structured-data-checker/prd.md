# PRD — structured-data-checker (agent-utils)

- Item: `agent-utils/structured-data-checker`
- Tracking issue: https://github.com/gibtang/agent-utils/issues/53 (spec, verification, DoD)
- Worktree: `/Users/gibson.tang/Dropbox/my-files/code/agent-utils/worktrees/structured-data-checker`, branch `work/structured-data-checker` from `origin/main` @ `55817d2`
- Authorization: user GO 2026-12-25 (A2Z Soft thread) incl. merge on completion; the "deploy" is the PM cron adopting the script.

## Goal

One shared script the Friday-09:00 cron runs to validate server-rendered JSON-LD across **all launched sites** — the operationalization of the check semantics in check-mcc#588. Today that check is manual curl-per-site; it must become a single, config-driven, exit-coded tool.

## Scope

1. `scripts/structured-data-check.py` — stdlib-only (urllib via curl subprocess per host quirks, or requests if already vendored); runs on Mac and VPS.
2. Per-site config (JSON or YAML in `scripts/structured-data-sites.json`): site → sample pages (homepage + up to 3 template URLs) + expected schema types per page. Seed config covers every site in AGENTS.md 'Live sites (prod)': 8 SEA *-like, japan/korea/taiwan-like, stork-ticker, form-like, hotel-like.co, taiwantrainprice, alishansunrise, hakone-day-trip, check-mcc.sg, dramasub.asia, ai-downdetector.com. Sites with no JSON-LD today get expected-type = none → reported as "no structured data", NOT a run failure.
3. Checks per page (from #588): ld+json nodes parse; entity uniqueness per @type/@id; expected-vs-actual types; BreadcrumbList URLs/labels vs visible HTML; FAQPage questions visibly present; no unescaped `<` in JSON strings.
4. Output: JSON report (site → page → verdicts) + human summary line per site; exit codes 0 (all pass) / 1 (defects found) / 2 (run error, e.g. site unreachable).
5. No changes to check-mcc or any site repo — checker only.

## Hard constraints

1. Raw HTML only — no headless browser, no JS execution (the whole point is server-rendered data).
2. Respects robots.txt, sane rate limits (≤3 pages per site, sequential fetch, timeout per page).
3. Deterministic output for CI-able fixtures; secrets-free (public pages only).
4. Commit early, push often (in-Dropbox worktree caveat).

## Edge cases

1. Site down/unreachable → exit path 2 for that site, run continues; report marks it.
2. Pages with multiple ld+json nodes (including @graph) → entity-level dedupe by @id where present.
3. Non-UTF8 / huge HTML → bounded read.
4. Redirects (apex→www, http→https) → follow, record final URL.

## Acceptance summary

Fixture unit tests (valid page, missing-JSON-LD, invalid-JSON, duplicate entity, breadcrumb mismatch, unescaped markup) each produce correct verdicts; live smoke run on 3 real sites completes with well-formed JSON + correct exit codes; cron integration demo (one manual Friday-job-path invocation).
