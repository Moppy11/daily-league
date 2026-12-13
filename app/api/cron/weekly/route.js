import { q } from '@/lib/db';
import { todayIn, weekStart } from '@/lib/dates';
import { loadLeague, ensureRecap } from '@/lib/league';
import { cronAllowed } from '@/lib/cron';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Monday morning (see vercel.json): post last week's recap in every friends' league that played, which also
// tells everyone who won ("👑 Priya won the week in The Group Chat"), instead of waiting for someone to open
// the league. A league that already has its recap is skipped.
export async function GET(req) {
  if (!cronAllowed(req)) return new Response('Not allowed', { status: 401 });
  const today = todayIn('Europe/London');
  const thisWeek = weekStart(today);
  const leagues = await q(
    `select l.id from leagues l where not l.is_open
       and exists (select 1 from scores s join league_members m on m.user_id = s.user_id and m.league_id = l.id
                   where s.play_date >= $1::date - 7 and s.play_date < $1::date)`, [thisWeek]);
  let done = 0;
  for (const l of leagues) {
    try { await ensureRecap(await loadLeague(l.id, today), thisWeek); done++; } catch (e) { console.error('recap', l.id, e); }
  }
  return Response.json({ leagues: leagues.length, done });
}
