'use client';
import { useEffect } from 'react';

// The ⋯ menus on chat messages: only one open at a time, and Escape or a tap elsewhere closes it.
export default function MenuCloser() {
  useEffect(() => {
    const menus = () => [...document.querySelectorAll('details.msg-menu[open]')];
    const onToggle = (e) => {
      if (e.target.matches?.('details.msg-menu') && e.target.open) menus().forEach((m) => m !== e.target && (m.open = false));
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      const open = menus();
      open.forEach((m) => { m.open = false; });
      open[0]?.querySelector('summary')?.focus();
    };
    const onClick = (e) => { if (!e.target.closest('details.msg-menu')) menus().forEach((m) => { m.open = false; }); };
    document.addEventListener('toggle', onToggle, true);
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('toggle', onToggle, true);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, []);
  return null;
}
