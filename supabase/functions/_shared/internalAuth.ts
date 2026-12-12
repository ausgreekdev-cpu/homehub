// Internal-only authorization for cron / system Edge Functions.
//
// These functions are invoked by schedulers (pg_cron, external cron) or other
// trusted server-side callers, never by end users. The gateway's verify_jwt
// check accepts *any* valid project JWT (anon key included), so it is not
// sufficient on its own: the caller must additionally present a shared
// secret. Fail closed: no secret configured on either side == no access.
//
// Callers present the secret as either:
//   Authorization: Bearer <secret>
//   x-cron-secret: <secret>
// where <secret> is CRON_SECRET (preferred) or the service-role key
// (already available to trusted server-side callers).

export interface InternalAuthSecrets {
  cronSecret?: string | null;
  serviceRoleKey?: string | null;
}

/** Constant-time string comparison (no early exit on mismatch). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length === 0 || b.length === 0) return false;
  // Compare fixed-length digests so length differences don't leak either.
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ac = i < a.length ? a.charCodeAt(i) : 0;
    const bc = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ac ^ bc;
  }
  return diff === 0;
}

export function presentedInternalSecret(req: Request): string | null {
  const auth = req.headers.get('authorization') ?? '';
  const bearer = /^Bearer\s+(.+)$/i.exec(auth.trim())?.[1]?.trim();
  if (bearer) return bearer;
  const header = req.headers.get('x-cron-secret')?.trim();
  return header ? header : null;
}

export function isInternalAuthorized(req: Request, secrets: InternalAuthSecrets): boolean {
  const presented = presentedInternalSecret(req);
  if (!presented) return false;
  const candidates = [secrets.cronSecret, secrets.serviceRoleKey].filter(
    (v): v is string => typeof v === 'string' && v.length > 0,
  );
  if (candidates.length === 0) return false;
  return candidates.some((candidate) => timingSafeEqual(presented, candidate));
}

export function unauthorizedResponse(corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
