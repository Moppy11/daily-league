'use client';
import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';

// A submit button that disables itself while its form is being sent, so a double tap can't post twice.
// With `confirm` (e.g. "Yes, remove Mia"), the first tap only arms it: the label changes to the confirm text and a
// second tap within a few seconds sends the form. For anything that removes a player or changes someone's result.
export default function Submit({ children, className = 'btn primary', confirm, onClick, ...props }) {
  const { pending } = useFormStatus();
  const [armed, setArmed] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  function click(e) {
    if (confirm && !armed) {
      e.preventDefault();
      setArmed(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setArmed(false), 5000);
      return;
    }
    setArmed(false);
    onClick?.(e);
  }

  return (
    <button className={className + (armed ? ' armed' : '')} disabled={pending} aria-busy={pending} onClick={click}
      onBlur={() => setArmed(false)} {...props} aria-label={armed ? confirm : props['aria-label']}>
      {armed ? confirm : children}
    </button>
  );
}
