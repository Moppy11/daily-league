import { notFound } from 'next/navigation';
import { q, q1 } from '@/lib/db';
import Link from 'next/link';
import { getUser, userToday, gamesByIds, canSeeStats, relationship, validZone, canSee } from '@/lib/auth';
import { formatScore, formatAvg } from '@/lib/games';
import { addDays, prettyDate, weekStart } from '@/lib/dates';
import { loadLeague } from '@/lib/league';
import { weeklyWinners } from '@/lib/records';
import { setVisibility, createDuel, blockUser, unblockUser } from '../../actions';
import { earnedBadges } from '@/lib/badges';
import { GAMES } from '@/lib/games';
import Flash from '../../Flash';
import CopyLink from '../../CopyLink';
import FriendButton from '../../FriendButton';
import Submit from '../../Submit';

// Profiles carry real names, so they stay out of search results.
export async function generateMetadata({ params }) {
  const { username } = await params;
  return { title: `@${String(username).toLowerCase().slice(0, 30)}`, robots: { index: false, follow: false } };
}

function streaks(dates, today) {
  const set = new Set(dates);
  let current = 0;
  for (let d = set.has(today) ? today : addDays(today, -1); set.has(d); d = addDays(d, -1)) current++;
  let longest = 0, run = 0, prev = null;
  for (const d of [...set].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest };
}

// Recent scores as a small line; the good direction always points up.
function Spark({ values, higherBetter }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => {
    const t = (v - min) / span;
    const y = 4 + (higherBetter ? 1 - t : t) * 24;
    return `${(i / (values.length - 1)) * 100},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label="Recent form, higher is better">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default async function Profile({ params, searchParams }) {
  const { username } = await params;
  const sp = await searchParams;
  const viewer = await getUser(); // profiles can be opened from a shared link without an account
  const person = await q1('select id, username, display_name, stats_visibility from users where username = $1', [username.toLowerCase()]);
  if (!person) notFound();
  const self = viewer?.id === person.id;
  const rel = viewer ? await relationship(viewer.id, person.id) : 'none';
  const canDuel = !!viewer && viewer.id !== person.id && (rel === 'friends' || await canSee(viewer.id, person.id));
  const back = `/u/${person.username}`;
  const blocked = viewer && !self ? !!(await q1('select 1 from blocks where user_id = $1 and blocked_id = $2', [viewer.id, person.id])) : false;
  const head = (streak) => (
    <>
      <div className="headline">
        <div>
          <h1>{person.display_name}</h1>
          <p className="muted">@{person.username}</p>
        </div>
        {streak !== null && <div className="streak">🔥 {streak}<small>day streak</small></div>}
      </div>
      <Flash sp={sp} />
      <div className="row profile-actions">
        <FriendButton viewer={viewer} person={person} rel={rel} back={back} />
        <CopyLink path={back} label={self ? 'Share my profile' : 'Share profile'} title={`${person.display_name} on Daily League`} />
        {viewer && !self && (
          <form action={blocked ? unblockUser : blockUser}>
            <input type="hidden" name="user" value={person.id} />
            <input type="hidden" name="back" value={back} />
            <button className="link">{blocked ? 'Unblock' : 'Block'}</button>
          </form>
        )}
      </div>
      {canDuel && (
        <details className="card duel-form">
          <summary>⚔️ Challenge {person.display_name} to a duel</summary>
          <form action={createDuel} className="row">
            <input type="hidden" name="opponent" value={person.id} />
            <select name="game" className="grow" aria-label="Game for the duel">
              {GAMES.map((g) => <option key={g.id} value={g.id}>{g.emoji} {g.name}</option>)}
            </select>
            <Submit>Send challenge</Submit>
          </form>
          <small className="muted">Seven days from today. Each day you both post, the better result takes the day.</small>
        </details>
      )}
    </>
  );

  if (!(await canSeeStats(viewer, person))) {
    return (
      <>
        {head(null)}
        <section className="card empty">
          <p>🔒 {person.stats_visibility === 'private'
            ? `${person.display_name} keeps their stats private.`
            : person.stats_visibility === 'mates'
              ? `${person.display_name}'s stats are only visible to friends and league-mates.`
              : `${person.display_name}'s stats are only visible to friends.`}</p>
          {!viewer && <p className="muted">Already playing? <Link href={`/login?next=${encodeURIComponent(back)}`}>Log in</Link></p>}
        </section>
      </>
    );
  }

  const today = await userToday();
  // For badges: the pasted Krillion share, and when each result was posted in the player's own time zone.
  const zone = (await q1('select tz from users where id = $1', [person.id]))?.tz;
  const tz = zone && validZone(zone) ? zone : 'Europe/London';
  const allScores = await q(
    `select game_id, play_date, score, manual, position('🌟' in coalesce(raw, '')) > 0 as star,
       case when game_id = 'krillion' then raw end as raw,
       extract(hour from created_at at time zone $2)::int as hour, (created_at at time zone $2)::date::text as posted_day
     from scores where user_id = $1 order by play_date, created_at`, [person.id, tz]);
  const games = await gamesByIds(allScores.map((s) => s.game_id));
  const scores = allScores.filter((s) => games[s.game_id]);   // results for games no longer on the site stay hidden
  const all = streaks(scores.map((s) => s.play_date), today);

  const perGame = Object.values(games).map((g) => {
    const rows = scores.filter((s) => s.game_id === g.id);
    const vals = rows.map((r) => r.score);
    const solved = g.type === 'guesses' ? vals.filter((v) => v <= g.max).length : null;
    return {
      game: g, played: rows.length,
      avg: vals.reduce((a, b) => a + b, 0) / vals.length,
      best: g.higherBetter ? Math.max(...vals) : Math.min(...vals),
      solved, recent: vals.slice(-30), last7: vals.slice(-7),
      ...streaks(rows.map((r) => r.play_date), today),
    };
  }).sort((a, b) => b.played - a.played);

  // Head-to-head on days you both played the same game.
  let h2h = null;
  if (viewer && !self) {
    const mine = await q('select game_id, play_date, score from scores where user_id = $1', [viewer.id]);
    const theirs = new Map(scores.map((s) => [s.game_id + '|' + s.play_date, s.score]));
    const rows = {};
    for (const m of mine) {
      const t = theirs.get(m.game_id + '|' + m.play_date);
      const g = games[m.game_id];
      if (t === undefined || !g) continue;
      const r = (rows[g.id] ??= { game: g, won: 0, lost: 0, tied: 0 });
      if (m.score === t) r.tied++;
      else if (g.higherBetter ? m.score > t : m.score < t) r.won++;
      else r.lost++;
    }
    h2h = Object.values(rows);
  }

  const history = scores.slice(-30).reverse();

  // Weeks won in each league this player is in.
  const leagueIds = await q('select league_id from league_members where user_id = $1', [person.id]);
  const weekWins = [];
  const myLeagues = [];
  for (const { league_id } of leagueIds) {
    const l = await loadLeague(league_id, today, { quiet: true });   // no vote or practice-player updates from a profile
    if (!l) continue;
    myLeagues.push(l);
    const won = weeklyWinners(l.scores, l.games, l.members, weekStart(today), l.opts.win).filter((w) => w.winners.some((u) => u.id === person.id)).length;
    // A private league's name is only shown to people in it.
    const shown = l.league.is_public || l.league.is_open || (viewer && l.members.some((m) => m.id === viewer.id));
    const name = shown ? l.league.name : 'private leagues';
    const same = weekWins.find((w) => w.name === name && !shown);
    if (won && same) same.won += won; else if (won) weekWins.push({ name, won });
  }
  const totalWeekWins = weekWins.reduce((a, w) => a + w.won, 0);
  const laughs = await q1(
    `select coalesce(max(n), 0)::int as n from (select count(*) as n from record_events e join record_laughs l on l.event_id = e.id
     where e.user_id = $1 and e.kind = 'worst' group by e.id) x`, [person.id]);
  // Earned first, then the ones closest to done.
  const near = (b) => (b.progress ? b.progress[0] / b.progress[1] : 0);
  const badges = earnedBadges(person.id, scores, myLeagues, totalWeekWins, { today, maxLaughs: laughs.n }).sort((x, y) => y.earned - x.earned || near(y) - near(x));
  const got = badges.filter((b) => b.earned);

  return (
    <>
      {head(all.current)}
      <div className="stats">
        <div><b>{scores.length}</b><small>results posted</small></div>
        <div><b>{new Set(scores.map((s) => s.play_date)).size}</b><small>days played</small></div>
        <div><b>{all.longest}</b><small>longest streak</small></div>
        <div><b>🏆 {totalWeekWins}</b><small>weeks won</small></div>
      </div>

      {weekWins.length > 0 && (
        <p className="muted small">Weeks won: {weekWins.map((w) => `${w.name} ${w.won}`).join(' · ')}</p>
      )}
      <h2>Badges <small className="muted">{got.length} of {badges.length}</small></h2>
      <div className="badges">
        {badges.map((b) => (
          <span key={b.id} className={'badge-chip' + (b.earned ? '' : ' locked')} title={b.desc}>
            <span aria-hidden="true">{b.earned ? b.emoji : '🔒'}</span> {b.name}{b.progress && <b className="badge-progress"> {Math.min(b.progress[0], b.progress[1] - 1)}/{b.progress[1]}</b>}<span className="sr-only">{b.earned ? ' (earned)' : ' (locked)'}</span>
            <small>{b.desc}</small>
          </span>
        ))}
      </div>
      <div className="cols">
      <div>
      {h2h && (
        <>
          <h2>You vs {person.display_name}</h2>
          {h2h.length === 0 && <p className="muted">No days yet where you both played the same game.</p>}
          <div className="list">
            {h2h.map((r) => (
              <div className="card list-row" key={r.game.id}>
                <span className="emoji">{r.game.emoji}</span>
                <span className="grow"><b>{r.game.name}</b><small className="muted">{r.won + r.lost + r.tied} shared day{r.won + r.lost + r.tied === 1 ? "" : "s"}</small></span>
                <span className="h2h"><b>{r.won}</b> W · {r.tied} T · <b>{r.lost}</b> L</span>
              </div>
            ))}
          </div>
        </>
      )}

      <h2>By game</h2>
      {perGame.length === 0 && <p className="muted">{self ? 'Post your first score to start building stats.' : 'No results yet.'}</p>}
      <div className="grid">
        {perGame.map((s) => (
          <div className="card" key={s.game.id}>
            <div className="game-head">
              <span className="emoji">{s.game.emoji}</span><b>{s.game.name}</b>
              <span className="muted small">{s.game.mixed ? 'a new event each day' : s.game.higherBetter ? 'higher is better' : 'lower is better'}</span>
            </div>
            <div className="stats tight">
              {!s.game.mixed && <div><b>{formatAvg(s.game, s.avg)}</b><small>average</small></div>}
              {!s.game.mixed && <div><b>{s.game.type === 'guesses' || s.game.type === 'time' ? formatScore(s.game, s.best) : formatAvg(s.game, s.best)}</b><small>best</small></div>}
              <div><b>{s.played}</b><small>played</small></div>
              {!s.game.mixed && <div><b>{formatAvg(s.game, s.last7.reduce((a, b) => a + b, 0) / s.last7.length)}</b><small>last 7 avg</small></div>}
              <div><b>{s.current}</b><small>streak</small></div>
              <div><b>{s.longest}</b><small>best streak</small></div>
              {s.solved !== null && <div><b>{Math.round((s.solved / s.played) * 100)}%</b><small>solved</small></div>}
            </div>
            {!s.game.mixed && <Spark values={s.recent} higherBetter={s.game.higherBetter} />}
          </div>
        ))}
      </div>

      </div>
      <div>
      {history.length > 0 && (
        <>
          <h2>Recent results</h2>
          <div className="card table-wrap">
            <table>
              <thead><tr><th className="left">Date</th><th className="left">Game</th><th>Score</th></tr></thead>
              <tbody>
                {history.map((s, i) => (
                  <tr key={i} className={history[i - 1]?.play_date === s.play_date ? 'same-day' : ''}>
                    <td className="left muted">{history[i - 1]?.play_date === s.play_date ? '' : prettyDate(s.play_date)}</td>
                    <td className="left">{games[s.game_id]?.emoji} {games[s.game_id]?.name}</td>
                    <td>{formatScore(games[s.game_id], s.score)}{s.manual ? <span title="Entered by hand or edited, not verified"> <span aria-hidden="true">✍️</span><span className="sr-only">not verified</span></span> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      </div>
      </div>
      {self && (
        <details className="card privacy-fold"><summary>Who can see this page</summary><form action={setVisibility} className="row privacy">
          <label className="grow">Who can see your stats page
            <select name="visibility" defaultValue={person.stats_visibility}>
              <option value="public">Anyone with the link</option>
              <option value="mates">Friends and league-mates</option>
              <option value="friends">Friends only</option>
              <option value="private">Only me</option>
            </select>
          </label>
          <Submit className="btn">Save</Submit>
          <small className="muted full">Scores you post still appear in the leagues you&apos;ve joined, whatever you choose here.</small>
        </form></details>
      )}
    </>
  );
}
