import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/*
 * Login gate. Every page and API route needs a signed-in Supabase session, except the login
 * page itself and the website-order webhook (which checks its own shared secret).
 * There is one admin account and no sign-up; see scripts/create-admin.ts.
 */
const PUBLIC_API = ['/api/webhooks/website-order'];

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_API.some((p) => pathname.startsWith(p))) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // getUser() checks the session with Supabase Auth (and refreshes it), so a forged cookie is rejected
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLogin = pathname === '/login';
  if (!user) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (isLogin) return response;
    const to = request.nextUrl.clone();
    to.pathname = '/login';
    to.search = '';
    if (pathname !== '/') to.searchParams.set('next', pathname + search);
    return NextResponse.redirect(to);
  }

  if (isLogin) {
    const to = request.nextUrl.clone();
    to.pathname = '/intake';
    to.search = '';
    const redirect = NextResponse.redirect(to);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = {
  // Skip Next internals and static files (icons, catalogue images, the voice worklet, the service worker)
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|catalogue/|voice/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|js|css|map|txt)$).*)',
  ],
};
