'use client';
import { useEffect } from 'react';

// Once someone is signed in, a result kept from the front page has been saved (or wasn't wanted): forget it, so
// it can never be posted for the next person to sign up on this device.
export default function ClearPaste() {
  useEffect(() => { try { sessionStorage.removeItem('dl-paste'); sessionStorage.removeItem('dl-paste-edited'); } catch {} }, []);
  return null;
}
