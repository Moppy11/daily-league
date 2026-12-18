import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { q1 } from '@/lib/db';
import { getUser, createSession } from '@/lib/auth';
import { safePath } from '@/lib/safepath';
import { homeOrigin } from '@/lib/hosts';

export const dynamic = 'force-dynamic';

// Runs on the home address: swaps a pass from /api/handoff/out for a login, then shows the page they were going to.
// A pass works once and only for a minute. Someone already logged in here keeps their own login.
export async function GET(req) {
  const token = new URL(req.url).searchParams.get('t') || '';
  const row = token.length >= 40 && token.length <= 64
    ? await q1('delete from login_handoffs where token_hash = $1 and expires > now() returning user_id, next',
        [createHash('sha256').update(token).digest('hex')])
    : null;
  if (row && !(await getUser())) await createSession(row.user_id);
  const res = NextResponse.redirect(homeOrigin() + safePath(row?.next || '/'), 303);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
