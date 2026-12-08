# CLAUDE.md

Private Splitwise-style expense-sharing app for one friend group (5–50 people, invite-only).
Full plan: `docs/plan.md`. Read the section for the feature you are building before starting.

## Stack

- React + TypeScript + Vite, Tailwind CSS + shadcn/ui, TanStack Query
- Capacitor for the Android APK; the same build is the web app / PWA
- Supabase: Postgres, Auth (Google + email magic link), Realtime, Storage, Edge Functions
- Vitest + fast-check for logic, Playwright for web flows, GitHub Actions for CI
- oxlint for linting, Prettier for formatting (TypeScript 7, `tsc -b` for typechecking)

## Commands

```
npm run dev            # Vite dev server on http://localhost:5173
npm test               # Vitest once (npm run coverage enforces 100% on src/lib/money)
npm run lint           # oxlint
npm run typecheck      # tsc -b
npm run format         # Prettier
npx supabase start     # local Supabase (needs Docker); migrations apply on start/reset
```

## Layout

```
src/lib/money/        split, allocate, balances, simplify-debts (pure TS, no I/O, fully unit-tested)
src/lib/api/          typed wrappers around Supabase RPCs and selects
src/features/<name>/  screens and components per feature
supabase/migrations/  SQL migrations (schema, RLS, RPCs), one per change, never edit an applied one
supabase/tests/       SQL tests for RLS and RPCs
scripts/              dev scripts (e.g. regenerating the SQL parity fixture)
docs/plan.md          the plan
```

## Money rules (never break these)

- Money is an integer in minor units (paise/cents): `number` in TS (safe up to 2^53), `bigint` in Postgres. Never a float, never `toFixed` for maths.
- Parse user input with string maths: "100.50" → 10050. No `parseFloat(x) * 100`.
- Splits use the largest-remainder method: floor each share, then give the leftover units to the largest fractional remainders. Break ties by rotating the start position by `seed % n`, where `seed` is the first 8 hex digits of the expense UUID. `private.allocate` in SQL uses the same rule; `src/lib/money/fixtures/sql-allocate-vectors.json` (300 vectors computed by Postgres) proves it. If either side changes, regenerate it with `scripts/gen-allocate-vectors.py` and keep the test green.
- Percentages are stored as basis points (33.33% → 3333) and must sum to 10000.
- Refunds are negative amounts: split the absolute value, then flip the sign.
- Every expense must satisfy Σpaid = Σowed = amount in its own currency **and** in the group currency.
- Foreign-currency expenses: the client sends `fx_rate`. The DB converts the total once and splits the converted total with `allocate`. Never convert row by row.
- Never add balances from groups that use different currencies. Overall totals are per currency (`balances_by_currency`).

## Database rules

- Clients only SELECT. **All writes go through RPCs** in `public` (`save_expense`, `delete_expense`, `restore_expense`, `record_settlement`, `confirm_settlement`, `create_group`, `join_group`, `add_placeholder_member`, `claim_placeholder`, `leave_group`, …). Never add INSERT/UPDATE/DELETE grants or policies for `authenticated`.
- New RPCs: `security definer`, `set search_path = ''`, schema-qualify every name, and call `private.require_member(group_id)` first. Write to `activity_log` with `private.log(...)` in the same function.
- Helpers live in the `private` schema, which is not exposed through the API.
- Every new table: enable RLS, add a select policy using `private.is_member(group_id)`, and put `group_id` on the table itself so the policy needs no join.
- IDs for expenses and settlements are generated on the client (`crypto.randomUUID()`) and double as idempotency keys. Retrying is always safe.
- Edits pass `expected_version`. On error code `40001`, show a "someone else changed this" prompt with a reload. Never silently overwrite.
- Soft delete only (`deleted_at`). Balances and lists filter it out.
- The client uses the publishable key (`VITE_SUPABASE_PUBLISHABLE_KEY`). Never put the secret key (`sb_secret_...`, formerly service_role) in the app, the repo or client code. It belongs only in GitHub secrets and Edge Function env.

## Workflow

- One feature per session, in roadmap order. Read the relevant plan section first.
- Anything touching money: write the Vitest tests first (including property tests: random expenses → every group sums to zero), then the code.
- Every schema change is a new migration plus a test in `supabase/tests/`. Run `supabase db reset` locally and the SQL tests before committing.
- Before each commit: `npm run lint && npm run typecheck && npm run format:check && npm test`. CI runs these plus the SQL tests on a local Supabase.
- Keep diffs small. Don't add dependencies without saying why.
- Don't build Phase 2/3 features (push, search, recurring, OCR, charts, offline) unless asked.

## Gotchas

- Google sign-in in Capacitor: Google blocks OAuth inside WebViews. Use a native Google sign-in plugin plus `supabase.auth.signInWithIdToken`, or the system browser with a deep-link redirect. Magic links also need deep-link handling.
- UPI: `upi://pay` links to personal VPAs are often blocked by payment apps. Always show the UPI ID and amount with copy buttons, plus a "Save QR" option (GPay and PhonePe can scan a QR from the gallery). "Open UPI app" is optional.
- Supabase Realtime respects RLS; subscribe per group, then invalidate TanStack Query caches.
- iOS web push only works for home-screen-installed PWAs (iOS 16.4+).
