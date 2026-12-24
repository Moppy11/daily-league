'use client';
import { useEffect, useState } from 'react';

// Carries a result pasted on the landing page into the sign-up form, so it's saved with the new account.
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
        {' '}<button type="button" className="link" onClick={() => { try { sessionStorage.removeItem('dl-paste'); } catch {} setPaste(''); }}>Don&apos;t save it</button></p>
    </>
  );
}
