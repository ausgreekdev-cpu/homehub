# HomeHub

Comprehensive property & household management platform: shared bills, AI inventory, maintenance dispatch, tenancy compliance.

## Stack
Next.js 15 (PWA) + Expo mobile + Supabase (Postgres + RLS + Edge Functions) + Tailwind. Monorepo via pnpm. Node 22 required (see `.nvmrc`).

## Quick start
```bash
cp .env.example .env.local   # fill Supabase + AI keys
pnpm install
supabase start
supabase db reset            # applies migrations + seed
pnpm --filter @homehub/web dev
```

## Structure
See `docs/architecture.md` and `docs/deploy.md`.

## Status
Feature-complete through the payments/leasing/compliance integrations (migrations `0001`–`0023`, 28 Edge Functions). Remaining gaps are operational (production provisioning, seeded test users for authenticated E2E) rather than missing features — see `docs/deploy.md` checklists.
