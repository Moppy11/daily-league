import { addDays } from './dates.js';
// Rank-based league scoring.
// For each day and each game, league members who submitted are ranked against each other.
// 1st: 10, 2nd: 7, 3rd: 5, 4th: 4, 5th: 3, 6th: 2, everyone else who played: 1.
// Ties share the better place.
//
// A league can adjust this with options:
//   points    [..]           the points for 1st, 2nd, ... (POINTS, or OPEN_POINTS in the open league)
//   weights   { gameId: n }  a game's points are multiplied by n
//   dailyCap  n              only each player's best n results of a day score points
//   dropWorst true           (weekly tables) a player who scored on all seven days loses their lowest day
//   bonus [{ user_id, week, weekly }]  handicap starting scores (negative): counted in full in any table whose results
//                            include that week, or whose forWeek is that week (a new week before anyone posts)
//   deductions [{ user_id, date, points }]  admin penalties: taken off a player's total in any table whose results
//                            include that day (the day's table, its week, all time)
export const POINTS = [10, 7, 5, 4, 3, 2];
export const PLAYED_POINTS = 1;
// The open league (up to 100 players a game) uses a longer table, so every place earns something different:
// 1st 125, 2nd 115, 3rd 108, 4th 102, then one point less per place from 96 for 5th down to 1 for 100th.
// The top few places get a bigger gap, so winning a game still stands out. Every other league keeps POINTS.
export const OPEN_POINTS = [125, 115, 108, 102, ...Array.from({ length: 96 }, (_, i) => 96 - i)];

// entries: [{ user_id, score }] for one game on one day -> Map(user_id -> { rank, points })
// A result the admin has put last (`last: true`, a penalty for a suspicious result) ranks below every other result
// that day, whatever its score, so it still earns last place's points but nothing more.
export function rankDay(entries, higherBetter, weight = 1, table = POINTS) {
  const out = new Map();
  const fair = entries.filter((e) => !e.last).length;
  for (const e of entries) {
    const better = e.last
      ? fair + entries.filter((o) => o.last && (higherBetter ? o.score > e.score : o.score < e.score)).length
      : entries.filter((o) => !o.last && (higherBetter ? o.score > e.score : o.score < e.score)).length;
    const rank = better + 1;
    out.set(e.user_id, { rank, points: (table[rank - 1] ?? PLAYED_POINTS) * weight });
  }
  return out;
}

// scores: rows { user_id, game_id, play_date, score }; games: { id: game }; members: [{ id, ... }]
// Returns rows sorted best-first, each with a total and a per-game breakdown.
export function standings(scores, games, members, opts = {}) {
  const { weights = {}, dailyCap = null, dropWorst = false, deductions = [], bonus = [], forWeek = null, points = POINTS } = opts;
  const rows = new Map(
    members.map((m) => [m.id, { user: m, total: 0, played: 0, wins: 0, dropped: 0, penalty: 0, bonus: 0, byGame: {} }])
  );
  const groups = new Map();
  for (const s of scores) {
    if (!games[s.game_id] || !rows.has(s.user_id)) continue;
    const key = s.game_id + '|' + s.play_date;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  // Every result's points, grouped by player and day so the cap and dropped day can be applied.
  const days = new Map(); // userId -> Map(date -> [{ gameId, points }])
  for (const [key, entries] of groups) {
    const [gameId, date] = key.split('|');
    const ranked = rankDay(entries, games[gameId].higherBetter, weights[gameId] ?? 1, points);
    for (const e of entries) {
      const { rank, points } = ranked.get(e.user_id);
      const row = rows.get(e.user_id);
      const g = (row.byGame[gameId] ??= { points: 0, played: 0, wins: 0, sum: 0 });
      row.played++; g.played++; g.sum += e.score;
      // A win needs someone to beat.
      if (rank === 1 && entries.length > 1) { row.wins++; g.wins++; }
      if (!days.has(e.user_id)) days.set(e.user_id, new Map());
      const byDate = days.get(e.user_id);
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push({ gameId, points });
    }
  }
  for (const [userId, byDate] of days) {
    const row = rows.get(userId);
    const dayTotals = [];
    for (const results of byDate.values()) {
      results.sort((a, b) => b.points - a.points);
      const counted = dailyCap ? results.slice(0, dailyCap) : results;
      let sum = 0;
      for (const r of counted) { sum += r.points; row.byGame[r.gameId].points += r.points; }
      dayTotals.push(sum);
    }
    row.total = dayTotals.reduce((a, b) => a + b, 0);
    if (dropWorst && dayTotals.length >= 7) {
      row.dropped = Math.min(...dayTotals);
      row.total -= row.dropped;
    }
  }
  if (bonus.length) {
    for (const b of bonus) {
      const row = rows.get(b.user_id);
      if (!row) continue;
      const end = addDays(b.week, 6);
      if (b.week !== forWeek && !scores.some((s) => s.play_date >= b.week && s.play_date <= end)) continue;
      row.total += b.weekly; row.bonus += b.weekly;
    }
  }
  if (deductions.length) {
    const days = new Set(scores.map((s) => s.play_date));
    for (const d of deductions) {
      const row = rows.get(d.user_id);
      if (row && days.has(d.date)) { row.total -= d.points; row.penalty += d.points; }
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.total - a.total || b.wins - a.wins || b.played - a.played ||
      a.user.display_name.localeCompare(b.user.display_name)
  );
}

// Standings for a single game, reusing the same shape.
export function gameStandings(scores, game, members, opts = {}) {
  const rows = standings(scores.filter((s) => s.game_id === game.id), { [game.id]: game }, members, opts);
  return rows.map((r) => {
    const g = r.byGame[game.id];
    return { ...r, avg: g ? g.sum / g.played : null };
  });
}

// Level on points? The tiebreaker is game wins: more wins ranks higher. Only players level on both share a place.
export const level = (a, b) => a.total === b.total && a.wins === b.wins;

// Everyone sharing first place in rows already sorted by standings().
export const leaders = (rows) => rows.filter((r) => level(r, rows[0]));

// Add a `pos` to sorted rows; equal totals and equal wins share a position.
export function withPositions(rows) {
  let pos = 0;
  return rows.map((r, i) => {
    if (i === 0 || !level(r, rows[i - 1])) pos = i + 1;
    return { ...r, pos };
  });
}

// 1 -> "1st", 22 -> "22nd".
export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
