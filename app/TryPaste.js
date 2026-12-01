'use client';
import { useState } from 'react';
import Link from 'next/link';
import { previewResult } from './actions';

const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th');

// Lets a visitor paste a result and see it recognised (and where it would rank today) without an account.
// Nothing is saved here: a real result is handed to the sign-up page, which saves it with the new account.
export default function TryPaste({ example }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [isExample, setIsExample] = useState(false);

  async function check(value = text) {
    if (!value.trim()) return;
    setBusy(true);
    try { setRes(await previewResult(value)); } catch { setRes({ ok: false }); }
    setBusy(false);
  }

  const savable = res?.ok && !isExample && res.isToday !== false;
  function keep() {
    try { sessionStorage.setItem('dl-paste', text); } catch {}
  }

  return (
    <div className="card try">
      <textarea rows={4} value={text} onChange={(e) => { setText(e.target.value); setRes(null); setIsExample(false); }}
        placeholder="Paste today's Krillion, Daily Holes, Farflung or any supported result" aria-label="Paste a game result" spellCheck={false} />
      <div className="row">
        <button className="btn primary" onClick={() => check()} disabled={busy || !text.trim()}>Check it</button>
        <button className="btn" onClick={() => { setText(example); setIsExample(true); check(example); }} disabled={busy}>Use an example</button>
      </div>
      {res && (res.ok ? (
        <div className="try-result" role="status">
          <p className="try-line"><span className="emoji">{res.emoji}</span> <b>{res.name}</b> <span className="try-score">{res.score}</span></p>
          {res.rank && !isExample && (
            <p className="try-rank">You&apos;d be <b>{ord(res.rank.place)}</b> of {res.rank.of} in The Krillion Open today.</p>
          )}
          <p className="muted small">
            {res.isToday === true && '✓ Today\'s puzzle. '}
            {res.isToday === false && 'This isn\'t today\'s puzzle, so it couldn\'t be posted today. '}
            {res.higherBetter ? 'Higher is better.' : 'Lower is better.'} In a league this is ranked against everyone&apos;s {res.name} today:
            the best gets 10 points.
          </p>
          {savable
            ? <Link className="btn primary" href="/signup?saved=1" onClick={keep}>Save it and see the table →</Link>
            : <Link className="btn primary small" href="/signup">Start playing, it&apos;s free →</Link>}
        </div>
      ) : (
        <p className="muted small" role="status">That doesn&apos;t match a supported game&apos;s result. Use the game&apos;s Share button and paste everything it copies.</p>
      ))}
    </div>
  );
}
