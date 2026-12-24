'use client';
import { Analytics } from '@vercel/analytics/next';

// Page-view analytics, with secrets taken out of the addresses it records: a password reset link carries its
// token in the path, and an invite link its code.
export default function SiteAnalytics() {
  return (
    <Analytics beforeSend={(event) => {
      try {
        const u = new URL(event.url);
        u.pathname = u.pathname.replace(/^\/reset\/[^/]+/, '/reset/[token]').replace(/^\/join\/[^/]+/, '/join/[code]');
        for (const k of ['err', 'msg', 's', 'token', 'code']) u.searchParams.delete(k);
        return { ...event, url: u.toString() };
      } catch { return event; }
    }} />
  );
}
