import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

function readEnv(name: string): string | undefined {
  const v = process.env[name];
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim().replace(/^["']+|["']+$/g, '');
  return trimmed.length > 0 ? trimmed : undefined;
}

function requireHttpUrl(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing ${name}. Set it in your environment (see docs/deploy.md).`);
  }
  let normalized = value;
  if (!/^https?:\/\//i.test(normalized)) {
    if (/^[a-z0-9-]+$/i.test(normalized)) normalized = `https://${normalized}.supabase.co`;
    else normalized = `https://${normalized}`;
  }
  try {
    const u = new URL(normalized);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol');
    if (!u.hostname) throw new Error('missing hostname');
    return normalized;
  } catch {
    throw new Error(
      `Invalid ${name}: expected a full http(s) URL like https://<project-ref>.supabase.co (got ${JSON.stringify(value.slice(0, 30))}...). ` +
        'Fix the value in your hosting provider env vars (no quotes/spaces) and redeploy with a clean build.',
    );
  }
}

export async function createServerSupabase() {
  const url = requireHttpUrl(
    'NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL)',
    readEnv('NEXT_PUBLIC_SUPABASE_URL') || readEnv('SUPABASE_URL'),
  );
  const key = readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY') || readEnv('SUPABASE_PUBLISHABLE_KEY');
  if (!key) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY). ' +
        'Set it in your environment (see docs/deploy.md).',
    );
  }
  const cookieStore = await cookies();
  return createServerClient(url, key, {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
          catch { /* called from Server Component */ }
        },
      },
    },
  );
}
