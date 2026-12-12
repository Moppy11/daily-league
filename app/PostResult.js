'use client';
import { useState } from 'react';

// Play and Post buttons for a game a player hasn't posted today, with the post form opening underneath.
export default function PostResult({ url, name, children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="row-actions">
        {url && <a className="btn small" href={url} target="_blank" rel="noreferrer">Play ↗</a>}
        <button type="button" className={'btn small' + (open ? '' : ' primary')} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Post result'}
        </button>
      </span>
      <div className={'post-panel' + (open ? ' open' : '')} aria-label={`Post your ${name} result`} inert={open ? undefined : true}>
        <div>{children}</div>
      </div>
    </>
  );
}
