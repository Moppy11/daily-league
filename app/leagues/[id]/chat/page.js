import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q, q1 } from '@/lib/db';
import { requireUser, gamesByIds, userToday } from '@/lib/auth';
import { loadLeague, ensureRecap } from '@/lib/league';
import { weekStart } from '@/lib/dates';
import { GAMES } from '@/lib/games';
import { ago } from '@/lib/dates';
import { postMessage, requestGame, decideRequest, reportMessage, deleteMessage } from '../../../actions';
import Flash from '../../../Flash';
import Submit from '../../../Submit';
import { openBallotWeek } from '@/lib/votes';
import AutoRefresh from '../../../AutoRefresh';
import ScrollToEnd from '../../../ScrollToEnd';
import MenuCloser from '../../../MenuCloser';

export const metadata = { title: 'League chat' };

export default async function Chat({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/leagues/${id}/chat`);
  const league = /^\d{1,9}$/.test(id)
    ? await q1(
        `select l.id, l.name, l.owner_id, u.display_name as admin from leagues l
         join users u on u.id = l.owner_id
         join league_members m on m.league_id = l.id and m.user_id = $2 where l.id = $1 and not l.is_open`,
        [Number(id), user.id]
      )
    : null;
  if (!league) notFound();
  const isAdmin = league.owner_id === user.id;
  const voteOpen = !!openBallotWeek(await userToday());
  await ensureRecap(await loadLeague(league.id), weekStart(await userToday()));

  // The latest 60 messages (or the 60 before ?before=), shown oldest first so the newest sit by the message box.
  const before = /^\d{1,9}$/.test(sp.before ?? '') ? Number(sp.before) : null;
  const PAGE = 60;
  const newestFirst = await q(
    `select m.id, m.kind, m.body, m.game_id, m.status, m.created_at, m.user_id, u.display_name, u.username
     from league_messages m join users u on u.id = m.user_id
     where m.league_id = $1 and m.user_id not in (select blocked_id from blocks where user_id = $2)
       and ($3::int is null or m.id < $3)
     order by m.id desc limit ${PAGE}`,
    [league.id, user.id, before]
  );
  const messages = [...newestFirst].reverse();
  // Only offer older messages if there are some.
  const hasOlder = newestFirst.length === PAGE && !!(await q1(
    'select 1 from league_messages where league_id = $1 and id < $2 limit 1', [league.id, newestFirst[PAGE - 1].id]));
  const newest = newestFirst[0];
  const reportRows = messages.length
    ? await q('select message_id, count(*) as n, bool_or(user_id = $2) as mine from message_reports where message_id = any($1) group by message_id', [messages.map((m) => m.id), user.id])
    : [];
  const reports = Object.fromEntries(reportRows.map((r) => [r.message_id, r]));
  if (newest && !before) {
    await q('update league_members set chat_seen_id = greatest(chat_seen_id, $1) where league_id = $2 and user_id = $3', [newest.id, league.id, user.id]);
    await q(`update notifications set read_at = now() where user_id = $1 and kind in ('chat', 'winner') and link = $2 and read_at is null`, [user.id, `/leagues/${league.id}/chat`]);
  }

  const inLeague = new Set((await q('select game_id from league_games g where league_id = $1 and (g.removed_on is null or g.removed_on > current_date)', [league.id])).map((r) => r.game_id));
  const mineIds = (await q('select game_id from user_games where user_id = $1', [user.id])).map((r) => r.game_id);
  const known = await gamesByIds([...mineIds, ...messages.map((m) => m.game_id).filter(Boolean)]);
  const requestable = [...GAMES, ...Object.values(known).filter((g) => g.custom && mineIds.includes(g.id))].filter((g) => !inLeague.has(g.id));

  return (
    <>
      {!before && <AutoRefresh league={league.id} last={newest ? Number(newest.id) : 0} />}
      <div className="headline">
        <div>
          <h1>{league.name}</h1>
          <p className="muted">Admin: {league.admin}</p>
        </div>
      </div>
      <nav className="pills" aria-label="League sections">
        <Link href={`/leagues/${league.id}`}><span aria-hidden="true">🏆 </span>Table</Link>
        <Link href={`/leagues/${league.id}/chat`} className="on" aria-current="page"><span aria-hidden="true">💬 </span>Chat</Link>
        <Link href={`/leagues/${league.id}/vote`} prefetch={false}><span aria-hidden="true">🗳️ </span>Games vote</Link>
      </nav>
      <Flash sp={sp} />

      <div className="cols">
        <div>
          {hasOlder && (
            <p className="older"><Link href={`/leagues/${league.id}/chat?before=${messages[0].id}`} prefetch={false}>↑ Load older messages</Link></p>
          )}
          {before && <p className="older"><Link href={`/leagues/${league.id}/chat`}>↓ Back to the latest</Link></p>}
          {messages.length === 0 && <p className="muted">No messages yet. Say hello.</p>}
          <div className="chat" role="log" aria-label="Messages">
            {messages.map((m) => {
              const mine = m.user_id === user.id;
              if (m.kind === 'result') {
                const game = known[m.game_id];
                return (
                  <p className="chat-result" key={m.id}>
                    <span aria-hidden="true">{game?.emoji ?? '🎲'}</span>{' '}
                    {mine ? 'You' : <Link className="player" href={`/u/${m.username}`}>{m.display_name}</Link>} posted <b>{game?.name ?? 'a result'}</b> {m.body}
                    <small className="muted"> · {ago(m.created_at)}</small>
                  </p>
                );
              }
              if (m.kind === 'badge') {
                return (
                  <p className="chat-result chat-badge" key={m.id}>
                    🎖️ {mine ? 'You' : <Link className="player" href={`/u/${m.username}`}>{m.display_name}</Link>} earned {m.body.includes(':') ? 'a badge' : 'badges'}: <b>{m.body}</b>
                    <small className="muted"> · {ago(m.created_at)}</small>
                  </p>
                );
              }
              if (m.kind === 'recap') {
                return (
                  <div className="card recap" key={m.id}>
                    <h3>📰 Weekly recap</h3>
                    <p>{m.body}</p>
                  </div>
                );
              }
              if (m.kind === 'notice') {
                return (
                  <div className="card notice-msg" key={m.id}>
                    <h3>⚖️ Admin decision</h3>
                    <p>{m.body}</p>
                  </div>
                );
              }
              if (m.kind === 'request') {
                const game = known[m.game_id];
                return (
                  <div className="card request" key={m.id}>
                    <p>
                      <span className="emoji">{game?.emoji ?? '🎲'}</span>{' '}
                      <Link className="player" href={`/u/${m.username}`}>{m.display_name}</Link> asked to add{' '}
                      <b>{game?.name ?? 'a game'}</b> to the league.
                    </p>
                    <div className="row">
                      {m.status === 'pending' && isAdmin && (
                        <form action={decideRequest} className="row">
                          <input type="hidden" name="message" value={m.id} />
                          <Submit className="btn primary small" name="answer" value="approve">Add to league</Submit>
                          <Submit className="btn small" name="answer" value="decline">Decline</Submit>
                        </form>
                      )}
                      {m.status === 'pending' && !isAdmin && <span className="tag">Waiting for the admin</span>}
                      {m.status === 'approved' && <span className="tag ok">Added ✓</span>}
                      {m.status === 'declined' && <span className="tag">Declined</span>}
                      <small className="muted">{ago(m.created_at)}</small>
                    </div>
                  </div>
                );
              }
              return (
                <div className={'msg' + (mine ? ' mine' : '')} key={m.id}>
                  <small className="muted">
                    {mine ? 'You' : <Link className="player" href={`/u/${m.username}`}>{m.display_name}</Link>}
                    {m.user_id === league.owner_id && ' · admin'} · {ago(m.created_at)}
                  </small>
                  <p>{m.body}</p>
                  {isAdmin && reports[m.id] && <small className="queried">⚑ Reported by {reports[m.id].n}</small>}
                  {((!mine && !reports[m.id]?.mine) || mine || isAdmin) && (
                    <details className="msg-menu">
                      <summary aria-label={`Options for ${mine ? 'your' : `${m.display_name}'s`} message`}>⋯</summary>
                      <form className="msg-tools">
                        <input type="hidden" name="message" value={m.id} />
                        {!mine && !reports[m.id]?.mine && <Submit className="link" formAction={reportMessage} confirm="Tap again to report">Report</Submit>}
                        {(mine || isAdmin) && <Submit className="link" formAction={deleteMessage} confirm="Tap again to delete">Delete</Submit>}
                      </form>
                    </details>
                  )}
                </div>
              );
            })}
            <span id="chat-end" />
          </div>
          <form action={postMessage} className="card row chat-form chat-form-bottom">
            <input type="hidden" name="league" value={league.id} />
            <input className="grow" name="body" required maxLength={500} placeholder="Message your league" aria-label="Message" autoComplete="off" />
            <Submit>Send</Submit>
          </form>
          {!before && <ScrollToEnd />}
          <MenuCloser />
        </div>

        <div>
          <section className="card">
            <h2 className="flush">{isAdmin ? 'Games in this league' : 'Request a game'}</h2>
            {isAdmin ? (
              <p className="muted">
                You&apos;re the admin, so only you can change which games count.
                Requests from other players appear in the chat with Add and Decline buttons.{' '}
                <Link href={`/leagues/${league.id}`}>Change games on the league page</Link>.
              </p>
            ) : (
              <>
                <p className="muted">{voteOpen
                  ? <>The games vote is open, so a game you ask for goes on the <Link href={`/leagues/${league.id}/vote`}>ballot</Link> for everyone to vote on. It joins next week if more people vote yes than no.</>
                  : <>Only the admin ({league.admin}) can change which games count. Ask them to add one and it will appear in the chat. From Friday to Sunday, games go to the <Link href={`/leagues/${league.id}/vote`}>games vote</Link> instead.</>}</p>
                <form action={requestGame} className="row">
                  <input type="hidden" name="league" value={league.id} />
                  <select name="game" className="grow" aria-label="Game to request" required defaultValue="">
                    <option value="" disabled>Pick a game…</option>
                    {requestable.map((g) => <option key={g.id} value={g.id}>{g.emoji} {g.name}</option>)}
                  </select>
                  <Submit>Request</Submit>
                </form>
              </>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
