'use client';
import { useEffect, useState } from 'react';

// Carries a result pasted on the landing page into the sign-up or log-in form, so it's saved to that account.
export default function SignupPaste() {
  const [paste, setPaste] = useState('');
  const [edited, setEdited] = useState('1');
  useEffect(() => { try { setPaste(sessionStorage.getItem('dl-paste') ?? ''); setEdited(sessionStorage.getItem('dl-paste-edited') === '0' ? '0' : '1'); } catch {} }, []);
  if (!paste) return null;
  const first = paste.split('\n')[0].slice(0, 60);
  return (
    <>
      <input type="hidden" name="paste" value={paste} />
      <input type="hidden" name="paste_edited" value={edited} />
      <p className="signup-paste">✓ <b>{first}</b> will be saved and ranked as soon as you&apos;re in.
        {' '}<button type="button" className="link" onClick={() => { try { sessionStorage.removeItem('dl-paste'); sessionStorage.removeItem('dl-paste-edited'); } catch {} setPaste(''); }}>Don&apos;t save it</button></p>
    </>
  );
}
