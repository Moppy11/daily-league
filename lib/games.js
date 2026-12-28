// Game catalogue and share-text parsers.
// Every game reduces a day's result to one number. `higherBetter` says which way is good.
import { daysBetween, addDays, isDate } from './dates.js';
import { EXTRA_GAMES } from './games-extra.js';

// Games that print a date instead of a puzzle number: the date becomes the number,
// so the same "is this today's puzzle" and "already used" checks apply.
const DATE_EPOCH = { date: '2020-01-01', no: 0 };
const dateNo = (iso) => daysBetween(DATE_EPOCH.date, iso);

const num = (s) => parseInt(String(s).replace(/[^\d]/g, ''), 10);
const chars = (s) => Array.from(s.replace(/[️\s]/g, ''));

function guessGame({ id, name, url, emoji, re, max = 6, epoch, weak }) {
  return {
    id, name, url, emoji, epoch, weak, type: 'guesses', max, higherBetter: false,
    hint: `Paste the share text, e.g. "${name} #123 4/${max}"`,
    parse(t) {
      const m = t.match(re);
      if (!m) return null;
      const fail = /x/i.test(m[2]);
      return { puzzleNo: num(m[1]), score: fail ? max + 1 : Number(m[2]) };
    },
  };
}

// NYT Pips: one puzzle a day at three levels. A time on Easy says nothing about Hard, so each level is its
// own board (pips-easy, pips-medium, pips-hard). Share text: "Pips #46 Easy 🟢" then the time, e.g. "0:31".
function pipsGame(level, emoji) {
  return {
    id: 'pips-' + level.toLowerCase(), name: `Pips ${level}`, url: 'https://www.nytimes.com/games/pips', emoji,
    type: 'time', higherBetter: false, family: 'pips',
    hint: `Paste your Pips share text, e.g. "Pips #46 ${level} ${emoji} 1:23"`,
    parse(t) {
      const m = t.match(/\bPips\s*#\s*([\d,]+)\s*[-–—·|:]?\s*(Easy|Medium|Hard)\b([\s\S]{0,80})/i);
      if (!m || m[2].toLowerCase() !== level.toLowerCase()) return null;
      const tm = m[3].match(/(?:(\d{1,2}):)?(\d{1,2}):(\d{2})/);
      if (!tm) return null;
      const score = Number(tm[1] ?? 0) * 3600 + Number(tm[2]) * 60 + Number(tm[3]);
      return score > 0 ? { puzzleNo: num(m[1]), score } : null;
    },
  };
}

export const GAMES = [
  {
    // Daily share text is built by krillion.io as "Krillion #N 🦐 / score / blank / seven tier emoji".
    // Each emoji has a fixed value, so the score must equal the sum of the row.
    id: 'krillion', name: 'Krillion', url: 'https://krillion.io', emoji: '🦐',
    type: 'points', max: 700, higherBetter: true, epoch: { date: '2026-07-16', no: 1 },
    step: 5,   // every tile is worth a multiple of 5, so a typed score must be too
    hint: 'Paste your Krillion result, e.g. "Krillion #119 🦐 265 🦑🏮🐟⬛🦑⬛🐟"',
    parse(t) {
      // "Krillion ⟲ #" (archive) and "Krillion ∞ #" (unlimited) are not the daily dive.
      const m = t.match(/^\s*Krillion #(\d{1,5}) 🦐[ \t]*\r?\n[ \t]*(\d{1,3})[ \t]*\r?\n\s*(\S+)/u);
      if (!m) return null;
      const tiers = { '🫧': 10, '🤡': 15, '🐟': 30, '🦑': 60, '🏮': 85, '🌟': 100, '⬛': 0 };
      const row = chars(m[3]);
      if (row.length !== 7 || !row.every((c) => c in tiers)) return null;
      const score = Number(m[2]);
      if (row.reduce((sum, c) => sum + tiers[c], 0) !== score) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    // Share text built by dailyholes.com: round number, course · score to par (strokes),
    // nine squares in rows of three, then a "beat my score" link carrying the score and date.
    id: 'dailyholes', name: 'Daily Holes', url: 'https://dailyholes.com', emoji: '⛳',
    type: 'par', higherBetter: false, epoch: { date: '2026-11-12', no: 316 },
    hint: 'Paste your Daily Holes scorecard',
    parse(t) {
      // "Daily Holes — practice round" has no round number and doesn't count.
      const m = t.match(/^\s*Daily Holes — Round #(\d{1,6})[^\n]*\r?\n[^\n]*· (E|[+-]\d{1,2}) \((\d{1,3})\)[ \t]*\r?\n/u);
      if (!m) return null;
      const score = m[2] === 'E' ? 0 : Number(m[2]);
      const strokes = Number(m[3]);
      const par = strokes - score;
      if (par < 27 || par > 45) return null; // nine holes of par 3 to 5
      // One square per hole: 🟦 two or more under, 🟩 one under, ⬜ par, 🟨 one over, 🟧 two over, 🟥 three or more over.
      const value = { '🟩': -1, '⬜': 0, '🟨': 1, '🟧': 2 };
      const holes = chars(t).filter((c) => c in value || c === '🟦' || c === '🟥');
      if (holes.length !== 9) return null;
      const fixed = holes.reduce((sum, c) => sum + (value[c] ?? 0), 0);
      const blue = holes.filter((c) => c === '🟦').length, red = holes.filter((c) => c === '🟥').length;
      const low = fixed - 4 * blue + 3 * red, high = fixed - 2 * blue + (red ? 12 * red : 0);
      if (score < low || score > high) return null;
      const puzzleNo = Number(m[1]);
      // The link repeats the score and the date; if it's there, it has to agree.
      const beat = t.match(/[?&]beat=(-?\d+)/), day = t.match(/[?&]d=(\d{4}-\d{2}-\d{2})/);
      if (beat && Number(beat[1]) !== score) return null;
      if (day && day[1] !== puzzleDate(this, puzzleNo)) return null;
      return { puzzleNo, score };
    },
  },
  {
    // Share text built by fermi.gg: three numbered rounds showing how many times off each guess was,
    // a rule, then the score, which is the geometric mean of the rounds (each capped at 1,000×).
    id: 'fermi', name: 'Fermi', url: 'https://fermi.gg', emoji: '🧪',
    type: 'factor', higherBetter: false, epoch: { date: '2026-11-12', no: 109 },
    hint: 'Paste your Fermi result',
    parse(t) {
      const head = t.match(/^\s*Fermi · No\. (\d{1,6})[ \t]*\r?\n/u);
      const total = t.match(/^[ \t]*([\d,.]+)× score\b/mu);
      if (!head || !total) return null;
      const rounds = [...t.matchAll(/^[ \t]*(\d{2}) (?:[↑↓=] )?(?:([\d,.]+)×|(—))[ \t]*$/gmu)];
      if (rounds.length !== 3 || rounds.some((r, i) => Number(r[1]) !== i + 1)) return null;
      const off = rounds.map((r) => (r[3] ? 1000 : Math.min(1000, Math.max(1, Number(r[2].replace(/,/g, ''))))));
      const score = Number(total[1].replace(/,/g, ''));
      if (off.some(Number.isNaN) || !(score >= 1 && score <= 1000)) return null;
      const mean = 10 ** (off.reduce((sum, x) => sum + Math.log10(x), 0) / off.length);
      if (Math.abs(mean - score) / mean > 0.02) return null; // allows for the rounding in the printed numbers
      return { puzzleNo: Number(head[1]), score };
    },
  },
  {
    // Share text built by perceptle.com: number, grade and overall score, then the five test scores.
    // The overall score is the rounded average of the five, and the grade follows from it.
    id: 'perceptle', name: 'Perceptle', url: 'https://perceptle.com', emoji: '👁️',
    type: 'points', max: 100, higherBetter: true, epoch: { date: '2026-11-12', no: 118 },
    hint: 'Paste your Perceptle result',
    parse(t) {
      // Fridays carry a 🃏 after the number; it is still that day's puzzle.
      const m = t.match(/^\s*Perceptle #(\d{1,6})(?: 🃏)? - ([SABCDF]) \((\d{1,3})\)[ \t]*\r?\n/u);
      if (!m) return null;
      const parts = ['🔢', '🎯', '📐', '🥁', '✂️?'].map((e) => t.match(new RegExp(e + '[ \\t]+(\\d{1,3})(?!\\d)', 'u')));
      if (parts.some((x) => !x)) return null;
      const tests = parts.map((x) => Number(x[1]));
      const score = Number(m[3]);
      if (tests.some((v) => v > 100) || Math.round(tests.reduce((a, b) => a + b, 0) / 5) !== score) return null;
      const grade = score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
      if (grade !== m[2]) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    id: 'noillirk', name: 'Noillirk', url: 'https://playdaily.org/noillirk', emoji: '🎈',
    type: 'count', unit: 'm', higherBetter: true, epoch: { date: '2026-11-12', no: 47 },
    hint: 'Paste your Noillirk result, e.g. "Noillirk 🎈 The Daily Climb · No. 47 · 3,163m"',
    parse(t) {
      // Up to 9,999 m the climb is shared in metres ("3,163m"); from 10,000 m in kilometres ("14 km", maybe "10.4 km").
      const m = t.match(/^\s*Noillirk\s*(?:🎈\s*)?The Daily Climb\s*·\s*No\.\s*(\d{1,9})\s*·\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,3})?)\s*(km|m)\s*$/imu);
      if (!m) return null;
      const km = m[3].toLowerCase() === 'km';
      if (!km && m[2].includes('.')) return null;
      const score = km ? Math.round(Number(m[2].replace(/,/g, '')) * 1000) : num(m[2]);
      if (km && score < 10000) return null;              // the game only switches to km from 10 km
      // The daily climb is seven prompts, one coloured square each.
      const tiers = new Set(['⬛', '⬜', '🟦', '🟩', '🟧', '🟥', '🟨']);
      const squares = chars(t).filter((c) => tiers.has(c));
      if (squares.length !== 7) return null;
      return score <= 1e7 ? { puzzleNo: Number(m[1]), score } : null;
    },
  },
  {
    // Share text built by farflung.game: "Farflung #52 · 210/500 km", then one word per round, five rounds, e.g.
    // "Rare · Rare · Rare · Miss · Miss", then a link. Higher is better, 500 at most.
    id: 'farflung', name: 'Farflung', url: 'https://farflung.game/', emoji: '📍',
    type: 'points', max: 500, higherBetter: true, epoch: { date: '2026-11-25', no: 52 },
    hint: 'Paste your Farflung result, e.g. "Farflung #52 · 210/500 km" with the line of rounds',
    parse(t) {
      const m = t.match(/^\s*Farflung\s*#\s*(\d{1,5})\s*[·•|\-–—]?\s*(\d{1,3})\s*\/\s*500\s*km\s*$/imu);
      if (!m) return null;
      const score = Number(m[2]);
      if (score > 500) return null;
      // The rounds: exactly five words from the game's own scale.
      const words = new Set(['farflung', 'elusive', 'rare', 'uncommon', 'common', 'miss']);
      const rounds = t.slice(m.index + m[0].length).split(/\r?\n/).map((l) => l.trim()).find((l) => l)
        ?.split(/\s*[·•|]\s*/).map((w) => w.toLowerCase());
      if (!rounds || rounds.length !== 5 || !rounds.every((w) => words.has(w))) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    // Share text built by playplain.app: "Plain #39 ✈️ 2,768 m", a row of seven coloured squares, "Can you beat me? 👇"
    // and a link. Further is better.
    id: 'plain', name: 'Plain', url: 'https://playplain.app/play', emoji: '✈️',
    type: 'count', unit: 'm', higherBetter: true, epoch: { date: '2026-11-25', no: 39 },
    hint: 'Paste your Plain result, e.g. "Plain #39 ✈️ 2,768 m" with the coloured squares',
    parse(t) {
      const m = t.match(/^\s*Plain\s*#\s*(\d{1,5})\s*(?:✈️?\s*)?(\d{1,3}(?:,\d{3})+|\d{1,7})\s*m\s*$/imu);
      if (!m) return null;
      const squares = chars(t.slice(m.index + m[0].length).split(/\r?\n/).map((l) => l.trim()).find((l) => l) ?? '');
      if (squares.length !== 7 || !squares.every((c) => /[🟥🟧🟨🟩🟦🟪🟫⬛⬜]/u.test(c))) return null;
      return { puzzleNo: Number(m[1]), score: num(m[2]) };
    },
  },
  {
    // kabloom.io has no share text, only a picture, so the score (out of 7, higher is better) is typed in and the
    // picture has to be attached with it as proof.
    id: 'kabloom', name: 'Kabloom', url: 'https://kabloom.io/play/daily', emoji: '💥',
    type: 'points', max: 7, whole: true, higherBetter: true, proofRequired: true,
    hint: 'Type your score out of 7 and add the picture Kabloom saves',
  },
  {
    id: 'size-it-up', name: 'Size It Up', url: 'https://magnitudle.com/size-it-up', emoji: '📏',
    type: 'points', max: 500, higherBetter: true, epoch: { date: '2026-11-15', no: 98 },
    hint: 'Paste your Size It Up result, e.g. "Size It Up #98 Score: 107/500" with the five rows',
    parse(t) {
      // Earlier share: "Size It Up" / "#98" / "Score: 107/500" / five rows of squares, each with its points.
      // Older share: "Magnitudle — Size It Up" / "2026-11-10" / "Score: 305/500" / the rows. Its date is turned into
      // the puzzle number, so both count the same way.
      // Newest share (Dec 2026): "Size It Up #141" on one line, a blank line, then "Score: 334/500".
      const head = t.match(/^\s*(?:Magnitudle[ \t]*[—–-][ \t]*)?Size It Up[ \t]*(?:\r?\n\s*)?(?:#[ \t]*(\d{1,5})|(\d{4}-\d{2}-\d{2}))[ \t]*\r?\n\s*Score:[ \t]*(\d{1,3})[ \t]*\/[ \t]*500[ \t]*$/im);
      if (!head) return null;
      const score = Number(head[3]);
      // Five rounds are listed under the total and must add up to it.
      const rounds = [...t.matchAll(/^[ \t]*[🟥🟧🟨🟩🟦🟪⬜⬛]{5}[ \t]+(\d{1,3})[ \t]*$/gmu)].map((r) => Number(r[1]));
      if (rounds.length !== 5 || rounds.reduce((a, b) => a + b, 0) !== score || score > 500) return null;
      if (head[1]) return { puzzleNo: Number(head[1]), score };
      return isDate(head[2]) ? { puzzleNo: 98 + daysBetween('2026-11-15', head[2]), score } : null;
    },
  },
  {
    id: 'wordle', name: 'Wordle', url: 'https://www.nytimes.com/games/wordle', emoji: '🟩',
    type: 'guesses', max: 6, higherBetter: false, epoch: { date: '2021-06-19', no: 0 },
    hint: 'Paste the full share text, including the coloured squares',
    parse(t) {
      const m = t.match(/Wordle\s+([\d,.]+)\s+([1-6X])\/6/i);
      if (!m) return null;
      const fail = /x/i.test(m[2]);
      const score = fail ? 7 : Number(m[2]);
      // The grid has one row per guess, and only a solved game ends on an all-correct row.
      const cells = new Set(['⬛', '⬜', '🟨', '🟩', '🟦', '🟧']);
      const rows = t.split(/\r?\n/).map(chars).filter((r) => r.length === 5 && r.every((c) => cells.has(c)));
      const solved = (r) => r.every((c) => c === '🟩') || r.every((c) => c === '🟧');
      if (rows.length !== (fail ? 6 : score)) return null;
      if (rows.slice(0, -1).some(solved) || solved(rows[rows.length - 1]) === fail) return null;
      return { puzzleNo: num(m[1]), score };
    },
  },
  {
    id: 'connections', name: 'Connections', url: 'https://www.nytimes.com/games/connections', emoji: '🟪',
    type: 'count', unit: 'mistakes', max: 4, higherBetter: false, epoch: { date: '2023-06-12', no: 1 },
    hint: 'Paste the share text (Connections, Puzzle #…, coloured rows)',
    parse(t) {
      if (!/connections/i.test(t)) return null;
      const p = t.match(/Puzzle\s*#\s*([\d,]+)/i);
      const colours = new Set(['🟨', '🟩', '🟦', '🟪']);
      const rows = t.split(/\r?\n/).map(chars).filter((r) => r.length === 4 && r.every((c) => colours.has(c)));
      if (!p || rows.length === 0 || rows.length > 8) return null;
      const mistakes = rows.filter((r) => new Set(r).size > 1).length;
      return { puzzleNo: num(p[1]), score: Math.min(mistakes, 4) };
    },
  },
  {
    id: 'strands', name: 'Strands', url: 'https://www.nytimes.com/games/strands', emoji: '🔵',
    weak: true,   // a short share: one line with no grid or link is marked unverified
    type: 'count', unit: 'hints', higherBetter: false, epoch: { date: '2024-03-04', no: 1 },
    hint: 'Paste the share text (Strands #…, coloured dots)',
    parse(t) {
      const p = t.match(/Strands\s*#\s*([\d,]+)/i);
      if (!p || !/[🔵🟡]/u.test(t)) return null;
      return { puzzleNo: num(p[1]), score: chars(t).filter((c) => c === '💡').length };
    },
  },
  {
    id: 'mini', name: 'NYT Mini', url: 'https://www.nytimes.com/crosswords/game/mini', emoji: '✏️',
    weak: true,   // a short share: one line with no grid or link is marked unverified
    type: 'time', higherBetter: false, epoch: DATE_EPOCH,
    hint: 'Paste the share text, e.g. "I solved the Mini Crossword in 0:45"',
    parse(t) {
      if (!/mini crossword/i.test(t)) return null;
      const m = t.match(/\bin\s+(?:(\d+):)?(\d+):(\d{2})/i);   // "in 0:45", or "in 1:05:10" past an hour
      if (!m) return null;
      const d = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
      const iso = d ? `${d[3]}-${d[1].padStart(2, '0')}-${d[2].padStart(2, '0')}` : null;
      return { puzzleNo: iso && isDate(iso) ? dateNo(iso) : null, score: Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) };
    },
  },
  guessGame({
    id: 'worldle', name: 'Worldle', url: 'https://worldle.teuteuf.fr', emoji: '🌍',
    re: /Worldle\s*#\s*([\d,]+)[^\n]*?([1-6X])\/6/i,
  }),
  {
    id: 'framed', name: 'Framed', url: 'https://framed.wtf', emoji: '🎥',
    weak: true,   // a short share: one line with no grid or link is marked unverified
    type: 'guesses', max: 6, higherBetter: false,
    hint: 'Paste the share text (Framed #… and the coloured squares)',
    parse(t) {
      const p = t.match(/Framed\s*#\s*([\d,]+)/i);
      if (!p) return null;
      const sq = chars(t).filter((c) => c === '🟥' || c === '🟩');
      if (sq.length === 0) return null;
      const hit = sq.indexOf('🟩');
      return { puzzleNo: num(p[1]), score: hit === -1 ? 7 : hit + 1 };
    },
  },
  {
    id: 'timeguessr', name: 'TimeGuessr', url: 'https://timeguessr.com', emoji: '🕰️',
    weak: true,   // a short share: one line with no grid or link is marked unverified
    type: 'points', max: 50000, higherBetter: true,
    hint: 'Paste the share text, e.g. "TimeGuessr #123 — 42,000/50,000"',
    parse(t) {
      // Both shares work: "TimeGuessr #1263 39,647/50,000" and "TimeGuessr #1263 — 39,647/50,000" with five
      // round lines ("1️⃣ 🏆7,230 · 📅 13y · 🌍 6.3km"). When the rounds are there they must add up to the total.
      const m = t.match(/TimeGuessr\s*#\s*([\d,]+)\s*[-–—:|·]*\s*([\d,]+)\s*\/\s*50,?000/i);
      if (!m) return null;
      const score = num(m[2]);
      if (score > 50000) return null;
      const rounds = [...t.matchAll(/🏆\s*([\d,]+)/gu)].map((r) => num(r[1]));
      if (rounds.length) {
        if (rounds.length !== 5 || rounds.some((r) => r > 10000)) return null;
        if (rounds.reduce((a, b) => a + b, 0) !== score) return null;
      }
      return { puzzleNo: num(m[1]), score };
    },
  },
  guessGame({
    id: 'costcodle', name: 'Costcodle', url: 'https://costcodle.com', emoji: '🛒',
    re: /Costcodle\s*#?\s*([\d,]+)\s+([1-6X])\/6/i,
  }),
  guessGame({
    id: 'bandle', name: 'Bandle', url: 'https://bandle.app', emoji: '🎸',
    weak: true,   // a short share: one line with no grid or link is marked unverified
    re: /Bandle\s*#\s*([\d,]+)\s+([1-6X])\/6/i,
  }),
  {
    id: 'contexto', name: 'Contexto', url: 'https://contexto.me', emoji: '🧠',
    type: 'count', unit: 'guesses', higherBetter: false,
    hint: 'Paste the share text, e.g. "I played contexto.me #123 and got it in 45 guesses". Each hint counts as 10 guesses.',
    weak: true,
    parse(t) {
      const m = t.match(/contexto[^#]*#\s*(\d+)[\s\S]*?(\d+)\s+guess/i);
      if (!m || /gave up|give up/i.test(t)) return null;   // a give-up isn't a solve
      // Hints are free in Contexto, so without a cost the best score would go to whoever took the most.
      const hints = Number(t.match(/(\d+)\s+hints?\b/i)?.[1] ?? 0);
      return { puzzleNo: Number(m[1]), score: Number(m[2]) + hints * 10 };
    },
  },
  guessGame({
    id: 'nerdle', name: 'Nerdle', url: 'https://nerdlegame.com', emoji: '🧮',
    re: /nerdle(?:game)?\s+([\d,]+)\s+([1-6X])\/6/i,
  }),
  guessGame({
    id: 'flagle', name: 'Flagle', url: 'https://www.flagle.io', emoji: '🏁',
    re: /Flagle\s*#\s*([\d,]+)[^\n]*?([1-6X])\/6/i,
  }),
  {
    id: 'quordle', name: 'Quordle', url: 'https://www.merriam-webster.com/games/quordle', emoji: '🔠',
    type: 'count', unit: 'total', higherBetter: false,
    hint: 'Paste the share text (Daily Quordle … and the four number squares)',
    parse(t) {
      const p = t.match(/Daily Quordle\s+([\d,]+)/i);
      if (!p) return null;
      // Four words: the number of guesses each took, or 🟥 for a miss (counted as 10).
      const marks = [...t.matchAll(/([1-9])\uFE0F?\u20E3|🟥/gu)].slice(0, 4);
      if (marks.length !== 4) return null;
      return { puzzleNo: num(p[1]), score: marks.reduce((a, m) => a + (m[1] ? Number(m[1]) : 10), 0) };
    },
  },
  {
    id: 'globle', name: 'Globle', url: 'https://globle-game.com', emoji: '🌐',
    weak: true,   // a short share: one line with no grid or link is marked unverified
    type: 'count', unit: 'guesses', higherBetter: false, epoch: DATE_EPOCH,
    hint: 'Paste the share text (ends with the squares and "= 5")',
    parse(t) {
      if (!/🌎[^\n]*🌍/u.test(t)) return null;
      const m = t.match(/=\s*(\d{1,3})\s*$/m);
      if (!m) return null;
      // Globle has no puzzle number, but its share carries the date ("Dec 12, 2026"): that day is the puzzle.
      const d = t.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2}),? (\d{4})\b/);
      const iso = d ? `${d[3]}-${String('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(d[1]) / 3 + 1).padStart(2, '0')}-${d[2].padStart(2, '0')}` : null;
      return { puzzleNo: iso && isDate(iso) ? dateNo(iso) : null, score: Number(m[1]) };
    },
  },
  {
    id: 'travle', name: 'Travle', url: 'https://travle.earth', emoji: '🧭',
    weak: true,   // a short share: one line with no grid or link is marked unverified
    type: 'count', unit: 'extra', higherBetter: false,
    hint: 'Paste the share text, e.g. "#travle #700 +2"',
    parse(t) {
      const m = t.match(/#travle\s+#(\d+)\s+(?:\+(\d{1,2})|\(\d+ away\))/i);
      if (!m) return null;
      return { puzzleNo: Number(m[1]), score: m[2] === undefined ? 20 : Number(m[2]) }; // not finished counts as 20
    },
  },
  {
    id: 'guessthegame', name: 'GuessThe.Game', url: 'https://guessthe.game', emoji: '🎮',
    type: 'guesses', max: 6, higherBetter: false,
    hint: 'Paste the share text (#GuessTheGame #… and the coloured squares)',
    parse(t) {
      const p = t.match(/#?GuessTheGame\s*#\s*([\d,]+)/i);
      if (!p) return null;
      const sq = chars(t).filter((c) => c === '🟥' || c === '🟨' || c === '🟩');
      if (sq.length === 0) return null;
      const hit = sq.indexOf('🟩');
      return { puzzleNo: num(p[1]), score: hit === -1 ? 7 : hit + 1 };
    },
  },
  {
    // Share text built by hunchdaily.com: "Hunch Daily Balance It #42" / "367/500" / five coloured squares, one a round /
    // a link carrying the day and the score again. Day 1 was 2026-10-10 (the game's own script counts from that date).
    id: 'balance-it', name: 'Balance It', url: 'https://hunchdaily.com/balance-game/', emoji: '⚖️',
    type: 'points', max: 500, higherBetter: true, epoch: { date: '2026-10-10', no: 1 },
    hint: 'Paste your Hunch Daily Balance It result, e.g. "Hunch Daily Balance It #42 367/500" with the squares and link',
    parse(t) {
      const m = t.match(/Hunch\s*Daily\s*Balance\s*It\s*#\s*(\d{1,5})\s*\r?\n\s*(\d{1,3})\s*\/\s*500\b/i);
      if (!m) return null;
      const day = Number(m[1]), score = Number(m[2]);
      if (score > 500) return null;
      const sq = chars(t.slice(m.index + m[0].length)).filter((c) => /[🟥🟧🟨🟩🟦🟪⬛⬜]/u.test(c));
      if (sq.length !== 5) return null;
      // The link must name the same day and score (an edited score no longer matches it).
      const link = t.match(/hunchdaily\.com\/balance-game\/daily\/?\?day=(\d+)&s=(\d+)/i);
      if (!link || Number(link[1]) !== day || Number(link[2]) !== score) return null;
      return { puzzleNo: day, score };
    },
  },
  pipsGame('Easy', '🟢'),
  pipsGame('Medium', '🟡'),
  pipsGame('Hard', '🔴'),
  {
    // Share text built by chainle.io: "Chainle #87 · 2,858 🔗", "Beat 44% of players", then one coloured square
    // per link of the chain. Higher score wins. The squares must be there so a hand-typed line is not enough.
    id: 'chainle', name: 'Chainle', url: 'https://chainle.io', emoji: '🔗',
    type: 'points', higherBetter: true, epoch: { date: '2026-11-14', no: 87 },
    hint: 'Paste the share text, e.g. "Chainle #87 · 2,858 🔗" with the coloured squares',
    parse(t) {
      const m = t.match(/Chainle\s*#\s*([\d,]+)\s*[·•|:\-–—]?\s*([\d,]+)\s*🔗/iu);
      if (!m) return null;
      const sq = chars(t.slice(m.index + m[0].length)).filter((c) => /[🟥🟧🟨🟩🟦🟪🟫⬛⬜]/u.test(c));
      if (sq.length < 3 || sq.length > 12) return null;
      const score = num(m[2]);
      return score > 0 && score < 1e6 ? { puzzleNo: num(m[1]), score } : null;
    },
  },
  {
    // Share text built by playchartered.com: "Chartered · December 2 · 195/500", then the parts, e.g.
    // "🕰️ 75/225 · 📍120/225 · Bonus 0/50", then "Can you beat me?" and a link. Only the total out of 500 counts.
    // Another build of the site puts the total first: "195/500 · Chartered · December 2" with
    // "Where 120 · When 75 · Bonus 0". The date has no year, so the nearest one to today is used.
    id: 'chartered', name: 'Chartered', url: 'https://playchartered.com/', emoji: '⚓',
    type: 'points', max: 500, higherBetter: true, epoch: DATE_EPOCH,
    hint: 'Paste your Chartered result, e.g. "Chartered · December 2 · 195/500" with the line of parts',
    parse(t) {
      const sep = '[ \\t]*[·•|\\-–—][ \\t]*';
      const date = '([A-Za-z]{3,9})[ \\t]+(\\d{1,2})';
      const a = t.match(new RegExp(`^\\s*Chartered${sep}${date}${sep}(\\d{1,3})[ \\t]*\\/[ \\t]*500[ \\t]*$`, 'imu'));
      const b = a ? null : t.match(new RegExp(`^\\s*(\\d{1,3})[ \\t]*\\/[ \\t]*500${sep}Chartered${sep}${date}[ \\t]*$`, 'imu'));
      if (!a && !b) return null;
      const [mon, day, total] = a ? [a[1], a[2], a[3]] : [b[2], b[3], b[1]];
      const score = Number(total);
      if (score > 500) return null;
      // The parts line must add up to the total, so a typed-over total no longer matches.
      const rest = t.slice((a ?? b).index + (a ?? b)[0].length);
      const line = rest.split(/\r?\n/).map((l) => l.trim()).find((l) => l) ?? '';
      const parts = [...line.matchAll(/(?:🕰️?|📍|Where|When|Bonus)[ \t]*(\d{1,3})(?:[ \t]*\/[ \t]*\d{1,3})?/gu)].map((p) => Number(p[1]));
      if (parts.length !== 3 || parts.reduce((x, y) => x + y, 0) !== score) return null;
      const month = MONTHS.indexOf(mon.slice(0, 3).toLowerCase());
      if (month < 0) return null;
      const now = new Date();
      const y = now.getUTCFullYear();
      const iso = [y - 1, y, y + 1]
        .map((yr) => `${yr}-${String(month + 1).padStart(2, '0')}-${day.padStart(2, '0')}`)
        .filter(isDate)
        .sort((p, q) => Math.abs(Date.parse(p) - now) - Math.abs(Date.parse(q) - now))[0];
      return iso ? { puzzleNo: dateNo(iso), score } : null;
    },
  },
  {
    // Share text built by dartle.net: "Dartle #65 " and then one of "🎯 100 in 2 darts" (bullseye, " (redeemed!)" when
    // won on the redemption shot), "💥 bust on dart 3" (over 100 scores 0), "87, stood with 1 left" or "87 in 3 darts",
    // then a row of one mark per dart (🟥 🟨 🟩 🎯 💥, ⚪ unthrown, 🔥/❌ redemption) and a link. Target 100, higher wins.
    // Archive puzzles say "(archive)" and don't count.
    id: 'dartle', name: 'Dartle', url: 'https://dartle.net/', emoji: '🎯',
    type: 'points', max: 100, higherBetter: true, epoch: { date: '2026-09-29', no: 1 },
    hint: 'Paste your Dartle result, e.g. "Dartle #65 🎯 100 in 2 darts" with the row of darts',
    parse(t) {
      const m = t.match(/^\s*Dartle\s*#\s*(\d{1,5})[ \t]+(?:🎯[ \t]*(\d{1,3})[ \t]+in[ \t]+[1-3][ \t]+darts?(?:[ \t]*\(redeemed!\))?|💥[ \t]*bust on dart [1-3](?:, redemption missed)?|(\d{1,3}),[ \t]*stood with [0-2] left|(\d{1,3})[ \t]+in[ \t]+[1-3][ \t]+darts?)[ \t]*$/imu);
      if (!m) return null;
      const score = Number(m[2] ?? m[3] ?? m[4] ?? 0);
      if (score > 100 || (m[2] && score !== 100)) return null;
      const row = chars(t.slice(m.index + m[0].length).split(/\r?\n/).map((l) => l.trim()).find((l) => l) ?? '');
      if (row.length < 3 || row.length > 4 || !row.every((c) => /[🟥🟨🟩🎯💥⚪🔥❌]/u.test(c))) return null;
      return { puzzleNo: Number(m[1]), score };
    },
  },
  {
    // Share text built by peakle.net: "Peakle #55 ⛰️ 4 steps (1,200 m)" ("🏔️ Topped out!" in place of ⛰️ at the
    // summit), then 🟩 per step climbed, a 🟥 for the fall or 🏔️ for the top, and a link. 300 m a step, so the steps
    // are the score. Higher is better.
    id: 'peakle', name: 'Peakle', url: 'https://peakle.net/', emoji: '⛰️',
    type: 'count', unit: 'steps', higherBetter: true, epoch: { date: '2026-10-09', no: 1 },
    hint: 'Paste your Peakle result, e.g. "Peakle #55 ⛰️ 4 steps (1,200 m)" with the squares',
    parse(t) {
      const m = t.match(/^\s*Peakle\s*#\s*(\d{1,5})[ \t]*(?:⛰️?|🏔️?[ \t]*Topped out!)[ \t]*(\d{1,3})[ \t]+steps?[ \t]*\((\d{1,3}(?:,\d{3})*|\d+)[ \t]*m\)[ \t]*$/imu);
      if (!m) return null;
      const steps = Number(m[2]);
      if (num(m[3]) !== steps * 300) return null;
      const row = chars(t.slice(m.index + m[0].length).split(/\r?\n/).map((l) => l.trim()).find((l) => l) ?? '');
      const greens = row.filter((c) => c === '🟩').length;
      if (greens !== steps || row.filter((c) => !['🟩', '🟥', '🏔'].includes(c)).length) return null;
      return { puzzleNo: Number(m[1]), score: steps };
    },
  },
  ...EXTRA_GAMES,
];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g]));

export const builtin = (id) => BY_ID[id] ?? null;
export const isCustomId = (id) => /^c\d+$/.test(id);

export function customToGame(row) {
  return {
    id: 'c' + row.id, name: row.name, url: row.url, emoji: '🎲', type: 'custom',
    unit: row.unit, higherBetter: row.higher_better, custom: true, createdBy: row.created_by,
  };
}

// "1 mistake", "1 hint", "1 guess": units are stored plural.
const SINGULAR = { mistakes: 'mistake', hints: 'hint', guesses: 'guess' };
const singular = (unit) => SINGULAR[unit] ?? unit ?? '';

export function formatScore(game, score) {
  if (score === null || score === undefined) return '–';
  if (!game) return String(score);
  if (game.show) return game.show(Number(score));
  const n = Math.round(score * 100) / 100;
  switch (game.type) {
    case 'factor': return `${n.toLocaleString('en-GB')}×`;
    case 'par': return n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`;
    case 'guesses': return score > game.max ? `X/${game.max}` : `${n}/${game.max}`;
    case 'stars': return score < 0 ? `X/${game.max}` : `${n}/${game.max}`;
    case 'time': {
      const s = Math.round(score), pad = (x) => String(x).padStart(2, '0');
      return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
    }
    case 'points': return game.max ? `${n.toLocaleString('en-GB')}/${game.max.toLocaleString('en-GB')}` : `${n}`;
    default:
      if (game.unit === 'm' && n >= 10000) return `${(n / 1000).toLocaleString('en-GB', { maximumFractionDigits: 1 })} km`;
      return `${n.toLocaleString('en-GB')} ${n === 1 ? singular(game.unit) : game.unit ?? ''}`.trim();
  }
}

// Averages lose the "/6" suffix so 3.42 doesn't read as a real result.
export function formatAvg(game, avg) {
  if (avg === null || avg === undefined || game.mixed) return '–';
  if (game.type === 'time') return formatScore(game, avg);
  if (game.type === 'par') return formatScore(game, Number(avg.toFixed(1)));
  if (game.type === 'factor') return formatScore(game, Number(avg.toFixed(avg < 10 ? 2 : 1)));
  const places = Math.abs(avg) >= 100 ? 0 : Math.abs(avg) >= 10 ? 1 : 2;
  return Number(avg.toFixed(places)).toLocaleString('en-GB');
}

// Manual entry: "4", "X", "1:23" depending on the game. Returns a number or null.
export function parseManual(game, input) {
  const s = String(input ?? '').trim().replace(/×$/, '');
  if (!s || game.pasteOnly) return null;
  if (game.type === 'guesses' && /^x$/i.test(s)) return game.max + 1;
  if (game.type === 'stars') return /^x$/i.test(s) ? -1 : /^\d$/.test(s) && Number(s) <= game.max ? Number(s) : null;
  if (game.type === 'par') return /^e$/i.test(s) ? 0 : /^[+-]?\d{1,2}$/.test(s) ? Number(s) : null;
  let v;
  // Times: m:ss or h:mm:ss (seconds and minutes under 60), or a whole number of seconds; never 0.
  if (game.type === 'time') {
    const h = s.match(/^(?:(\d+):)?(\d+):([0-5]\d)$/);
    if (h && (h[1] === undefined || Number(h[2]) < 60)) v = Number(h[1] ?? 0) * 3600 + Number(h[2]) * 60 + Number(h[3]);
    else if (/^\d+$/.test(s)) v = Number(s);
    else return null;
    return v > 0 && v <= 1e7 ? v : null;
  }
  const t = s.match(/^(\d+):(\d{2})$/);
  if (t) v = Number(t[1]) * 60 + Number(t[2]);
  else if (/^\d+(\.\d+)?$/.test(s.replace(/,/g, ''))) v = Number(s.replace(/,/g, ''));
  else return null;
  if (game.type === 'guesses' && (v < 1 || v > game.max || !Number.isInteger(v))) return null;
  if (game.max && game.type !== 'guesses' && v > game.max) return null;
  if (game.whole && !Number.isInteger(v)) return null;
  if (v < 0 || v > 1e7) return null;
  if (game.step && v % game.step) return null;
  return v;
}

// What a typed score looks like, for the hand-entry box and its error message.
export function manualHint(g) {
  if (g.type === 'guesses') return `Guesses (1–${g.max}, or X)`;
  if (g.type === 'time') return 'Time, e.g. 1:23';
  if (g.type === 'factor') return 'Score, e.g. 14.1';
  if (g.type === 'par') return 'Score to par, e.g. -3, E or +2';
  if (g.type === 'points') return `Score (0–${g.max}${g.step ? `, in steps of ${g.step}` : ''})`;
  if (g.type === 'stars') return `Stars (0–${g.max}, or X)`;
  return `Score (${g.unit})`;
}

// The date a numbered puzzle belongs to, where that is known.
export function puzzleDate(game, puzzleNo) {
  if (!game.epoch || puzzleNo === null || puzzleNo === undefined) return null;
  return addDays(game.epoch.date, puzzleNo - game.epoch.no);
}

// The puzzle number this game should have on a given date, where that is known.
export function expectedPuzzle(game, date) {
  if (!game.epoch) return null;
  return game.epoch.no + daysBetween(game.epoch.date, date);
}

// Work out which game a pasted result belongs to. Returns { game, puzzleNo, score } or null.
export function detectGame(text) {
  for (const game of GAMES) {
    const parsed = game.parse?.(text);
    if (parsed) return { game, ...parsed };
  }
  return null;
}

// The emoji grid from a pasted result (the coloured squares people banter about): the lines that are only
// emoji and symbols, no words or numbers. Up to 8 lines, each cut to 24 characters.
export function gridOf(raw) {
  if (!raw) return null;
  const lines = String(raw).split('\n').map((l) => l.trim())
    .filter((l) => l && !/[\p{L}\p{N}]/u.test(l.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')) && /\p{Extended_Pictographic}|[\u2B1B\u2B1C\u25A0-\u25FF]/u.test(l));
  if (!lines.length) return null;
  return lines.slice(0, 8).map((l) => [...l].slice(0, 24).join('')).join('\n');
}
