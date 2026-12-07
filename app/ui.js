// Small shared server components.
export function Flash({ sp }) {
  if (sp?.err) return <p className="flash err" role="alert">{sp.err}</p>;
  if (sp?.msg) return <p className="flash ok" role="status">{sp.msg}</p>;
  return null;
}

export function Medal({ pos }) {
  return <span className="pos">{pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : pos}</span>;
}

// A round initial with a colour picked from the name, so each player keeps the same colour everywhere.
const AV_COLOURS = [['#494fdf', '#9ea2ff'], ['#00a87e', '#7be0c3'], ['#ec7e00', '#ffc98a'], ['#e61e49', '#ff9aae'], ['#007bc2', '#8fd3ff'],
  ['#8a3ffc', '#d4b8ff'], ['#b8860b', '#f5d36b'], ['#0f766e', '#5eead4']];
export function Avatar({ name = '?', size = 32, ring = false }) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b] = AV_COLOURS[h % AV_COLOURS.length];
  const letter = (String(name).trim().replace(/^the\s+/i, '')[0] || '?').toUpperCase();
  return (
    <span className={'av' + (ring ? ' ring' : '')} aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.42, background: `linear-gradient(135deg, ${a}, ${b})` }}>{letter}</span>
  );
}

// 1 → "1st", 2 → "2nd" …
export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// A progress bar, 0–100.
export function Bar({ pct, tone = 'violet' }) {
  return <span className={'bar ' + tone}><i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></span>;
}
