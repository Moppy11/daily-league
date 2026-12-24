'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Avatar, Bar } from './ui';

const EVERY = 5000; // ms on each league before sliding to the next

// The big "where you are" card on Today, one slide per league. It moves on by itself every few seconds
// (not while the pointer or keyboard focus is on it, or the tab is hidden), and the arrows, dots or a swipe
// move it by hand.
export default function LeagueCarousel({ cards }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tick, setTick] = useState(0);          // bumped by a manual move, to restart the timer
  const [stopped, setStopped] = useState(false); // the pause button, or the phone asking for less motion
  useEffect(() => { if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setStopped(true); }, []);
  const touch = useRef(null);
  const n = cards.length;
  const go = (to) => { setI(((to % n) + n) % n); setTick((t) => t + 1); };

  useEffect(() => {
    if (n < 2 || paused || stopped) return;
    const t = setInterval(() => { if (!document.hidden) setI((x) => (x + 1) % n); }, EVERY);
    return () => clearInterval(t);
  }, [n, paused, stopped, tick]);

  return (
    <section className={'hero-carousel' + (n > 1 ? ' multi' : '')} aria-roledescription="carousel" aria-label="Your leagues this week"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current == null) return;
        const dx = e.changedTouches[0].clientX - touch.current; touch.current = null;
        if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1));
      }}>
      <div className="hero-track" style={{ transform: `translateX(-${i * 100}%)` }}>
        {cards.map((c, k) => (
          <div className="hero-rank" key={c.id} role="group" aria-roledescription="slide" aria-label={`${k + 1} of ${n}: ${c.name}`} aria-hidden={k !== i} inert={k !== i ? true : undefined}>
            <Link href={`/leagues/${c.id}`} className="hero-name"><small>{c.name} · this week →</small></Link>
            <div className="big"><b>{c.pos}</b><span>{c.total} pts · {c.line}</span></div>
            <div className="mini-race">
              {c.rows.map((r) => (
                <span key={r.id}><Avatar name={r.name} colour={r.colour} size={26} /><span className="sr-only">{r.me ? 'You' : r.name}: </span><Bar pct={(r.total / c.max) * 100} tone={r.me ? 'violet' : 'white'} /><b>{r.total}<span className="sr-only"> pts</span></b></span>
              ))}
            </div>
            {c.left > 0
              ? <Link className="btn" href="/share">Post a result</Link>
              : <Link className="btn done" href={`/leagues/${c.id}`}>✓ All games completed</Link>}
          </div>
        ))}
      </div>
      {n > 1 && <>
        <button type="button" className="hero-arrow prev" aria-label="Previous league" onClick={() => go(i - 1)}>‹</button>
        <button type="button" className="hero-arrow next" aria-label="Next league" onClick={() => go(i + 1)}>›</button>
        <div className="hero-dots">
          {cards.map((c, k) => <button key={c.id} type="button" className={k === i ? 'on' : ''} aria-label={`Show ${c.name}`} aria-current={k === i ? 'true' : undefined} onClick={() => go(k)} />)}
          <button type="button" className="hero-pause" aria-label="Pause sliding" aria-pressed={stopped} onClick={() => setStopped((x) => !x)}>{stopped ? '▶' : '❚❚'}</button>
        </div>
      </>}
    </section>
  );
}
