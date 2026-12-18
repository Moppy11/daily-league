import { q, q1 } from './db.js';

// The open league: one site-wide league that every new player joins when they sign up, so someone arriving
// alone (from a TikTok, say) has people to be ranked against from their very first result. Friends' leagues
// come later. It has no chat, no reminders and no handicap, and posting in it doesn't notify the other players.
export const OPEN_NAME = 'The Krillion Open 🌍';
export const OPEN_GAMES = ['krillion', 'dailyholes', 'farflung', 'plain', 'timeguessr', 'noillirk'];
// Most real players the open league takes. Once it's full, new players simply aren't added (they still sign up
// and can make or join friends' leagues). Practice players don't count, and no more of them are ever made.
export const OPEN_MAX = 100;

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

// Add a player to the open league if there's room. Returns the league if they're in it (now or already), else null.
export async function joinOpenLeague(userId, today) {
  const league = await openLeague();
  if (!league) return null;
  return (await addToOpen(league.id, userId, today)) ? league : null;
}

// Adds a player to the open league unless it already has OPEN_MAX real players. True if they're in it.
export async function addToOpen(leagueId, userId, today) {
  const added = await q(
    `insert into league_members (league_id, user_id, joined_on)
     select $1, $2, $3 where (select count(*) from league_members m join users u on u.id = m.user_id
                              where m.league_id = $1 and not u.is_bot) < $4
     on conflict do nothing returning 1`,
    [leagueId, userId, today, OPEN_MAX]);
  return added.length > 0 || !!(await q1('select 1 from league_members where league_id = $1 and user_id = $2', [leagueId, userId]));
}

// Where a pasted result would rank today in the open league: { place, of } or null when too few have played.
export async function openRank(gameId, score, higherBetter, date) {
  const league = await q1('select id from leagues where is_open');
  if (!league) return null;
  try { const { tendBots } = await import('./bots.js'); await tendBots(league.id, date); } catch (e) { console.error('bots', e); }
  const rows = (await q(
    `select u.display_name as name, s.score::float8 as score
     from scores s join league_members m on m.user_id = s.user_id and m.league_id = $1 join users u on u.id = s.user_id
     where s.game_id = $2 and s.play_date = $3
       and s.id not in (select score_id from league_exclusions where league_id = $1)
     order by s.score ${higherBetter ? 'desc' : 'asc'}, s.created_at`,
    [league.id, gameId, date]));
  if (rows.length < 3) return null;
  const beats = (a, b) => (higherBetter ? a > b : a < b);
  const better = rows.filter((r) => beats(r.score, score)).length;
  const worse = rows.filter((r) => beats(score, r.score)).length;
  // The table around the visitor: up to two players above and two below, with "you" placed first among ties
  // (ties share the better place).
  const placeOf = (s) => rows.filter((r) => beats(r.score, s)).length + 1;
  const near = [
    ...rows.slice(Math.max(0, better - 2), better).map((r) => ({ place: placeOf(r.score), name: r.name, score: r.score })),
    { place: better + 1, name: null, score, you: true },
    ...rows.slice(better, better + 2).map((r) => ({ place: placeOf(r.score) + (beats(score, r.score) ? 1 : 0), name: r.name, score: r.score })),
  ];
  return { place: better + 1, of: rows.length + 1, pct: Math.round((worse / (rows.length + 1)) * 100), near };
}
