import { q, q1 } from './db.js';
import { gamesByIds, userToday, validZone } from './auth.js';
import { applyVote } from './votes.js';
import { standings, withPositions, rankDay, POINTS, OPEN_POINTS } from './points.js';
import { weeklyStarts } from './handicap.js';
import { addDays, weekStart, todayIn } from './dates.js';
import { countsOn, keepStretch } from './stretch.js';

// Everything needed to score a league: members, games and every counting result.
// Games are added and removed from the next day on, so a day already played keeps its games:
//   games      every game with results that count (including ones being removed), for the tables
//   liveGames  the games that count today, for the boards and the play list
//   plan       { gameId: { added_on, removed_on, past } } for the settings form (past = earlier stretches)
//
// { recent: true } loads only the results the Today page needs (this week and last week, plus the weeks a
// handicap is worked out from), not the league's whole history: much cheaper for a big league.
export async function loadLeague(id, today = null, { recent = false, quiet = false } = {}) {
  const league = await q1(
    `select id, name, code, owner_id, is_public, is_open, drop_worst, daily_cap, handicap_on, winner_table,
       (created_at at time zone 'UTC')::date - 1 as start_date from leagues where id = $1`,
    [id]
  );
  if (!league) return null;
  const day = today ?? (await userToday());
  if (league.is_open && !quiet) { try { const { tendBots } = await import('./bots.js'); await tendBots(id, day); } catch (e) { console.error('bots', e); } }
  // The weekend's games vote takes effect on Monday, the first time anyone opens the league that week.
  if (recent) {
    const lastWeek = addDays(weekStart(day), -7);
    const since = league.handicap_on ? addDays(lastWeek, -35) : lastWeek;
    if (since > league.start_date) league.start_date = since;
  }
  // The vote is settled once it is Monday for every player in the league: the date in the latest of their time
  // zones (kept on their accounts, and only changeable every 20 hours), so nobody's Sunday is cut short and an
  // early time zone can't close it for everyone. Players with no zone count as UK time. Visitors who aren't
  // members (a profile page, { quiet: true }) never set it off.
  if (!quiet) {
    try {
      const zones = (await q('select distinct u.tz from league_members m join users u on u.id = m.user_id where m.league_id = $1 and not u.is_bot', [id]))
        .map((r) => (r.tz && validZone(r.tz) ? r.tz : 'Europe/London'));
      const day = [...zones, 'Europe/London'].map((z) => todayIn(z)).sort()[0];
      await applyVote(id, day);
    } catch (e) { console.error('vote', e); }
  }
  const members = await q(
    `select u.id, u.username, u.display_name, coalesce(m.joined_on, (m.joined_at at time zone 'UTC')::date)::text as joined_on from league_members m join users u on u.id = m.user_id
     where m.league_id = $1 order by m.joined_at`,
    [id]
  );
  const gameRows = await q('select game_id, weight, added_on::text, removed_on::text from league_games where league_id = $1', [id]);
  const pastRows = await q('select game_id, added_on::text, removed_on::text from league_game_history where league_id = $1', [id]);
  // When each game counts: its current stretch, plus any earlier stretches (past) before a break.
  const plan = Object.fromEntries(gameRows.map((r) => [r.game_id, {
    added_on: r.added_on, removed_on: r.removed_on,
    past: pastRows.filter((h) => h.game_id === r.game_id).map((h) => ({ added_on: h.added_on, removed_on: h.removed_on })),
  }]));
  const gameIds = gameRows.map((r) => r.game_id);
  const weights = Object.fromEntries(gameRows.map((r) => [r.game_id, r.weight]));
  const games = await gamesByIds(gameIds);
  // A result counts in this league from the day its player joined, so earlier days don't carry over
  // from other leagues. Results from the joining day itself count: each game can only be posted once
  // a day, so a result posted that morning must still be able to count. Profiles keep everything.
  const scores = await q(
    `select s.id, s.user_id, s.game_id, s.play_date, s.score, s.puzzle_no, s.manual, s.flagged, (s.raw is not null) as pasted,
       exists (select 1 from league_penalties p where p.league_id = $3 and p.kind = 'last' and p.score_id = s.id) as last
     from scores s join league_members m on m.user_id = s.user_id and m.league_id = $3
     join league_games lg on lg.league_id = $3 and lg.game_id = s.game_id
       and ((s.play_date >= coalesce(lg.added_on, '-infinity'::date) and s.play_date < coalesce(lg.removed_on, 'infinity'::date))
            or exists (select 1 from league_game_history h where h.league_id = $3 and h.game_id = s.game_id
                       and s.play_date >= coalesce(h.added_on, '-infinity'::date) and s.play_date < h.removed_on))
     where s.game_id = any($1) and s.play_date >= coalesce(m.joined_on, (m.joined_at at time zone 'UTC')::date) and s.play_date >= $2
       and s.id not in (select score_id from league_exclusions where league_id = $3)
       and not exists (select 1 from league_penalties p where p.league_id = $3 and p.kind = 'ban'
                       and p.user_id = s.user_id and p.game_id = s.game_id and p.on_date = s.play_date)`,
    [Object.keys(games), league.start_date, id]
  );
  // Scoring options for this league: `all` for any period, `week` adds the dropped day.
  const penalties = await q(
    `select p.id, p.user_id, p.game_id, p.kind, p.on_date::text as on_date, p.points, p.reason, u.display_name
     from league_penalties p join users u on u.id = p.user_id where p.league_id = $1 order by p.id desc`, [id]);
  const deductions = penalties.filter((p) => p.kind === 'points').map((p) => ({ user_id: p.user_id, date: p.on_date, points: p.points }));
  const all = { weights, dailyCap: league.daily_cap, deductions, ...(league.is_open ? { points: OPEN_POINTS } : {}) };
  const opts = { all, week: { ...all, dropWorst: league.drop_worst } };

  // Handicap starting scores, week by week: from each player's average points (per game over the 21 days before from 30 Nov 2026; before that, per day over the 28 days before)
  // (every result is kept, so the history is rebuilt from it), or the admin's number.
  const handicaps = {};                                 // { [week]: { [userId]: starting score (0 or negative) } }
  const overrides = await q('select user_id, weekly, from_week::text as from_week from league_handicaps where league_id = $1', [id]);
  const thisWeek = weekStart(day);
  let autoNow = {}, formNow = {}, hcapGames = 0, hcapShare = null, hcapWeekGames = 0;
  if (league.handicap_on) {
    const first = scores.reduce((m, s) => (s.play_date < m ? s.play_date : m), thisWeek);
    // Points each player scored on each day (the league's own scoring, before any penalty).
    const days = {};
    const byDate = {};
    for (const s of scores) (byDate[s.play_date] ??= []).push(s);
    // How many of the league's games counted on a day (within any daily cap), and on average over a week.
    const countOn = (d) => {
      const n = gameRows.filter((r) => countsOn(plan[r.game_id], d)).length;
      return league.daily_cap ? Math.min(n, league.daily_cap) : n;
    };
    const weekGames = (w) => [0, 1, 2, 3, 4, 5, 6].reduce((t, i) => t + countOn(addDays(w, i)), 0) / 7;
    for (const [d, list] of Object.entries(byDate)) {
      if (d >= thisWeek) continue;
      const avail = countOn(d);
      days[d] = Object.fromEntries(standings(list, games, members, { weights, dailyCap: league.daily_cap })
        .filter((r) => r.played).map((r) => [r.user.id, { pts: r.total, n: league.daily_cap ? Math.min(r.played, league.daily_cap) : r.played, avail }]));
    }
    for (let w = addDays(weekStart(first), 7); w <= thisWeek; w = addDays(w, 7)) {
      const { starts, form, gamesADay, share } = weeklyStarts(days, w, undefined, weekGames(w));
      if (w === thisWeek) { autoNow = { ...starts }; formNow = form; hcapGames = gamesADay ?? 0; hcapShare = share; hcapWeekGames = weekGames(w); }
      for (const o of overrides) if (o.from_week <= w) { if (o.weekly) starts[o.user_id] = -o.weekly; else delete starts[o.user_id]; }
      handicaps[w] = starts;
    }
  }
  const bonus = Object.entries(handicaps).flatMap(([w, m]) => Object.entries(m).map(([uid, weekly]) => ({ user_id: Number(uid), week: w, weekly })));
  opts.hcap = { ...opts.week, bonus };
  opts.hcapNow = { ...opts.hcap, forWeek: thisWeek };   // this week's table shows the starting scores from Monday morning
  // The table that names the weekly winner (weekly wins, recaps, profiles).
  opts.win = league.handicap_on && league.winner_table === 'handicap' ? opts.hcap : opts.week;
  const liveGames = Object.fromEntries(Object.entries(games).filter(([gid]) => {
    const p = plan[gid];
    return (!p.added_on || p.added_on <= day) && (!p.removed_on || p.removed_on > day);
  }));
  return { league, members, games, liveGames, plan, scores, weights, opts, penalties, handicaps, thisWeekHandicap: handicaps[thisWeek] ?? {}, autoNow, formNow, hcapGames, hcapShare, hcapWeekGames, overrides };
}

// Post last week's recap in the league chat the first time anyone opens the league in a new week.
export async function ensureRecap(data, thisWeek) {
  const { weeklyRecap } = await import('./records.js');
  const { addDays, weekLabel } = await import('./dates.js');
  const { notify } = await import('./notify.js');
  const last = addDays(thisWeek, -7);
  if (!data.scores.some((s) => s.play_date >= last && s.play_date < thisWeek)) return;
  if (await q1(`select 1 from league_messages where league_id = $1 and kind = 'recap' and game_id = $2`, [data.league.id, last])) return;
  const body = weeklyRecap(data.scores, data.games, data.members, last, data.opts);
  if (!body) return;
  // The unique index makes sure two people opening the page at once still post one recap.
  const added = await q(
    `insert into league_messages (league_id, user_id, kind, game_id, body) values ($1, $2, 'recap', $3, $4)
     on conflict do nothing returning id`,
    [data.league.id, data.league.owner_id, last, `Week of ${weekLabel(last)}\n${body}`]
  );
  if (added.length) {
    const winner = body.split('\n')[0].replace(/^🏆 Winner: /, '');
    await notify(data.members.map((m) => m.id), {
      kind: 'winner', link: `/leagues/${data.league.id}/chat`, body: `👑 ${winner} won the week in ${data.league.name}. The full recap is in the chat.`, once: true,
    });
  }
}

// Schedule a league's games from tomorrow on: `wanted` is the full list the admin picked. Games already
// counting today keep counting until midnight; new ones start tomorrow. Returns { added, removed } names.
export async function scheduleLeagueGames(id, wanted, weights, today) {
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  const rows = await q('select game_id, added_on::text, removed_on::text from league_games where league_id = $1', [id]);
  const have = Object.fromEntries(rows.map((r) => [r.game_id, r]));
  const added = [], removed = [];
  for (const gid of wanted) {
    const r = have[gid], w = weights[gid] ?? 1;
    if (!r) {
      await q('insert into league_games (league_id, game_id, weight, added_on) values ($1, $2, $3, $4)', [id, gid, w, tomorrow]);
      added.push(gid);
    } else if (r.removed_on && r.removed_on <= today) {
      // Removed before today: it comes back from tomorrow, without the days it was out.
      await keepStretch(id, r);
      await q('update league_games set removed_on = null, added_on = $3, weight = $4 where league_id = $1 and game_id = $2', [id, gid, tomorrow, w]);
      added.push(gid);
    } else {
      // Still counting (or only due to stop tonight): keep it, cancel any removal.
      await q('update league_games set removed_on = null, weight = $3 where league_id = $1 and game_id = $2', [id, gid, w]);
    }
  }
  for (const r of rows) {
    if (wanted.includes(r.game_id) || (r.removed_on && r.removed_on <= tomorrow)) continue;
    if (r.added_on && r.added_on > today) {
      await q('delete from league_games where league_id = $1 and game_id = $2', [id, r.game_id]);   // never started
    } else {
      await q('update league_games set removed_on = $3 where league_id = $1 and game_id = $2', [id, r.game_id, tomorrow]);
      removed.push(r.game_id);
    }
  }
  return { added, removed };
}

// SQL condition for "this league_games row has not been removed" (alias g).
export const NOT_REMOVED = '(g.removed_on is null or g.removed_on > current_date)';


// What a result just posted did in one league: its place in that game today (of how many), the points it
// earned, and the player's place in this week's table before and after it. Null if it doesn't count there.
export async function postImpact(leagueId, userId, scoreId, today) {
  const l = await loadLeague(leagueId, today, { recent: true, quiet: true });
  if (!l) return null;
  const s = l.scores.find((x) => x.id === scoreId);
  if (!s) return null;
  const week = weekStart(today);
  const opts = l.opts.win === l.opts.hcap ? l.opts.hcapNow : l.opts.week;
  const inWeek = l.scores.filter((x) => x.play_date >= week);
  const after = withPositions(standings(inWeek, l.games, l.members, opts));
  const before = withPositions(standings(inWeek.filter((x) => x.id !== scoreId), l.games, l.members, opts));
  const day = l.scores.filter((x) => x.game_id === s.game_id && x.play_date === s.play_date);
  const r = rankDay(day, l.games[s.game_id].higherBetter, l.weights[s.game_id] ?? 1, l.league.is_open ? OPEN_POINTS : POINTS).get(userId);
  const meAfter = after.find((x) => x.user.id === userId), meBefore = before.find((x) => x.user.id === userId);
  return {
    league: { id: l.league.id, name: l.league.name, is_open: l.league.is_open },
    // What it actually added to the week's total (after any daily cap or dropped day), not just the game's points.
    rank: r?.rank, of: day.length, points: (meAfter?.total ?? 0) - (meBefore?.total ?? 0),
    pos: meAfter?.pos, was: meBefore?.pos, total: meAfter?.total, players: after.length,
  };
}
