# HomeHub Architecture

- Monorepo (pnpm workspaces): `apps/web` (Next.js 15 PWA), `apps/mobile` (Expo), `packages/shared` (types, zod schemas, permissions, money/csv/i18n utils). There is no `packages/db`.
- Backend: Supabase (Postgres 15 + RLS, Auth, Storage, Realtime, Edge Functions in `supabase/functions/`).
- Migrations: `supabase/migrations/0001..0023` (52+ tables, RLS enabled on all; storage buckets created by 0020/0022).
- RBAC: 4 roles (`tenant`, `landlord`, `agent`, `contractor`) via `property_memberships.role`. RLS uses the `is_property_member()` helper; storage objects are scoped by first path segment = `property_id` (maintenance-photos is user-folder scoped and its bucket is public — see 0022).
- Edge Function authz: functions run behind `@supabase/server` `withSupabase` (modes: `user` for user-called, `publishable` for the public apply flow, `secret` for internal callers, `none` + signature verification for Stripe webhooks) and additionally authorize in code via `supabase/functions/_shared/propertyAuth.ts` (`requirePropertyRole` membership checks for user-called functions; `authorizeSystemJob` for the two dual-mode cron jobs — internal-secret callers run globally, landlord/agent sessions are scoped to their properties). See `_shared/internalAuth.ts` and `_shared/roles.ts`. User-mode requires JWKS-signed tokens (verified ES256 on this project and deployed 2026-12-13 — see `docs/deploy.md`).
- AI: Edge Functions `scan-inventory`, `parse-bill`, `diagnose-damage`, `compare-condition` (OpenAI/GPT-4o Vision).
- State: TanStack Query + Zustand (web). Offline PWA via next-pwa; mobile has AsyncStorage caching + sync queue.
- Storage buckets: `inventory`, `receipts`, `documents`, `condition-reports` (private, property-scoped), `maintenance-photos` (public bucket, own-folder policies — see migration 0022).
