# Test Plan — review-funnel-instrumentation

Stage: test plan. Author: product-manager. Date: 2026-11-03.
Card: t_28d1d858. Branch: `review-funnel-instrumentation` (base `origin/main` @ `a94cf7d`).
PRD: `docs/hermes/review-funnel-instrumentation/prd.md` (authoritative — decisions D1–D4, scope §5, acceptance criteria §8, edge cases §10).
Scope key: this plan covers the PRD as written. Per D1 there is NO `signup_completed` GA4 event (docs alias only); per D2 `first_tool_call` is Option A (browser-surfaced). Anything else is out of scope by definition.

## 1. Strategy summary

1. Layers: vitest unit/integration (repo standard, `__tests__/**/*.test.ts`, node env, mongodb-memory-server, serial files per `vitest.config.ts`) → build gates (`npm run test && npm run lint && npm run build`) → manual GA4 admin verification + browser E2E against a local or preview build → post-deploy GA4 confirmation (deferred to QA stage card; no deploy from this stage).
2. Principle: the PRD's hard constraint (§6.2, §7) is "no new personal data in GA4 and no consent-gate weakening". Privacy cases (TC-PRIV-*) are therefore gating, not advisory: any failure blocks the QA pass.
3. GA4 property under test: `536822025` (Web stream). Evidence = `ga4` CLI output or Admin UI screenshot (DoD §8.1). Where the GA4 side cannot be exercised in this environment (no UI login / CLI auth), the case records a blocked outcome and the PRD §9 access runbook is the escalation path — it must not be silently skipped.
4. E2E execution: Playwright IS a devDependency (`playwright` 1.60 + `playwright-extra`, used by the root `test-*-login.mjs` scripts that drive Google sign-in), but vitest itself runs node-env over `__tests__/**/*.test.ts` only. UI/E2E cases are therefore specified as standalone Playwright scripts in the root-script pattern (or manual browser execution) against `npm run build && npm start`, using GA4 DebugView or a `dataLayer`/network breakpoint. `jsdom` is also available for a per-file `@vitest-environment jsdom` docblock if the FTC-07 guard test prefers vitest. The privacy-audit cases additionally use static grep gates that CAN run headless in CI.
5. Invariants under test (must hold after every change):
   - INV-1 consent gate: no client event reaches `gtag`/`dataLayer` unless `agent_utils_analytics_consent=accepted` in localStorage.
   - INV-2 server gate: no MP hit unless consent cookie + `_ga` + both env vars present.
   - INV-3 param allowlist: params ∈ {`destination`, `method` (`google`|`api_key`), `tool`/`tool_slug`/`api_resource` (slug), `source`, `runtime`, `http_method`, `response_status`}.
   - INV-4 `firstToolCallAt` lives only in the server DB; never in any response body, cookie, or GA4 param.
   - INV-5 analytics is never on the failure path: `first_tool_call` write and its surfacing can never fail a v1 request or the auth sync.

## 2. Acceptance matrix (PRD §8 → covering cases)

| # | Acceptance criterion (PRD §8) | Covering cases | Method / evidence |
| --- | --- | --- | --- |
| AC-1 | `onboarding_started`, `sign_up`, `first_tool_call` all marked key events in GA4 536822025 | TC-GA4-01, TC-GA4-02, TC-GA4-03, TC-GA4-04 | `ga4` CLI / Admin screenshot |
| AC-2 | Each event fires in DebugView/realtime when triggered; conversions > 0 in the report window | TC-UI-01, TC-UI-02, TC-UI-03, TC-GA4-05 | DebugView session + `ga4 report` output |
| AC-3 | Privacy audit: enumerated event/param table, no identifiers beyond §7 allowlist, no gate bypass | TC-PRIV-01, TC-PRIV-02, TC-PRIV-03, TC-PRIV-04, TC-PRIV-05 | Grep gates + unit tests + doc table |
| AC-4 | Unit tests: firstToolCallAt set exactly once (incl. concurrent); sync `hasMadeToolCall` for all three tenant states; sessionStorage guard dedupes | TC-FTC-01..07 | vitest, mongodb-memory-server |
| AC-5 | `npm run test`, `npm run lint`, `npm run build` pass | TC-REG-01 | CI/terminal output |
| AC-6 | Docs updated (§5.2) incl. GA4 access runbook | TC-DOC-01, TC-DOC-02, TC-DOC-03 | doc diff review |
| AC-7 | If D3 included: audit-log page renders new title/H1/intro; diff limited to `lib/seo-tools.ts` | TC-COPY-01, TC-COPY-02, TC-COPY-03 | rendered page + `git diff` |
| AC-8 | No changes outside the worktree branch; base checkout preserved | TC-REG-02 | `git status` in base checkout + branch diff scope |

## 3. Test cases

Format: ID (type) — objective; given/pre/steps/expected. Types: P positive, N negative, B boundary, R regression, E2E browser, CFG configuration, DOC docs, AUD audit.

### 3.1 GA4 configuration (PRD §5.1) — manual/CLI, run in QA stage or when access is available

TC-GA4-01 (CFG/R): `onboarding_started` remains a key event.
1. Given: GA4 536822025, Editor access (PRD §9).
2. `ga4 report 536822025 --dims eventName --metrics conversions` or Admin → Key events.
3. Expected: `onboarding_started` listed as key event (confirmed working 2026-10-15; this is anti-regression only). If CLI auth fails → follow PRD §9.2 fallback and record blocked status with the exact error.

TC-GA4-02 (CFG/P): `sign_up` can be marked key event.
1. Given: `sign_up` has live data since 2026-09-21, so it appears under Admin → Events.
2. Mark it (Admin → Events → toggle, or Admin API `updateKeyEvent` if exposed).
3. Expected: appears in Admin → Key events list; evidence captured.

TC-GA4-03 (CFG/P): `first_tool_call` marked key event before first arrival.
1. Given: event name not yet collected.
2. Admin → Key events → New → `first_tool_call` (accepts not-yet-collected names).
3. Expected: name registered; shows "not collected yet" until TC-UI-03's first firing; registered count increments to 3 total funnel key events.

TC-GA4-04 (N): key-event marking rejected without permission.
1. Given: a role with Viewer only (or CLI token lacking `analytics.edit`).
2. Attempt the marking.
3. Expected: permission error — documents PRD §9.1 requirement; verify the error is a permission error and not a wrong-account/property pairing error (PRD §9.3 pitfall from the 2026-10-15 check-mcc session) before concluding.

TC-GA4-05 (R): conversions column populates post-marking.
1. Given: all three events marked; TC-UI-01..03 each fired once with consent.
2. `ga4 report 536822025 --dims eventName --metrics conversions` after the processing window.
3. Expected: conversions > 0 for `onboarding_started`, `sign_up`, `first_tool_call`; `signup_completed` does NOT appear as an event name anywhere (D1).

### 3.2 Funnel UI / E2E (browser, consent accepted unless stated)

TC-UI-01 (E2E/P): `onboarding_started` fires on CTA click.
1. Build (`npm run build && npm start`) with real `NEXT_PUBLIC_GA_MEASUREMENT_ID`.
2. Accept consent (sets `agent_utils_analytics_consent=accepted`).
3. Click a Get-API-Key CTA (`components/GetApiKeyButton.tsx`).
4. Expected: GA4 DebugView shows `onboarding_started` with `destination` = `login` (signed out) or `dashboard` (signed in); navigation completes. Regression only — this path is unchanged code.

TC-UI-02 (E2E/P): `sign_up` fires only for genuinely new accounts.
1. Fresh browser profile (no Firebase session), consent accepted.
2. Complete Google sign-in so `/api/auth/sync` returns `onboarding.isNewAccount: true`.
3. Expected: DebugView shows `sign_up` with `method: 'google'`, exactly once.
4. Repeat sign-out/sign-in as the SAME user.
5. Expected: no second `sign_up` (edge case §10.3). Regression only — unchanged code.

TC-UI-03 (E2E/P): `first_tool_call` surfaces on the owner's browser after the tenant's first v1 success.
1. Prerequisite: a tenant owned by the test account with a successful v1 `agentKey` call already made (via curl — sets `firstToolCallAt` server-side).
2. Sign in to the dashboard with consent accepted, fresh sessionStorage.
3. Expected: DebugView shows `first_tool_call` with `method: 'api_key'` (plus `tool` if PRD §5.3.4 includes it), exactly once.
4. Reload the dashboard several times.
5. Expected: no repeat firing (sessionStorage guard).

TC-UI-04 (N): consent declined → no funnel events at all.
1. Fresh profile, consent banner dismissed/declined (localStorage absent or ≠ accepted).
2. Click CTA; sign in; visit dashboard with a tool-call-primed tenant.
3. Expected: zero GA4 hits for all three events; no network request to `google-analytics.com` beyond none; INV-1/INV-2 hold. Under-measurement accepted per §10.1.

TC-UI-05 (B): storage-disabled browser.
1. Block `localStorage`/`sessionStorage` (site data blocked) but keep consent impossible → covered by TC-UI-04 for the gate; separately: consent cookie set via devtools while storage APIs throw.
2. Exercise TC-UI-03 conditions.
3. Expected: no crash anywhere; event fires at most once per eligible load (existing `try/catch` pattern in `lib/analytics.ts`); no request failure.

TC-UI-06 (B): second browser/device of the same owner.
1. Repeat TC-UI-03 in a different browser with its own sessionStorage.
2. Expected: `first_tool_call` may fire again (per-browser once) — accepted §10.4; server-side `firstToolCallAt` unchanged (verify via DB read in TC-FTC-01 fixture).

### 3.3 first_tool_call unit/integration (vitest, in-memory Mongo — new suite)

TC-FTC-01 (P): first successful v1 agentKey call sets `firstToolCallAt` exactly once.
1. Fixture: `makeTenant()` via `__tests__/v2/_helpers.ts`.
2. Drive one successful v1 route call (pattern of `__tests__/v2/audit.test.ts`) or call the new marking helper directly.
3. Expected: `firstToolCallAt` transitions null → Date ≈ now; second successful call does not move it.

TC-FTC-02 (B): concurrent first calls — exactly one write.
1. Fire N (≥ 10) parallel successful agentKey calls for the same tenant (or parallel invocations of the atomic conditional `findOneAndUpdate({tenantId, firstToolCallAt: null}, {$set: …})`).
2. Expected: single resulting timestamp; exactly one updater matched (count matched === 1); no duplicate writes (PRD §8.4, edge §10.5).

TC-FTC-03 (N): non-agentKey routes never mark.
1. Successful admin-key route and public route calls.
2. Expected: `firstToolCallAt` stays null (PRD §5.3.2 — agentKey routes only).

TC-FTC-04 (N): excluded outcomes never mark.
1. Auth failure (bad key), rate-limited call, idempotency replay.
2. Expected: `firstToolCallAt` stays null (same exclusions as `api_call_succeeded`, §10.6).

TC-FTC-05 (N): marking failure never fails the request.
1. Make the Tenant update throw (e.g. mocked model rejection or dropped collection), fire a valid v1 call.
2. Expected: the API call still returns its normal success envelope (INV-5; fire-and-forget semantics per §5.3.2).

TC-FTC-06 (P): `/api/auth/sync` payload `hasMadeToolCall` correct for all three states.
1. State (a): no Tenant for the ownerUid → `hasMadeToolCall: false`.
2. State (b): Tenant exists, `firstToolCallAt: null` → false.
3. State (c): Tenant with `firstToolCallAt` set → true.
4. Expected: boolean present in `onboarding` object alongside existing `hasAgent`/`isNewAccount`; no other payload shape change; `firstToolCallAt` value itself NOT exposed (INV-4).

TC-FTC-07 (P): `trackFirstToolCall()` sessionStorage guard.
1. No guard-helper test exists yet in `__tests__/` (verified: no `sessionStorage` hits) — this is the first; write it as a vitest unit with a stubbed storage (or a `@vitest-environment jsdom` docblock file, jsdom is a devDependency), mirroring the guard semantics of `trackConnectionConfirmed` in `lib/analytics.ts`; call twice.
2. Expected: `trackEvent` invoked once with `('first_tool_call', { method: 'api_key', … })`; second call suppressed; storage-disabled path (storage APIs throw) still fires once per eligible call without crashing.

TC-FTC-08 (B): suspended/deleted tenant with a prior tool call.
1. Tenant `status: 'suspended'`, `firstToolCallAt` set; owner signs in.
2. Expected: surfacing still behaves (§10.8 — coarse label only); no error.

### 3.4 sign_up path (verify-only, D1)

TC-SIGN-01 (R/AUD): no duplicate `signup_completed` event exists.
1. `grep -rn "signup_completed" --include='*.ts' --include='*.tsx' components lib app __tests__` → only docs hits allowed (`docs/analytics/*` alias note).
2. Expected: zero code hits (D1; firing both would double-count).

TC-SIGN-02 (R): existing `sign_up` flow unchanged.
1. Diff review: `components/AuthProvider.tsx`, `lib/analytics.ts` sign_up paths at most extended for `first_tool_call` surfacing, `sign_up` firing logic untouched.
2. Expected: `trackSignUp('google')` still gated on `isNewAccount` and consent (covered live by TC-UI-02).

### 3.5 Privacy audit (gating — INV-1..4)

TC-PRIV-01 (AUD): enumerated event/param table complete.
1. Grep all `trackEvent(`, `track*(` helpers in `lib/analytics.ts` + callers, plus the server MP payload in `lib/server/analytics.ts`.
2. Expected: every event name and param enumerated in the PRD §8.3 table in `docs/analytics/agent-utils-events.md`; table matches code exactly (adds `sign_up`, `first_tool_call` rows + `signup_completed` alias note).

TC-PRIV-02 (AUD/N): no identifiers in any param.
1. Static gate (scriptable, CI-runnable): assert params ⊆ INV-3 allowlist; assert no call site passes variables derived from `email`, `uid`, `apiKey`, token, or raw URL/query.
2. Expected: clean. Any hit is a defect, severity blocker.

TC-PRIV-03 (N): consent-gate bypass check.
1. Unit: `trackEvent` with consent ≠ accepted → no `gtag`/`dataLayer` write (existing behavior; add explicit case for the new `first_tool_call` helper).
2. Server: MP path with missing consent cookie / missing `_ga` / missing env vars → no fetch (extend `__tests__/lib/server-analytics.test.ts` pattern).
3. Expected: all negative paths suppress emission.

TC-PRIV-04 (AUD): `firstToolCallAt` containment.
1. Grep response-body construction sites (`/api/auth/sync` route, dashboard data routes) for `firstToolCallAt`.
2. Expected: appears only in server-side model/query code and the derived boolean; never serialized into any response or cookie (INV-4).

TC-PRIV-05 (R): public docs claim still true.
1. Re-read the header claim in `docs/analytics/agent-utils-events.md` ("never include API keys, request bodies, emails, Firebase UIDs…") against the final code.
2. Expected: claim remains accurate after the new event; amend if wording needs the new field mentioned.

### 3.6 Optional copy refresh (D3, severable — skip cleanly if dropped)

TC-COPY-01 (P): `/tools/audit-log` renders refreshed strings.
1. `npm run build && npm start`; open `/tools/audit-log`.
2. Expected: `<title>`/OG use the new `metaTitle` starting with the exact phrase "AI agent audit log" (case per final string, e.g. `AI Agent Audit Log API — Immutable Decision Trail`); H1 = `AI Agent Audit Log`; `whatItDoes` intro opens with the exact phrase; description ≤ 160 chars; title ≤ 60 chars.

TC-COPY-02 (R): only the audit-log entry changed.
1. `git diff lib/seo-tools.ts`.
2. Expected: diff touches only the audit-log object's `metaTitle`, `h1`, `whatItDoes` (PRD §5.4 guardrails); no URL/canonical/docsUrl/schema/code-example changes; all other tool entries byte-identical (AC-7).

TC-COPY-03 (R): page still force-static.
1. Build output shows `/tools/audit-log` as static (unchanged `dynamic = 'force-static'` in `app/tools/[slug]/page.tsx`).
2. Expected: no dynamic rendering introduced; `npm run build` artifact list unchanged in kind.

### 3.7 Regression / process gates

TC-REG-01 (R): full verify suite.
1. `npm run test && npm run lint && npm run build` on the branch.
2. Expected: all green (AC-5). New suite files included in the run (`__tests__/` glob picks them up automatically).

TC-REG-02 (R): workspace hygiene.
1. `git status` in the BASE checkout `/Users/gibson.tang/Dropbox/my-files/code/agent-utils` — unchanged vs its pre-existing dirty state (D4; `.gitignore`, `AGENTS.md`, untracked dirs untouched).
2. `git -C <worktree> log origin/main..HEAD` — commits only on `review-funnel-instrumentation`.
3. Expected: base preserved; branch diff limited to PRD §5 paths (`models/v2/Tenant.ts`, `lib/v2/route.ts`, `app/api/auth/sync/route.ts`, `components/AuthProvider.tsx` or new dashboard component, `lib/analytics.ts`, `docs/analytics/*`, optionally `lib/seo-tools.ts`, plus test files).

TC-REG-03 (R): no deploy side effects.
1. Confirm no push/merge/deploy happened during the test stage.
2. Expected: nothing merged to main; Coolify untouched (deploy only after QA + review + authorization, PRD §6.5).

TC-REG-04 (R): existing funnel-adjacent events untouched.
1. Grep + diff review for `tool_viewed`, `api_call_succeeded`, `connection_confirmed`, `api_key_activated`, `pairing_code_created`.
2. Expected: firing sites and params byte-identical (PRD §3 last row).

### 3.8 Docs (PRD §5.2, §9)

TC-DOC-01 (DOC): `docs/analytics/agent-utils-events.md` gains `sign_up` + `first_tool_call` rows with correct params and the `signup_completed` alias note (D1).

TC-DOC-02 (DOC): `docs/analytics/agent-utils-monitoring.md` adds both events to the GA4 report list, notes key-event status and the 2026-10-15 baseline (conversions were 0 pre-marking).

TC-DOC-03 (DOC): GA4 access runbook present in-repo (property/account pairing, required role, UI path, CLI fallback, PRD §9.3 pitfall, first_tool_call verification lag §9.4).

## 4. Test data / environments

1. Unit: mongodb-memory-server via `__tests__/helpers/mongodb.ts` (existing pattern; serial file execution is mandated by `vitest.config.ts`).
2. E2E: local production build with real Firebase env + GA4 measurement ID; two browser profiles (or chrome + firefox) for the multi-browser boundary case; a throwaway Google account for TC-UI-02 (new-account path cannot be re-run for the same account).
3. GA4: property `536822025`; access via gibtang@gmail.com SSO or `ga4` CLI with `analytics.edit`. Blocked access is a recorded outcome (PRD §9), not a skip.

## 5. Exit criteria

1. All P/B cases in §3.3 pass and gating privacy cases (§3.5) pass — these are the new-behaviour core.
2. All regression cases (§3.7) pass; suite green on `npm run test && npm run lint && npm run build`.
3. GA4 cases: either executed with evidence, or explicitly recorded BLOCKED with the PRD §9 reason (access), for the QA stage to pick up.
4. D3 sub-scope either fully passing (§3.6) or cleanly excluded from the build diff (severable) — never half-applied.
5. No defects of severity blocker/high open; medium/low logged on the board with case IDs.

## 6. Defect severity guide

1. Blocker: any INV-1..5 break (privacy or reliability); duplicate event firing; request failure caused by analytics.
2. High: key-event marking impossible despite correct access; `hasMadeToolCall` wrong in any of the three states; concurrent double-write.
3. Medium: copy-refresh string violations (length/phrase placement); doc table drift.
4. Low: directional-count discrepancies explainable by ad blockers/consent decline (§10.1–10.2 — accepted, document only).
