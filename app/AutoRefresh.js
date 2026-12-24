'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

// Keeps an open chat up to date: every few seconds it asks for the newest message id (a tiny request) and
// only reloads the page when there's something new, and never while you're typing.
export default function AutoRefresh({ league, last, seconds = 10 }) {
  const router = useRouter();
  const seen = useRef(last);
  useEffect(() => { seen.current = last; }, [last]);
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      const el = document.activeElement;
      if (el && ['TEXTAREA', 'INPUT', 'SELECT'].includes(el.tagName) && el.value) return;
      try {
        const r = await fetch(`/api/chat/${league}`, { cache: 'no-store' });
        if (!r.ok) return;
        const { last: now } = await r.json();
        if (now !== seen.current) { seen.current = now; router.refresh(); }
      } catch {}
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, league, seconds]);
  return null;
}
