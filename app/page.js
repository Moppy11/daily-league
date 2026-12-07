import Link from 'next/link';
import Landing from './Landing';
import { expectedPuzzle, builtin } from '@/lib/games';
import { q } from '@/lib/db';
import { getUser, userToday, gamesByIds } from '@/lib/auth';
import { formatScore } from '@/lib/games';
import { addDays, prettyDate, weekStart } from '@/lib/dates';
import { loadLeague } from '@/lib/league';
import { standings, withPositions } from '@/lib/points';
import { submitScore, respondInvite } from './actions';
import { Flash, Medal, Avatar, Bar, ordinal } from './ui';
import ProofUpload from './ProofUpload';
import ProofScoreForm from './ProofScoreForm';
import ProofLink from './ProofLink';
import PasteBox from './PasteBox';
import Submit from './Submit';
import WeeklyRecap from './WeeklyRecap';
import { weekRecap } from '@/lib/records';

export default async function Home({ searchParams }) {
  const sp = await searchParams;
  const user = await getUser();
  if (!user) {
    const today = await userToday();
    const kn = expectedPuzzle(builtin('krillion'), today);
    // Real results only (not the open league's practice players).
    const posted = (await q('select count(*)::int as n from scores s join users u on u.id = s.user_id where s.play_date = $1 and not u.is_bot', [today]))[0].n;
    return <Landing example={`Krillion #${kn} 🦐\n265\n\n🦑🏮🐟⬛🦑⬛🐟`} posted={posted} />;
  }

  const today = await userToday();
  const [mine, leagueRows, invites, requests, dates] = await Promise.all([
    q('select game_id from user_games where user_id = $1', [user.id]),
    q(`select l.id from leagues l join league_members m on m.league_id = l.id where m.user_id = $1 order by l.id`, [user.id]),
    q(`select l.id, l.name, u.display_name as inviter from league_invites i
       join leagues l on l.id = i.league_id join users u on u.id = i.invited_by where i.user_id = $1`, [user.id]),
    q(`select count(*) as n from friendships where friend_id = $1 and status = 'pending'`, [user.id]),
    q('select distinct play_date from scores where user_id = $1 and play_date >= $2', [user.id, addDays(today, -400)]),
  ]);

  const leagues = (await Promise.all(leagueRows.map((r) => loadLeague(r.id)))).filter(Boolean);
  const ids = new Set(mine.map((r) => r.game_id));
  for (const l of leagues) for (const id of Object.keys(l.liveGames)) ids.add(id);
  const games = Object.values(await gamesByIds([...ids])).sort((a, b) => a.name.localeCompare(b.name));
  const todays = await q(
    `select s.id, s.game_id, s.score, s.manual, exists (select 1 from proofs p where p.score_id = s.id) as has_proof
     from scores s where s.user_id = $1 and s.play_date = $2`,
    [user.id, today]
  );
  const done = Object.fromEntries(todays.map((s) => [s.game_id, s]));
  games.sort((a, b) => !!done[a.id] - !!done[b.id]); // still-to-post first

  // Consecutive days with at least one result, counting today if played.
  const played = new Set(dates.map((d) => d.play_date));
  let streak = 0;
  for (let d = played.has(today) ? today : addDays(today, -1); played.has(d); d = addDays(d, -1)) streak++;

  const week = weekStart(today);
  // Last week's recap, once per league, until the player closes it. Only for players who were in the
  // league during that week.
  const lastWeek = addDays(week, -7);
  const seen = new Set((await q('select league_id from recap_seen where user_id = $1 and week = $2', [user.id, lastWeek])).map((r) => r.league_id));
  const recaps = leagues
    .filter((l) => !seen.has(l.league.id) && (l.members.find((m) => m.id === user.id)?.joined_on ?? today) <= addDays(lastWeek, 6))
    .map((l) => ({ l, recap: weekRecap(l.scores, l.games, l.members, lastWeek, l.opts) }))
    .filter((x) => x.recap);
  const remaining = games.filter((g) => !done[g.id]).length;
  const tableFor = (l) => withPositions(standings(l.scores.filter((s) => s.play_date >= week), l.games, l.members, l.opts.win === l.opts.hcap ? l.opts.hcapNow : l.opts.week));
  // The league the big card at the top shows: the first friends' league, or the open league if that's all there is.
  const featured = leagues.find((l) => !l.league.is_open) ?? leagues[0];
  const featTable = featured ? tableFor(featured) : [];
  const featMe = featTable.find((r) => r.user.id === user.id);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  return (
    <>
      <div className="headline">
        <div>
          <h1>{prettyDate(today)}</h1>
          <p className="muted">
            {games.length === 0 ? 'Pick the games you play to get started.'
              : remaining === 0 ? 'All done for today.' : `${remaining} of ${games.length} still to post.`}
          </p>
        </div>
        <div className="streak" title="Days in a row with a result posted">🔥 {streak}<small>day streak</small></div>
      </div>
      <div className="week-strip" aria-label="This week">
        {weekDays.map((d, i) => (
          <span key={d} className={(d === today ? 'today ' : '') + (d > today ? 'future ' : '') + (played.has(d) ? 'played' : '')}
            title={played.has(d) ? 'You posted a result' : d > today ? '' : 'No results'}>
            <small>{'MTWTFSS'[i]}</small><b>{Number(d.slice(8))}</b><i />
          </span>
        ))}
      </div>
      <Flash sp={sp} />
      {featured && featMe && (() => {
        const lead = featTable[0];
        const top = featTable.slice(0, 3);
        const rows = top.some((r) => r.user.id === user.id) ? top : [...top.slice(0, 2), featMe];
        const max = Math.max(1, ...featTable.map((r) => r.total));
        const gap = lead.total - featMe.total;
        return (
          <section className="hero-rank" aria-label={`Your place in ${featured.league.name}`}>
            <small>{featured.league.name} · this week</small>
            <div className="big">
              <b>{ordinal(featMe.pos)}</b>
              <span>{featMe.total} pts · {lead.total <= 0 && featMe.total === lead.total ? 'new week, all to play for'
                : featMe.pos === 1 ? (featTable[1] && featTable[1].total < featMe.total ? `${featMe.total - featTable[1].total} clear of ${featTable[1].user.display_name}` : featTable[1] ? `level with ${featTable[1].user.display_name}` : 'top of the table')
                : gap === 0 ? `level with ${lead.user.display_name}` : `${gap} behind ${lead.user.display_name}`}</span>
            </div>
            <div className="mini-race">
              {rows.map((r) => (
                <span key={r.user.id}><Avatar name={r.user.display_name} size={26} />
                  <Bar pct={(r.total / max) * 100} tone={r.user.id === user.id ? 'violet' : 'white'} /><b>{r.total}</b></span>
              ))}
            </div>
            <Link className="btn" href={remaining > 0 ? '/share' : `/leagues/${featured.league.id}`}>{remaining > 0 ? "Post today's results" : 'See the league →'}</Link>
          </section>
        );
      })()}
      {recaps.map(({ l, recap }) => <WeeklyRecap key={l.league.id} recap={recap} league={l.league} me={user.id} dismiss showLink />)}

      {!user.email && (
        <Link href="/settings" className="card notice">
          <span>📧 <b>Add your email</b> so you can reset your password if you ever forget it.</span>
          <span>→</span>
        </Link>
      )}
      {invites.map((i) => (
        <div className="card notice" key={i.id}>
          <span><b>{i.inviter}</b> invited you to <b>{i.name}</b></span>
          <form action={respondInvite} className="row">
            <input type="hidden" name="league" value={i.id} />
            <Submit className="btn primary small" name="answer" value="accept">Join</Submit>
            <button className="btn small" name="answer" value="decline">Decline</button>
          </form>
        </div>
      ))}
      {requests[0].n > 0 && (
        <Link href="/friends" className="card notice">You have {requests[0].n} friend request{requests[0].n > 1 ? 's' : ''} →</Link>
      )}

      <div className="cols today">
      <div>
      <h2>Today&apos;s games</h2>
      {games.length > 0 && <div className="today-progress"><Bar pct={((games.length - remaining) / games.length) * 100} tone="grad" /></div>}
      {games.length > 0 && <p className="muted small quick"><Link href="/share">Quick paste: drop in any result and we&apos;ll work out the game →</Link></p>}
      {games.length === 0 && (
        <div className="card empty">
          <p>You haven&apos;t added any games yet.</p>
          <Link className="btn primary" href="/games">Choose your games</Link>
        </div>
      )}
      <div className="grid">
        {games.map((g) => {
          const s = done[g.id];
          return (
            <div className={'card game' + (s ? ' done' : '')} key={g.id}>
              <div className="game-head">
                <span className="emoji">{g.emoji}</span>
                <b>{g.name}</b>
                {s ? <span className="score">{formatScore(g, s.score)} 🔒</span>
                  : g.url && <a className="btn small" href={g.url} target="_blank" rel="noreferrer">Play ↗</a>}
              </div>
              {s && (s.has_proof
                ? <ProofLink scoreId={s.id}>📷 Screenshot attached</ProofLink>
                : <ProofUpload scoreId={s.id} />)}
              {!s && g.proofRequired && <ProofScoreForm game={g.id} name={g.name} max={g.max} />}
              {!s && !g.proofRequired && (
                <form action={submitScore} className="stack">
                  <input type="hidden" name="game" value={g.id} />
                  {g.parse ? (
                    <>
                      <PasteBox placeholder={`Paste your ${g.name} result here`} label={`${g.name} share text`} />
                      <details>
                        <summary>No share text? Enter it by hand</summary>
                        <input name="manual" placeholder={manualHint(g)} aria-label={`${g.name} score`} />
                      </details>
                    </>
                  ) : (
                    <input name="manual" required placeholder={manualHint(g)} aria-label={`${g.name} score`} />
                  )}
                  <Submit className="btn primary small">Post score</Submit>
                </form>
              )}
            </div>
          );
        })}
      </div>
      {games.length > 0 && <p className="muted small">Scores lock once posted and can only be posted for today&apos;s puzzle.</p>}

      </div>
      <div>
      <HowTo />
      <h2>Your leagues</h2>
      {leagues.length === 0 && (
        <div className="card empty">
          <p>Start a league and invite your friends, or join one with an invite link.</p>
          <Link className="btn primary" href="/leagues">Create or join a league</Link>
        </div>
      )}
      {leagues.map((l) => {
        const table = tableFor(l);
        const me = table.find((r) => r.user.id === user.id);
        return (
          <Link href={`/leagues/${l.league.id}`} className="card league-row" key={l.league.id}>
            <Medal pos={me.pos} />
            <Avatar name={l.league.name} size={36} />
            <span className="grow"><b>{l.league.name}</b><small className="muted">{l.members.length} player{l.members.length === 1 ? '' : 's'} · this week</small></span>
            <span className="pts">{me.total}<small>pts</small></span>
          </Link>
        );
      })}
      </div>
      </div>
    </>
  );
}

function HowTo() {
  return (
    <section className="card howto" aria-labelledby="howto-title">
      <h2 id="howto-title">How to post a score</h2>
      <ol>
        <li>Finish today&apos;s game on its own website.</li>
        <li>Tap the game&apos;s <b>Share</b> button. It copies your result.</li>
        <li>Paste it here <b>exactly as copied</b> and tap <b>Post score</b>.</li>
      </ol>
      <p className="warn">
        <b>Don&apos;t type or edit your result.</b> Pastes are checked against the game&apos;s own format and today&apos;s
        puzzle, and your league can open exactly what you pasted. Hand-typed scores can&apos;t be verified, so they
        are flagged <b>✍️ Entered by hand</b> for everyone to see.
      </p>
    </section>
  );
}

function manualHint(g) {
  if (g.type === 'guesses') return `Guesses (1–${g.max}, or X)`;
  if (g.type === 'time') return 'Time, e.g. 1:23';
  if (g.type === 'factor') return 'Score, e.g. 14.1';
  if (g.type === 'par') return 'Score to par, e.g. -3, E or +2';
  if (g.type === 'points') return `Score (0–${g.max})`;
  return `Score (${g.unit})`;
}
