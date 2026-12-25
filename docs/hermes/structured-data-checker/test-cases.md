# Test plan — structured-data-checker

Companion to `docs/hermes/structured-data-checker/prd.md`; tracking issue agent-utils#53.

## Acceptance matrix

| # | Case | Expected | Method |
|---|------|----------|--------|
| 1 | Fixture: valid page | pass — entities parse, expected types present, breadcrumbs match visible anchors | unit (fixture HTML) |
| 2 | Fixture: missing JSON-LD | verdict "no structured data" (defect only if expected types configured non-empty) | unit |
| 3 | Fixture: invalid JSON in ld+json node | defect: parse failure with node snippet | unit |
| 4 | Fixture: duplicate entities | defect: same @type/@id twice (or type without @id counted per node) | unit |
| 5 | Fixture: breadcrumb mismatch | defect: URL/label not found in visible HTML | unit |
| 6 | Fixture: unescaped markup | defect: raw `<` inside JSON string | unit |
| 7 | FAQ visibility | FAQPage questions each appear in visible HTML text | unit |
| 8 | Exit codes | all-pass → 0; any defect → 1; unreachable site → that site flagged, overall 2 only if every site unreachable | unit + live |
| 9 | Live smoke | check-mcc.sg, japan-like.com, stork-ticker.com: run completes, JSON well-formed, ≤3 pages/site, final URLs recorded | live run |
| 10 | Config coverage | every site in AGENTS.md 'Live sites (prod)' has an entry (spot-check 5, incl. one no-JSON-LD site) | config assert |
| 11 | robots/rate | no more than 3 sequential requests per site; honors robots disallow for sampled paths | unit |

## Failure / boundary cases

1. HTTP 4xx/5xx/timeout on a page → page marked unreachable, run continues.
2. @graph containers → flatten to entity list before checks.
3. Non-UTF8 HTML → bounded decode, report note.
4. Empty config for a site → site skipped with warning.

## Regression cases

1. Existing agent-utils test suite green (vitest) — script is additive, no app changes.
2. Determinism: same fixtures → identical JSON report (sorted keys).

## UI / E2E cases

None — CLI tool; no browser involvement by design (raw HTML only).

## QA gate

QA_PASS requires all matrix rows green; failures → queue.py rework (max 3). Merge to agent-utils main authorized on completion; PM then switches the cron prompt to invoke the script (separate 1-line PM change, not a worker task).
