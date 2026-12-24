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
  for (const { league_id } of await q('select league_id from league_members where user_id = $1', [user.id])) {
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
  // The first time this runs for a player, their existing badges are noted quietly rather than announced at once.
  const first = known.length === 0;
  const fresh = earned.filter((b) => !known.some((k) => k.badge_id === b.id));
  if (!fresh.length) return [];
  const added = await q(
    `insert into badge_announced (user_id, badge_id) select $1, unnest($2::text[]) on conflict do nothing returning badge_id`,
    [user.id, fresh.map((b) => b.id)]);
  // A player who already had results before today is being seeded: their old badges aren't news.
  if (first && scores.some((s) => s.play_date < today)) return [];
  const news = fresh.filter((b) => added.some((a) => a.badge_id === b.id));
  for (const l of leagues.filter((x) => !x.league.is_open)) {
    for (const b of news) {
      await q(`insert into league_messages (league_id, user_id, kind, body) values ($1, $2, 'badge', $3)`,
        [l.league.id, user.id, `${b.emoji} ${b.name}: ${b.desc}`]);
    }
  }
  if (news.length) {
    await notify([user.id], { kind: 'account', link: `/u/${user.username}`, body: `New badge: ${news.map((b) => `${b.emoji} ${b.name}`).join(', ')}` });
  }
  return news;
}
