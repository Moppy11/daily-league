'use client';
import { useState } from 'react';

// Shares a link to a page on this site: the phone's share sheet where there is one, otherwise the clipboard.
// `text` goes with the link (many chat apps drop the title, so the message needs to say what it is).
// If neither works (some in-app browsers block both), the link is shown in a box to copy by hand.
export default function CopyLink({ path, label = 'Share invite link', title = 'Join my league', text, className = 'btn' }) {
  const [done, setDone] = useState('');
  const [manual, setManual] = useState('');
  async function share() {
    const url = window.location.origin + path;
    try {
      if (navigator.share) { await navigator.share({ title, text: text ?? title, url }); setDone('Shared ✓'); }
      else { await navigator.clipboard.writeText(text ? `${text} ${url}` : url); setDone('Link copied ✓'); }
      setTimeout(() => setDone(''), 2000);
    } catch (e) {
      if (e?.name !== 'AbortError') setManual(url);   // closing the share sheet isn't a failure
    }
  }
  return (
    <>
      <button type="button" className={className} onClick={share}>
        {done || label}
      </button>
      {manual && (
        <label className="copy-manual small">Copy this link and send it:
          <input readOnly value={manual} onFocus={(e) => e.target.select()} autoFocus />
        </label>
      )}
    </>
  );
}
