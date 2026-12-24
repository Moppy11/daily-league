'use client';
import { useEffect } from 'react';

// Opens the chat at the newest messages (the bottom), and stays there as new ones arrive, unless you've
// scrolled up to read.
export default function ScrollToEnd() {
  useEffect(() => {
    const end = document.getElementById('chat-end');
    if (!end) return;
    end.scrollIntoView({ block: 'end' });
    const log = end.parentElement;
    let atBottom = true;
    const onScroll = () => { atBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 200; };
    window.addEventListener('scroll', onScroll, { passive: true });
    const seen = new MutationObserver(() => { if (atBottom) end.scrollIntoView({ block: 'end' }); });
    seen.observe(log, { childList: true });
    return () => { window.removeEventListener('scroll', onScroll); seen.disconnect(); };
  }, []);
  return null;
}
