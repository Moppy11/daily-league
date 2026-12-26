import { q1 } from '@/lib/db';
import { getUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// The newest chat message id in a league, for members only. The open chat page asks for this every few
// seconds and only reloads itself when it changes, instead of rebuilding the whole page each time.
export async function GET(_req, { params }) {
  const { id } = await params;
  const user = await getUser();
  if (!user || !/^\d{1,9}$/.test(id)) return Response.json({ last: null }, { status: 404 });
  const row = await q1(
    `select coalesce((select max(id) from league_messages where league_id = $1), 0) as last
     from league_members where league_id = $1 and user_id = $2`, [Number(id), user.id]);
  if (!row) return Response.json({ last: null }, { status: 404 });
  return Response.json({ last: Number(row.last) }, { headers: { 'Cache-Control': 'no-store' } });
}
