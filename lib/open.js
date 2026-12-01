import { q, q1 } from './db.js';

// The open league: one site-wide league that every new player joins when they sign up, so someone arriving
// alone (from a TikTok, say) has people to be ranked against from their very first result. Friends' leagues
// come later. It has no chat, no reminders and no handicap, and posting in it doesn't notify the other players.
export const OPEN_NAME = 'The Krillion Open 🌍';
export const OPEN_GAMES = ['krillion', 'dailyholes', 'farflung', 'plain', 'timeguessr', 'noillirk'];

// The open league, created the first time it's needed. Its admin is the site owner (the first name in
// ADMIN_USERNAMES); with no site owner set up, there is no open league.
export async function openLeague() {
  const found = await q1('select id, name, code from leagues where is_open');
  if (found) return found;
  const admin = (process.env.ADMIN_USERNAMES ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)[0];
  const owner = admin && await q1('select id from users where username = $1', [admin]);
  if (!owner) return null;
  const { randomBytes } = await import('node:crypto');
  const league = await q1(
    `insert into leagues (name, code, owner_id, is_public, is_open, handicap_on) values ($1, $2, $3, true, true, false)
     on conflict do nothing returning id, name, code`,
    [OPEN_NAME, randomBytes(5).toString('hex'), owner.id]);
  if (!league) return q1('select id, name, code from leagues where is_open');      // made at the same moment elsewhere
  await q('insert into league_members (league_id, user_id) values ($1, $2) on conflict do nothing', [league.id, owner.id]);
  for (const g of OPEN_GAMES) await q('insert into league_games (league_id, game_id) values ($1, $2) on conflict do nothing', [league.id, g]);
  return league;
}

export async function joinOpenLeague(userId, today) {
  const league = await openLeague();
  if (!league) return null;
  await q('insert into league_members (league_id, user_id, joined_on) values ($1, $2, $3) on conflict do nothing', [league.id, userId, today]);
  return league;
}

// Where a pasted result would rank today in the open league: { place, of } or null when too few have played.
export async function openRank(gameId, score, higherBetter, date) {
  const league = await q1('select id from leagues where is_open');
  if (!league) return null;
  try { const { tendBots } = await import('./bots.js'); await tendBots(league.id, date); } catch (e) { console.error('bots', e); }
  const row = await q1(
    `select count(*)::int as n, count(*) filter (where ${higherBetter ? 's.score > $3' : 's.score < $3'})::int as better
     from scores s join league_members m on m.user_id = s.user_id and m.league_id = $1
     where s.game_id = $2 and s.play_date = $4
       and s.id not in (select score_id from league_exclusions where league_id = $1)`,
    [league.id, gameId, score, date]);
  if (!row || row.n < 3) return null;
  return { place: row.better + 1, of: row.n + 1 };
}
