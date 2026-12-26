import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { randomBytes } from 'node:crypto';
import { q, q1 } from './db.js';
import { todayIn, hourIn } from './dates.js';
import { builtin, isCustomId, customToGame } from './games.js';

const COOKIE = 'sid';
const DAYS = 60;

export async function createSession(userId) {
  const token = randomBytes(32).toString('hex');
  await q(`insert into sessions (token, user_id, expires) values ($1, $2, now() + interval '${DAYS} days')`, [token, userId]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: DAYS * 86400,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await q('delete from sessions where token = $1', [token]);
  jar.delete(COOKIE);
}

// Cached for the length of one request, so the layout and the page share one lookup.
export const getUser = cache(async function getUser() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const user = await q1(
    `select u.id, u.username, u.display_name, u.stats_visibility, u.email, u.tz from sessions s join users u on u.id = s.user_id
     where s.token = $1 and s.expires > now()`,
    [token]
  );
  // Keep the player's time zone on their account (from the cookie their browser sets). It decides which day a
  // result is filed under and the time-of-day badges, so it can change at most once every 20 hours: flipping the
  // zone back and forth can't be used to post into yesterday after seeing everyone else's results.
  const tz = jar.get('tz')?.value;
  if (user && tz && tz !== user.tz && validZone(tz)) {
    const moved = await q1(
      `update users set tz = $1, tz_set_at = now() where id = $2
       and (tz is null or tz_set_at is null or tz_set_at < now() - interval '20 hours') returning tz`, [tz, user.id]);
    if (moved) user.tz = moved.tz;
  }
  return user;
});

export function validZone(tz) {
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return tz.length <= 64; } catch { return false; }
}

export async function requireUser(next) {
  const user = await getUser();
  if (!user) redirect('/login' + (next ? `?next=${encodeURIComponent(next)}` : ''));
  return user;
}

// "Today" for the current visitor, from the time zone cookie the browser sets.
// A signed-in player's day comes from the zone kept on their account (which moves at most once every 20 hours),
// so every page and action agrees with the day their results are filed under. Logged out: the browser's zone.
async function zone() {
  const user = await getUser().catch(() => null);
  if (user?.tz && validZone(user.tz)) return user.tz;
  return (await cookies()).get('tz')?.value;
}

export async function userToday() {
  return todayIn(await zone());
}

export async function userHour() {
  return hourIn(await zone());
}

// Resolve a list of game ids (built-in or custom) to game objects, keyed by id.
export async function gamesByIds(ids) {
  const out = {};
  const customIds = [];
  for (const id of new Set(ids)) {
    if (builtin(id)) out[id] = builtin(id);
    else if (isCustomId(id)) customIds.push(Number(id.slice(1)));
  }
  if (customIds.length) {
    const rows = await q('select * from custom_games where id = any($1)', [customIds]);
    for (const r of rows) out['c' + r.id] = customToGame(r);
  }
  return out;
}

// How two players are connected: 'self', 'friends', 'outgoing' (viewer asked), 'incoming' (they asked) or 'none'.
export async function relationship(viewerId, otherId) {
  if (viewerId === otherId) return 'self';
  const f = await q1(
    'select user_id, status from friendships where (user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)',
    [viewerId, otherId]
  );
  if (!f) return 'none';
  if (f.status === 'accepted') return 'friends';
  return f.user_id === viewerId ? 'outgoing' : 'incoming';
}

// Who may open a player's stats page, by their own setting: 'public', 'friends' or 'private'.
// `viewer` may be null (not logged in).
export async function canSeeStats(viewer, person) {
  if (viewer?.id === person.id) return true;
  if (person.stats_visibility === 'public') return true;
  if (person.stats_visibility === 'private' || !viewer) return false;
  // 'mates': friends, plus anyone in one of the same friends' leagues.
  if (await eitherBlocked(viewer.id, person.id)) return false;
  if (person.stats_visibility === 'mates') return areMates(viewer.id, person.id);
  return (await relationship(viewer.id, person.id)) === 'friends';
}

const eitherBlocked = async (a, b) => !!(await q1(
  'select 1 from blocks where (user_id = $1 and blocked_id = $2) or (user_id = $2 and blocked_id = $1)', [a, b]));

// Friends, or in the same private league (not the open league, and not a public league anyone can walk into),
// and neither has blocked the other. Used for "Friends and league-mates" stats pages and duels.
export async function areMates(viewerId, otherId) {
  if (viewerId === otherId) return true;
  if (await eitherBlocked(viewerId, otherId)) return false;
  const row = await q1(
    `select 1 as ok where exists (
       select 1 from friendships where status = 'accepted'
         and ((user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)))
     or exists (
       select 1 from league_members a join league_members b on a.league_id = b.league_id
       join leagues l on l.id = a.league_id and not l.is_open and not l.is_public
       where a.user_id = $1 and b.user_id = $2)`,
    [viewerId, otherId]);
  return !!row;
}

// Do two players share a friends' league (or a friendship)? Used for seeing each other's screenshots.
// The open league doesn't count: it's full of strangers.
export async function canSee(viewerId, otherId) {
  if (viewerId === otherId) return true;
  const row = await q1(
    `select 1 as ok where exists (
       select 1 from friendships where status = 'accepted'
         and ((user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)))
     or exists (
       select 1 from league_members a join league_members b on a.league_id = b.league_id
       join leagues l on l.id = a.league_id and not l.is_open
       where a.user_id = $1 and b.user_id = $2)`,
    [viewerId, otherId]
  );
  return !!row;
}
