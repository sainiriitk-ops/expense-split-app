# expense-split-app

A private, free Splitwise-style expense-sharing app for our friend group: no daily cap, no ads, no paywall.

- Plan: [docs/plan.md](docs/plan.md)
- Rules for Claude Code: [CLAUDE.md](CLAUDE.md)
- Database: [supabase/migrations](supabase/migrations) (schema, RLS, RPCs) and [supabase/tests](supabase/tests)

Stack: React + TypeScript + Vite, Capacitor (Android), Supabase.

## Getting started

```bash
npm install
cp .env.example .env   # fill in from your Supabase project
npm run dev
npm test
```

Status: Week 1 done — app scaffold and the money module (`src/lib/money`: parsing, splitting, balances, simplify-debts, pairwise debts) with property tests and 100% coverage. Next: auth and the first screens.
