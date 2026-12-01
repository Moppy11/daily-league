import Link from 'next/link';
import { GAMES } from '@/lib/games';
import { POINTS } from '@/lib/points';
import TryPaste from './TryPaste';

const EXAMPLE = [
  ['Sam', 21, 9, 24, 152], ['Priya', 21, 7, 17, 139], ['Jordan', 19, 4, 10, 118], ['Alex', 14, 1, 3, 77],
];

// The example league on the front page, shown the way a real one looks on a Sunday.
const HERO = [['Sam', 152, '+24'], ['Priya', 139, '+17'], ['Jordan', 118, '+10'], ['Alex', 77, '+3']];

export default function Landing({ example, posted = 0 }) {
  const others = GAMES.length - 1;
  return (
    <div className="landing">
      <section className="hero sea">
        <div className="bubbles" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
        <div className="hero-copy">
          <h1>Rank your friends on <span className="krill">Krillion</span> 🦐</h1>
          <p className="hero-sub">…and {others} other daily games. Paste your score, get ranked against everyone, and someone wins every Sunday.</p>
          <div className="row hero-cta">
            <Link className="btn primary big" href="/signup">Start playing, it&apos;s free</Link>
          </div>
          <p className="hero-fine">free · no app to download · 20 seconds · <Link href="/login">or log in</Link></p>
          {posted >= 200 && <p className="hero-live"><span className="dot" /> {posted} results posted today</p>}
        </div>
        <div className="hero-table card" aria-label="An example league table">
          <div className="hero-table-head"><b>🏆 The Group Chat</b><span className="muted small">ends Sunday</span></div>
          <ol>
            {HERO.map(([name, pts, today], i) => (
              <li key={name} className={i === 0 ? 'lead' : ''}>
                <span className="pos">{i === 0 ? '👑' : i + 1}</span><span className="grow">{name}</span>
                <span className="plus-cell">{today}</span><b>{pts}</b>
              </li>
            ))}
          </ol>
          <p className="hero-games">🦐 Krillion · ⛳ Daily Holes · 📍 Farflung · ✈️ Plain + more</p>
        </div>
      </section>

      <section className="try-first">
        <h2>Played today? Paste it here</h2>
        <p className="muted">Tap Share in Krillion (or any game below), paste it, and see where you&apos;d rank right now.</p>
        <TryPaste example={example} />
      </section>

      <div className="cols">
        <section>
          <h2>What a league looks like</h2>
          <p className="muted">An example weekly table. It resets every Monday.</p>
          <div className="card table-wrap league-table">
            <table>
              <thead><tr><th>Position</th><th className="left">Player</th><th>Played</th><th>Wins</th><th>Today</th><th>Points</th></tr></thead>
              <tbody>
                {EXAMPLE.map(([name, played, wins, todayPts, pts], i) => (
                  <tr key={name}>
                    <td className="pos-cell">{i + 1}</td><td className="left">{name}</td><td>{played}</td><td>{wins}</td>
                    <td className="plus-cell">+{todayPts}</td><td className="pts-cell">{pts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>No friends playing yet?</h2>
          <p className="muted">Everyone who signs up joins <b>The Krillion Open</b>, a league with every player on the site, so you&apos;re ranked from your very first score. Start a private league with friends whenever you like.</p>
        </section>
      </div>

      <h2>How scoring works</h2>
      <section className="card prose">
        <p>
          Every game is ranked on its own, every day. A 3/6 Wordle is only ever compared with your friends&apos; Wordles,
          never with a Krillion score, so games with completely different scoring sit side by side fairly.
        </p>
        <ul>
          <li>Each game, each day: 1st gets {POINTS[0]} points, then {POINTS.slice(1).join(', ')}, and anyone else who played gets 1. Ties share the better place.</li>
          <li>Points from every game add up into the league table. It resets every Monday; whoever is top on Sunday night wins the week.</li>
          <li>Results are checked against today&apos;s puzzle and the game&apos;s own share format, then locked. Typed or edited results are marked as unverified for everyone to see.</li>
          <li>League admins can make a game count double, cap how many results score each day, or drop each player&apos;s worst day.</li>
        </ul>
      </section>

      <h2 id="games">Games we read automatically</h2>
      <div className="game-pills">
        {GAMES.map((g) => <span key={g.id} className="play-chip">{g.emoji} {g.name}</span>)}
      </div>
      <p className="muted small">Any other daily game can be added by hand; those scores are typed in and marked unverified.</p>

      <ul className="features">
        <li><b>Leagues with friends.</b> Invite people with a link. Chat, game requests and reminders built in.</li>
        <li><b>Weekly races.</b> Weekly winners, all-time standings and league records.</li>
        <li><b>Your stats.</b> Averages, bests, streaks, badges and history for every game you play.</li>
        <li><b>Works like an app.</b> Add it to your home screen and switch on notifications.</li>
      </ul>

      <section className="walkthrough">
        <div className="phone">
          {/* A recording of the real site: a Krillion result copied, pasted, posted, then ranked in a league. */}
          <video src="/walkthrough.mp4" poster="/walkthrough.jpg" autoPlay muted loop playsInline preload="metadata"
            aria-label="Video: copying a Krillion result, pasting it into Daily League, and seeing it ranked in a league" />
        </div>
        <div>
          <h2>Post a result in 10 seconds</h2>
          <ol className="steps">
            <li>Finish Krillion, or any of our daily games, and tap <b>Share</b>.</li>
            <li>Paste it into Daily League.</li>
            <li>We check it&apos;s today&apos;s puzzle and lock it in.</li>
            <li>Your league table updates straight away.</li>
          </ol>
        </div>
      </section>
    </div>
  );
}
