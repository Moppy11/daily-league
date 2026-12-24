'use client';
import { Analytics } from '@vercel/analytics/next';

// Page-view analytics, with secrets taken out of the addresses it records: a password reset link carries its
// token in the path, an invite link its code, a profile a player's username, and query strings anything typed.
export default function SiteAnalytics() {
  return (
    <Analytics beforeSend={(event) => {
      try {
        const u = new URL(event.url);
        u.pathname = u.pathname.replace(/^\/reset\/[^/]+/, '/reset/[token]').replace(/^\/join\/[^/]+/, '/join/[code]')
          .replace(/^\/u\/[^/]+/, '/u/[player]').replace(/^\/proof\/[^/]+/, '/proof/[id]');
        // Query strings can carry invite codes (?next=/join/…), typed names and searches: none are kept.
        u.search = '';
        return { ...event, url: u.toString() };
      } catch { return event; }
    }} />
  );
}
