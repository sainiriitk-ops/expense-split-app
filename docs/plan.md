# Splitwise-Style Expense Sharing App — Development Plan

Dec 2, 2026 · revised Dec 8, 2026 · @Rahul Saini

## Goals and scope

Build a free, private expense-splitting app for our friend group, with no daily expense cap, no ads and no paywalled features. Target: a web beta with the MVP features in **3 weeks** of evenings and weekends, built with Claude Code on a Claude Pro plan; then 2 weeks of real use and fixes before inviting everyone.

Why now: Splitwise's free plan caps new expenses at 4 a day, shows ads, and keeps currency conversion and search behind Pro ([review](https://www.moneycrashers.com/splitwise-review/)). On a trip, that cap is hit within a day. (Recheck these limits before sharing this doc.)

**In scope**

- 5–50 users (friends and their friends), invite-only
- Android first, plus a web version anyone can open in a browser
- INR as the main currency, with multi-currency for trips
- Friends who haven't signed up yet can still be added to a group and to expenses (placeholder members)

**Out of scope (for now)**

- Moving real money: friends pay each other in their own UPI app and we record it; the app never holds funds
- Public sign-up, app-store launch, monetisation
- iOS native app (iPhone friends use the web version / PWA)
- Groups bigger than ~50, live FX rates, settling one payment across several groups

## Features

The MVP covers everything a trip or a flat needs; Pro-style extras come in phase 2 and 3, all free.

| Feature | What it does | Splitwise | Our phase |
| --- | --- | --- | --- |
| Groups and friends | Create a group, invite by link, 1:1 balances outside groups | Free | MVP |
| Placeholder members | Add a friend by name before they sign up; they claim their history when they join | Free | MVP |
| Add expense | Payer(s), amount, date, category, note; unlimited per day | Free, 4/day cap | MVP |
| Split types | Equal, exact amounts, percentages, shares | Free | MVP |
| Balances | Who owes whom, per group, and overall per currency | Free | MVP |
| Simplify debts | Fewest payments to settle a group | Free | MVP |
| Settle up | Record a payment within a group; show the payee's UPI ID, QR code and amount to copy | Free | MVP |
| Activity feed | Who added, edited or deleted what | Free | MVP |
| Restore deleted expense | Undo a delete from the activity feed (cheap: deletes are soft) | Free | MVP |
| Full edit history | View and revert to any earlier version of an expense | Free | Phase 2 |
| Push notifications | New expense, payment received, reminders | Free | Phase 2 |
| Search | Search all expenses by text, person, date | Pro | Phase 2 |
| Multi-currency | Expenses in USD/EUR etc., converted to the group currency at a stored rate | Pro (conversion) | Phase 2 (schema ready in MVP) |
| Recurring expenses | Rent, Wi-Fi, subscriptions | Free | Phase 2 |
| Receipt photos | Attach a bill image to an expense | Pro (scanning) | Phase 2 |
| Settle across groups | One payment to a friend split across several groups | Free | Phase 2 |
| Itemised bills | Assign each line item to people | Free (Itemize) | Phase 3 |
| Charts and export | Spend by category/month, CSV export | Pro (charts) | Phase 3 |
| Receipt OCR | Read amount and items from a photo | Pro | Phase 3 |
| Offline mode | Add expenses without network, sync later | — | Phase 3 |

## Tech stack

Recommended: one React + TypeScript codebase on Supabase, shipped as a web app/PWA and an Android APK via Capacitor. One developer can run it on free tiers.

| Layer | Choice | Why | Alternative |
| --- | --- | --- | --- |
| Frontend | React + TypeScript + Vite | One codebase for web and Android; huge ecosystem | Flutter (better native feel, Dart) |
| UI kit | Tailwind CSS + shadcn/ui | Fast to build clean, mobile-first screens | MUI, Ionic components |
| Mobile wrapper | Capacitor | Turns the web app into an installable Android APK; access to camera, share sheet, push | React Native + Expo |
| State and data fetching | TanStack Query | Caching, optimistic updates, retry | Redux Toolkit Query |
| Backend | Supabase (Postgres + Auth + Realtime + Storage + Edge Functions) | No server to run; row-level security per group; live updates | Firebase; or Node/NestJS + Postgres on a VPS |
| Auth | Google sign-in + email magic link | Friends already have Google accounts; no passwords | Phone OTP (costs per SMS) |
| Business logic | Split maths in a pure TS module; invariants, FX conversion and balances in Postgres RPCs/views | Tested once, enforced in one transaction | Separate API server |
| Push | Firebase Cloud Messaging | Free, works with Capacitor | OneSignal |
| Hosting (web) | Vercel or Cloudflare Pages | Free tier, auto-deploy from GitHub | Netlify |
| FX rates | A free exchange-rate API, fetched daily by a scheduled function; user can override | Store the rate on each expense | Manual rate entry |
| Testing | Vitest (logic), SQL tests (RLS/RPCs), Playwright (web flows) | Same language as the app | Jest, Cypress |
| CI/CD | GitHub Actions | Lint, test, build APK on each push | — |

**Auth gotcha (budget a day):** Google blocks OAuth inside embedded WebViews, so in the Capacitor app use a native Google sign-in plugin with Supabase's `signInWithIdToken`, or open the system browser and come back through a deep link. Magic links also need deep-link handling in the APK.

## Building with Claude Code

Claude Code is included in the Pro plan ([pricing](https://claude.com/pricing)). Usage resets every 5 hours with a weekly cap across all models ([Pro plan](https://support.claude.com/en/articles/8325606-what-is-the-pro-plan)), so pick the model by task.

| Task | Model |
| --- | --- |
| Screens, CRUD, Supabase wiring, tests, small fixes | Sonnet 5.5 (default) |
| Schema and RLS policies, split/rounding/simplify-debts logic, hard bugs | Opus 5.5 |
| Anything | Not Fable: on Pro it is paid with extra usage credits |

1. Put this plan in the repo as `docs/plan.md`, the starter `CLAUDE.md` at the root, and the first migration in `supabase/migrations/`.
2. One feature per session, in roadmap order; start a fresh chat for each.
3. Ask for tests before UI for anything touching money, and run them before every commit.

## Architecture

&#91;embedded content: system architecture · 2 clients, 1 backend, 3 external services\]

Both clients share one codebase and call Supabase directly: reads through RLS-protected selects and views, writes only through RPCs. Balance maths runs inside Postgres, so every phone sees the same numbers. Money only moves outside the app, through the payer's own UPI app.

## Data model

Nine Postgres tables. Every expense stores who paid and who owes as separate rows, so any split type reduces to the same shape. The first migration (`20261208000000_init.sql`) implements all of this.

| Table | Key fields | Notes |
| --- | --- | --- |
| users | id, auth_id, name, avatar_url, upi_id, default_currency, is_placeholder, deleted_at | auth_id is null for placeholders and deleted accounts. Email stays in Supabase Auth, not visible to the group |
| groups | id, name, type (trip/home/pair/other), currency, simplify_debts, created_by | 1:1 expenses use a hidden group of type `pair` |
| group_members | group_id, user_id, role, joined_at, left_at | You see a group only while you are a current member |
| invites | code, group_id, created_by, expires_at, max_uses, uses, revoked_at | Shared as a link on WhatsApp |
| expenses | id, group_id, description, amount_minor, currency, fx_rate, amount_group_minor, category, expense_date, split_type, version, created_by, deleted_at | id is client-generated (idempotency key); version for edit conflicts; soft delete |
| expense_payers | expense_id, group_id, user_id, paid_minor, paid_group_minor | Supports multiple payers |
| expense_shares | expense_id, group_id, user_id, owed_minor, owed_group_minor, share_value | share_value keeps the original input (basis points, share count or exact amount) |
| settlements | id, group_id, from_user, to_user, amount_minor, currency, fx_rate, amount_group_minor, method, settled_on, confirmed_at, deleted_at | A payment is not an expense, kept separate; payee confirms |
| activity_log | id, group_id, actor_id, action, entity, entity_id, before, after, created_at | before/after are full snapshots (expense + payers + shares) |

group_id is copied onto expense_payers and expense_shares so every RLS policy is a simple membership check with no join.

**Invariants**, enforced by the `save_expense` function in one transaction:

1. Σpaid_minor = Σowed_minor = amount_minor
2. Σpaid_group_minor = Σowed_group_minor = amount_group_minor
3. Every payer and sharer is a member of the group, with no duplicates

**Currency:** the expense total is converted once (`amount_group_minor = round(amount_minor × fx_rate)`), then that converted total is split across payers and across sharers with the same largest-remainder rule used for splits. Converting row by row would let the two sides drift apart by a paisa, and the group would never settle to zero. Balances read only the `*_group_minor` columns, so a later rate change never shifts old balances. Settlements store their group-currency amount the same way.

## Core logic

The hard parts are rounding, balances and debt simplification; get these right with unit tests before building screens.

**1. Splitting an expense** (TypeScript, `src/lib/money`)

1. Convert input to integer paise with string parsing (₹100.50 → 10050). Never use floats for money.
2. Compute each person's raw share: equal = total / n; percent = total × bp / 10000 (percentages stored as basis points, must sum to 10000); shares = total × s / Σs; exact = as entered (must sum to total).
3. Floor each share, then hand out the leftover paise one at a time by **largest remainder**. Break ties by rotating the start position with a seed from the expense id (first 8 hex digits of the UUID), so the same friend doesn't absorb the extra paisa on every equal split. For a refund (negative amount), split the absolute value, then flip the sign.

The database's `private.allocate` uses exactly the same rule for currency conversion.

**2. Balances**

Net balance of a user in a group = everything they paid + settlements they sent − everything they owe − settlements they received. Positive means others owe them. The `group_balances` view computes it from the `*_group_minor` columns.

```latex
\text{net}_u = \sum \text{paid}_u - \sum \text{owed}_u + \sum \text{sent}_u - \sum \text{received}_u
```

Overall balances are shown **per currency** (`balances_by_currency`): ₹X across INR groups, $Y across USD groups. Groups in different currencies are never added together.

**3. Simplify debts (greedy)**

1. Take every member's net balance; drop zeros.
2. Put creditors (positive) and debtors (negative) in two max-heaps by size.
3. Pop the largest debtor D and largest creditor C; D pays C the smaller of the two amounts.
4. Push back whoever still has a remainder; repeat until both heaps are empty.

This gives at most n − 1 payments and is what users expect. A truly minimal count is NP-hard, so greedy is the right trade-off. When simplify_debts is off, show pairwise debts instead: for each expense, each sharer owes each payer in proportion to what that payer paid.

**4. Multi-currency**

Store each expense in its original currency plus the fx_rate to the group currency on that date (fetched daily, user can override). Balances are shown in the group currency; the original amount stays visible on the expense. The schema and RPC support this from day one; the UI comes in Phase 2.

**5. Settle up via UPI**

Don't rely on a `upi://pay?pa=<upi_id>&am=<amount>` link alone. GPay, PhonePe and Paytm often block such links to personal (non-merchant) UPI IDs "for security reasons", and NPCI has stopped P2P collect requests, so the app can't request money either. Instead, the Settle up screen shows the payee's UPI ID and the amount with copy buttons, plus a QR code of the same link. A "Save QR" button lets the payer scan it from the gallery in GPay or PhonePe on the same phone; it can also be scanned from another screen. Try the deep link as an optional "Open UPI app" button; if it fails, the friend pays by hand. Either way, the payer taps "Mark as paid", and the payee can confirm. In the MVP, settle-up is per group.

**6. Concurrency, retries and edits**

- Add or edit an expense in one database transaction (`save_expense`).
- Every expense has a version number; edits and deletes pass the version they started from, and a mismatch returns a conflict, so the app shows "someone else changed this" instead of silently overwriting.
- Expense and settlement ids are generated on the phone and act as idempotency keys: on a flaky trip network, retrying "Add expense" never creates a duplicate. This also makes Phase 3 offline mode much easier.
- Supabase Realtime pushes changes to everyone in the group.

**7. Members**

- **Placeholders:** anyone in a group can add "Karan" by name. Expenses can include Karan immediately. When Karan signs up and joins through the invite, he taps "I am Karan" and his history moves to his account (`claim_placeholder`).
- **Leaving / removal:** blocked until the member's balance in that group is zero.
- **Account deletion:** anonymises the user ("Deleted user") and keeps every balance intact; an Edge Function then removes the auth account.

## Roadmap

&#91;embedded content: roadmap · update to match the schedule below\]

| Weeks | Phase | Done when |
| --- | --- | --- |
| 1 | Foundations: repo, Supabase, migration, money module + tests, auth on web | Split/allocate/simplify property tests pass; RLS tests pass |
| 2–3 | MVP screens: groups, invite/join, placeholders, add/edit expense, balances, simplify, settle up, activity feed | **Gate 1:** web beta to 2–3 friends |
| 4–5 | Real use: one trip or a month of flat expenses; fix what breaks; Android APK with native Google sign-in | **Gate 2:** invite the whole group |
| 6+ | Phase 2 features, in the order friends ask for them | — |

Claude Code writes most of the code, so the pace is set mainly by Pro usage limits. With a second developer, one builds screens while the other owns the backend and logic. Phase 3 extras (itemised bills, charts, receipt OCR, offline mode) come after launch, driven by what friends actually ask for.

## Hosting, cost and distribution

At friend-group scale this should run at ₹0/month on free tiers; the only likely spend is a domain (about ₹800–1,000 a year) and, if wanted later, a Google Play developer account (one-time US$25). Free-tier limits change, so check them before launch.

- **Web/PWA:** deploy to Vercel or Cloudflare Pages; friends open the link and "Add to Home screen". Works on iPhone too, but web push on iPhone only works once the PWA is added to the home screen (iOS 16.4+).
- **Android:** build a signed APK with GitHub Actions and share it via a Firebase App Distribution invite or a Google Drive link (friends allow "install unknown apps" once). Move to a Play Store internal-testing track if the group grows.
- **Backend:** Supabase free project. Free projects pause after a week of no activity, so add a daily scheduled ping, or upgrade if the group relies on it.
- **Backups:** weekly pg_dump to a private GitHub repo or Drive via GitHub Actions, plus a CSV export button for every user. Use the Supabase **pooler** connection string in Actions; the direct connection is IPv6-only and GitHub runners generally can't reach it.
- **Onboarding friends:** invite link in WhatsApp → Google sign-in → lands inside the group → "Are you one of these people?" if placeholders exist. One optional step: add your UPI ID.

## Security, privacy and testing

The main risk is one friend seeing or editing another group's data; row-level security on every table plus RPC-only writes close that.

**Security and privacy**

- Row-level security on every table: you can read a row only while you are a current member of its group
- Profiles: you can see the name, avatar and UPI ID of people you share a group with; email is never exposed to other users
- Clients have SELECT only (plus editing their own profile fields). All writes go through `security definer` RPCs with a pinned `search_path` that check membership and invariants first
- Helper functions live in a `private` schema that isn't exposed through the API
- Invite codes expire, have a use limit, and can be revoked; the group owner can remove members (once settled)
- Store only name, avatar and optional UPI ID; no bank or card data
- Keep Supabase service keys out of the app and the repo (GitHub secrets and Edge Function env only)
- Account deletion anonymises the user but keeps group balances intact

**Testing**

- Unit tests for splitting, rounding and simplify-debts, with property tests (random expenses: every group always sums to zero; no share ever negative)
- SQL tests for RLS and RPCs: a non-member gets nothing back and can't write; direct inserts are refused; version conflicts and invariant violations are rejected; FX expenses still sum to zero
- Playwright end-to-end: create group → invite → add placeholder → add expense → claim placeholder → settle up
- A 2-week beta on one real trip or flat before inviting everyone

## Next steps

- [ ] Pick a name and agree the MVP list with 2–3 friends who will beta test
- [ ] Create the GitHub repo, Supabase project and Vercel project
- [ ] Add `docs/plan.md`, `CLAUDE.md` and the first migration; run it on a local Supabase (`supabase db reset`) and run the SQL smoke test
- [ ] Write and test the split, allocate and simplify-debts module (TS must match `private.allocate`)
- [ ] Sketch 6 screens: groups list, group detail, add expense, balances, settle up, join/claim
- [ ] Get Google sign-in working in both the web build and a debug APK early
- [ ] Ship a web build to the beta group by the end of week 3
- [ ] Run one real trip or month of flat expenses on it, then fix and widen the invite
