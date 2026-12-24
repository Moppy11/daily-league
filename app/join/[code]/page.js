import Link from 'next/link';
import { redirect } from 'next/navigation';
import { q } from '@/lib/db';
import { getUser } from '@/lib/auth';
import { findLeague, inviteDetails, gameLine } from './invite';
import { joinLeague } from '../../actions';
import Submit from '../../Submit';

// The preview shown when the invite link is dropped into WhatsApp, iMessage or Discord. The picture comes from
// opengraph-image.js next to this page. Invite pages list people's names, so they stay out of search engines.
export async function generateMetadata({ params }) {
  const { code } = await params;
  const league = await findLeague(code);
  if (!league) return { title: 'Invite not found', robots: { index: false } };
  const { gameInfo } = await inviteDetails(league.id);
  const title = `Join ${league.name} on Daily League`;
  const games = gameLine(gameInfo, 3);
  const description = `${league.owner} invited you to ${league.name} · ${league.players} player${league.players === 1 ? '' : 's'}${games ? ` · ${games}` : ''}. Post your daily game results and race your friends each week.`;
  return {
    title: { absolute: title }, description, robots: { index: false, follow: false },
    openGraph: { title, description, siteName: 'Daily League', type: 'website', url: `/join/${code}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function Join({ params }) {
  const { code } = await params;
  const league = await findLeague(code);
  if (!league) {
    return (
      <section className="card narrow">
        <h1>Invite not found</h1>
        <p>This invite link isn&apos;t valid. Ask your friend to send it again, or start your own league.</p>
        <div className="row"><Link className="btn primary" href="/leagues#create">Start a league</Link><Link className="btn" href="/">Go to Daily League</Link></div>
      </section>
    );
  }
  const user = await getUser();
  const removed = user ? (await q('select 1 from league_bans where league_id = $1 and user_id = $2', [league.id, user.id])).length > 0 : false;
  if (user) {
    const member = await q('select 1 from league_members where league_id = $1 and user_id = $2', [league.id, user.id]);
    if (member.length) redirect(`/leagues/${league.id}`);
  }
  const next = encodeURIComponent(`/join/${code}`);
  // Who's already in, and what they play, so the invite feels like joining people rather than a website.
  const { people, gameInfo } = await inviteDetails(league.id);
  return (
    <section className="card narrow center-text">
      <p className="muted">You&apos;re invited to</p>
      <h1>🏆 {league.name}</h1>
      <p className="muted">Run by {league.owner} · {league.players} player{league.players === 1 ? '' : 's'}</p>
      {people.length > 0 && <p className="join-people">{people.map((p) => p.display_name).join(' · ')}{league.players > people.length ? ` + ${league.players - people.length} more` : ''}</p>}
      {gameInfo.length > 0 && <div className="game-pills join-games">{gameInfo.map((g) => <span key={g.id} className="play-chip">{g.emoji} {g.name}</span>)}</div>}
      <p className="muted small">Paste your daily results, get ranked against everyone in the league, and someone wins every Sunday.</p>
      {user && removed ? (
        <p className="flash err">The admin removed you from {league.name}, so you can&apos;t rejoin with this link. Ask them to invite you.</p>
      ) : user ? (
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
