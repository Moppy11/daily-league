import { q } from '@/lib/db';
import { todayIn } from '@/lib/dates';
import { remainingToday } from '@/lib/notify';
import { sendPush } from '@/lib/push';
import { cronAllowed } from '@/lib/cron';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Once a day in the evening (see vercel.json): a push to each player with games still to post today. Only
// players who've posted in the last two weeks, have switched on notifications on a device, and haven't
// turned the reminder off in Settings. It's a push only, not another entry in Alerts.
export async function GET(req) {
  if (!cronAllowed(req)) return new Response('Not allowed', { status: 401 });
  const players = await q(
    `select u.id, u.tz from users u
     where not u.is_bot
       and exists (select 1 from push_subs p where p.user_id = u.id)
       and exists (select 1 from scores s where s.user_id = u.id and s.play_date > current_date - 14)
       and not exists (select 1 from user_flags f where f.user_id = u.id and f.key = 'push:no-reminder')`);
  let sent = 0;
  for (let i = 0; i < players.length; i += 20) {
    await Promise.all(players.slice(i, i + 20).map(async (p) => {
      const left = await remainingToday(p.id, todayIn(p.tz));
      if (!left.length) return;
      const names = left.slice(0, 3).map((g) => g.name).join(', ') + (left.length > 3 ? ` + ${left.length - 3} more` : '');
      const body = left.length === 1 ? `Still to post today: ${names}. Don't let the league get away!`
        : `${left.length} games still to post today: ${names}.`;
      sent += await sendPush([p.id], { body, url: '/' });
    }));
  }
  return Response.json({ players: players.length, sent });
}
