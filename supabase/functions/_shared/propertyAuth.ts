// Shared authentication/authorization for Edge Functions that use the
// service-role client (which bypasses RLS). Every such function must verify
// *who* is calling and that they may act on the target property — the
// gateway's verify_jwt check only proves some valid JWT was presented.
//
// Usage (user-called, property-scoped):
//   const authz = await authorizeProperty(req, propertyId, MANAGER_ROLES);
//   if ('response' in authz) return authz.response;
//   const { userId, admin } = authz;
//
// Usage (system/cron jobs that are also triggered from landlord pages):
//   const job = await authorizeSystemJob(req);
//   if ('response' in job) return job.response;
//   // job.scope === 'all' for internal-secret callers, otherwise the
//   // caller's managed property ids — filter queries by them.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from './cors.ts';
import { isInternalAuthorized } from './internalAuth.ts';
import { isRoleAllowed, MANAGER_ROLES } from './roles.ts';

export function adminClient(): SupabaseClient {
  return createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')) ?? '',
  );
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export type Authenticated = { userId: string; admin: SupabaseClient };
export type AuthFailure = { response: Response };

/** Verify the caller's Supabase JWT. Returns 401 if absent/invalid. */
export async function authenticateRequest(
  req: Request,
): Promise<Authenticated | AuthFailure> {
  const authHeader = req.headers.get('Authorization');
  const admin = adminClient();
  const userClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')) ?? '',
    { global: { headers: authHeader ? { Authorization: authHeader } : {} } },
  );
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return { response: jsonError(401, 'Unauthorized') };
  return { userId: user.id, admin };
}

/**
 * Require membership of `propertyId` with an allowed role for an already
 * verified user id (e.g. from @supabase/server ctx.userClaims in
 * auth:'user' mode — no extra auth round-trip). Returns a 400/403 Response
 * to return directly, or null when authorized.
 */
// Structural minimum: callers pass either this module's esm.sh-typed admin
// client or @supabase/server's ctx.supabaseAdmin (npm-typed) — the two
// SupabaseClient class types are nominally incompatible (protected
// members), so type the parameter by the surface actually used.
// deno-lint-ignore no-explicit-any
type AdminLike = { from: (table: string) => any };

export async function requirePropertyRole(
  admin: AdminLike,
  userId: string,
  propertyId: string | null | undefined,
  allowedRoles: readonly string[],
): Promise<Response | null> {
  if (!propertyId) return jsonError(400, 'propertyId required');
  const { data: membership } = await admin
    .from('property_memberships')
    .select('role')
    .eq('property_id', propertyId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!isRoleAllowed(membership?.role, allowedRoles)) {
    return jsonError(403, 'Forbidden');
  }
  return null;
}

/** Authenticate + require membership of `propertyId` with an allowed role. */
export async function authorizeProperty(
  req: Request,
  propertyId: string | null | undefined,
  allowedRoles: readonly string[],
): Promise<Authenticated & { role: string } | AuthFailure> {
  if (!propertyId) return { response: jsonError(400, 'propertyId required') };
  const authn = await authenticateRequest(req);
  if ('response' in authn) return authn;
  const { data: membership } = await authn.admin
    .from('property_memberships')
    .select('role')
    .eq('property_id', propertyId)
    .eq('user_id', authn.userId)
    .maybeSingle();
  if (!isRoleAllowed(membership?.role, allowedRoles)) {
    return { response: jsonError(403, 'Forbidden') };
  }
  return { ...authn, role: membership!.role as string };
}

export type SystemJob =
  | { scope: 'all'; admin: SupabaseClient }
  | { scope: 'properties'; userId: string; propertyIds: string[]; admin: SupabaseClient };

/**
 * Authorize a system-wide job (autopay, late fees). Internal callers
 * presenting CRON_SECRET / the service-role key get scope 'all'; an
 * authenticated landlord/agent gets scope 'properties' limited to the
 * properties they manage. Everyone else is rejected.
 */
export async function authorizeSystemJob(
  req: Request,
): Promise<SystemJob | AuthFailure> {
  if (
    isInternalAuthorized(req, {
      cronSecret: Deno.env.get('CRON_SECRET'),
      serviceRoleKey: (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')),
    })
  ) {
    return { scope: 'all', admin: adminClient() };
  }
  const authn = await authenticateRequest(req);
  if ('response' in authn) return authn;
  const { data: memberships } = await authn.admin
    .from('property_memberships')
    .select('property_id')
    .eq('user_id', authn.userId)
    .in('role', MANAGER_ROLES);
  const propertyIds = (memberships ?? []).map((m) => m.property_id as string);
  if (propertyIds.length === 0) return { response: jsonError(403, 'Forbidden') };
  return { scope: 'properties', userId: authn.userId, propertyIds, admin: authn.admin };
}
