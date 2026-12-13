import { headers } from 'next/headers';
import { q, q1 } from './db.js';

// Slows down guessing: counts recent attempts per key (an account name or an IP address) in the database,
// so the limit holds across every server instance.

// The visitor's IP address, as Vercel passes it on (or 'local' when running on a laptop).
export async function clientIp() {
  const h = await headers();
  return (h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0] || 'local').trim().slice(0, 64);
}

// Has `key` had `max` or more attempts in the last `minutes`?
export async function tooMany(key, max, minutes) {
  const row = await q1(`select count(*)::int as n from auth_attempts where key = $1 and at > now() - make_interval(mins => $2)`, [key, minutes]);
  return row.n >= max;
}

// Record an attempt (failed logins, sign-ups, code guesses). Old rows are cleared out now and then.
export async function noteAttempt(key) {
  await q('insert into auth_attempts (key) values ($1)', [key]);
  if (Math.random() < 0.02) await q(`delete from auth_attempts where at < now() - interval '1 day'`);
}
