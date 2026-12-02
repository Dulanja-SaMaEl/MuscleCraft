import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/security/session-cookie';

/**
 * Edge Middleware: Enforces strict server-side authentication & role-based access control
 * BEFORE any protected page HTML or admin API handler executes.
 * Prevents clients from seeing even a brief flash of `/admin` or calling admin endpoints.
 */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  const isAdminPage = pathname === '/admin' || pathname.startsWith('/admin/');
  const isInstructorPage = pathname === '/instructor' || pathname.startsWith('/instructor/');
  const isClientPage = pathname === '/client' || pathname.startsWith('/client/');
  const isAdminApi = pathname.startsWith('/api/admin/');
  const isBroadcastApi = pathname === '/api/broadcast' || pathname.startsWith('/api/broadcast/');
  const isVideoAdminApi =
    pathname === '/api/videos/storage' ||
    pathname === '/api/videos/upload' ||
    pathname === '/api/videos/upload-url' ||
    pathname === '/api/videos/upload-thumbnail';

  // Public package list GET on /api/admin/packages is used by the public Pricing & Checkout pages
  const isPublicPackagesRead = pathname === '/api/admin/packages' && req.method === 'GET';
  if (isPublicPackagesRead) {
    return NextResponse.next();
  }

  const session = await getSessionFromRequest(req);

  // 1. Protect /admin/* pages (strictly admin-only — zero flash for clients or guests)
  if (isAdminPage) {
    if (!session) {
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('redirect', `${pathname}${search}`);
      const res = NextResponse.redirect(loginUrl);
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    if (session.role !== 'admin') {
      const target = session.role === 'instructor' ? '/instructor' : '/client';
      const res = NextResponse.redirect(new URL(target, req.url));
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    const res = NextResponse.next();
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res;
  }

  // 2. Protect /instructor/* pages (admin or instructor only)
  if (isInstructorPage) {
    if (!session) {
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('redirect', `${pathname}${search}`);
      const res = NextResponse.redirect(loginUrl);
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    if (session.role !== 'admin' && session.role !== 'instructor') {
      const res = NextResponse.redirect(new URL('/client', req.url));
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    const res = NextResponse.next();
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res;
  }

  // 3. Protect /client/* pages (must be signed in)
  if (isClientPage) {
    if (!session) {
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('redirect', `${pathname}${search}`);
      const res = NextResponse.redirect(loginUrl);
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    const res = NextResponse.next();
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res;
  }

  // 4. Protect /api/admin/*, /api/broadcast, and video-upload endpoints at Edge boundary
  if (isAdminApi || isBroadcastApi || isVideoAdminApi) {
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized: Valid authenticated session required.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const allowsInstructor =
      (pathname === '/api/admin/members' && req.method === 'GET') || isVideoAdminApi;
    const isAuthorized =
      session.role === 'admin' || (allowsInstructor && session.role === 'instructor');

    if (!isAuthorized) {
      return NextResponse.json(
        { error: 'Forbidden: Administrator privileges required.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin',
    '/admin/:path*',
    '/instructor',
    '/instructor/:path*',
    '/client',
    '/client/:path*',
    '/api/admin/:path*',
    '/api/broadcast',
    '/api/broadcast/:path*',
    '/api/videos/storage',
    '/api/videos/upload',
    '/api/videos/upload-url',
    '/api/videos/upload-thumbnail',
  ],
};
