'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { previewResult } from './actions';

const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th');

// The front page's paste box: a visitor pastes a result and sees it recognised, and where it ranks in today's
// Krillion Open, without an account. It checks itself as soon as something is pasted. Nothing is saved here:
// a real result is handed to the sign-up page, which saves it with the new account.
export default function TryPaste({ example }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [isExample, setIsExample] = useState(false);
  const [snap, setSnap] = useState(null);   // the text as it was last pasted, so typed or edited results are marked
  const [canRead, setCanRead] = useState(false);
  const [ctaVisible, setCtaVisible] = useState(true);
  const cta = useRef(null);
  const card = useRef(null);

  // The Paste button only shows where the browser lets a page read the clipboard (not in every in-app browser).
  useEffect(() => { setCanRead(typeof navigator !== 'undefined' && !!navigator.clipboard?.readText); }, []);

  async function check(value = text, eg = isExample) {
    if (!value.trim()) return;
    setBusy(true);
    try { setRes(await previewResult(value)); } catch { setRes({ ok: false }); }
    setBusy(false);
    setIsExample(eg);
    // Bring the result (and the rank) into view: on a phone it would otherwise sit below the fold.
    setTimeout(() => card.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  async function pasteFromClipboard() {
    try {
      const value = await navigator.clipboard.readText();
      if (!value.trim()) return;
      setText(value); setSnap(value); check(value, false);
    } catch { setCanRead(false); }   // refused: long-press paste into the box still works
  }

  const savable = res?.ok && !isExample && res.isToday !== false;
  const edited = snap === null || snap.trim() !== text.trim();
  const keep = () => { try { sessionStorage.setItem('dl-paste', text); sessionStorage.setItem('dl-paste-edited', edited ? '1' : '0'); } catch {} };

  // A bar fixed to the bottom of the screen with the save button, shown once the one in the card is scrolled past.
  useEffect(() => {
    if (!savable || !cta.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setCtaVisible(e.isIntersecting || e.boundingClientRect.top > 0));
    io.observe(cta.current);
    return () => io.disconnect();
  }, [savable]);

  const rank = res?.ok && !isExample ? res.rank : null;

  return (
    <div className={`try2${res ? ' has-res' : ''}`}>
      <textarea rows={3} value={text}
        onChange={(e) => { setText(e.target.value); setRes(null); setIsExample(false); }}
        onPaste={(e) => { const v = e.clipboardData?.getData('text'); if (v) setTimeout(() => { setSnap(e.target.value); check(e.target.value, false); }); }}
        placeholder={'Paste your Krillion here\n(tap Share in Krillion first)'} aria-label="Paste a game result" spellCheck={false} />
      <div className="try2-actions">
        {canRead && <button className="btn primary" onClick={pasteFromClipboard} disabled={busy}>📋 Paste</button>}
        {text.trim() && !res && <button className="btn primary" onClick={() => check()} disabled={busy}>{busy ? 'Checking…' : 'Check it'}</button>}
        <button className="link small" onClick={() => { setText(example); check(example, true); }} disabled={busy}>or try an example</button>
      </div>

      {res && (res.ok ? (
        <div className="try2-card" role="status" ref={card}>
          <p className="try2-game"><span aria-hidden="true">{res.emoji}</span> {res.name}{res.puzzleNo ? ` #${res.puzzleNo}` : ''} · <b>{res.score}</b></p>
          {!isExample && edited && <p className="try2-note small">✍️ This was typed or changed, so it will show as not verified in your league. Paste it straight from the game to have it verified.</p>}
          {isExample ? (
            <p className="try2-note">That&apos;s an example. Paste your own result to see where you rank today.</p>
          ) : res.isToday === false ? (
            <p className="try2-note">That isn&apos;t today&apos;s puzzle. Play today&apos;s {res.name}, tap Share, and paste it here.</p>
          ) : rank ? (
            <>
              <p className="try2-rank">You&apos;re <b>{ord(rank.place)}</b> of {rank.of} today</p>
              <p className="try2-pct">{rank.place === 1 ? 'Top of The Krillion Open right now 👑' : `Better than ${rank.pct}% of players in The Krillion Open`}</p>
              <ol className="try2-near" aria-label="Today's table around you">
                {rank.near.map((r, i) => (
                  <li key={i} className={r.you ? 'you' : ''}>
                    <span className="pos">{r.place}</span><span className="who">{r.you ? 'You' : r.name}</span><b>{r.score}</b>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="try2-note">You&apos;re one of the first to post {res.name} today. Save it and see where you finish tonight.</p>
          )}
          {savable
            ? <Link ref={cta} className="btn primary big try2-cta" href="/signup?saved=1" onClick={keep}>Save my rank, it&apos;s free →</Link>
            : <Link className="btn primary try2-cta" href="/signup">Sign up free →</Link>}
          {savable && <p className="try2-fine">Takes 20 seconds. Your result is saved with your account.</p>}
        </div>
      ) : (
        <p className="try2-note bad" role="status" ref={card}>That doesn&apos;t look like a result we can read. Tap Share in the game and paste everything it copies.</p>
      ))}

      {savable && !ctaVisible && (
        <div className="try2-sticky">
          <span>{rank ? <>You&apos;re <b>{ord(rank.place)}</b> today</> : <>Your {res.name} is ready</>}</span>
          <Link className="btn primary" href="/signup?saved=1" onClick={keep}>Save my rank →</Link>
        </div>
      )}
    </div>
  );
}
