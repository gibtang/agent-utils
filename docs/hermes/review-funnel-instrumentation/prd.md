# PRD — review-funnel-instrumentation (agent-utils.com)

Stage: PM spec. Author: product-manager. Date: 2026-11-03.
Worktree: `/Users/gibson.tang/Dropbox/my-files/code/agent-utils-review-funnel-instrumentation`
Branch: `review-funnel-instrumentation` (base `origin/main` @ `a94cf7d`).
Source request: 2026-10-12 execution action items, items 9 (P1, funnel instrumentation) and 8 (P2, optional audit-log copy refresh), plus the 2026-10-14 execution update.

## 1. Goal

Make the agent-utils.com product funnel (visit → signup → first tool call) measurable in GA4 property `536822025`, without collecting any new personal data, so product and pricing decisions (PRICING_IMPLEMENTATION_PLAN.md) are grounded in conversion counts instead of raw traffic.

Secondary: a small, evidence-based title/H1/intro refresh for `/tools/audit-log` (optional item 8).

## 2. Evidence and verified current state

From the 2026-10-12 review and the 2026-10-14/15 execution update (all verified then):

1. `onboarding_started` fired exactly once (1 user) in 28d; GA4 conversions column = 0 for every event — no key events were configured at review time.
2. GA4 check on 2026-10-15 (after re-auth): `onboarding_started` is ALREADY marked as a key event on the Web stream; `purchase` is also marked. Nothing left to configure for it — this item collapses to verification only.
3. `signup_completed` and `first_tool_call` do not exist in GA4 recent events; they require app-side instrumentation before any key-event marking can be verified.
4. Repo state at this branch (verified by code inspection, see §6 for exact files):
   - `onboarding_started` fires in `components/GetApiKeyButton.tsx` (param `destination`: `login|dashboard`), consent-gated.
   - A signup event ALREADY EXISTS under the GA4-recommended name `sign_up`: `components/AuthProvider.tsx` fires it when `/api/auth/sync` returns `onboarding.isNewAccount`, with param `method: 'google'` (only auth provider). Firing since commit `faf6965` (2026-09-21).
   - `first_tool_call` does not exist anywhere (grep verified).
   - Server-side v1 API success already emits `api_call_succeeded` via Measurement Protocol, but ONLY for consented browser requests carrying the `_ga` cookie — real agent/API-key traffic (the thing we want to measure) is deliberately excluded by that gate.

Bug repro (measurement defect, not a code crash):

```sh
ga4 report 536822025 --dims eventName --metrics conversions
# before this work: conversions = 0 for every row except onboarding_started/purchase
```

Funnel steps 2 (signup) and 3 (first tool call) are invisible: step 2 exists under a different name than the request assumed and is not a key event; step 3 is not instrumented at all.

## 3. Funnel definition

| Step | GA4 event | Params (all coarse labels, no identifiers) | Fires when |
| --- | --- | --- | --- |
| 1. Onboarding intent | `onboarding_started` (existing) | `destination` | Visitor clicks a Get-API-Key CTA |
| 2. Registration | `sign_up` (existing, becomes key event) | `method` (`google`) | `/api/auth/sync` reports a genuinely new account |
| 3. Activation | `first_tool_call` (new) | `method` (`api_key`), `tool` (v1 resource label, e.g. `audit`) | Tenant's first successful v1 tool call, surfaced to GA4 from the owner's consented browser (see D2) |

Existing adjacent events (`tool_viewed`, `api_call_succeeded`, `connection_confirmed`, `api_key_activated`, `pairing_code_created`) are unchanged.

## 4. Decisions

D1 — Keep `sign_up`; do NOT add a duplicate `signup_completed` event. The request assumed signup measurement was missing; it exists under GA4's recommended name with the exact `method` attribution asked for. Renaming would orphan ~6 weeks of data and firing both would double-count conversions. The name `signup_completed` is recorded as an alias in docs only. Default adopted; flag at review if the literal name is required.

D2 — `first_tool_call` is measured from the owner's consented browser (Option A), not server-side for raw API traffic (Option B). Option A: the server records a one-time `firstToolCallAt` on the Tenant at the first successful v1 tool call; `/api/auth/sync` exposes a boolean; the dashboard fires the GA4 event once per browser (sessionStorage guard, same pattern as `connection_confirmed`). Option B (server-side MP event per tenant with a synthetic hashed-tenant client_id) would measure agent-only tenants that never open the dashboard, but introduces a durable pseudonymous account identifier into GA4, which contradicts the site's published no-user-IDs analytics stance. Option A is the default. Option B requires explicit user approval on the privacy trade-off (recorded as open question Q1).

D3 — Include the optional `/tools/audit-log` copy refresh. It is small (string fields in `lib/seo-tools.ts` only; page is `force-static`, no URL/canonical/route change) and evidence-based ("ai agent audit log" 10 impr pos 81.5 + variants is the only recurring query theme). Guardrails in §5.4. Drop it instead if review prefers a docs-only cycle — it is severable.

D4 — Base branch is `origin/main` (`a94cf7d`), not the local stale `main` (11 behind; missing the recreated Coolify deploy app config `x3kpezlr34x06i2nbp8dq43i`). The base checkout's uncommitted changes (`.gitignore`, `AGENTS.md`, untracked dirs) are untouched.

## 5. Scope

### 5.1 GA4 configuration (admin UI / API; no code)

1. Verify `onboarding_started` is still marked as a key event (was confirmed 2026-10-15).
2. Mark `sign_up` as a key event (it has live data since 2026-09-21, so it appears in Admin → Events).
3. After the first real `first_tool_call` arrives (or via Admin → Key events → New, which accepts not-yet-collected names), mark `first_tool_call` as a key event.
4. Optional, reporting-only: register event-scoped custom dimensions if param breakdowns are wanted in Explore (not required by DoD).

### 5.2 Application changes — signup side (verify-only + docs)

1. No behavioural change. Verify the `sign_up` path end-to-end: new-account sync → `trackSignUp('google')` → consent gate.
2. Update `docs/analytics/agent-utils-events.md` (add `sign_up`, `first_tool_call` rows + `signup_completed` alias note) and `docs/analytics/agent-utils-monitoring.md` (add both events to the GA4 report list; note key-event status and the 2026-10-15 baseline).

### 5.3 Application changes — first_tool_call (Option A)

1. `models/v2/Tenant.ts`: add `firstToolCallAt: Date | null` (default null).
2. `lib/v2/route.ts`: after a successful handler result (same spot that emits `api_call_succeeded`), one atomic conditional `findOneAndUpdate({ tenantId, firstToolCallAt: null }, { $set: { firstToolCallAt: now } })` for `agentKey` routes only. Fire-and-forget; never fails the request. Skipped for idempotency replays, auth failures, rate limits (same exclusions as `api_call_succeeded`).
3. `app/api/auth/sync/route.ts`: extend the `onboarding` payload with `hasMadeToolCall` (Tenant lookup by `ownerUid`; absent tenant → false).
4. `components/AuthProvider.tsx` (or a small dashboard client component, builder's choice): when `hasMadeToolCall` is true, fire `trackEvent('first_tool_call', { method: 'api_key', tool: … })` at most once per browser session via sessionStorage guard. The `tool` label: if the per-tool breakdown is not cheaply available at the sync boundary, omit `tool` and keep `method` only (the action item requires method attribution; `tool` is nice-to-have).
5. `lib/analytics.ts`: add a `trackFirstToolCall()` helper mirroring the existing guard helpers.

### 5.4 Optional copy refresh — /tools/audit-log (severable)

`lib/seo-tools.ts`, audit-log entry only; title ≤ 60 chars, description ≤ 160, exact phrase "AI agent audit log" placed once in title and once in H1 or the first intro sentence; no URL, canonical, schema-type, or code-example changes; all other tools untouched.

1. `metaTitle`: lead with the exact phrase, e.g. `AI Agent Audit Log API — Immutable Decision Trail` (48 chars).
2. `h1`: `AI Agent Audit Log` (currently "Audit Logging for AI Agents").
3. `whatItDoes`: open with the exact phrase in natural prose (it already contains "AI agent audit log" mid-paragraph; move it to the opening sentence).

## 6. Out of scope

1. Server-side GA4 events for API-key traffic (Option B) — needs explicit privacy sign-off (Q1).
2. Any new PII, user IDs, emails, Firebase UIDs, API keys, request bodies, or dynamic path segments in GA4 — hard constraint, not just out of scope.
3. Mobile-stream work, check-mcc or dramasub items, sitemap/robots changes, new pages or tools.
4. Pricing implementation itself; this only feeds it data.
5. Deploy/merge — Coolify deploys via the GitHub workflow after merge; no deploy without QA pass + user authorization.

## 7. Privacy constraints (verify, do not weaken)

Every GA4 event must continue to flow through `trackEvent`'s consent gate (`agent_utils_analytics_consent=accepted` in localStorage) or the server MP path's consent+`_ga` gate. The audit in §8 must confirm no event param contains identifiers. `firstToolCallAt` stays in the server DB only. Param allowlist: `destination`, `method` (`google|api_key`), `tool` (slug), `tool_slug`, `source`, `runtime`, plus the existing server labels.

## 8. Acceptance criteria

1. GA4 `536822025`: `onboarding_started`, `sign_up`, and (once observed) `first_tool_call` are all marked key events — screenshot or `ga4` CLI evidence.
2. Realtime/debug verification: each of the three events fires in GA4 DebugView or realtime when its trigger is exercised (CTA click; new-account sync; first-tool-call surfacing). `ga4 report 536822025 --dims eventName --metrics conversions` shows conversions > 0 for marked events in the following window.
3. Privacy audit: an enumerated table of every event name + params sent from the repo (client and server paths) shows no identifiers beyond the allowlist in §7; no consent-gate bypass introduced.
4. Unit tests: Tenant `firstToolCallAt` set exactly once under concurrent/first-success conditions; sync payload `hasMadeToolCall` correct for (a) no tenant, (b) tenant without tool calls, (c) tenant with `firstToolCallAt` set; sessionStorage guard prevents duplicate `first_tool_call`.
5. Existing suites pass: `npm run test`, `npm run lint`, `npm run build` (repo verify commands).
6. Docs updated (§5.2) including the GA4 access runbook (§9).
7. If D3 included: `/tools/audit-log` renders the new title/H1/intro; `git diff` limited to `lib/seo-tools.ts` for that sub-change.
8. No changes outside the worktree branch; base checkout preserved.

## 9. GA4 access requirements (documented in-repo as part of §5.2)

1. Property: `agent-utils.com`, GA4 property `536822025` (Web stream). Editor role (or "Manage key events" + "Edit" permission) on the containing Analytics account is required to mark key events.
2. UI path: Analytics home → Admin → Data display → Events / Key events (`#/)admin/…` property-scoped URLs). Sign-in is Google SSO (gibtang@gmail.com). If UI login is blocked, the `ga4` CLI (service-account / OAuth with `analytics.edit` scope) is the fallback; key-event marking via Admin API `updateKeyEvent` where exposed.
3. Known pitfall from the 2026-10-15 session (check-mcc property): permission errors can come from targeting the wrong Analytics account for a property ID — verify the account/property pairing before concluding access is missing.
4. Key events can only be *verified* in GA4 after the event name has arrived at least once; `first_tool_call` verification therefore trails first real traffic by up to a window.

## 10. Edge cases

1. Consent declined / storage disabled → no events fire by design (under-measurement accepted; documented).
2. Ad blockers / GA script never loads → events queue harmlessly in `dataLayer` or drop; measurement directional only.
3. Re-login by an existing user → `isNewAccount` false → no duplicate `sign_up`.
4. Multiple browsers/devices per owner → each may fire `first_tool_call` once (sessionStorage is per-browser); event counts stay directional, per-tenant truth remains server-side `firstToolCallAt`.
5. Concurrent first tool calls from the same tenant → atomic conditional update guarantees exactly one `firstToolCallAt` write.
6. Idempotent v1 replays, auth failures, rate-limited calls → excluded from the first-tool-call trigger (same rule as `api_call_succeeded`).
7. Owner never revisits the dashboard → their activation is invisible in GA4 until they do (Option A limitation; server DB remains source of truth).
8. Tenant suspended/deleted between call and dashboard visit → still fine; event is a coarse label only.
9. Sync failure/network error → no false `first_tool_call` (payload-gated).
10. `first_tool_call` arrives before key-event marking → visible in Events report unmarked until §5.1 step 3 executes.

## 11. Risks / open questions

1. Q1 (non-blocking, default = no): Approve Option B server-side measurement for agent-only tenants despite the pseudonymous identifier? Needed only if dashboard-visit coverage proves too lossy.
2. Q2 (non-blocking): If review wants the literal `signup_completed` name despite D1, it becomes a 1-line event-name change plus key-event re-marking; data continuity cost applies.
3. Low risk: copy refresh is string-only on a force-static page; revalidation follows the normal deploy pipeline.
4. Anban card linkage could not be performed this run (agent token revoked 2026-09-30; `/api/agent/*` → 401 until reissued). Kanban tasks t_a4c5368c → t_28d1d858 → t_a7397f29 → t_eab0ebdc → t_19dc9731 are the tracking chain; link/create the Anban card per repo rules once the token is reissued.

## 12. Deliverables

1. This PRD at `docs/hermes/review-funnel-instrumentation/prd.md` (committed on `review-funnel-instrumentation`).
2. Downstream stages (test-plan t_28d1d858, build t_a7397f29, QA t_eab0ebdc, announce t_19dc9731) all reuse this same worktree; their board workspace_path was updated accordingly.
