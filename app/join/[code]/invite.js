import { cache } from 'react';
import { q, q1 } from '@/lib/db';
import { gamesByIds } from '@/lib/auth';

// One league invite: shared by the page, its link preview and its preview image (cached per request).
export const findLeague = cache(async (code) => q1(
  `select l.id, l.name, l.is_open, u.display_name as owner,
     (select count(*) from league_members where league_id = l.id) as players
   from leagues l join users u on u.id = l.owner_id where l.code = $1`,
  [String(code).toLowerCase()]
));

// The league's people and games, Krillion first (it's the one friends know).
export const inviteDetails = cache(async (leagueId) => {
  const [people, games] = await Promise.all([
    q(`select u.display_name from league_members m join users u on u.id = m.user_id where m.league_id = $1 order by m.joined_at limit 8`, [leagueId]),
    q(`select game_id from league_games where league_id = $1 and (removed_on is null or removed_on > current_date)`, [leagueId]),
  ]);
  const gameInfo = Object.values(await gamesByIds(games.map((g) => g.game_id)))
    .sort((a, b) => (b.id === 'krillion') - (a.id === 'krillion') || a.name.localeCompare(b.name));
  return { people, gameInfo };
});

// "Krillion, Connections + 2 more"
export function gameLine(gameInfo, show = 2) {
  if (!gameInfo.length) return '';
  const names = gameInfo.slice(0, show).map((g) => g.name).join(', ');
  return gameInfo.length > show ? `${names} + ${gameInfo.length - show} more` : names;
}
