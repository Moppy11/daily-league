import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q, q1 } from '@/lib/db';
import { requireUser, userToday, gamesByIds } from '@/lib/auth';
import { GAMES, formatScore, formatAvg, gridOf } from '@/lib/games';
import { REACTIONS } from '@/lib/reactions';
import { addDays, isDate, weekStart, weekLabel, prettyDate } from '@/lib/dates';
import { strengthFor, STRENGTH, STRENGTH_FROM, BASELINE_DAYS, BASELINE_FROM } from '@/lib/handicap';
import { weeklyWinners, weeklyWinCounts, leagueRecords, weekRecap, bestWorstLabels } from '@/lib/records';
import WeeklyRecap from '@/app/WeeklyRecap';
import { recentRecords } from '@/lib/moments';
import { openBallotWeek } from '@/lib/votes';
import { loadLeague, ensureRecap } from '@/lib/league';
import { standings, withPositions, rankDay, POINTS, OPEN_POINTS } from '@/lib/points';
import { react, inviteFriend, leaveLeague, setLeagueGames, nudge, manageMember, queryScore, keepScore, removeScore, lastScore, restoreScore, laughRecord } from '../../actions';
import { Medal, Avatar, avatarColours } from '../../ui';
import Flash from '../../Flash';
import CopyLink from '../../CopyLink';
import Submit from '../../Submit';
import ProofLink from '../../ProofLink';
import ProofUpload from '../../ProofUpload';
import OncePopup from '../../OncePopup';
import PostResult from '../../PostResult';
import ScoreForm from '../../ScoreForm';

// The tab shows the league's name, to its members only.
export async function generateMetadata({ params }) {
  const { id } = await params;
  const { getUser } = await import('@/lib/auth');
  const user = await getUser();
  const l = user && /^\d+$/.test(id) ? await q1(
    'select l.name from leagues l join league_members m on m.league_id = l.id and m.user_id = $2 where l.id = $1', [Number(id), user.id]) : null;
  return { title: l ? l.name : 'League', robots: { index: false } };
}

export default async function LeaguePage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/leagues/${id}`);
  // Members only: check before loading, so a non-member neither sees the league's name nor sets off its
  // vote and practice-player updates.
  const member = /^\d+$/.test(id) && await q1(
    'select 1 from league_members where league_id = $1 and user_id = $2', [Number(id), user.id]);
  if (!member) return <section className="card narrow"><h1>League not found</h1><p>Either it doesn&apos;t exist or you&apos;re not in it. If a friend runs it, ask them for the invite link.</p></section>;
  const data = await loadLeague(Number(id), await userToday());
  if (!data) notFound();
  const { league, members, games, liveGames, plan, scores, weights, opts, penalties, thisWeekHandicap, autoNow, formNow, hcapGames, hcapShare, hcapWeekGames, overrides } = data;
  const pts = league.is_open ? OPEN_POINTS : POINTS;   // the open league scores 125 down to 1


  const today = await userToday();
  const thisWeek = weekStart(today);
  const pct = `${Math.round(strengthFor(thisWeek) * 100)}%`;          // the handicap's strength this week
  // From 30 Nov 2026 the handicap averages points per game; before that, per day.
  // A league with no form data yet follows the date rule, so the explainer never mixes the two wordings.
  const perGame = (Object.values(formNow)[0]?.mode ?? (thisWeek >= '2026-11-30' ? 'game' : 'day')) === 'game';
  const avg = (f) => (perGame ? f.perGame : f.perDay);
  const per = perGame ? 'a game' : 'a day';
  // The bar everyone is measured against: the lowest average among regulars (5+ days) from 30 Nov, as the
  // handicap itself works it out; before that, the lowest of everyone.
  const barOf = (ids) => {
    if (!ids.length) return null;
    const regs = thisWeek >= BASELINE_FROM ? ids.filter((i) => formNow[i].days >= BASELINE_DAYS) : ids;
    return Math.min(...(regs.length ? regs : ids).map((i) => avg(formNow[i])));
  };
  const sum = (gap) => perGame ? `${gap.toFixed(1)} more a game × ${hcapGames.toFixed(1)} games a day × 7 days × ${pct}` : `${gap.toFixed(1)} more a day × 7 days × ${pct}`;
  await ensureRecap(data, thisWeek);
  const view = sp.view === 'all' ? 'all' : sp.view === 'month' ? 'month' : sp.view === 'handicap' && data.league.handicap_on ? 'handicap' : 'week';
  const date = isDate(sp.date) && sp.date <= today ? sp.date : today;
  const gameList = Object.values(liveGames).sort((a, b) => a.name.localeCompare(b.name));
  // Changes the admin made today that take effect tomorrow.
  const tomorrow = addDays(today, 1);
  const startsTomorrow = Object.entries(plan).filter(([, p]) => p.added_on === tomorrow).map(([g]) => g);
  const stopsTonight = Object.entries(plan).filter(([, p]) => p.removed_on === tomorrow).map(([g]) => g);
  const planned = (gid) => plan[gid] && (!plan[gid].removed_on || plan[gid].removed_on > tomorrow);
  const byId = Object.fromEntries(members.map((m) => [m.id, m]));
  const colours = avatarColours(members);
  const base = `/leagues/${league.id}`;
  const invite = `Join ${league.name} on Daily League: post your 🦐 Krillion and daily game scores, winner every Sunday 🏆`;
  const href = (over) => {
    const p = { view, date, ...over };
    const qs = new URLSearchParams();
    if (p.view !== 'week') qs.set('view', p.view);
    if (p.date !== today) qs.set('date', p.date);
    const s = qs.toString();
    return s ? `${base}?${s}` : base;
  };

  // ---- The league table ----
  const monthStart = today.slice(0, 8) + '01';
  const inView = view === 'all' ? scores : view === 'month' ? scores.filter((s) => s.play_date >= monthStart) : scores.filter((s) => s.play_date >= thisWeek);
  const rule = view === 'all' || view === 'month' ? opts.all : view === 'handicap' ? opts.hcapNow : opts.week;
  const decides = (league.handicap_on && league.winner_table === 'handicap') ? 'handicap' : 'week';
  const table = withPositions(standings(inView, games, members, rule));
  // Where everyone stood before today's results, for the up and down arrows.
  // Before the first results of the period everyone is level on 0, so no arrows (otherwise all but one show ▼).
  const startedBefore = inView.some((s) => s.play_date < today);
  const before = Object.fromEntries(withPositions(standings(inView.filter((s) => s.play_date < today), games, members, rule)).map((r) => [r.user.id, r.pos]));
  const anyToday = inView.some((s) => s.play_date === today);
  const todayRows = standings(scores.filter((s) => s.play_date === today), games, members, opts.all);
  const todayPts = Object.fromEntries(todayRows.map((r) => [r.user.id, r.played ? r.total : null]));
  const todayPlayed = Object.fromEntries(todayRows.map((r) => [r.user.id, r.played]));   // games posted today
  const champions = weeklyWinners(scores, games, members, thisWeek, opts.win);
  const weekWins = weeklyWinCounts(champions);
  const records = leagueRecords(scores, games, members, thisWeek, opts);
  // Last week's recap: open at the top until this player closes it, then folded away under the table.
  const lastWeek = addDays(thisWeek, -7);
  const recap = weekRecap(scores, games, members, lastWeek, opts);
  const recapOpen = recap && (members.find((m) => m.id === user.id)?.joined_on ?? today) <= addDays(lastWeek, 6)
    && !(await q1('select 1 from recap_seen where user_id = $1 and league_id = $2 and week = $3', [user.id, league.id, lastWeek]));
  const broken = await recentRecords(league.id, user.id);
  // From Monday 23 Nov (when the handicaps start), the first visit to each league tells the player their handicap,
  // once they've seen the announcement.
  const HANDICAP_POPUP_FROM = process.env.HANDICAP_POPUP_FROM || '2026-11-23';
  // Only once there's someone to be handicapped against and handicaps have been worked out (not in a new league).
  const hcapPopup = league.handicap_on && today >= HANDICAP_POPUP_FROM && members.length >= 2 && Object.keys(formNow).length > 0
    && !!(await q1(`select 1 from user_flags where user_id = $1 and key = 'news:handicap'`, [user.id]))
    && !(await q1('select 1 from user_flags where user_id = $1 and key = $2', [user.id, `league-hcap:${league.id}`]));
  const names = (r) => (r.users.length > 3 ? `${r.users.length} players` : r.users.map((u) => u.display_name).join(' & '));

  // ---- Results for the chosen day, game by game ----
  const dayScores = scores.filter((s) => s.play_date === date);
  const ids = dayScores.map((s) => s.id);
  const [pasteRows, flagRows, proofRows, reactRows] = ids.length
    ? await Promise.all([
        q('select id, raw from scores where id = any($1) and raw is not null', [ids]),
        q(`select score_id, count(*) as n, bool_or(user_id = $3) as mine from score_flags where league_id = $2 and score_id = any($1) group by score_id`, [ids, league.id, user.id]),
        q('select score_id from proofs where score_id = any($1)', [ids]),
        q(`select score_id, emoji, count(*)::int as n, bool_or(user_id = $2) as mine, string_agg(u.display_name, ', ' order by r.user_id) as who
           from reactions r join users u on u.id = r.user_id where score_id = any($1) group by score_id, emoji`, [ids, user.id]),
      ])
    : [[], [], [], []];
  const reacts = {};
  for (const r of reactRows) (reacts[r.score_id] ??= {})[r.emoji] = r;
  const pastes = Object.fromEntries(pasteRows.map((r) => [r.id, r.raw]));
  const flags = Object.fromEntries(flagRows.map((f) => [f.score_id, f]));
  const proofs = new Set(proofRows.map((r) => r.score_id));
  // Results the admin removed from the league that day: they stay on the board, at the bottom in red, for no points.
  // (The player can't post that game again that day: a result is locked once posted.)
  const removedRows = await q(
    `select s.id, s.user_id, s.game_id, s.score, s.play_date::text as play_date,
       (select p.reason from league_penalties p where p.league_id = $1 and p.score_id = s.id and p.kind <> 'last' order by p.id desc limit 1) as reason
     from league_exclusions e join scores s on s.id = e.score_id
     join league_members m on m.league_id = $1 and m.user_id = s.user_id
     where e.league_id = $1 and s.play_date in ($2::date, $3::date)`, [league.id, date, today]);
  const removedDay = removedRows.filter((r) => r.play_date === date);
  const mineToday = new Set([...scores, ...removedRows].filter((s) => s.play_date === today && s.user_id === user.id).map((s) => s.game_id));

  // ---- Chat badge, friends to invite, admin settings ----
  const isOwner = league.owner_id === user.id;
  const admin = byId[league.owner_id];
  const [unseenRow, friends] = await Promise.all([
    q(`select count(*) as n from league_messages m join league_members lm on lm.league_id = m.league_id and lm.user_id = $2
       where m.league_id = $1 and m.id > lm.chat_seen_id and m.user_id <> $2 and m.kind not in ('result', 'badge')`, [league.id, user.id]),
    q(`select u.id, u.display_name from friendships f
       join users u on u.id = case when f.user_id = $1 then f.friend_id else f.user_id end
       where (f.user_id = $1 or f.friend_id = $1) and f.status = 'accepted'
         and u.id not in (select user_id from league_members where league_id = $2)
         and u.id not in (select user_id from league_invites where league_id = $2)
       order by u.display_name`, [user.id, league.id]),
  ]);
  const unseen = unseenRow[0].n;
  let gameOptions = [];
  if (isOwner) {
    const mineIds = (await q('select game_id from user_games where user_id = $1', [user.id])).map((r) => r.game_id);
    const customs = Object.values(await gamesByIds([...mineIds, ...Object.keys(games)])).filter((g) => g.custom);
    gameOptions = [...GAMES, ...customs];
  }
  const rules = [
    Object.entries(weights).some(([, w]) => w > 1) && `Weighted: ${gameList.filter((g) => weights[g.id] > 1).map((g) => `${g.name} ×${weights[g.id]}`).join(', ')}.`,
    league.daily_cap && `Only your best ${league.daily_cap} result${league.daily_cap === 1 ? '' : 's'} each day score.`,
    league.drop_worst && view === 'week' && 'Play all seven days and your lowest day is dropped.',
  ].filter(Boolean);

  return (
    <>
      <div className="headline">
        <div>
          <h1>{league.name}</h1>
          <p className="muted">{members.length} player{members.length === 1 ? '' : 's'} · admin {admin?.display_name}</p>
        </div>
        <CopyLink path={`/join/${league.code}`} text={invite} label="Invite friends" />
      </div>
      {!league.is_open && members.length === 1 && (
        <div className="card invite-card">
          <h2>Your league is ready. Now invite your friends</h2>
          <p className="muted">Send them the link. They sign up in 20 seconds and their results count from the day they join, so they can still catch you this week.</p>
          <CopyLink path={`/join/${league.code}`} text={invite} label="Send the invite link" className="btn primary" />
        </div>
      )}

      {league.is_open && (
        <div className="card open-note">
          <p><b>🌍 The open league:</b> up to 100 players from across Daily League, so you&apos;re ranked against other players from your first result. No chat, no reminders.
            While it fills up it also has a few practice players, who make way as real players join.</p>
          <p className="muted small">It&apos;s better with people you know: a friends&apos; league has its own chat, weekly winner and bragging rights.</p>
          <Link className="btn primary small" href="/leagues#create">Start a league with friends →</Link>
        </div>
      )}
      {!league.is_open && <nav className="pills" aria-label="League sections">
        <Link href={base} className="on" aria-current="page"><span aria-hidden="true">🏆 </span>Table</Link>
        <Link href={`${base}/chat`} prefetch={false}><span aria-hidden="true">💬 </span>Chat{unseen > 0 ? ` · ${unseen} new` : ''}</Link>
        <Link href={`${base}/vote`} prefetch={false}><span aria-hidden="true">🗳️ </span>Games vote{openBallotWeek(today) ? ' · open' : ''}</Link>
      </nav>}

      <nav className="card play-strip" aria-label="Play today's games">
        <b>Play today</b>
        <div className="play-chips">
          {gameList.map((g) => (
            mineToday.has(g.id)
              ? <span key={g.id} className="play-chip done" title="You've posted today">{g.emoji} {g.name} ✓</span>
              : g.url
                ? <a key={g.id} className="play-chip" href={g.url} target="_blank" rel="noreferrer">{g.emoji} {g.name} ↗</a>
                : <span key={g.id} className="play-chip">{g.emoji} {g.name}</span>
          ))}
        </div>
        <Link href="/share" className="btn small primary">Post a result</Link>
      </nav>
      <Flash sp={sp} />
      {(startsTomorrow.length > 0 || stopsTonight.length > 0) && (
        <p className="card notice small">
          {startsTomorrow.length > 0 && <span>🆕 From tomorrow, <b>{startsTomorrow.map((g) => games[g]?.name ?? g).join(', ')}</b> count{startsTomorrow.length === 1 ? 's' : ''}. </span>}
          {stopsTonight.length > 0 && <span>👋 <b>{stopsTonight.map((g) => games[g]?.name ?? g).join(', ')}</b> stop{stopsTonight.length === 1 ? 's' : ''} counting after today. </span>}
        </p>
      )}
      {penalties.filter((p) => p.kind === 'ban' && p.on_date === today).map((p) => (
        <p className="card notice small" key={p.id}>
          🚫 {p.user_id === user.id ? <><b>You&apos;re</b> banned</> : <><b>{p.display_name}</b> is banned</>} from <b>{games[p.game_id]?.name ?? p.game_id}</b> in this league today
          {p.user_id === user.id ? ': a result you post still counts in your other leagues.' : '.'}{p.reason ? ` Reason: ${p.reason}` : ''}
        </p>
      ))}
      {hcapPopup && (() => {
        const myStart = thisWeekHandicap[user.id] ?? 0, mine = formNow[user.id], ids = Object.keys(formNow);
        const low = barOf(ids);
        const set = overrides.some((o) => o.user_id === user.id);
        return (
          <OncePopup layer={65} flag={`league-hcap:${league.id}`} title={`⚖️ Your handicap in ${league.name}`} tone={myStart < 0 ? 'bad' : 'good'}
            link={{ href: `${base}?view=handicap`, label: 'See the Handicap table' }}>
            <p className="handicap-big">You start this week on <b>{myStart < 0 ? `−${-myStart}` : '0'}</b></p>
            {set ? <p>The admin set your start for this league.</p>
              : mine && low !== null ? (myStart < 0
                ? <p>You average <b>{avg(mine).toFixed(1)}</b> points {per} here and the lowest regular&apos;s average is <b>{low.toFixed(1)}</b>, so you start {sum(avg(mine) - low)} behind.</p>
                : thisWeek >= BASELINE_FROM && mine.days < BASELINE_DAYS
                  ? <p>You&apos;ve only played {mine.days} day{mine.days === 1 ? '' : 's'} here in the last 3 weeks, so you start on 0 ({BASELINE_DAYS}+ days and you count as a regular).</p>
                  : <p>You have the lowest average here ({avg(mine).toFixed(1)} {per}), so everyone else starts behind you. Go get them!</p>)
              : <p>You don&apos;t have 2 days of results here yet, so you start on 0. Your handicap is worked out from next Monday.</p>}
            <p className="muted small">{decides === 'handicap' ? '🏆 The Handicap table decides who wins the week here.' : '🏆 The real table still decides who wins the week here; the Handicap table is for bragging rights.'}</p>
          </OncePopup>
        );
      })()}
      {!league.is_open && members.length >= 2 && openBallotWeek(today) && (
        <Link href={`${base}/vote`} className="card notice">
          <span>🗳️ <b>Vote on next week&apos;s games.</b> Open until Sunday 11:59pm your time. Two &quot;no&quot; votes and a game is out.</span>
          <span>→</span>
        </Link>
      )}
      {recapOpen && <WeeklyRecap recap={recap} league={league} me={user.id} dismiss />}

      {table.length >= 2 && table[0].total > 0 && (() => {
        // The top three of whichever table is showing, on a podium.
        const [p1, p2, p3] = table;
        const daysLeft = 6 - Math.round((new Date(today) - new Date(thisWeek)) / 864e5);
        const spot = (r, cls, size) => r && (
          <Link href={`/u/${r.user.username}`} className={cls}>
            {cls === 'p1' && <span className="crown" aria-hidden="true">👑</span>}
            <Avatar name={r.user.display_name} colour={colours[r.user.id]} size={size} ring={cls === 'p1'} />
            <b>{r.user.display_name}</b><small>{r.total < 0 ? `−${-r.total}` : r.total} pts</small>
            <span className="step">{r.pos}</span>
          </Link>
        );
        return (
          <section className="podium-card" aria-label="Top three">
            <span className="podium-note">{view === 'all' ? '🏛️ All-time top three' : view === 'month' ? `📅 ${new Date(monthStart + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })} so far` : daysLeft > 0 ? `⏳ ${daysLeft} day${daysLeft === 1 ? '' : 's'} left · winner crowned Sunday night` : '⏳ Last day · winner crowned tonight'}</span>
            <div className="podium">
              {spot(p2, 'p2', 58) || <span />}{spot(p1, 'p1', 80)}{spot(p3, 'p3', 52) || <span />}
            </div>
          </section>
        );
      })()}

      <div className="cols">
        <div>
          <div className="table-head">
            <h2>League table</h2>
            <nav className="seg" aria-label="Period">
              <Link href={href({ view: 'week' })} className={view === 'week' ? 'on' : ''} aria-current={view === 'week' ? 'page' : undefined}>This week</Link>
              {league.handicap_on && <Link href={href({ view: 'handicap' })} className={view === 'handicap' ? 'on' : ''} aria-current={view === 'handicap' ? 'page' : undefined}>Handicap</Link>}
              <Link href={href({ view: 'month' })} className={view === 'month' ? 'on' : ''} aria-current={view === 'month' ? 'page' : undefined}>This month</Link>
              <Link href={href({ view: 'all' })} className={view === 'all' ? 'on' : ''} aria-current={view === 'all' ? 'page' : undefined}>All time</Link>
            </nav>
          </div>
          <div className="card table-wrap league-table">
            <table>
              <thead>
                <tr>
                  <th title="Position in the league"><span className="wide-only">Position</span><span className="narrow-only">Rank</span></th>
                  <th className="left">Player</th>
                  <th title="Results posted">Played</th>
                  {view !== 'handicap' && <th title="Games won (best result of the day)">Wins</th>}
                  {view === 'all' ? <th title="Weeks finished top">Weeks won</th> : view === 'week' ? <th title="Points earned so far today, and how many of today's games each player has posted">Today</th> : null}
                  {view === 'handicap' && <th title={`Where this player started the week: ${pct} of how many more points a week they usually score than whoever scores least`}>Start</th>}
                  <th title="Total points">Points</th>
                </tr>
              </thead>
              <tbody>
                {table.map((r) => (
                  <tr key={r.user.id} className={r.user.id === user.id ? 'me' : ''}>
                    <td className="pos-cell">
                      {r.pos}
                      {anyToday && (startedBefore || view === 'handicap') && before[r.user.id] !== undefined && before[r.user.id] !== r.pos && (
                        before[r.user.id] > r.pos
                          ? <span className="move up" title={`Up ${before[r.user.id] - r.pos} today`}><span aria-hidden="true">▲</span><span className="sr-only">up {before[r.user.id] - r.pos} today</span></span>
                          : <span className="move down" title={`Down ${r.pos - before[r.user.id]} today`}><span aria-hidden="true">▼</span><span className="sr-only">down {r.pos - before[r.user.id]} today</span></span>
                      )}
                    </td>
                    <td className="left name"><span className="name-cell"><Avatar name={r.user.display_name} colour={colours[r.user.id]} size={30} /><Link href={`/u/${r.user.username}`}>{r.user.display_name}</Link>{view !== 'all' && weekWins[r.user.id] > 0 && <span className="trophies" title={`Won ${weekWins[r.user.id]} week${weekWins[r.user.id] === 1 ? '' : 's'}`}><span aria-hidden="true">👑{weekWins[r.user.id] > 1 ? `×${weekWins[r.user.id]}` : ''}</span><span className="sr-only">, {weekWins[r.user.id]} week{weekWins[r.user.id] === 1 ? '' : 's'} won</span></span>}</span></td>
                    <td>{r.played}</td>
                    {view !== 'handicap' && <td>{r.wins}</td>}
                    {view === 'all'
                      ? <td>{weekWins[r.user.id] ?? <span className="muted">–</span>}</td>
                      : view === 'week' ? (
                        <td className={todayPts[r.user.id] ? 'plus-cell' : 'muted'} title={`${todayPlayed[r.user.id] ?? 0} of ${gameList.length} games played today`}>
                          {todayPts[r.user.id] ? `+${todayPts[r.user.id]}` : '–'}
                          <small className="muted form-line">{todayPlayed[r.user.id] ?? 0}/{gameList.length} played</small>
                        </td>
                      ) : null}
                    {view === 'handicap' && (
                      <td className={r.bonus ? 'minus-cell' : 'muted'} title={formNow[r.user.id] ? `Averages ${avg(formNow[r.user.id]).toFixed(1)} points ${per} (${formNow[r.user.id].days} days played in the ${perGame ? '3' : '4'} weeks before Monday)` : 'Not enough days played yet'}>
                        {r.bonus ? `−${-r.bonus}` : '0'}
                        {formNow[r.user.id] && <small className="muted form-line">{avg(formNow[r.user.id]).toFixed(1)} {per} · {formNow[r.user.id].days}d</small>}
                      </td>
                    )}
                    <td className="pts-cell">{r.total < 0 ? `−${-r.total}` : r.total}{r.penalty > 0 && <small className="penalty" title={`${r.penalty} points taken off by the admin`}> −{r.penalty}</small>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view === 'handicap' && (() => {
            // "How it works", with this player's own numbers.
            const ids = Object.keys(formNow);
            const base = barOf(ids);
            const mine = formNow[user.id], myOverride = overrides.find((o) => o.user_id === user.id);
            const myStart = thisWeekHandicap[user.id] ?? 0, shown = myStart < 0 ? `−${-myStart}` : '0';
            return (
              <details className="card handicap-help" open>
                <summary>⚖️ How the handicap works</summary>
                <p>So every week is winnable, not just for the best player. The better you usually score, the further behind you start.</p>
                <ol>
                  <li>Every Monday, each player&apos;s <b>average points {perGame ? 'per game' : 'per day'}</b> is worked out from the {perGame ? '3' : '4'} weeks before, so it follows recent form (2 days played is enough).{perGame ? ' Per game, so skipping a game or two never lowers it.' : thisWeek < '2026-11-30' ? <> <b>From Mon 30 Nov it&apos;s per game, over the last 3 weeks</b>, so skipping a game or two won&apos;t lower it.</> : null}</li>
                  <li>{perGame ? <>Of the regulars (<b>5+ days played</b> in those 3 weeks), whoever</> : 'Whoever'} averages the fewest points starts the week on <b>0</b>.{thisWeek >= '2026-11-30' ? ' Anyone who has barely played starts on 0 too, without setting the bar for everyone else.' : ''}</li>
                  <li>Everyone else starts <b>behind</b>: {pct} of the extra points they&apos;d usually score in a week compared with them{perGame ? (hcapShare != null
                      ? <> (the gap {per} × {hcapGames.toFixed(1)} games a day × 7: players here usually post {Math.round(hcapShare * 100)}% of the games, and {Number(hcapWeekGames.toFixed(1))} count this week)</>
                      : <> (the gap {per} × the {hcapGames.toFixed(1)} games a day this league&apos;s players usually post × 7)</>) : null}.
                    {thisWeek < STRENGTH_FROM
                      ? <> <b>From {prettyDate(STRENGTH_FROM)} this goes up to {Math.round(STRENGTH * 100)}%.</b></>
                      : thisWeek < addDays(STRENGTH_FROM, 28) && <> <b>Now {Math.round(STRENGTH * 100)}%</b> (it was 75% before {prettyDate(STRENGTH_FROM)}).</>}
                  </li>
                  <li>Then the week plays out as normal: points add on top of your start. The <b>Start</b> column shows where each player began.</li>
                </ol>
                <p className="handicap-me">
                  {myOverride ? <>The admin set your start this week to <b>{shown}</b>.</>
                    : mine && base !== null ? (myStart < 0
                      ? <>You average <b>{avg(mine).toFixed(1)}</b> points {per} and the lowest regular&apos;s average is <b>{base.toFixed(1)}</b>, so you started on <b>{shown}</b> ({sum(avg(mine) - base)}).</>
                      : thisWeek >= BASELINE_FROM && mine.days < BASELINE_DAYS
                        ? <>You&apos;ve only played {mine.days} day{mine.days === 1 ? '' : 's'} here in the last 3 weeks, so you started on <b>0</b> ({BASELINE_DAYS}+ days and you count as a regular).</>
                        : <>You have the lowest average ({avg(mine).toFixed(1)} {per}), so you started on <b>0</b>. Everyone else is chasing you!</>)
                    : <>You don&apos;t have 2 days of results from before this week yet, so you started on <b>0</b>.</>}
                </p>
                <p className="muted small">
                  {decides === 'handicap' ? '🏆 This table decides who wins the week.' : '🏆 The real table (This week) decides who wins the week; this one is for bragging rights.'}
                  {' '}The admin can set anyone&apos;s start by hand in League settings.
                </p>
              </details>
            );
          })()}
          <p className="muted small">
            {view === 'month' ? 'Every result this month, added up. Just for bragging: the weekly table still decides who wins each week. ' : ''}
            {view !== 'all' && view !== 'month' ? `Week of ${weekLabel(thisWeek)}. Resets every Monday; top on Sunday night wins the week (level on points? most wins takes it). ` : ''}
            {view === 'handicap' && <>⚖️ Starts are set every Monday (see How the handicap works). </>}
            {league.handicap_on && view !== 'all' && <>🏆 The <b>{decides === 'handicap' ? 'Handicap' : 'This week'}</b> table decides the weekly winner. </>}
            Each game, each day: 1st {pts[0]} pts, then {league.is_open ? `${pts.slice(1, 5).join(', ')}, then one less per place down to ${pts.at(-1)} for ${pts.length}th` : `${pts.slice(1).join(', ')}, and 1 for playing`}. Today&apos;s games reset at midnight.
            {' '}Results count from the day you joined. {rules.join(' ')}
          </p>
          {recap && !recapOpen && (
            <details className="recap-fold">
              <summary>📰 Last week&apos;s recap</summary>
              <WeeklyRecap recap={recap} league={league} me={user.id} />
            </details>
          )}
        </div>

        <div>
          <div className="daynav">
            <Link href={href({ date: addDays(date, -1) })} aria-label="Previous day">←</Link>
            <h2>{date === today ? "Today's results" : prettyDate(date)}</h2>
            {date < today ? <Link href={href({ date: addDays(date, 1) })} aria-label="Next day">→</Link> : <span />}
          </div>
          {gameList.map((g) => {
            const entries = dayScores.filter((s) => s.game_id === g.id);
            const ranked = rankDay(entries, g.higherBetter, weights[g.id] ?? 1, pts);
            entries.sort((a, b) => ranked.get(a.user_id).rank - ranked.get(b.user_id).rank);
            const gone = removedDay.filter((r) => r.game_id === g.id);
            const waiting = date === today && !league.is_open ? members.filter((m) => !entries.some((e) => e.user_id === m.id) && !gone.some((r) => r.user_id === m.id)) : [];
            return (
              <section className="card game-board" key={g.id}>
                <div className="game-board-head">
                  <h3>{g.emoji} {g.name}{weights[g.id] > 1 && <small className="muted"> ×{weights[g.id]}</small>}</h3>
                  {date === today && !mineToday.has(g.id) && (
                    <PostResult url={g.url} name={g.name}><ScoreForm g={g} back={base} /></PostResult>
                  )}
                  {/* Posted today without a screenshot: add one here, as on the Today page. */}
                  {(() => {
                    const mine = date === today && entries.find((e) => e.user_id === user.id);
                    return mine && !proofs.has(mine.id) ? <ProofUpload scoreId={mine.id} /> : null;
                  })()}
                </div>
                {entries.length === 0 && gone.length === 0 && <p className="muted small">No results{date === today ? ' yet' : ''}.</p>}
                <ol className="board">
                  {entries.map((s) => {
                    const f = flags[s.id];
                    return (
                      <li key={s.id}>
                        <span className="board-row">
                          <Medal pos={ranked.get(s.user_id).rank} />
                          <Avatar name={byId[s.user_id].display_name} colour={colours[s.user_id]} size={26} />
                          <Link className="player grow" href={`/u/${byId[s.user_id].username}`}>{byId[s.user_id].display_name}</Link>
                          {s.manual && <span className="mark" title={s.pasted ? 'Not verified: changed after pasting, or too short to check' : 'Typed by hand, not verified'}><span aria-hidden="true">✍️</span><span className="sr-only">{s.pasted ? 'not verified' : 'typed by hand, not verified'}</span></span>}
                          {s.flagged && <span className="mark" title="Puzzle number doesn't match today's"><span aria-hidden="true">⚠️</span><span className="sr-only">puzzle number doesn&apos;t match today&apos;s</span></span>}
                          {s.last && <span className="mark" title="Ranked last for this day by the admin">⬇️</span>}
                          <b className="board-score">{formatScore(g, s.score)}</b>
                          <details className="flag">
                            <summary className={f ? 'raised' : 'info'} title={f ? 'Queried: see the details' : 'More details'} aria-label={`More details on ${byId[s.user_id].display_name}'s result`}>{f ? <>⚑<small>{f.n}</small></> : '🔍'}</summary>
                            <div className="flag-panel">
                              {s.last && <p className="small">⬇️ Ranked last for this day by the admin: it still gets last place&apos;s points.</p>}
                              {s.manual && <p className="small">{s.pasted ? '✍️ Not verified: it was changed after pasting, or the share is too short to check.' : '✍️ Typed by hand, so it can\'t be verified.'}</p>}
                              {f && <p className="small queried">Queried by {f.n} player{f.n === 1 ? '' : 's'}.</p>}
                              {pastes[s.id] ? <pre>{pastes[s.id]}</pre> : <p className="muted small">Nothing was pasted for this result.</p>}
                              {proofs.has(s.id) && <p className="small"><ProofLink scoreId={s.id} className="">📷 See screenshot</ProofLink></p>}
                              <form className="row">
                                <input type="hidden" name="league" value={league.id} />
                                <input type="hidden" name="score" value={s.id} />
                                <input type="hidden" name="back" value={href({})} />
                                {s.user_id !== user.id && !f?.mine && <button className="btn small" formAction={queryScore}>⚑ Query this result</button>}
                                {f?.mine && <span className="muted small">You&apos;ve queried this.</span>}
                                {isOwner && f && <button className="btn small" formAction={keepScore}>Keep it</button>}
                              </form>
                              {isOwner && (
                                <form action={removeScore} className="stack penalty-form">
                                  <input type="hidden" name="league" value={league.id} />
                                  <input type="hidden" name="score" value={s.id} />
                                  <input type="hidden" name="back" value={href({})} />
                                  <label className="small">Penalty for {byId[s.user_id].display_name}
                                    <select name="penalty" defaultValue="none">
                                      <option value="none">No extra penalty</option>
                                      <option value="ban">Banned from {g.name} tomorrow</option>
                                      <option value="points5">Minus 5 points this week</option>
                                      <option value="points10">Minus 10 points this week</option>
                                    </select>
                                  </label>
                                  {/* Pressing Enter in the reason box submits with the form's first button; a disabled one makes Enter do nothing. */}
                                  <button type="submit" disabled hidden aria-hidden="true" tabIndex={-1} />
                                  <input name="reason" maxLength={140} placeholder="Reason (optional, everyone sees it)" aria-label="Reason" />
                                  <div className="row">
                                    {!s.last && <Submit className="btn small" formAction={lastScore} confirm={`Tap again: rank ${byId[s.user_id].display_name} last`}>⬇️ Rank last</Submit>}
                                    <Submit className="btn small danger" confirm={`Tap again: remove ${byId[s.user_id].display_name}'s result`}>Remove from league</Submit>
                                  </div>
                                  <p className="muted small"><b>Rank last</b>: the result stays, but below everyone else in {g.name} that day, so {byId[s.user_id].display_name} only gets last place&apos;s points. <b>Remove</b>: it stops counting at all. Either way they and the league are told.</p>
                                </form>
                              )}
                            </div>
                          </details>
                        </span>
                        {gridOf(pastes[s.id]) && <pre className="board-grid" aria-hidden="true">{gridOf(pastes[s.id])}</pre>}
                        {!league.is_open && <form action={react} className="reacts">
                          <input type="hidden" name="score" value={s.id} />
                          <input type="hidden" name="back" value={href({})} />
                          {REACTIONS.map((e) => {
                            const r = reacts[s.id]?.[e];
                            return (
                              <button key={e} name="emoji" value={e} className={'react' + (r?.mine ? ' on' : '') + (r ? '' : ' empty')}
                                aria-pressed={!!r?.mine} title={r ? r.who : 'React'}
                                aria-label={`React ${e} to ${byId[s.user_id].display_name}'s result${r ? `, ${r.n} so far` : ''}`}>
                                <span aria-hidden="true">{e}</span>{r && <small>{r.n}</small>}
                              </button>
                            );
                          })}
                        </form>}
                      </li>
                    );
                  })}
                  {gone.map((r) => byId[r.user_id] && (
                    <li key={r.id} className="removed">
                      <span className="board-row">
                        <span className="pos" aria-hidden="true">✖</span>
                        <Link className="player grow" href={`/u/${byId[r.user_id].username}`}>{byId[r.user_id].display_name}</Link>
                        <span className="removed-tag">removed · 0 pts</span>
                        <s className="board-score">{formatScore(g, Number(r.score))}</s>
                        <details className="flag">
                          <summary className="info" title="More details" aria-label={`More details on ${byId[r.user_id].display_name}'s removed result`}>🔍</summary>
                          <div className="flag-panel">
                            <p className="small">✖ Removed by the admin: it scores no points in this league{r.reason ? `. Reason: ${r.reason}` : ''}.</p>
                            {isOwner && (
                              <form action={restoreScore} className="row">
                                <input type="hidden" name="league" value={league.id} />
                                <input type="hidden" name="score" value={r.id} />
                                <input type="hidden" name="back" value={href({})} />
                                <Submit className="btn small" confirm={`Tap again: put ${byId[r.user_id].display_name}'s result back`}>↩️ Put it back</Submit>
                                <span className="muted small grow">Undoes the removal and any penalty that came with it.</span>
                              </form>
                            )}
                          </div>
                        </details>
                      </span>
                    </li>
                  ))}
                </ol>
                {waiting.length > 0 && (
                  <form action={nudge} className="waiting row">
                    <input type="hidden" name="league" value={league.id} />
                    <input type="hidden" name="game" value={g.id} />
                    <span className="muted small grow">Still to play: {waiting.map((m) => (m.id === user.id ? 'you' : m.display_name)).join(', ')}</span>
                    {waiting.some((m) => m.id !== user.id) && <Submit className="link remind" aria-label={`Remind players to play ${g.name}`}><span aria-hidden="true">⏰ </span>Remind</Submit>}
                  </form>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {champions.length > 0 && (
        <>
          <h2>Weekly winners</h2>
          <div className="card table-wrap">
            <table>
              <tbody>
                {champions.slice(0, 8).map((c) => (
                  <tr key={c.week}>
                    <td className="left muted">{weekLabel(c.week)}</td>
                    <td className="left"><b>👑 {c.winners.map((u) => u.display_name).join(' & ')}</b></td>
                    <td className="pts-cell">{c.total} pts</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {records.perGame.length > 0 && (
        <>
          <h2>League records</h2>
          <p className="muted small">From results posted in this league only.</p>
          {broken.length > 0 && (
            <section className="card">
              <h3>📣 Records broken</h3>
              <ul className="records-broken">
                {broken.map((e) => {
                  const g = games[e.game_id];
                  return (
                    <li key={e.id}>
                      <span className="grow">
                        {e.kind === 'best' ? '🏆' : '🤡'} <b>{e.display_name}</b>{' '}
                        {e.kind === 'best' ? 'set the best ever' : 'set the worst ever'} {g?.name ?? e.game_id}: <b>{g ? formatScore(g, Number(e.score)) : e.score}</b>
                        <small className="muted"> · {prettyDate(e.play_date)}{e.prev_name ? ` · old record ${g ? formatScore(g, Number(e.prev_score)) : e.prev_score} by ${e.prev_name}` : ''}</small>
                      </span>
                      {e.kind === 'worst' && (e.user_id === user.id || e.laughed
                        ? <span className="muted small" title="Laughs">😂 {e.laughs}</span>
                        : (
                          <form action={laughRecord}>
                            <input type="hidden" name="event" value={e.id} />
                            <button className="btn small" title="Laugh at this record low">😂 {e.laughs || 'Laugh'}</button>
                          </form>
                        ))}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <div className="grid records">
            <section className="card">
              <h3>🏅 League</h3>
              <dl>
                {records.league.bestWeek && <><dt>Most points in a week</dt><dd><b>{records.league.bestWeek.value}</b> {names(records.league.bestWeek)} <small className="muted">{weekLabel(records.league.bestWeek.extra)}</small></dd></>}
                {records.league.bestDay && <><dt>Most points in a day</dt><dd><b>{records.league.bestDay.value}</b> {names(records.league.bestDay)} <small className="muted">{prettyDate(records.league.bestDay.extra)}</small></dd></>}
                {records.league.weeklyWins && <><dt>Most weeks won</dt><dd><b>{records.league.weeklyWins.value}</b> {names(records.league.weeklyWins)}</dd></>}
                {records.league.streak && <><dt>Longest posting streak</dt><dd><b>{records.league.streak.value} day{records.league.streak.value === 1 ? '' : 's'}</b> {names(records.league.streak)}</dd></>}
                {records.league.posted && <><dt>Most results posted</dt><dd><b>{records.league.posted.value}</b> {names(records.league.posted)}</dd></>}
              </dl>
            </section>
          </div>
          <details className="records-more">
            <summary>Records for each game ({records.perGame.filter((r) => planned(r.game.id)).length})</summary>
          <div className="grid records">
            {records.perGame.filter((r) => planned(r.game.id)).map((r) => (
              <section className="card" key={r.game.id}>
                <h3>{r.game.emoji} {r.game.name}</h3>
                <dl>
                  {r.best && <><dt>{bestWorstLabels(r.game)[0]}</dt><dd><b>{formatScore(r.game, r.best.value)}</b> {names(r.best)} <small className="muted">{prettyDate(r.best.extra)}</small></dd></>}
                  {r.worst && <><dt>{bestWorstLabels(r.game)[1]}</dt><dd><b>{formatScore(r.game, r.worst.value)}</b> {names(r.worst)} <small className="muted">{prettyDate(r.worst.extra)}</small></dd></>}
                  {r.average && <><dt>Best average</dt><dd><b>{formatAvg(r.game, r.average.value)}</b> {names(r.average)}</dd></>}
                  {r.wins && <><dt>Most days won</dt><dd><b>{r.wins.value}</b> {names(r.wins)}</dd></>}
                  {r.streak && <><dt>Longest streak</dt><dd><b>{r.streak.value} day{r.streak.value === 1 ? '' : 's'}</b> {names(r.streak)}</dd></>}
                </dl>
              </section>
            ))}
          </div>
          </details>
        </>
      )}

      <h2>Manage</h2>
      {friends.length > 0 && (
        <form action={inviteFriend} className="card row">
          <input type="hidden" name="league" value={league.id} />
          <select name="friend" className="grow" aria-label="Friend to invite">
            {friends.map((f) => <option key={f.id} value={f.id}>{f.display_name}</option>)}
          </select>
          <Submit>Invite friend</Submit>
        </form>
      )}
      {!isOwner && (
        <p className="card muted">
          Only the admin ({admin?.display_name}) can change which games count.{' '}
          <Link href={`${base}/chat`}>Request a game in the chat</Link>.
        </p>
      )}
      {isOwner && (
        <details className="card">
          <summary>League settings (admin only)</summary>
          <form action={setLeagueGames} className="stack">
            <input type="hidden" name="league" value={league.id} />
            <label>League name<input name="name" defaultValue={league.name} required maxLength={40} /></label>
            <fieldset>
              <legend>Games that count, and how much</legend>
              <p className="muted small">Changes start tomorrow, so anything already posted today still counts. <b>10 games max</b> per league, so it never feels like a chore.</p>
              <div className="checks weights">
                {gameOptions.map((g) => (
                  <span key={g.id} className="check">
                    <label className="check grow">
                      <input type="checkbox" name="games" value={g.id} defaultChecked={!!planned(g.id)} /> {g.emoji} {g.name}
                      {startsTomorrow.includes(g.id) && <small className="muted"> · starts tomorrow</small>}
                      {stopsTonight.includes(g.id) && <small className="muted"> · stops after today</small>}
                    </label>
                    <select name={`weight_${g.id}`} defaultValue={weights[g.id] ?? 1} aria-label={`${g.name} points weighting`}>
                      <option value="1">×1</option><option value="2">×2</option><option value="3">×3</option>
                    </select>
                  </span>
                ))}
              </div>
            </fieldset>
            <label>Results that score each day
              <select name="daily_cap" defaultValue={league.daily_cap ?? ''}>
                <option value="">All of them</option>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Each player&apos;s best {n}</option>)}
              </select>
            </label>
            <fieldset>
              <legend>⚖️ Handicap</legend>
              <label className="check"><input type="checkbox" name="handicap_on" defaultChecked={league.handicap_on} /> Show a Handicap table: the more points a game you usually score, the further behind you start the week</label>
              <label>Weekly winner from
                <select name="winner_table" defaultValue={league.winner_table}>
                  <option value="scratch">The real table (This week)</option>
                  <option value="handicap">The Handicap table</option>
                </select>
              </label>
              <p className="muted small">Starting scores are worked out every Monday from each player&apos;s average points per game over the 3 weeks before (minus {pct} of the weekly gap to whoever scores least). To set one yourself, type how many points behind they start (0–500); leave it empty for the automatic one.</p>
              <div className="handicap-grid">
                {members.map((m) => {
                  const o = overrides.find((x) => x.user_id === m.id);
                  return (
                    <label key={m.id} className="row">
                      <span className="grow">{m.display_name} <small className="muted">auto {autoNow[m.id] ? `−${-autoNow[m.id]}` : '0'}</small></span>
                      <span className="muted">−</span>
                      <input name={`hc_${m.id}`} type="number" min="0" max="500" inputMode="numeric" defaultValue={o ? o.weekly : ''} placeholder="auto" aria-label={`Points ${m.display_name} starts behind`} />
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <label className="check"><input type="checkbox" name="drop_worst" defaultChecked={league.drop_worst} /> Comeback rule: drop each player&apos;s lowest day of the week (needs all seven days played)</label>
            <label className="check"><input type="checkbox" name="is_public" defaultChecked={league.is_public} /> Public league: anyone can find and join it</label>
            <Submit>Save settings</Submit>
          </form>
        </details>
      )}
      {isOwner && members.length > 1 && (
        <details className="card">
          <summary>Members (admin only)</summary>
          <p className="muted small">Removing a player takes their results out of this league (they stay on their own profile) and everyone&apos;s handicap is worked out again without them. Handy for someone who&apos;s stopped playing.</p>
          {members.filter((m) => m.id !== user.id).map((m) => (
            <form action={manageMember} className="result" key={m.id}>
              <input type="hidden" name="league" value={league.id} />
              <input type="hidden" name="member" value={m.id} />
              <span className="grow">{m.display_name} <small className="muted">@{m.username}</small></span>
              <Submit className="btn small" name="do" value="admin" confirm={`Tap again: make ${m.display_name} admin`}>Make admin</Submit>
              <Submit className="btn small danger" name="do" value="remove" aria-label={`Remove ${m.display_name} from the league`} confirm={`Tap again: remove ${m.display_name}`}>Remove</Submit>
            </form>
          ))}
        </details>
      )}
      <details className="card">
        <summary>Leave league</summary>
        <form action={leaveLeague} className="stack">
          <input type="hidden" name="league" value={league.id} />
          <p className="muted">
            {isOwner && members.length === 1 ? 'You are the only member, so this closes the league.'
              : isOwner ? 'You are the admin, so the league passes to the next longest-standing member.' : 'You can rejoin later with the invite link; results count again from the day you rejoin.'}
          </p>
          <Submit className="btn danger">Leave {league.name}</Submit>
        </form>
      </details>
    </>
  );
}
