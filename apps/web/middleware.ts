import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC_PATHS = new Set([
  '/',
  '/login',
  '/signup',
  '/listings',
  '/api/health',
]);

function isPublic(pathname: string) {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith('/apply/')) return true;
  if (pathname.startsWith('/_next')) return true;
  // PWA assets must never be auth-redirected: browsers fetch manifest.json
  // and the service worker before any session exists, and a 307 to /login
  // returns HTML where JSON/JS is expected (manifest syntax errors).
  if (pathname === '/manifest.json' || pathname === '/sw.js') return true;
  if (/^\/workbox-[^/]+\.js$/.test(pathname)) return true;
  if (/^\/icon-\d+\.png$/.test(pathname)) return true;
  if (pathname.startsWith('/api/plaid/')) return false; // protected API
  if (pathname.startsWith('/api/xero/')) return false;
  return false;
}

function readEnv(name: string): string | undefined {
  const v = process.env[name];
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const url = readEnv('NEXT_PUBLIC_SUPABASE_URL') || readEnv('SUPABASE_URL');
  const key = readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY') || readEnv('SUPABASE_PUBLISHABLE_KEY');
  if (!url || !key) {
    console.error(
      'Missing Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY). ' +
        'See docs/deploy.md.',
    );
    return new NextResponse('Configuration error: missing Supabase environment variables.', { status: 503 });
  }
  if (!isValidHttpUrl(url)) {
    console.error(
      `Invalid Supabase URL env (NEXT_PUBLIC_SUPABASE_URL/SUPABASE_URL). Expected https://<project-ref>.supabase.co; got ${JSON.stringify(url.slice(0, 30))}...`,
    );
    return new NextResponse(
      'Configuration error: NEXT_PUBLIC_SUPABASE_URL must be a full https://<project-ref>.supabase.co URL (no quotes/spaces). Fix the env var and redeploy with a clean build.',
      { status: 503 },
    );
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  if (!user && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|workbox-[^/]+\\.js|icon-\\d+\\.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'] };
