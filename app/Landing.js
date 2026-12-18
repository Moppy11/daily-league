import Link from 'next/link';
import { GAMES } from '@/lib/games';
import { POINTS } from '@/lib/points';
import TryPaste from './TryPaste';
import { Avatar, Bar } from './ui';

// The example league in the group-chat section, shown the way a real one looks on a Sunday.
const HERO = [['Sam', 152], ['Priya', 139], ['Jordan', 118]];

// The games shown first under "Krillion + N more"; the rest fold away behind "See all".
const FEATURED = ['dailyholes', 'farflung', 'plain', 'timeguessr', 'noillirk', 'connections', 'strands', 'mini',
  'athleticle', 'waffle', 'worldle', 'framed', 'octordle', 'bandle'];

// The logged-out front page, built for someone who has just watched a Krillion video: paste first, then why to
// sign up, then leagues, then the other games. The logged-in home page is separate (app/page.js).
export default function Landing({ example, posted = 0 }) {
  const others = GAMES.filter((g) => g.id !== 'krillion');
  const featured = FEATURED.map((id) => others.find((g) => g.id === id)).filter(Boolean);
  const rest = others.filter((g) => !FEATURED.includes(g.id));
  return (
    <div className="landing tt">
      {/* 1. The paste box, at the very top. */}
      <section className="tt-hero">
        <h1>How did your <span className="kchip">🦐 Krillion</span> go today?</h1>
        <p className="tt-sub">Paste your result and see where you rank in today&apos;s <b>Krillion Open</b>. No account needed.</p>
        <TryPaste example={example} />
        <p className="tt-fine">
          {posted >= 200 && <><span className="dot" /> {posted.toLocaleString('en-GB')} results posted today · </>}
          Already playing? <Link href="/login">Log in</Link>
        </p>
      </section>

      {/* 2. Why sign up. */}
      <section className="tt-block">
        <h2>Save your rank. Start your streak.</h2>
        <p className="muted">Sign up free and every result you post is kept: your streaks, averages, personal bests and badges, game by game.</p>
        <div className="tt-tiles" aria-hidden="true">
          <div><b>🔥 1</b><small>day streak</small></div>
          <div><b>465</b><small>best</small></div>
          <div><b>412</b><small>average</small></div>
          <div><b>🏅 3</b><small>badges</small></div>
        </div>
        <Link className="btn primary big" href="/signup">Sign up free</Link>
        <p className="tt-fine">No app to download · 20 seconds</p>
      </section>

      {/* 3. Leagues with friends. */}
      <section className="tt-block tt-league">
        <div>
          <h2>Bring your group chat</h2>
          <p className="muted">Start a league and send one link to the chat. Everyone&apos;s result is ranked every day, and someone wins every Sunday.</p>
          <Link className="btn big" href="/signup?next=%2Fleagues">Start a league</Link>
          <p className="tt-fine">No friends playing yet? You&apos;re already in The Krillion Open, with up to 100 players.</p>
        </div>
        <div className="stack3" aria-label="An example league">
          <div className="fl f1"><small>🦐 Krillion</small><b>465</b><span>🏮🦑🏮🏮🦑🦑🐟</span></div>
          <div className="fl f2">
            <small>🏆 The Group Chat · ends Sunday</small>
            {HERO.map(([name, pts], i) => (
              <div key={name} className="fl-row"><Avatar name={name} size={26} /><Bar pct={(pts / HERO[0][1]) * 100} tone={i ? 'grey' : 'gold'} /><b>{pts}</b></div>
            ))}
          </div>
          <div className="fl f3"><span aria-hidden="true">👑</span><Avatar name={HERO[0][0]} size={40} ring /><b>{HERO[0][0]} won the week</b></div>
        </div>
      </section>

      {/* 4. The other games. */}
      <section className="tt-block" id="games">
        <h2>Krillion + {others.length} more daily games</h2>
        <p className="muted">Paste any of them the same way. Each game is ranked on its own, so they all count side by side.</p>
        <div className="tt-chips">
          <span className="play-chip k">🦐 Krillion</span>
          {featured.map((g) => <span key={g.id} className="play-chip">{g.emoji} {g.name}</span>)}
        </div>
        <details className="tt-all">
          <summary>See all {others.length}</summary>
          <div className="game-pills">
            {rest.map((g) => <span key={g.id} className="play-chip">{g.emoji} {g.name}</span>)}
          </div>
          <p className="muted small">Any other daily game can be added by hand; those scores are typed in and marked unverified.</p>
        </details>
      </section>

      <details className="tt-how">
        <summary>How scoring works</summary>
        <ul>
          <li>Every game is ranked on its own, every day. A Krillion score is only ever compared with other people&apos;s Krillions, never with a Daily Holes round, so games with completely different scoring sit side by side fairly.</li>
          <li>Each game, each day: 1st gets {POINTS[0]} points, then {POINTS.slice(1).join(', ')}, and anyone else who played gets 1. Ties share the better place.</li>
          <li>Points from every game add up into the league table. It resets every Monday; whoever is top on Sunday night wins the week.</li>
          <li>Results are checked against today&apos;s puzzle and the game&apos;s own share format, then locked. Typed or edited results are marked as unverified for everyone to see.</li>
        </ul>
      </details>

      <div className="tt-end">
        <Link className="btn primary big" href="/signup">Sign up free</Link>
      </div>
    </div>
  );
}
