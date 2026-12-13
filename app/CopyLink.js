'use client';
import { useState } from 'react';

// Shares a link to a page on this site: the phone's share sheet where there is one, otherwise the clipboard.
// `text` goes with the link (many chat apps drop the title, so the message needs to say what it is).
export default function CopyLink({ path, label = 'Share invite link', title = 'Join my league', text, className = 'btn' }) {
  const [done, setDone] = useState('');
  async function share() {
    const url = window.location.origin + path;
    try {
      if (navigator.share) { await navigator.share({ title, text: text ?? title, url }); setDone('Shared ✓'); }
      else { await navigator.clipboard.writeText(text ? `${text} ${url}` : url); setDone('Link copied ✓'); }
      setTimeout(() => setDone(''), 2000);
    } catch {}
  }
  return (
    <button type="button" className={className} onClick={share}>
      {done || label}
    </button>
  );
}
