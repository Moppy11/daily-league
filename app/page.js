import Link from 'next/link';
import Landing from './Landing';
import { expectedPuzzle, builtin } from '@/lib/games';
import { q } from '@/lib/db';
import { getUser, userToday, gamesByIds } from '@/lib/auth';
import { formatScore } from '@/lib/games';
import { addDays, prettyDate, weekStart } from '@/lib/dates';
import { loadLeague } from '@/lib/league';
import { standings, withPositions } from '@/lib/points';
import { respondInvite, submitAny } from './actions';
import { Medal, Avatar, avatarColours, Bar, ordinal } from './ui';
import Flash from './Flash';
import ProofUpload from './ProofUpload';
import ProofLink from './ProofLink';
import ScoreForm from './ScoreForm';
import PasteBox from './PasteBox';
import Submit from './Submit';
import WeeklyRecap from './WeeklyRecap';
import LeagueCarousel from './LeagueCarousel';
import { weekRecap } from '@/lib/records';
import { headers } from 'next/headers';
import { vapidKeys } from '@/lib/push';
import PushMove from './PushMove';
import { canonicalHost } from '@/lib/hosts';

// Logged in, this page is Today; logged out, the front page keeps the site's own title.
export async function generateMetadata() {
  const { getUser } = await import('@/lib/auth');
  return (await getUser()) ? { title: { absolute: 'Today · Daily League' } } : {};
}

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
  const host = ((await headers()).get('host') || '').toLowerCase();
  const [mine, hiddenRows, leagueRows, invites, requests, dates, pushRows] = await Promise.all([
    q('select game_id from user_games where user_id = $1', [user.id]),
    q('select game_id from hidden_games where user_id = $1', [user.id]),
    q(`select l.id from leagues l join league_members m on m.league_id = l.id where m.user_id = $1 order by l.id`, [user.id]),
    q(`select l.id, l.name, u.display_name as inviter from league_invites i
       join leagues l on l.id = i.league_id join users u on u.id = i.invited_by where i.user_id = $1`, [user.id]),
    q(`select count(*) as n from friendships where friend_id = $1 and status = 'pending'`, [user.id]),
    q('select distinct play_date from scores where user_id = $1 and play_date >= $2', [user.id, addDays(today, -400)]),
    // Notifications switched on at an old address but not this one (after the site moves).
    q(`select bool_or(host is distinct from $2) as old, bool_or(host = $2) as here from push_subs where user_id = $1`, [user.id, host]),
  ]);
  const pushMoved = !!process.env.CANONICAL_HOST && host === canonicalHost() && pushRows[0]?.old && !pushRows[0]?.here;

  const leagues = (await Promise.all(leagueRows.map((r) => loadLeague(r.id, today, { recent: true })))).filter(Boolean);
  const ids = new Set(mine.map((r) => r.game_id));
  // Your leagues' games show too, unless you've turned them off on the Games page.
  const hidden = new Set(hiddenRows.map((r) => r.game_id));
  for (const l of leagues) for (const id of Object.keys(l.liveGames)) if (!hidden.has(id)) ids.add(id);
  const games = Object.values(await gamesByIds([...ids])).sort((a, b) => (b.id === 'krillion') - (a.id === 'krillion') || a.name.localeCompare(b.name));   // Krillion first, then A–Z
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
  // The big cards at the top: one per league, friends' leagues first and the open league last.
  const cards = [...leagues].sort((a, b) => a.league.is_open - b.league.is_open).map((l) => {
    const table = tableFor(l);
    const me = table.find((r) => r.user.id === user.id);
    if (!me) return null;
    const lead = table[0], next = table[1], gap = lead.total - me.total;
    const line = lead.total <= 0 && me.total === lead.total ? 'new week, all to play for'
      : me.pos === 1 ? (next && next.total < me.total ? `${me.total - next.total} clear of ${next.user.display_name}` : next ? `level with ${next.user.display_name}` : 'top of the table')
      : gap === 0 ? `level with ${lead.user.display_name}` : `${gap} behind ${lead.user.display_name}`;
    const top = table.slice(0, 3);
    const rows = top.some((r) => r.user.id === user.id) ? top : [...top.slice(0, 2), me];
    const colours = avatarColours(l.members);
    return {
      // Nobody has scored yet: "Level" rather than a "1st" everyone shares.
      id: l.league.id, name: l.league.name, pos: lead.total <= 0 && me.total === lead.total ? 'Level' : ordinal(me.pos), total: me.total, line,
      left: Object.keys(l.liveGames).filter((id) => !done[id]).length, // this league's games still to post today
      max: Math.max(1, ...table.map((r) => r.total)),
      rows: rows.map((r) => ({ id: r.user.id, name: r.user.display_name, total: r.total, me: r.user.id === user.id, colour: colours[r.user.id] })),
    };
  }).filter(Boolean);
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
        <div className="streak" title="Days in a row with a result posted"><span aria-hidden="true">🔥</span> {streak > 0 ? <>{streak}<small>day streak</small></> : <small>Start a streak</small>}</div>
      </div>
      <div className="week-strip" aria-label="This week">
        {weekDays.map((d, i) => (
          <span key={d} className={(d === today ? 'today ' : '') + (d > today ? 'future ' : '') + (played.has(d) ? 'played' : '')}
            title={played.has(d) ? 'You posted a result' : d > today ? '' : 'No results'}>
            <small>{'MTWTFSS'[i]}</small><b>{Number(d.slice(8))}</b><i />
            <span className="sr-only">{played.has(d) ? ', posted' : d > today ? '' : ', nothing posted'}</span>
          </span>
        ))}
      </div>
      <Flash sp={sp} />
      {pushMoved && <PushMove publicKey={(await vapidKeys()).publicKey} />}
      {cards.length > 0 && <LeagueCarousel cards={cards} />}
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
      {remaining > 0 && (
        <form action={submitAny} className="card stack quick-post">
          <input type="hidden" name="back" value="/" />
          <PasteBox placeholder={'Paste any result here, from any game\n(tap Share in the game first)'} label="Paste a result from any game" rows={2} required />
          <Submit className="btn primary">Post result</Submit>
        </form>
      )}
      {games.length > 0 && (
        <div className="today-progress" role="progressbar" aria-label="Today's games posted" aria-valuemin={0} aria-valuemax={games.length} aria-valuenow={games.length - remaining}>
          <Bar pct={((games.length - remaining) / games.length) * 100} tone="grad" />
          <small className="muted" aria-hidden="true">{games.length - remaining} of {games.length} posted</small>
        </div>
      )}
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
                {s ? <span className="score">{formatScore(g, s.score)}{s.manual && <span title="Not verified: typed, changed or too short to check"> ✍️<span className="sr-only"> not verified</span></span>} <span aria-hidden="true">🔒</span><span className="sr-only">locked</span></span>
                  : g.url && <a className="btn small" href={g.url} target="_blank" rel="noreferrer">Play ↗</a>}
              </div>
              {s && (s.has_proof
                ? <ProofLink scoreId={s.id}>📷 Screenshot attached</ProofLink>
                : <ProofUpload scoreId={s.id} />)}
              {!s && <ScoreForm g={g} />}
            </div>
          );
        })}
      </div>
      {games.length > 0 && <p className="muted small">Scores lock once posted and can only be posted for today&apos;s puzzle.</p>}

      </div>
      <div>
      {played.size < 4 && <HowTo />}{/* only until the first few days of posting */}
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
        <li>Paste it here <b>exactly as copied</b> and tap <b>Post result</b>.</li>
      </ol>
      <p className="warn">
        <b>Don&apos;t type or edit your result.</b> Pastes are checked against the game&apos;s own format and today&apos;s
        puzzle, and your league can open exactly what you pasted. Hand-typed scores can&apos;t be verified, so they
        are flagged <b>✍️ Entered by hand</b> for everyone to see.
      </p>
    </section>
  );
}
