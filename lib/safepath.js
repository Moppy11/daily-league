// A path on this site that's safe to send someone to after logging in or posting, or '/' if it isn't.
// Browsers treat `/\evil.com` and `/<tab>/evil.com` like `//evil.com` (another site), so backslashes and
// control characters are refused, and the result must still be on this site once resolved.
export function safePath(p) {
  if (typeof p !== 'string' || !p.startsWith('/') || p.startsWith('//') || p.length > 500) return '/';
  if (/[\\\u0000-\u001f\u007f]/.test(p)) return '/';
  try {
    const u = new URL(p, 'https://dailyleague.invalid');
    const out = u.pathname + u.search + u.hash;
    return u.origin === 'https://dailyleague.invalid' && !out.startsWith('//') ? out : '/';
  } catch { return '/'; }
}
