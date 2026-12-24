export function validTz(tz) {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Today's date (YYYY-MM-DD) in the given IANA time zone.
export function todayIn(tz) {
  const zone = tz && validTz(tz) ? tz : 'UTC';
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
}

export function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
}

export function isDate(s) {
  // Round-trips, so a date that only exists by rolling over ("2026-02-31") is refused, as Postgres would.
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

export function prettyDate(date) {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  });
}

export function monthLabel(ym) {
  return new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-GB', {
    month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

// Every YYYY-MM from `from` to `to` inclusive, newest first.
export function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out.reverse();
}

// Hour of the day (0-23) in the given IANA time zone.
export function hourIn(tz) {
  const zone = tz && validTz(tz) ? tz : 'UTC';
  return Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(new Date()));
}

// "5m ago", "3h ago", "2d ago" for a timestamp.
export function ago(date) {
  const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// Leagues run in weeks, Monday to Sunday. A week is named by its Monday.
export function weekStart(date) {
  const day = new Date(date + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
  return addDays(date, -((day + 6) % 7));
}

// Every week (by its Monday) from the one containing `from` to the one containing `to`, newest first.
export function weeksBetween(from, to) {
  const out = [];
  for (let w = weekStart(to); w >= weekStart(from); w = addDays(w, -7)) out.push(w);
  return out;
}

// "9–15 Nov" or "30 Nov – 6 Dec".
export function weekLabel(monday) {
  const a = new Date(monday + 'T00:00:00Z'), b = new Date(addDays(monday, 6) + 'T00:00:00Z');
  const mon = (d) => d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}–${b.getUTCDate()} ${mon(b)}`
    : `${a.getUTCDate()} ${mon(a)} – ${b.getUTCDate()} ${mon(b)}`;
}

// The weekly games vote: the Monday it is for, if voting is open on `today` (Friday, Saturday or Sunday); else null.
export function openBallotWeek(today) {
  const monday = weekStart(today);
  return today >= addDays(monday, 4) ? addDays(monday, 7) : null;
}
