import Link from 'next/link';
import { redirect } from 'next/navigation';
import { q, q1 } from '@/lib/db';
import { getUser, gamesByIds } from '@/lib/auth';
import { joinLeague } from '../../actions';
import Submit from '../../Submit';

async function findLeague(code) {
  return q1(
    `select l.id, l.name, u.display_name as owner,
       (select count(*) from league_members where league_id = l.id) as players
     from leagues l join users u on u.id = l.owner_id where l.code = $1`,
    [code.toLowerCase()]
  );
}

// The preview shown when the invite link is dropped into WhatsApp, iMessage or Discord.
export async function generateMetadata({ params }) {
  const { code } = await params;
  const league = await findLeague(code);
  if (!league) return { title: 'Invite not found' };
  const title = `Join ${league.name}`;
  const description = `${league.owner} invited you to their Daily League · ${league.players} player${league.players === 1 ? '' : 's'}. Post your daily game results and race your friends each week.`;
  const images = [{ url: '/opengraph-image.jpg', width: 1200, height: 630, alt: 'Daily League' }];
  return { title, description, openGraph: { title, description, images }, twitter: { card: 'summary_large_image', title, description, images } };
}

export default async function Join({ params }) {
  const { code } = await params;
  const league = await findLeague(code);
  if (!league) {
    return <section className="card narrow"><h1>Invite not found</h1><p>This invite link isn&apos;t valid. Ask your friend for a new one.</p></section>;
  }
  const user = await getUser();
  if (user) {
    const member = await q('select 1 from league_members where league_id = $1 and user_id = $2', [league.id, user.id]);
    if (member.length) redirect(`/leagues/${league.id}`);
  }
  const next = encodeURIComponent(`/join/${code}`);
  // Who's already in, and what they play, so the invite feels like joining people rather than a website.
  const [people, games] = await Promise.all([
    q(`select u.display_name from league_members m join users u on u.id = m.user_id where m.league_id = $1 order by m.joined_at limit 8`, [league.id]),
    q(`select game_id from league_games where league_id = $1 and (removed_on is null or removed_on > current_date)`, [league.id]),
  ]);
  const gameInfo = Object.values(await gamesByIds(games.map((g) => g.game_id)));
  return (
    <section className="card narrow center-text">
      <p className="muted">You&apos;re invited to</p>
      <h1>🏆 {league.name}</h1>
      <p className="muted">Run by {league.owner} · {league.players} player{league.players === 1 ? '' : 's'}</p>
      {people.length > 0 && <p className="join-people">{people.map((p) => p.display_name).join(' · ')}{league.players > people.length ? ` + ${league.players - people.length} more` : ''}</p>}
      {gameInfo.length > 0 && <div className="game-pills join-games">{gameInfo.map((g) => <span key={g.id} className="play-chip">{g.emoji} {g.name}</span>)}</div>}
      <p className="muted small">Paste your daily results, get ranked against everyone in the league, and someone wins every Sunday.</p>
      {user ? (
        <form action={joinLeague}>
          <input type="hidden" name="code" value={code} />
          <Submit>Join league</Submit>
        </form>
      ) : (
        <div className="row center">
          <Link className="btn primary" href={`/signup?next=${next}`}>Join {league.name} →</Link>
          <Link className="btn" href={`/login?next=${next}`}>Log in</Link>
        </div>
      )}
    </section>
  );
}
