import { NextResponse } from 'next/server';
import { randomBytes, createHash } from 'node:crypto';
import { q } from '@/lib/db';
import { getUser } from '@/lib/auth';
import { safePath } from '@/lib/safepath';
import { homeOrigin, oldHosts } from '@/lib/hosts';

export const dynamic = 'force-dynamic';

// Runs on an old address for someone logged in there: makes a one-use pass (valid for a minute) and sends them
// to the home address, which swaps it for a login.
export async function GET(req) {
  // The page they asked for, passed on by middleware.js (only ever used as a path on this site).
  const to = safePath(req.headers.get('x-handoff-to') || '/');
  const home = homeOrigin();
  const host = (req.headers.get('host') || '').toLowerCase();
  const user = oldHosts().has(host) ? await getUser() : null;
  if (!user) return noStore(NextResponse.redirect(new URL(to, home), 307));

  const token = randomBytes(32).toString('base64url');
  await q(`insert into login_handoffs (token_hash, user_id, next, expires) values ($1, $2, $3, now() + interval '60 seconds')`,
    [createHash('sha256').update(token).digest('hex'), user.id, to]);
  if (Math.random() < 0.05) await q('delete from login_handoffs where expires < now()');
  const url = new URL('/api/handoff/in', home);
  url.searchParams.set('t', token);
  return noStore(NextResponse.redirect(url, 307));
}

function noStore(res) {
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
