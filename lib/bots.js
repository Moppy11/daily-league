import { q, q1 } from './db.js';
import { addDays, weekStart } from './dates.js';

// Practice players for the open league, so the first people to join aren't ranked against nobody. They post one
// Krillion result a day, at their own time of day, scored on a bell curve (about 320 on average, never above 600).
// One leaves for every real player who joins, until none are left. The open league's note says they're there.
export const BOT_NAMES = ['Sam', 'James', 'Ellie', 'Josh', 'Megan', 'Liam', 'Chloe', 'Dan', 'Hannah', 'Ryan',
  'Olivia', 'Jack', 'Sophie', 'Harry', 'Grace', 'Charlie', 'Lucy', 'Alfie', 'Amelia', 'Noah',
  'Isla', 'Max', 'Freya', 'Jake', 'Zara', 'Ben', 'Molly', 'Callum', 'Ava', 'Luke'];
const MEAN = 320, SD = 85, MAX = 600, MIN = 40;

// A repeatable random number in [0, 1) for a bot and a day, so a bot's score never changes once worked out.
function rand(seed) {
  let h = 2166136261;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  h += 0x6d2b79f5; h = Math.imul(h ^ (h >>> 15), h | 1); h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
}

// Krillion score for a bot on a day: normal(320, 85) by Box-Muller, kept between 40 and 600, in steps of 5.
export function botScore(name, date) {
  const u1 = Math.max(rand(`${name}|${date}|a`), 1e-9), u2 = rand(`${name}|${date}|b`);
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.min(MAX, Math.max(MIN, Math.round((MEAN + SD * z) / 5) * 5));
}
// The hour (UTC) a bot posts on a day, 7am to 9pm, and whether it plays at all that day (about 6 days in 7).
export const botHour = (name, date) => 7 + Math.floor(rand(`${name}|${date}|h`) * 15);
export const botPlays = (name, date) => rand(`${name}|${date}|p`) < 0.86;

const username = (name) => `${name.toLowerCase()}_${(rand(name) * 900 + 100) | 0}`;

// Keep the open league's practice players in step: create them once, drop one per real member, and post
// today's results that are due. Cheap to call on every visit.
const tended = new Map();   // `${leagueId}|${today}` -> the UTC hour this server last tended the bots
export async function tendBots(leagueId, today, now = new Date()) {
  // Bots only change once an hour (their posting hour comes round), so each server does this at most hourly.
  const key = `${leagueId}|${today}`;
  if (tended.get(key) === now.getUTCHours()) return;
  tended.set(key, now.getUTCHours());
  if (tended.size > 50) tended.delete(tended.keys().next().value);
  const league = await q1('select id, owner_id, (created_at at time zone \'UTC\')::date::text as made from leagues where id = $1 and is_open', [leagueId]);
  if (!league) return;
  // The practice players' accounts (made once; they can't log in: the password is random and thrown away).
  let bots = await q('select id, display_name from users where is_bot order by id');
  if (bots.length < BOT_NAMES.length) {
    const have = bots;
    const { randomBytes } = await import('node:crypto');
    const bcrypt = (await import('bcryptjs')).default;
    for (const name of BOT_NAMES.slice(have.length)) {
      const hash = await bcrypt.hash(randomBytes(24).toString('hex'), 4);
      await q(`insert into users (username, display_name, pass_hash, is_bot, stats_visibility) values ($1, $2, $3, true, 'private') on conflict do nothing`,
        [username(name), name, hash]);
    }
    bots = await q('select id, display_name from users where is_bot order by id');
  }
  // How many stay: one fewer for every real player in the league (the admin doesn't count).
  const real = (await q1(`select count(*)::int as n from league_members m join users u on u.id = m.user_id
    where m.league_id = $1 and not u.is_bot and u.id <> $2`, [leagueId, league.owner_id])).n;
  const keep = Math.max(0, bots.length - real);
  const staying = bots.slice(0, keep), leaving = bots.slice(keep);
  if (leaving.length) await q('delete from league_members where league_id = $1 and user_id = any($2)', [leagueId, leaving.map((b) => b.id)]);
  if (!staying.length) return;
  // They've been around since the start of the week (or since the league began).
  const from = league.made > weekStart(today) ? league.made : weekStart(today);
  await q(`insert into league_members (league_id, user_id, joined_on) select $1, u, $2::date from unnest($3::int[]) u on conflict do nothing`,
    [leagueId, from, staying.map((b) => b.id)]);
  // Results: every day so far this week, and today's once the bot's hour has come.
  const hour = now.getUTCHours();
  const posted = new Set((await q(`select user_id || '|' || play_date::text as k from scores
    where game_id = 'krillion' and user_id = any($1) and play_date between $2 and $3`, [staying.map((b) => b.id), from, today])).map((r) => r.k));
  const due = [];
  for (let d = from; d <= today; d = addDays(d, 1)) {
    for (const b of staying) {
      if (posted.has(`${b.id}|${d}`) || !botPlays(b.display_name, d)) continue;
      if (d === today && botHour(b.display_name, d) > hour) continue;
      due.push([b.id, d, botScore(b.display_name, d)]);
    }
  }
  if (due.length) await q(`insert into scores (user_id, game_id, play_date, score, manual)
    select u, 'krillion', d::date, s, false from unnest($1::int[], $2::text[], $3::int[]) as t(u, d, s)
    on conflict (user_id, game_id, play_date) do nothing`, [due.map((r) => r[0]), due.map((r) => r[1]), due.map((r) => r[2])]);
}
