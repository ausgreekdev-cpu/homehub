import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// NOTE: callers must pass literal `process.env.EXPO_PUBLIC_*` accesses.
// Expo/Metro only inlines literal env references into the bundle at build
// time; a dynamic `process.env[name]` lookup is never inlined.
function readEnv(v: string | undefined): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim().replace(/^["']+|["']+$/g, '');
  return trimmed.length > 0 ? trimmed : undefined;
}

function requireHttpUrl(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing ${name}. Copy apps/mobile/.env.example to apps/mobile/.env and fill in your Supabase project values.`,
    );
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
      `Invalid ${name}: expected a full http(s) URL like https://<project-ref>.supabase.co (got ${JSON.stringify(value.slice(0, 30))}...).`,
    );
  }
}

const supabaseUrl = requireHttpUrl('EXPO_PUBLIC_SUPABASE_URL', readEnv(process.env.EXPO_PUBLIC_SUPABASE_URL));
const supabaseAnonKey = readEnv(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) || readEnv(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) || '';
if (!supabaseAnonKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_ANON_KEY. ' +
      'Copy apps/mobile/.env.example to apps/mobile/.env and fill in your Supabase project values.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
