#!/usr/bin/env node
/**
 * Fail-fast check for required environment variables.
 *
 * Run in CI / Netlify before `next build` so a missing variable aborts the
 * build with a clear, actionable message instead of shipping a broken bundle.
 *
 * Usage:
 *   node scripts/check-env.mjs              # web (default)
 *   node scripts/check-env.mjs --target=mobile
 */
const target = (process.argv.find((a) => a.startsWith('--target=')) || '--target=web').split('=')[1];

function isValidHttpUrl(v) {
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

const WEB_REQUIRED = [
  {
    // NEXT_PUBLIC_* only, deliberately: Next.js inlines NEXT_PUBLIC_* vars
    // into the browser bundle at build time. Accepting SUPABASE_URL here
    // would let a build pass check-env yet ship a client bundle that
    // crashes at runtime with "Missing NEXT_PUBLIC_SUPABASE_URL".
    name: 'NEXT_PUBLIC_SUPABASE_URL',
    names: ['NEXT_PUBLIC_SUPABASE_URL'],
    normalize: (v) => v.trim(),
    validate: (v) => isValidHttpUrl(v),
    hint: 'https://<project-ref>.supabase.co (no quotes, no trailing spaces) — must use the NEXT_PUBLIC_ name',
  },
  {
    name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    names: ['NEXT_PUBLIC_SUPABASE_ANON_KEY'],
    normalize: (v) => v.trim(),
    validate: (v) => v.length > 0,
    hint: 'your publishable key (sb_publishable_...) under the NEXT_PUBLIC_ name — SUPABASE_PUBLISHABLE_KEY alone will not inline into the browser bundle',
  },
];

const MOBILE_REQUIRED = [
  {
    name: 'EXPO_PUBLIC_SUPABASE_URL',
    names: ['EXPO_PUBLIC_SUPABASE_URL'],
    normalize: (v) => v.trim(),
    validate: (v) => isValidHttpUrl(v),
    hint: 'https://<project-ref>.supabase.co (no quotes, no trailing spaces)',
  },
  {
    name: 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    names: ['EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
    normalize: (v) => v.trim(),
    validate: (v) => v.length > 0,
    hint: 'the publishable key (sb_publishable_...) from your Supabase project',
  },
];

const WEB_OPTIONAL = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_JWKS_URL',
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_SENTRY_DSN',
];

const MOBILE_OPTIONAL = ['EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY'];

const isWeb = target === 'web';
const required = isWeb ? WEB_REQUIRED : MOBILE_REQUIRED;
const optional = isWeb ? WEB_OPTIONAL : MOBILE_OPTIONAL;

let ok = true;
console.log(`Checking ${target} environment variables...`);

for (const r of required) {
  const candidateNames = r.names ?? [r.name];
  const raw = candidateNames.map((n) => process.env[n]).find((v) => v !== undefined && v !== '');
  if (!raw) {
    console.error(`❌ Missing required env var: ${r.name} (expected: ${r.hint})`);
    ok = false;
    continue;
  }
  const v = r.normalize ? r.normalize(raw) : raw;
  if (r.validate && !r.validate(v)) {
    console.error(`❌ Invalid ${r.name}: "${raw}" (expected: ${r.hint})`);
    ok = false;
  } else {
    if (v !== raw) console.warn(`   ⚠️  ${r.name} has surrounding whitespace; trim it in your env settings.`);
    // Show a safe preview for URL vars to help debug "Invalid supabaseUrl" issues.
    if (r.name.includes('URL')) {
      console.log(`   ✅ ${r.name} = ${v}`);
    } else {
      console.log(`   ✅ ${r.name} (len=${v.length})`);
    }
  }
}

// Also sanity-check SUPABASE_URL if it's set (some code paths fall back to it).
if (isWeb) {
  const extraUrl = process.env.SUPABASE_URL;
  if (extraUrl) {
    const t = extraUrl.trim();
    // Netlify CLI masks some env values (e.g. "****************.co") when
    // injecting them into local `netlify deploy --build` builds. A masked
    // placeholder is not a real misconfiguration — skip validation.
    if (t.includes('*')) {
      console.warn('   ⚠️  SUPABASE_URL is masked in this environment; skipping URL sanity check');
    } else if (!isValidHttpUrl(t)) {
      console.error(`❌ Invalid SUPABASE_URL: "${extraUrl}" (expected https://<project-ref>.supabase.co)`);
      ok = false;
    } else {
      console.log(`   ✅ SUPABASE_URL = ${t}`);
    }
  }
}

for (const name of optional) {
  if (!process.env[name]) {
    console.warn(`   ⚠️  Optional env var not set: ${name}`);
  }
}

if (!ok) {
  console.error('');
  console.error('Fix: set the missing variable(s) in your hosting provider / .env file.');
  if (isWeb) console.error('See docs/deploy.md for the full list of environment variables.');
  if (!isWeb) console.error('See apps/mobile/.env.example for the full list.');
  process.exit(1);
}

console.log('✅ All required environment variables present.');
