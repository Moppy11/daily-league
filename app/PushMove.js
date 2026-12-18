'use client';
import { useEffect, useState } from 'react';
import { savePushSub } from './actions';

const toKey = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const KEY = 'push-move-dismissed';

// After the site moves address, phone notifications have to be switched on again (browsers tie them to the address).
// Shown once to people who had them on at the old address, until they tap it or close it.
export default function PushMove({ publicKey }) {
  const [show, setShow] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    (async () => {
      try { if (localStorage.getItem(KEY)) return; } catch {}
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
      if (Notification.permission === 'denied') return;
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = reg && (await reg.pushManager.getSubscription());
      if (sub) { await savePushSub(sub.toJSON()); return; }
      setShow(true);
    })().catch(() => {});
  }, []);

  function dismiss() {
    try { localStorage.setItem(KEY, '1'); } catch {}
    setShow(false);
  }

  async function enable() {
    setNote('');
    try {
      if ((await Notification.requestPermission()) !== 'granted') return dismiss();
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) });
      await savePushSub(sub.toJSON());
      dismiss();
    } catch {
      setNote('That didn’t work. You can switch them on in Settings.');
    }
  }

  if (!show) return null;
  return (
    <div className="card notice push-move">
      <span>🔔 <b>Daily League has a new address.</b> Tap to switch your reminders back on for this device.{note && <><br /><small className="muted">{note}</small></>}</span>
      <span className="row">
        <button type="button" className="btn primary" onClick={enable}>Switch on</button>
        <button type="button" className="alert-close" onClick={dismiss} aria-label="Close">✕</button>
      </span>
    </div>
  );
}
