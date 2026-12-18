import { NextResponse } from 'next/server';
import { oldHosts, homeOrigin } from './lib/hosts.js';

// Anyone who opens an old address (a tab left open, a bookmark, the home-screen app, an old link) is sent to the
// same page on the site's home address. If they were logged in, the move goes through /api/handoff/out, which
// carries the login across so they don't have to log in again.
export function middleware(req) {
  const host = (req.headers.get('host') || '').toLowerCase();
  if (!oldHosts().has(host)) return NextResponse.next();

  const { pathname, search } = req.nextUrl;
  // Let these finish on the old address (same database, still logged in): score posts and other form sends from a
  // stale tab, background checks such as /api/alerts, and the files an open page or service worker still needs.
  if (req.method !== 'GET' && req.method !== 'HEAD') return NextResponse.next();
  if (pathname.startsWith('/api/') || pathname.startsWith('/_next/') || /\.[a-z0-9]+$/i.test(pathname)) return NextResponse.next();

  // A page load by someone logged in: hand the login across. In-app page changes (RSC fetches) just get the plain
  // redirect; the browser can't follow it across addresses, so Next reloads the page, which then comes back here.
  // (Next hides its own RSC headers from middleware, so this goes by the browser's Sec-Fetch-Mode instead.)
  const mode = req.headers.get('sec-fetch-mode');
  if (req.cookies.get('sid')?.value && (!mode || mode === 'navigate')) {
    const url = req.nextUrl.clone();
    url.pathname = '/api/handoff/out';
    url.search = '';
    const headers = new Headers(req.headers);
    headers.set('x-handoff-to', pathname + search);
    return NextResponse.rewrite(url, { request: { headers } });
  }
  return new NextResponse(null, { status: 308, headers: { Location: homeOrigin() + pathname + search } });
}

export const config = { matcher: '/:path*' };
