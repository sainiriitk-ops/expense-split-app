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

Status: Week 2 in progress — sign-in (Google + email link), groups list with your balance, create group, invite links, join, and placeholder members ("I'm Karan") are in. Next: add expense, balances and settle up.
