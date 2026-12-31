import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

export async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;

  // Public paths that don't require authentication
  const publicPaths = ['/signup', '/', '/about', '/terms', '/privacy', '/docs', '/p', '/forgot-password', '/reset-password', '/setup'];
  const isPublicPath = publicPaths.some(
    (path) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`))
  );

  // API routes check their own session, API key, cron secret or webhook id
  if (isPublicPath || pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

  // Require authentication for all other paths
  try {
    const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
    if (!secret) {
      // If no secret is configured, redirect to landing page
      const landingUrl = new URL('/', req.url);
      landingUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(landingUrl);
    }

    // NextAuth v5 uses secure cookie prefix in production
    // Use secureCookie option to auto-detect cookie name
    const token = await getToken({ 
      req, 
      secret,
      secureCookie: process.env.NODE_ENV === 'production',
    });
    if (!token) {
      const landingUrl = new URL('/', req.url);
      landingUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(landingUrl);
    }
  } catch (error) {
    // If there's an error checking the token, redirect to landing page
    console.error('Middleware error:', error);
    const landingUrl = new URL('/', req.url);
    landingUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(landingUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api/auth (NextAuth routes)
     * - api/mobile (Mobile API routes - use their own auth)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!api/auth|api/mobile|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

