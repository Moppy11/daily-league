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
// Inside a league, avatarColours() hands out the colours so no two members share one while there are enough to go round.
const AV_COLOURS = [['#494fdf', '#9ea2ff'], ['#00a87e', '#7be0c3'], ['#ec7e00', '#ffc98a'], ['#e61e49', '#ff9aae'], ['#007bc2', '#8fd3ff'],
  ['#8a3ffc', '#d4b8ff'], ['#b8860b', '#f5d36b'], ['#0f766e', '#5eead4'], ['#c2185b', '#ff8fc7'], ['#4d7c0f', '#bef264'],
  ['#475569', '#b6c2d4'], ['#7c4a1e', '#d9a874']];
const nameHash = (name) => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// { userId: colour index } for a league. Members are taken in id order (so people who were there first keep their
// colour when someone joins); each gets their usual colour if it's free, otherwise the next free one. Once every
// colour is taken (a big league), the rest fall back to their usual colour.
export function avatarColours(members) {
  const used = new Set(), out = {};
  for (const m of [...members].sort((a, b) => a.id - b.id)) {
    const want = nameHash(m.display_name) % AV_COLOURS.length;
    let c = want;
    if (used.size < AV_COLOURS.length) while (used.has(c)) c = (c + 1) % AV_COLOURS.length;
    used.add(c); out[m.id] = c;
  }
  return out;
}

export function Avatar({ name = '?', size = 32, ring = false, colour }) {
  const [a, b] = AV_COLOURS[colour ?? nameHash(name) % AV_COLOURS.length];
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
