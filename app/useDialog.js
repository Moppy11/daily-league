'use client';
import { useEffect } from 'react';

// Keyboard support for the site's pop-ups: focus moves into the pop-up, Tab stays inside it, and Escape
// presses its dismiss button (the one marked data-escape) or calls onEscape. Focus goes back afterwards.
export function useDialog(ref, onEscape, active = true) {
  useEffect(() => {
    if (!active || !ref.current) return;
    const box = ref.current;
    const prev = document.activeElement;
    const focusables = () => [...box.querySelectorAll('a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])')];
    (box.querySelector('[data-autofocus]') ?? focusables()[0])?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (onEscape) onEscape(); else box.querySelector('[data-escape]')?.click();
      } else if (e.key === 'Tab') {
        const f = focusables(); if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (prev && document.contains(prev)) prev.focus?.(); };
  }, [ref, onEscape, active]);
}
