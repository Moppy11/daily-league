// When a league game counts: its current stretch (league_games) plus earlier stretches before a break
// (league_game_history). Kept apart from league.js so votes.js and badges.js can use it without an import cycle.
import { q } from './db.js';

// Does a game count on `day`, given its plan entry (current stretch plus earlier ones)?
export function countsOn(p, day) {
  if (!p) return true;
  const within = (r) => (!r.added_on || r.added_on <= day) && (!r.removed_on || r.removed_on > day);
  return within(p) || (p.past ?? []).some(within);
}

// Before a game that had stopped is brought back, keep its old stretch so those results still count.
export async function keepStretch(leagueId, r) {
  if (r?.removed_on) await q('insert into league_game_history (league_id, game_id, added_on, removed_on) values ($1, $2, $3, $4)', [leagueId, r.game_id, r.added_on, r.removed_on]);
}
