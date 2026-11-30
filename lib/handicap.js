// Handicap: the more points a day you usually score compared with whoever usually scores least, the further behind
// you start the week. Kept free of the database so it can be tested.
//
// Form is a player's average points per day played over the last FORM_DAYS days before the week (at least MIN_DAYS
// days played to count), so a handicap is ready after a few days, and one good or bad day or week doesn't decide it.
// Each player starts the week at minus STRENGTH × 7 × (their daily average − the lowest daily average): whoever
// usually scores least starts at 0 and everyone else starts behind them. Worked out once a week, on Monday.
import { addDays } from './dates.js';

// 85% from the week starting Monday 30 Nov 2026; weeks before it keep the 75% they were played with.
export const STRENGTH = 0.85;
export const OLD_STRENGTH = 0.75;
export const STRENGTH_FROM = '2026-11-30';
export const strengthFor = (week) => (week >= STRENGTH_FROM ? STRENGTH : OLD_STRENGTH);
export const FORM_DAYS = 28;
// From the week starting 30 Nov 2026 only recent form counts: the 3 weeks before Monday. Earlier weeks keep the
// 4-week window they were worked out with.
export const RECENT_DAYS = 21;
export const RECENT_FROM = '2026-11-30';
export const formDays = (week) => (week >= RECENT_FROM ? RECENT_DAYS : FORM_DAYS);
export const MIN_DAYS = 2;
// From the week of 30 Nov 2026, only regulars set the bar: whoever has the lowest average among players with at
// least BASELINE_DAYS days played in the window starts on 0, and everyone is measured against them. Someone who's
// barely played (or stopped) still gets a start, but no longer drags everyone else's handicap up.
export const BASELINE_DAYS = 5;
export const BASELINE_FROM = '2026-11-30';
// From the week of 30 Nov 2026 the start is sized for how many games the league plays THIS week: the share of the
// games players could have posted that they did post (over the window) × the games counting this week. Fewer games
// in a week means fewer points to win back, so smaller starts; more games, bigger starts.
export const GAMES_FROM = '2026-11-30';

// From the week starting 30 Nov 2026 the handicap uses points per game rather than per day, so a day where someone
// skips a game or two doesn't lower their average (and their handicap). Earlier weeks keep the per-day sum.
export const PER_GAME_FROM = '2026-11-30';

// days: { [date]: { [userId]: { pts, n } } }: each player's points that day and how many results they counted
// (a plain number is read as the points with no count, which keeps the per-day sum).
// Returns { starts: { [userId]: starting score (negative, omitted when 0) },
//           form: { [userId]: { perDay, perGame, days, games, mode } }, gamesADay }
// for the week starting `week`, using only the formDays(week) days before it (3 weeks from 30 Nov 2026, 4 weeks before that).
//   per day  (weeks before PER_GAME_FROM): start = −strength × 7 × (average a day − the lowest)
//   per game (from PER_GAME_FROM):         start = −strength × 7 × gamesADay × (average a game − the lowest)
// gamesADay is how many games the league's players actually post on a day they play (all of them together), so
// the handicap stays the size of a real week: multiplying by every game the league offers would assume everyone
// plays them all.
export function weeklyStarts(days, week, strength = strengthFor(week), gamesThisWeek = null) {
  const from = addDays(week, -formDays(week));
  const acc = {};
  for (const [d, byUser] of Object.entries(days)) {
    if (d < from || d >= week) continue;
    for (const [id, v] of Object.entries(byUser)) {
      const { pts, n, avail } = typeof v === 'number' ? { pts: v, n: null } : v;
      const a = (acc[id] ??= { pts: 0, n: 0, avail: 0, days: 0, counted: true, offered: true });
      a.pts += pts; a.days++;
      if (n == null) a.counted = false; else a.n += n;
      if (!avail) a.offered = false; else a.avail += avail;
    }
  }
  const perGame = week >= PER_GAME_FROM && Object.keys(acc).length > 0 && Object.values(acc).every((a) => a.counted);
  const form = {};
  for (const [id, a] of Object.entries(acc)) {
    if (a.days < MIN_DAYS) continue;
    form[id] = { perDay: a.pts / a.days, perGame: a.n ? a.pts / a.n : null, days: a.days, games: a.n, mode: perGame ? 'game' : 'day' };
  }
  const ids = Object.keys(form);
  let gamesADay = perGame && ids.length ? ids.reduce((t, id) => t + form[id].games, 0) / ids.reduce((t, id) => t + form[id].days, 0) : null;
  // Sized for this week's games: the share of available games the players usually post × this week's games.
  let share = null;
  if (perGame && week >= GAMES_FROM && gamesThisWeek > 0 && ids.length && ids.every((id) => acc[id].offered)) {
    share = ids.reduce((t, id) => t + acc[id].n, 0) / ids.reduce((t, id) => t + acc[id].avail, 0);
    gamesADay = Math.min(1, share) * gamesThisWeek;
  }
  const starts = {};
  if (ids.length < 2) return { starts, form, gamesADay, share };
  const key = perGame ? 'perGame' : 'perDay';
  const scale = perGame ? 7 * gamesADay : 7;
  const regulars = week >= BASELINE_FROM ? ids.filter((id) => form[id].days >= BASELINE_DAYS) : ids;
  const base = Math.min(...(regulars.length ? regulars : ids).map((id) => form[id][key]));
  for (const id of ids) {
    const s = -Math.round(strength * scale * (form[id][key] - base));
    if (s < 0) starts[id] = s;
  }
  return { starts, form, gamesADay, share };
}
