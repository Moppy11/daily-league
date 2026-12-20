// More daily games (added Dec 2026). Each parser follows the share text the game's own code builds, read from the
// game's site; the comment above each one says what that text looks like. A paste that doesn't match exactly, or whose
// parts don't agree with each other, returns null.
import { daysBetween, isDate } from './dates.js';

const DATE_EPOCH = { date: '2020-01-01', no: 0 };
const dateNo = (iso) => daysBetween(DATE_EPOCH.date, iso);
const chars = (s) => Array.from(s.replace(/[️\s]/g, ''));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');

// The date a "December 18" style share means: that day in whichever year is closest to now.
function nearestIso(month, day) {
  const now = Date.now();
  const y = new Date().getUTCFullYear();
  return [y - 1, y, y + 1].map((yr) => `${yr}-${pad(month + 1)}-${pad(day)}`).filter(isDate)
    .sort((p, q) => Math.abs(Date.parse(p) - now) - Math.abs(Date.parse(q) - now))[0] ?? null;
}
const monthIndex = (name) => MONTHS.indexOf(String(name).slice(0, 3).toLowerCase());

// The non-blank lines after the first match of `re` (the header).
function linesAfter(t, m) {
  return t.slice(m.index + m[0].length).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}
// A row made only of these emoji (variation selectors and spaces ignored).
const rowOf = (line, set) => { const c = chars(line); return c.length > 0 && c.every((x) => set.includes(x)); };

// Krillion-style rare-answer games: the score is a points total, higher wins.

export const EXTRA_GAMES = [
  {
    // minellion.io: "Minellion #N", then "147 blocks · <depth> (<layer>)" (or "· fell out of the world" past 128),
    // then one square per prompt and a link. Past digs say "· Past dig" and Unlimited says "Unlimited"; neither counts.
    id: 'minellion', name: 'Minellion', url: 'https://minellion.io/', emoji: '⛏️',
    type: 'count', unit: 'blocks', higherBetter: true,
    hint: 'Paste your Minellion result, e.g. "Minellion #42" then "147 blocks · …"',
    parse(t) {
      const m = t.match(/^\s*Minellion #(\d{1,5})[ \t]*\r?\n[ \t]*(\d{1,4}) blocks? · [^\n]+\r?\n[ \t]*(\S+)/u);
      if (!m) return null;
      const score = Number(m[2]);
      const row = chars(m[3]);
      if (score > 2000 || row.length < 3 || row.length > 12 || row.some((c) => /[\w#]/.test(c))) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    // kegillion.io: "Kegillion #N: 320 pts" (" · 4 day streak" after), maybe a fraternity line, then one mark per prompt
    // (🟫 🟩 🟨 🟧 🟥 🟪, ⬛ for no score). Only the daily rush has a number. Out of 700.
    id: 'kegillion', name: 'Kegillion', url: 'https://kegillion.io/', emoji: '🍺',
    type: 'points', max: 700, higherBetter: true,
    hint: 'Paste your Kegillion result, e.g. "Kegillion #42: 320 pts" with the squares',
    parse(t) {
      const m = t.match(/^\s*Kegillion #(\d{1,5}): (\d{1,3}) pts?(?: · \d+ day streak)?[ \t]*$/mu);
      if (!m) return null;
      const score = Number(m[2]);
      const row = linesAfter(t, m).find((l) => rowOf(l, ['🟫', '🟩', '🟨', '🟧', '🟥', '🟪', '⬛']));
      if (score > 700 || !row || chars(row).length !== 7) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    // curryillion.com: "Curryillion #N 🏀" (" (archive)" for past days, which don't count), one square per prompt,
    // then "335/700". Squares are worth ⬛ 0, ⬜ 10, 🟩 25, 🟦 45, 🟪 70, 🟥 100, so they must add up to the score.
    id: 'curryillion', name: 'Curryillion', url: 'https://www.curryillion.com/', emoji: '🏀',
    type: 'points', max: 700, higherBetter: true,
    hint: 'Paste your Curryillion result, e.g. "Curryillion #42 🏀" with the squares and score',
    parse(t) {
      const m = t.match(/^\s*Curryillion #(\d{1,5}) 🏀[ \t]*\r?\n[ \t]*(\S+)[ \t]*\r?\n[ \t]*(\d{1,3})\/700\b/u);
      if (!m) return null;
      const value = { '⬛': 0, '⬜': 10, '🟩': 25, '🟦': 45, '🟪': 70, '🟥': 100 };
      const row = chars(m[2]), score = Number(m[3]);
      if (row.length !== 7 || !row.every((c) => c in value)) return null;
      if (row.reduce((s, c) => s + value[c], 0) !== score) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    // rarestanswergame.com: "Rarest Answer Game · Daily Rare #N" (" (no timer)" and " · doubled Q7" can follow), one
    // mark per prompt, then "523/800". Only the timed Daily Rare counts: Daily Crowd has the opposite goal, and the
    // untimed card is easier. Day 1 was 19 Nov 2026.
    id: 'rarest-answer', name: 'Rarest Answer Game', url: 'https://rarestanswergame.com/', emoji: '🦄',
    type: 'points', max: 800, higherBetter: true, epoch: { date: '2026-11-19', no: 1 },
    hint: 'Paste your Rarest Answer Game result, e.g. "Rarest Answer Game · Daily Rare #30" with the score',
    parse(t) {
      const m = t.match(/^\s*Rarest Answer Game · Daily Rare #(\d{1,5})( \(no timer\))?(?: · doubled Q7)?[ \t]*\r?\n[ \t]*(\S+)[ \t]*\r?\n[ \t]*(\d{1,3})\/800\b/u);
      if (!m || m[2]) return null;
      const row = chars(m[3]), score = Number(m[4]);
      if (score > 800 || row.length < 5 || row.length > 9 || !row.every((c) => '🟨🟩🟦⬜⬛'.includes(c))) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },

  // Word games.
  {
    // wafflegame.net: "#waffle1234 4/5" (X/5 when out of swaps), the grid with a ⭐ per star, then the streak.
    // Stars are the swaps left over, 0 to 5; a fail is stored as -1 so it ranks below a 0-star solve.
    id: 'waffle', name: 'Waffle', url: 'https://wafflegame.net/daily', emoji: '🧇',
    type: 'stars', max: 5, higherBetter: true,
    hint: 'Paste your Waffle result, e.g. "#waffle1234 4/5" with the grid',
    parse(t) {
      const m = t.match(/^\s*#waffle(\d{1,5}) ([0-5]|X)\/5[ \t]*$/mu);
      if (!m) return null;
      const grid = linesAfter(t, m).filter((l) => rowOf(l, ['🟩', '⬛', '⬜', '⭐']));
      if (grid.length !== 5 || grid.some((l) => chars(l).length !== 5)) return null;
      const stars = grid.join('').split('⭐').length - 1;
      if (m[2] === 'X') return stars === 0 ? { puzzleNo: Number(m[1]), score: -1 } : null;
      if (stars !== Number(m[2])) return null;
      return { puzzleNo: Number(m[1]), score: stars };
    },
  },
  {
    // merriam-webster.com Octordle: "Daily Octordle #1234", four rows of two marks (the guess each word fell on:
    // 1️⃣…🔟, 🕚 11, 🕛 12, 🕐 13; 🟥 missed), then "Score: 64". Lower wins. Sequence, Rescue and other modes don't count.
    id: 'octordle', name: 'Octordle', url: 'https://www.merriam-webster.com/games/octordle/', emoji: '🎱',
    type: 'count', unit: 'points', higherBetter: false,
    hint: 'Paste your Daily Octordle result, e.g. "Daily Octordle #1234" with the numbers and "Score: 64"',
    parse(t) {
      const m = t.match(/^\s*Daily Octordle #(\d{1,5})[ \t]*$/mu);
      const s = t.match(/^[ \t]*Score: (\d{1,3})[ \t]*$/mu);
      if (!m || !s) return null;
      const marks = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟', '🕚', '🕛', '🕐', '🟥'];
      const body = t.slice(m.index + m[0].length, s.index);
      const found = [...body.matchAll(/[1-9]️⃣|🔟|🕚|🕛|🕐|🟥/gu)].map((x) => marks.indexOf(x[0]));
      if (found.length !== 8 || found.some((i) => i < 0)) return null;
      const score = Number(s[1]);
      // A missed word's share mark doesn't say how many it cost, so only all-solved boards can be checked.
      if (!found.includes(13) && found.reduce((sum, i) => sum + i + 1, 0) !== score) return null;
      if (found.includes(13) && score < found.filter((i) => i < 13).reduce((sum, i) => sum + i + 1, 0)) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    // zaratustra.itch.io/dordle: "Daily Dordle 0123 4&6/7", then the two grids side by side. X for a missed word,
    // which counts as 8. The score is the two guess numbers added up; lower wins.
    id: 'dordle', name: 'Dordle', url: 'https://zaratustra.itch.io/dordle', emoji: '✌️',
    type: 'count', unit: 'guesses', higherBetter: false,
    hint: 'Paste your Daily Dordle result, e.g. "Daily Dordle 0123 4&6/7"',
    parse(t) {
      const m = t.match(/^\s*Daily Dordle (\d{1,5}) ([1-7]|X)&([1-7]|X)\/7[ \t]*$/mu);
      if (!m) return null;
      const a = m[2] === 'X' ? 8 : Number(m[2]), b = m[3] === 'X' ? 8 : Number(m[3]);
      const rows = linesAfter(t, m).filter((l) => /[🟩🟨⬜⬛]/u.test(l) && !/[a-z]/i.test(l));
      if (rows.length !== Math.min(7, Math.max(a, b))) return null;
      return { puzzleNo: Number(m[1]), score: a + b };
    },
  },
  {
    // semantle.com: "Semantle #1234", "✅ 154 Guesses" (❌ when given up), then the top-1000 and hint lines.
    // Only solved puzzles can be posted; fewer guesses wins. Junior and other languages don't count.
    id: 'semantle', name: 'Semantle', url: 'https://semantle.com/', emoji: '🧠',
    type: 'count', unit: 'guesses', higherBetter: false,
    hint: 'Paste your Semantle result, e.g. "Semantle #1234" then "✅ 154 Guesses"',
    parse(t) {
      const m = t.match(/^\s*Semantle #(\d{1,5})[ \t]*\r?\n[ \t]*✅ (\d{1,5}) [Gg]uess(?:es)?[ \t]*$/mu);
      if (!m) return null;
      const score = Number(m[2]);
      return score >= 1 ? { puzzleNo: Number(m[1]), score } : null;
    },
  },
  {
    // hexcodle.com: "I got Hexcodle #612 in 3! Score: 87%" or "I didn't get Hexcodle #612 :( Score: 40%", then the
    // squares. The Mini puzzle says "Hexcodle Mini" and doesn't count. Higher score wins.
    id: 'hexcodle', name: 'Hexcodle', url: 'https://hexcodle.com/', emoji: '🎨',
    type: 'count', unit: '%', higherBetter: true,
    hint: 'Paste your Hexcodle result, e.g. "I got Hexcodle #612 in 3! Score: 87%"',
    parse(t) {
      const m = t.match(/^\s*I (?:got Hexcodle #(\d{1,5}) in \d{1,2}!|didn't get Hexcodle #(\d{1,5}) :\() Score: (\d{1,3})%/mu);
      if (!m) return null;
      const score = Number(m[3]);
      return score <= 100 ? { puzzleNo: Number(m[1] ?? m[2]), score } : null;
    },
  },

  // Music.
  {
    // spotle.io: "Spotle.io #123", a line of clue icons, then one row of six squares per guess (🟩 match, 🟨 close,
    // ⬜ miss). The artist is found when a row is all green; ten guesses, X if never found.
    id: 'spotle', name: 'Spotle', url: 'https://spotle.io/', emoji: '🎤',
    type: 'guesses', max: 10, higherBetter: false,
    hint: 'Paste your Spotle result, e.g. "Spotle.io #123" with the rows',
    parse(t) {
      const m = t.match(/^\s*Spotle\.io #(\d{1,5})[ \t]*$/mu);
      if (!m) return null;
      const rows = linesAfter(t, m).filter((l) => rowOf(l, ['🟩', '🟨', '⬜']));
      if (!rows.length || rows.length > 10 || rows.some((r) => chars(r).length !== 6)) return null;
      const win = rows.findIndex((r) => chars(r).every((c) => c === '🟩'));
      if (win >= 0 && win !== rows.length - 1) return null;
      if (win < 0 && rows.length !== 10) return null;
      return { puzzleNo: Number(m[1]), score: win >= 0 ? rows.length : 11 };
    },
  },
  {
    // heardle.xyz: "Heardle #264", a row of six tiles (🟩 the try it was got on, 🟥 wrong, ⬜ skipped or unused; 🔈 in
    // front if the first try was a skip), then the link. Other decades and genres have their own name, so only plain
    // "Heardle" counts. No green tile is a miss.
    id: 'heardle', name: 'Heardle', url: 'https://heardle.xyz/', emoji: '🎧',
    type: 'guesses', max: 6, higherBetter: false,
    hint: 'Paste your Heardle result, e.g. "Heardle #264" with the tiles',
    parse(t) {
      const m = t.match(/^\s*Heardle #(\d{1,5})[ \t]*\r?\n\s*(?:🔈)?((?:🟩|🟥|⬜){6})[ \t]*(?:\r?\n|$)/u);
      if (!m) return null;
      const tiles = chars(m[2]);
      const at = tiles.indexOf('🟩');
      if (tiles.filter((c) => c === '🟩').length > 1 || (at >= 0 && tiles.slice(at + 1).some((c) => c !== '⬜'))) return null;
      return { puzzleNo: Number(m[1]), score: at >= 0 ? at + 1 : 7 };
    },
  },
  ...['easy', 'hard'].map((level) => ({
    // melodle.yesmeno.com: "#Melodle easy 123 🎶" (or hard), then one row per try (🟩 right note, 🟨 wrong place, 🟪 one
    // key off, ⬜ miss; 🎉 after a first-try solve). Finishing both levels puts both in one share. Each level is its own
    // board; fewer tries wins, and only solved melodies can be posted.
    id: 'melodle-' + level, name: `Melodle ${level === 'easy' ? 'Easy' : 'Hard'}`, url: 'https://melodle.yesmeno.com/',
    emoji: '🎹', type: 'count', unit: 'tries', higherBetter: false, family: 'melodle',
    hint: `Paste your Melodle result, e.g. "#Melodle ${level} 123 🎶" with the rows`,
    parse(t) {
      const m = t.match(new RegExp(`^\\s*#Melodle ${level} (\\d{1,5}) 🎶[ \\t]*$`, 'mu'));
      if (!m) return null;
      const rows = [];
      for (const l of t.slice(m.index + m[0].length).split(/\r?\n/).map((x) => x.trim())) {
        if (!rows.length && !l) continue;
        if (!rowOf(l.replace('🎉', ''), ['🟩', '🟨', '🟪', '⬜'])) break;
        rows.push(l.replace('🎉', ''));
      }
      if (!rows.length || !chars(rows.at(-1)).every((c) => c === '🟩')) return null;
      if (rows.slice(0, -1).some((r) => chars(r).every((c) => c === '🟩'))) return null;
      return { puzzleNo: Number(m[1]), score: rows.length };
    },
  })),

  // Geography, food and history.
  {
    // wheretaken.teuteuf.fr: "📷 #WhereTaken🌎 #123 (18.12.2026) 4/6" (X/6 when missed; #HardMode or #ExpertMode can
    // follow), then the squares. Fewer guesses wins.
    id: 'wheretaken', name: 'WhereTaken', url: 'https://wheretaken.teuteuf.fr/', emoji: '📷',
    type: 'guesses', max: 6, higherBetter: false, epoch: DATE_EPOCH,
    hint: 'Paste your WhereTaken result, e.g. "📷 #WhereTaken🌎 #123 (18.12.2026) 4/6"',
    parse(t) {
      const m = t.match(/#WhereTaken🌎 #\d{1,5} \((\d{2})\.(\d{2})\.(\d{4})\) ([1-6]|X)\/6/u);
      if (!m) return null;
      const iso = `${m[3]}-${m[2]}-${m[1]}`;
      if (!isDate(iso)) return null;
      return { puzzleNo: dateNo(iso), score: m[4] === 'X' ? 7 : Number(m[4]) };
    },
  },
  {
    // maptap.gg: "www.maptap.gg December 18" (or "MapTap December 18" with the link hidden, or the https:// link),
    // a line of the five round scores, then "Final score: 843". Out of 1,000; higher wins.
    id: 'maptap', name: 'MapTap', url: 'https://maptap.gg/', emoji: '🗺️',
    type: 'points', max: 1000, higherBetter: true, epoch: DATE_EPOCH,
    hint: 'Paste your MapTap result, e.g. "www.maptap.gg December 18" with "Final score: 843"',
    parse(t) {
      const m = t.match(/^\s*<?(?:https:\/\/maptap\.gg>?|www\.maptap\.gg|MapTap) ([A-Za-z]{3,9}) (\d{1,2})[ \t]*$/mu);
      const s = t.match(/^[ \t]*Final score: (\d{1,4})\b/mu);
      if (!m || !s) return null;
      const month = monthIndex(m[1]);
      const score = Number(s[1]);
      const iso = month >= 0 ? nearestIso(month, Number(m[2])) : null;
      if (!iso || score > 1000) return null;
      return { puzzleNo: dateNo(iso), score };
    },
  },
  {
    // pantrydle.com: "Pantrydle 2026-12-18 4/8" (X/8 when missed), then one row of squares per guess.
    id: 'pantrydle', name: 'Pantrydle', url: 'https://pantrydle.com/', emoji: '🥫',
    type: 'guesses', max: 8, higherBetter: false, epoch: DATE_EPOCH,
    hint: 'Paste your Pantrydle result, e.g. "Pantrydle 2026-12-18 4/8" with the rows',
    parse(t) {
      const m = t.match(/^\s*Pantrydle (\d{4}-\d{2}-\d{2}) ([1-8]|X)\/8[ \t]*$/mu);
      if (!m || !isDate(m[1])) return null;
      const rows = linesAfter(t, m).filter((l) => rowOf(l, ['🟩', '🟨', '⬜', '⬆', '⬇']));
      const score = m[2] === 'X' ? 9 : Number(m[2]);
      if (rows.length !== Math.min(score, 8)) return null;
      return { puzzleNo: dateNo(m[1]), score };
    },
  },
  {
    // chronophoto.app: "I got a score of 4123 on today's Chronophoto: Dec 18, 2026" (the date in the player's own
    // format), then "Round 1: 812" … "Round 5: 0❌" (1000✅ for exact). The rounds must add up to the total, out of 5,000.
    id: 'chronophoto', name: 'Chronophoto', url: 'https://www.chronophoto.app/', emoji: '📸',
    type: 'points', max: 5000, higherBetter: true, epoch: DATE_EPOCH,
    hint: 'Paste your Chronophoto result, e.g. "I got a score of 4123 on today\'s Chronophoto: Dec 18, 2026"',
    parse(t) {
      const m = t.match(/I got a score of (\d{1,4}) on today's Chronophoto: ([^\n]+)/u);
      if (!m) return null;
      const rounds = [...t.matchAll(/^[ \t]*Round ([1-5]): (\d{1,4})(?:✅|❌)?[ \t]*$/gmu)];
      const score = Number(m[1]);
      if (rounds.length !== 5 || rounds.some((r, i) => Number(r[1]) !== i + 1 || Number(r[2]) > 1000)) return null;
      if (rounds.reduce((s, r) => s + Number(r[2]), 0) !== score) return null;
      const iso = looseDate(m[2]);
      return iso ? { puzzleNo: dateNo(iso), score } : null;
    },
  },

  // Trivia and science.
  {
    // redactle.net: "I solved Redactle #1234 in 34 guesses with an accuracy of 62% and a time of 5:12." (or the shorter
    // "I cracked Redactle #1234 in 34 guesses!"). Giving up can't be posted; fewer guesses wins.
    id: 'redactle', name: 'Redactle', url: 'https://redactle.net/', emoji: '⬛',
    type: 'count', unit: 'guesses', higherBetter: false,
    hint: 'Paste your Redactle result, e.g. "I solved Redactle #1234 in 34 guesses…"',
    parse(t) {
      const m = t.match(/\bI (?:solved|cracked) Redactle #(\d{1,6}) in (\d{1,4}) guesses\b/u);
      if (!m) return null;
      return { puzzleNo: Number(m[1]), score: Number(m[2]) };
    },
  },
  {
    // quizle.me: "🧩 Quizle – Dec 18, 2026" (the 100-day edition says "🎉 Quizle · 100 Day Edition – …"), a line per
    // category, then "Score: 7/9". Higher wins.
    id: 'quizle', name: 'Quizle', url: 'https://quizle.me/', emoji: '🧩',
    type: 'count', unit: 'correct', higherBetter: true, epoch: DATE_EPOCH,
    hint: 'Paste your Quizle result, e.g. "🧩 Quizle – Dec 18, 2026" with "Score: 7/9"',
    parse(t) {
      const m = t.match(/^\s*(?:🧩 Quizle|🎉 Quizle · 100 Day Edition) – ([A-Z][a-z]{2}) (\d{1,2}), (\d{4})[ \t]*$/mu);
      const s = t.match(/^[ \t]*Score: (\d{1,2})\/(\d{1,2})[ \t]*$/mu);
      if (!m || !s) return null;
      const month = monthIndex(m[1]);
      const iso = `${m[3]}-${pad(month + 1)}-${pad(m[2])}`;
      if (month < 0 || !isDate(iso) || Number(s[1]) > Number(s[2])) return null;
      return { puzzleNo: dateNo(iso), score: Number(s[1]) };
    },
  },
  {
    // emovi.teuteuf.fr: "#Emovi 🎬 #123", the film's emoji, then 🟥 per wrong try, 🟩 for the right one and ⬜ for tries
    // not needed (three tries). No green is a miss.
    id: 'emovi', name: 'Emovi', url: 'https://emovi.teuteuf.fr/', emoji: '🎬',
    type: 'guesses', max: 3, higherBetter: false,
    hint: 'Paste your Emovi result, e.g. "#Emovi 🎬 #123" with the squares',
    parse(t) {
      const m = t.match(/^\s*#Emovi 🎬 #(\d{1,5})[ \t]*$/mu);
      if (!m) return null;
      const row = linesAfter(t, m).find((l) => rowOf(l, ['🟥', '🟩', '⬜']));
      if (!row) return null;
      const c = chars(row);
      const at = c.indexOf('🟩');
      if (at >= 0 ? c.slice(0, at).some((x) => x !== '🟥') || c.slice(at + 1).some((x) => x !== '⬜') : c.join('') !== '🟥🟥🟥') return null;
      return { puzzleNo: Number(m[1]), score: at >= 0 ? at + 1 : 4 };
    },
  },
  {
    // elementlegame.com: "#Elementle 🧪", the date as 12/18/2026, a row per guess, then "3/8 (100%)" or "❌/8".
    id: 'elementle', name: 'Elementle', url: 'https://elementlegame.com/', emoji: '⚗️',
    type: 'guesses', max: 8, higherBetter: false, epoch: DATE_EPOCH,
    hint: 'Paste your Elementle result, e.g. "#Elementle 🧪" with the rows and "3/8"',
    parse(t) {
      const m = t.match(/^\s*#Elementle 🧪[ \t]*\r?\n[ \t]*(\d{2})\/(\d{2})\/(\d{4})/u);
      const s = t.match(/^[ \t]*(?:([1-8])\/8 \(100%\)|❌\/8)[ \t]*$/mu);
      if (!m || !s) return null;
      const iso = `${m[3]}-${m[1]}-${m[2]}`;
      const rows = t.slice(m.index + m[0].length, s.index).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const score = s[1] ? Number(s[1]) : 9;
      if (!isDate(iso) || rows.length !== Math.min(score, 8) || (s[1] && !rows.at(-1).startsWith('🎉'))) return null;
      return { puzzleNo: dateNo(iso), score };
    },
  },
  {
    // birdle.us: "Birdle 123 2026-12-18", a blank line, then a row of squares per round (🟩 right, 🟨 close, ⬜ wrong).
    // The bird is found when a row is all green; fewer rounds wins, and only found birds can be posted.
    id: 'birdle', name: 'Birdle', url: 'https://birdle.us/', emoji: '🐦',
    type: 'count', unit: 'rounds', higherBetter: false, epoch: DATE_EPOCH,
    hint: 'Paste your Birdle result, e.g. "Birdle 123 2026-12-18" with the rows',
    parse(t) {
      const m = t.match(/^\s*Birdle \d{1,5} (\d{4}-\d{2}-\d{2})[ \t]*$/mu);
      if (!m || !isDate(m[1])) return null;
      const rows = linesAfter(t, m).filter((l) => rowOf(l, ['🟩', '🟨', '⬜']));
      if (!rows.length || !chars(rows.at(-1)).every((c) => c === '🟩')) return null;
      if (rows.slice(0, -1).some((r) => chars(r).every((c) => c === '🟩'))) return null;
      return { puzzleNo: dateNo(m[1]), score: rows.length };
    },
  },

  // Video games: classic mode, fewer shots wins.
  ...[
    ['loldle', 'LoLdle', 'https://loldle.net/', '⚔️', 'champion'],
    ['pokedle', 'Pokédle', 'https://pokedle.net/', '🔴', 'pokémon'],
  ].map(([id, name, url, emoji, thing]) => ({
    // One mode: "I found #LoLdle champion #1234 in classic mode in 4 shots" ("in one shot"; "(easy)" can follow).
    // Every mode: "I've completed all the modes of #LoLdle #1234 today:" then a line per mode, "❓ Classic: 4".
    id, name, url, emoji, type: 'count', unit: 'shots', higherBetter: false,
    hint: `Paste your ${name} result, e.g. "I found #${name} ${thing} #1234 in classic mode in 4 shots"`,
    parse(t) {
      const tag = name.replace('é', '[eé]');
      const one = t.match(new RegExp(`I found #${tag} ${thing} #(\\d{1,5}) in classic mode in (one|\\d{1,3}) shots?`, 'iu'));
      if (one) return { puzzleNo: Number(one[1]), score: one[2] === 'one' ? 1 : Number(one[2]) };
      const all = t.match(new RegExp(`I've completed all the modes of #${tag} #(\\d{1,5}) today:`, 'iu'));
      const classic = all && t.slice(all.index).match(/^[ \t]*❓ Classic: (\d{1,3})\b/mu);
      return classic ? { puzzleNo: Number(all[1]), score: Number(classic[1]) } : null;
    },
  })),
  {
    // minecraftle.zachmanson.com: "Minecraftle 2026-12-18 4/10", then a 3×3 grid per try. 10/10 can't show whether
    // the last try won, so it counts as 10.
    id: 'minecraftle', name: 'Minecraftle', url: 'https://minecraftle.zachmanson.com/', emoji: '🧱',
    type: 'guesses', max: 10, higherBetter: false, epoch: DATE_EPOCH,
    hint: 'Paste your Minecraftle result, e.g. "Minecraftle 2026-12-18 4/10" with the grids',
    parse(t) {
      const m = t.match(/^\s*Minecraftle (\d{4}-\d{2}-\d{2}) (\d{1,2})\/10[ \t]*$/mu);
      if (!m || !isDate(m[1])) return null;
      const score = Number(m[2]);
      const rows = linesAfter(t, m).filter((l) => rowOf(l, ['🟩', '🟨', '⬜', '🟧', '🟦']));
      if (score < 1 || score > 10 || rows.length !== score * 3) return null;
      return { puzzleNo: dateNo(m[1]), score };
    },
  },
  {
    // athleticle.com: "Athleticle #17", then "<Event> [medal] <result>", then the link. A different event each day,
    // and everyone gets the same one, so a day's board only ever compares like with like. Each event ranks its own
    // way (javelin and high jump: further wins; 100m and slalom: faster wins; archery: points, then closer to the
    // center). The stored score is a key that sorts higher-is-better within an event and remembers which event it
    // was, so it can be shown as the game shows it. Comparing across days means nothing, so the game is `mixed`
    // (no best-ever records, averages or personal bests).
    id: 'athleticle', name: 'Athleticle', url: 'https://athleticle.com/', emoji: '🏅',
    type: 'custom', higherBetter: true, mixed: true, pasteOnly: true, epoch: { date: '2026-12-02', no: 1 },
    hint: 'Paste your Athleticle result, e.g. "Athleticle #17" and "Archery 🥇 28 pts · 20.8 cm from center"',
    parse(t) {
      const m = t.match(/^\s*Athleticle #(\d{1,5})[ \t]*\r?\n[ \t]*(.+?)[ \t]*$/mu);
      if (!m) return null;
      const ev = ATHLETICLE.find((e) => m[2].startsWith(e.name + ' '));
      if (!ev) return null;
      const result = m[2].slice(ev.name.length + 1).replace(/^(🌍|🥇|🥈|🥉) /u, '');
      const key = athleticleKey(ev, result);
      return key === null ? null : { puzzleNo: Number(m[1]), score: key };
    },
    show: athleticleShow,
  },
];

// Athleticle's events, from its own code (site/events.js and each event's info). `code` is fixed per event and
// stored in the score, so never renumber; a new event gets the next code.
const ATHLETICLE = [
  { code: 1, name: 'Javelin', unit: 'm', higher: true, none: 'Foul' },
  { code: 2, name: 'Archery', unit: 'pts', higher: true, none: 'No score', tiebreak: 'cm' },
  { code: 3, name: '100m', unit: 's', higher: false, none: 'False start' },
  { code: 4, name: 'High Jump', unit: 'm', higher: true, none: 'No height', tiebreak: 'angle' },
  { code: 5, name: 'Slalom Skiing', unit: 's', higher: false, none: 'DNF' },
];
const ATH_BASE = 1e7;   // score = code × ATH_BASE + v, where v sorts higher-is-better and 0 is "no score"

function athleticleKey(ev, result) {
  if (result === ev.none) return ev.code * ATH_BASE;
  if (ev.tiebreak === 'angle') {
    // "2.28m · 45.22°": height first, then the take-off angle nearest 45° wins (Athleticle added this tiebreak on
    // 2026-12-19). v = 1 + height in cm × 10000 + (9999 − hundredths of a degree away from 45); no angle ranks
    // below any angle at the same height.
    const a = result.match(/^(\d{1,2}\.\d{2})m(?: · (\d{1,3}\.\d{1,2})°)?$/u);
    if (!a) return null;
    const cm = Math.round(Number(a[1]) * 100);
    if (cm <= 0 || cm > 999) return null;
    const off = a[2] === undefined ? 9999 : Math.min(9998, Math.round(Math.abs(Number(a[2]) - 45) * 100));
    return ev.code * ATH_BASE + 1 + cm * 10000 + (9999 - off);
  }
  if (ev.tiebreak === 'cm') {
    // "28 pts · 20.8 cm from center": points first, then the smaller distance wins.
    const a = result.match(/^(\d{1,4}) pts(?: · (\d{1,2}\.\d) cm from center)?$/u);
    if (!a) return null;
    const cm = a[2] === undefined ? 999 : Math.min(998, Math.round(Number(a[2]) * 10));
    return ev.code * ATH_BASE + 1 + Number(a[1]) * 1000 + (999 - cm);
  }
  // A tiebreak Athleticle adds later ("· 12.3 something") is read past, so the result still posts; equal results
  // then simply tie until the tiebreak is added here.
  const a = result.match(/^(\d{1,4}\.\d{2,3})(m|s)(?: · \d{1,4}(?:\.\d{1,3})? ?[^\s\d·]{1,6}(?: [a-z]{1,12}){0,3})?$/u);
  if (!a || a[2] !== ev.unit) return null;
  const v = Math.round(Number(a[1]) * 1000);   // thousandths, so a photo-finish time keeps its last digit
  if (v <= 0 || v >= ATH_BASE - 1) return null;
  return ev.code * ATH_BASE + (ev.higher ? v : ATH_BASE - 1 - v);
}

function athleticleShow(score) {
  const code = Math.floor(score / ATH_BASE), v = Math.round(score - code * ATH_BASE);
  const ev = ATHLETICLE.find((e) => e.code === code);
  if (!ev) return String(score);
  if (v === 0) return `${ev.name}: ${ev.none}`;
  if (ev.tiebreak === 'angle') {
    const x = v - 1, off = 9999 - (x % 10000);
    return `${ev.name}: ${(Math.floor(x / 10000) / 100).toFixed(2)}m${off < 9999 ? ` · ${(off / 100).toFixed(2)}° off 45°` : ''}`;
  }
  if (ev.tiebreak === 'cm') {
    const x = v - 1, cm = 999 - (x % 1000);
    return `${ev.name}: ${Math.floor(x / 1000)} pts${cm < 999 ? ` · ${(cm / 10).toFixed(1)} cm` : ''}`;
  }
  const raw = ev.higher ? v : ATH_BASE - 1 - v;   // thousandths
  return `${ev.name}: ${(raw / 1000).toFixed(raw % 10 ? 3 : 2)}${ev.unit}`;
}

// A date written in any common way: "Dec 18, 2026", "18 Dec 2026", "18/12/2026", "2026-12-18".
function looseDate(s) {
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return isDate(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = s.match(/([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/) ?? s.match(/(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4})/);
  if (m) {
    const [mon, day] = /\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
    const month = monthIndex(mon), iso = `${m[3]}-${pad(month + 1)}-${pad(day)}`;
    return month >= 0 && isDate(iso) ? iso : null;
  }
  m = s.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (!m) return null;
  // Day/month order is ambiguous; take whichever reading is closest to today.
  const now = Date.now();
  return [`${m[3]}-${pad(m[2])}-${pad(m[1])}`, `${m[3]}-${pad(m[1])}-${pad(m[2])}`].filter(isDate)
    .sort((p, q) => Math.abs(Date.parse(p) - now) - Math.abs(Date.parse(q) - now))[0] ?? null;
}
