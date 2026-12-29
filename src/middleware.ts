import { createServerClient } from '@supabase/ssr';
import { appHome, usesConnectedSchema, verifiedProfileStatus } from '@/lib/supabase/schema-mode';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          cookiesToSet.forEach(({ name, value, options }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refresh session if expired
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  const isApp = pathname === '/app' || pathname.startsWith('/app/');
  const isAdminArea = pathname === '/admin' || pathname.startsWith('/admin/');
  const isProtected = isApp || isAdminArea || pathname.startsWith('/onboarding/') ||
    pathname.startsWith('/verification/');

  const redirectTo = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of supabaseResponse.cookies.getAll()) response.cookies.set(cookie);
    return response;
  };

  if (!user && isProtected) return redirectTo('/auth/login');
  if (user && ['/auth/login', '/auth/signup'].includes(pathname)) return redirectTo(appHome());

  if (user && isApp) {
    const { data: profile } = await supabase.from('profiles')
      .select('verification_status, identity_verified_at, terms_accepted_at')
      .eq('id', user.id).maybeSingle();

    if (profile && !profile.terms_accepted_at) return redirectTo('/onboarding/terms');
    if (profile?.verification_status !== verifiedProfileStatus() || !profile.identity_verified_at) {
      return redirectTo('/verification/required');
    }
    if (usesConnectedSchema()) {
      const { data: verified } = await supabase.rpc('is_verified', { profile_id: user.id });
      if (!verified) return redirectTo('/verification/required');
    }
    if (usesConnectedSchema() && pathname !== '/app/live' && pathname !== '/app/premium' && pathname !== '/app/filters' && pathname !== '/app/connect' && !pathname.startsWith('/app/connect/')) {
      return redirectTo(appHome());
    }
  }

  if (user && isAdminArea) {
    const { data: isAdmin } = await supabase.rpc('is_admin');
    if (!isAdmin) return redirectTo(appHome());
    if (usesConnectedSchema() && pathname !== '/admin/verify') return redirectTo('/admin/verify');
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

