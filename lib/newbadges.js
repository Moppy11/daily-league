// Badges a player has just earned, announced once in each of their friends' leagues' chats.
import { q, q1 } from './db.js';
import { gamesByIds, validZone } from './auth.js';
import { loadLeague } from './league.js';
import { weeklyWinners } from './records.js';
import { earnedBadges } from './badges.js';
import { weekStart } from './dates.js';
import { notify } from './notify.js';

export async function announceNewBadges(user, today) {
  const zone = (await q1('select tz from users where id = $1', [user.id]))?.tz;
  const tz = zone && validZone(zone) ? zone : 'Europe/London';
  const all = await q(
    `select game_id, play_date, score, manual, position('🌟' in coalesce(raw, '')) > 0 as star,
       case when game_id = 'krillion' then raw end as raw,
       extract(hour from created_at at time zone $2)::int as hour, (created_at at time zone $2)::date::text as posted_day
     from scores where user_id = $1 order by play_date, created_at`, [user.id, tz]);
  const games = await gamesByIds(all.map((s) => s.game_id));
  const scores = all.filter((s) => games[s.game_id]);
  const leagues = [];
  let wins = 0;
  // The open league is left out: it's big, and its weeks are a lottery of 100 strangers, so it isn't worth the load on every post.
  for (const { league_id } of await q(`select m.league_id from league_members m join leagues l on l.id = m.league_id and not l.is_open where m.user_id = $1`, [user.id])) {
    const l = await loadLeague(league_id, today, { quiet: true });
    if (!l) continue;
    leagues.push(l);
    wins += weeklyWinners(l.scores, l.games, l.members, weekStart(today), l.opts.win).filter((w) => w.winners.some((u) => u.id === user.id)).length;
  }
  const laughs = await q1(
    `select coalesce(max(n), 0)::int as n from (select count(*) as n from record_events e join record_laughs l on l.event_id = e.id
     where e.user_id = $1 and e.kind = 'worst' group by e.id) x`, [user.id]);
  const earned = earnedBadges(user.id, scores, leagues, wins, { today, maxLaughs: laughs.n }).filter((b) => b.earned);
  const known = await q('select badge_id from badge_announced where user_id = $1', [user.id]);
  // The first time this runs for a player, the badges they already had are noted quietly rather than announced at
  // once. A 'badges-seeded' flag remembers that this has happened, even if they had no badges then.
  const seeded = await q(`insert into user_flags (user_id, key) values ($1, 'badges-seeded') on conflict do nothing returning 1`, [user.id]);
  const first = seeded.length > 0;
  const fresh = earned.filter((b) => !known.some((k) => k.badge_id === b.id));
  if (!fresh.length) return [];
  const added = await q(
    `insert into badge_announced (user_id, badge_id) select $1, unnest($2::text[]) on conflict do nothing returning badge_id`,
    [user.id, fresh.map((b) => b.id)]);
  // A player who already had results before today is being seeded: their old badges aren't news.
  // Seeding: badges they already had before today's result aren't news. Work out which by leaving today's results out.
  let had = new Set();
  if (first) {
    const before = scores.filter((s) => s.play_date < today);
    if (before.length) had = new Set(earnedBadges(user.id, before, leagues, wins, { today, maxLaughs: laughs.n }).filter((b) => b.earned).map((b) => b.id));
  }
  const news = fresh.filter((b) => added.some((a) => a.badge_id === b.id) && !had.has(b.id));
  if (!news.length) return [];
  // Players who keep their stats to themselves don't have badges announced (they still get their own alert).
  const vis = (await q1('select stats_visibility from users where id = $1', [user.id]))?.stats_visibility;
  for (const l of vis === 'private' ? [] : leagues.filter((x) => !x.league.is_open)) {
    // One line however many badges came at once.
    await q(`insert into league_messages (league_id, user_id, kind, body) values ($1, $2, 'badge', $3)`,
      [l.league.id, user.id, news.length === 1 ? `${news[0].emoji} ${news[0].name}: ${news[0].desc}` : news.map((b) => `${b.emoji} ${b.name}`).join(', ')]);
  }
  if (news.length) {
    await notify([user.id], { kind: 'badge', link: `/u/${user.username}`, body: `New badge: ${news.map((b) => `${b.emoji} ${b.name}`).join(', ')}` });
  }
  return news;
}
