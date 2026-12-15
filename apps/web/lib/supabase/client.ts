import { createBrowserClient } from '@supabase/ssr';

// NOTE: callers must pass literal `process.env.NEXT_PUBLIC_*` accesses.
// Next.js only inlines literal env references into the browser bundle at
// build time; a dynamic `process.env[name]` lookup is never inlined and
// crashes at runtime with "Missing NEXT_PUBLIC_SUPABASE_URL".
function readEnv(v: string | undefined): string | undefined {
  if (typeof v !== 'string') return undefined;
  // Strip surrounding whitespace and accidental quotes (common Netlify UI paste issue).
  const trimmed = v.trim().replace(/^["']+|["']+$/g, '');
  return trimmed.length > 0 ? trimmed : undefined;
}

function requireHttpUrl(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing ${name}. Set it in your environment (see docs/deploy.md).`);
  }
  // Normalize common misconfig: missing protocol (e.g. "xyz.supabase.co" or project ref).
  let normalized = value;
  if (!/^https?:\/\//i.test(normalized)) {
    // If it's just a project ref, expand it; otherwise assume https:// host.
    if (/^[a-z0-9-]+$/i.test(normalized)) {
      normalized = `https://${normalized}.supabase.co`;
    } else {
      normalized = `https://${normalized}`;
    }
  }
  try {
    const u = new URL(normalized);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol');
    if (!u.hostname) throw new Error('missing hostname');
    return normalized;
  } catch {
    // Show a redacted hint but never the full value in case it's sensitive.
    throw new Error(
      `Invalid ${name}: expected a full http(s) URL like https://<project-ref>.supabase.co (got ${JSON.stringify(value.slice(0, 30))}...). ` +
        'Fix the value in your hosting provider env vars (no quotes/spaces) and redeploy with a clean build.',
    );
  }
}

export function createClient() {
  const url = requireHttpUrl(
    'NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL)',
    readEnv(process.env.NEXT_PUBLIC_SUPABASE_URL) || readEnv(process.env.SUPABASE_URL),
  );
  const key = readEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) || readEnv(process.env.SUPABASE_PUBLISHABLE_KEY);
  if (!key) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY). ' +
        'Set it in your environment (see docs/deploy.md).',
    );
  }
  return createBrowserClient(url, key);
}
