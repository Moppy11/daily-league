import test from 'node:test';
import assert from 'node:assert/strict';
import { builtin, formatScore, parseManual, detectGame } from '../lib/games.js';
import { daysBetween } from '../lib/dates.js';

const p = (id, t) => builtin(id).parse(t);
const dn = (iso) => daysBetween('2020-01-01', iso);

// Each share below is built the way the game's own code builds it (see lib/games-extra.js).
const SHARES = {
  minellion: ['Minellion #42\n147 blocks · Deepslate (Ancient City)\n🟫🟩🟨🟧🟥🟪🟩\nhttps://minellion.io', { puzzleNo: 42, score: 147 }],
  kegillion: ['Kegillion #42: 320 pts · 3 day streak\n🟫🟩🟨🟧🟥🟪⬛', { puzzleNo: 42, score: 320 }],
  curryillion: ['Curryillion #42 🏀\n⬛⬜🟩🟦🟪🟥🟥\n350/700 · 🔥4\ncurryillion.com', { puzzleNo: 42, score: 350 }],
  'rarest-answer': ['Rarest Answer Game · Daily Rare #30 · doubled Q7\n🟨🟩🟦⬜⬛🟩🟨\n523/800 · 5-day streak\nhttps://rarestanswergame.com/?ref=share', { puzzleNo: 30, score: 523 }],
  waffle: ['#waffle1234 3/5\n\n🟩🟩🟩🟩🟩\n🟩⬜⭐⬜🟩\n🟩🟩⭐🟩🟩\n⭐⬜🟩⬜🟩\n🟩🟩🟩🟩🟩\n\n🔥 streak: 12\n🥉 #wafflebronzeteam\nwafflegame.net', { puzzleNo: 1234, score: 3 }],
  octordle: ['Daily Octordle #1234\n8️⃣4️⃣\n🔟5️⃣\n6️⃣🕚\n3️⃣7️⃣\nScore: 54', { puzzleNo: 1234, score: 54 }],
  dordle: ['Daily Dordle 0123 4&6/7\n⬜🟨⬜⬜⬜ ⬜⬜⬜🟨⬜\n⬜🟩🟩⬜⬜ ⬜⬜🟨⬜⬜\n🟩🟩🟩⬜🟩 ⬜🟨🟨⬜⬜\n🟩🟩🟩🟩🟩 ⬜⬜🟩🟨⬜\n⬛⬛⬛⬛⬛ 🟩🟩🟩⬜🟩\n⬛⬛⬛⬛⬛ 🟩🟩🟩🟩🟩\nzaratustra.itch.io/dordle', { puzzleNo: 123, score: 10 }],
  semantle: ['Semantle #1784\n✅ 154 Guesses\n🔝 Guess #42\n🥈 812/1000\n💡 0 hints\nsemantle.com', { puzzleNo: 1784, score: 154 }],
  hexcodle: ["I got Hexcodle #612 in 3! Score: 87%\n\n⬆️⬇️✅⬇️⬆️✅\n✅✅✅✅✅✅\n\nhttps://hexcodle.com", { puzzleNo: 612, score: 87 }],
  spotle: ['Spotle.io #123\n\n📅👥📈🚻💽🌎\n🟨⬜⬜🟩⬜⬜\n🟩🟩🟨🟩🟩⬜\n🟩🟩🟩🟩🟩🟩', { puzzleNo: 123, score: 3 }],
  heardle: ['Heardle #264\n\n🔈🟥🟩⬜⬜⬜⬜\n\nheardle.xyz', { puzzleNo: 264, score: 2 }],
  'melodle-easy': ['#Melodle easy 123 🎶\n🟩🟨⬜⬜🟪\n🟩🟩🟩🟩🟩\n\n#Melodle hard 123 🎶\n🟩🟩🟩🟩🟩🎉\nhttps://melodle.yesmeno.com', { puzzleNo: 123, score: 2 }],
  'melodle-hard': ['#Melodle easy 123 🎶\n🟩🟨⬜⬜🟪\n🟩🟩🟩🟩🟩\n\n#Melodle hard 123 🎶\n🟩🟩🟩🟩🟩🎉\nhttps://melodle.yesmeno.com', { puzzleNo: 123, score: 1 }],
  wheretaken: ['📷 #WhereTaken🌎 #500 (18.12.2026) 4/6 🟦⬜⬜⬜⬜ 🟦🟨⬜⬜⬜', { puzzleNo: dn('2026-12-18'), score: 4 }],
  maptap: ['www.maptap.gg December 18\n🎯 94 ✅ 88 🟡 61 🎯 97 ❌ 12\nFinal score: 843', { score: 843 }],
  pantrydle: ['Pantrydle 2026-12-18 3/8\n⬜🟨⬆️⬜\n🟩🟨⬇️🟩\n🟩🟩🟩🟩\npantrydle.com', { puzzleNo: dn('2026-12-18'), score: 3 }],
  chronophoto: ["I got a score of 3412 on today's Chronophoto: Dec 18, 2026\nRound 1: 1000✅\nRound 2: 812\nRound 3: 0❌\nRound 4: 900\nRound 5: 700\nhttps://www.chronophoto.app/?mode=daily", { puzzleNo: dn('2026-12-18'), score: 3412 }],
  redactle: ['I solved Redactle #1234 in 34 guesses with an accuracy of 62% and a time of 05:12. Play at https://redactle.net', { puzzleNo: 1234, score: 34 }],
  quizle: ['🧩 Quizle – Dec 18, 2026\n\n🎬 Movies 🟩🟩🟥\n🌍 Geography 🟩🟥🟥\n🔬 Science 🟩🟩🟩\n\nScore: 6/9', { puzzleNo: dn('2026-12-18'), score: 6 }],
  emovi: ['#Emovi 🎬 #123\n🦁👑🌅\n🟥🟩⬜\nhttps://emovi.teuteuf.fr', { puzzleNo: 123, score: 2 }],
  elementle: ['#Elementle 🧪\n12/18/2026\n⬆️⬜⬜\n⬇️🟨⬜\n🎉🟩🟩\n3/8 (100%)\nhttps://elementlegame.com', { puzzleNo: dn('2026-12-18'), score: 3 }],
  birdle: ['Birdle 123 2026-12-18\n\n⬜🟨⬜⬜\n🟩🟩🟨⬜\n🟩🟩🟩🟩\nhttps://birdle.us', { puzzleNo: dn('2026-12-18'), score: 3 }],
  loldle: ['I found #LoLdle champion #1234 in classic mode in 4 shots (easy)\nhttps://loldle.net', { puzzleNo: 1234, score: 4 }],
  pokedle: ["I've completed all the modes of #Pokedle #987 today:\r\n❓ Classic: 5\r\n🃏 Card: 2\r\n📄 Description: 3 ✓\r\n👤 Silhouette: 1", { puzzleNo: 987, score: 5 }],
  minecraftle: ['Minecraftle 2026-12-18 2/10\n⬜🟨⬜\n⬜🟩⬜\n⬜⬜⬜\n\n🟩🟩🟩\n🟩🟩🟩\n🟩🟩🟩', { puzzleNo: dn('2026-12-18'), score: 2 }],
};

test('every new game reads its own share text, and detectGame finds the right game', () => {
  for (const [id, [share, want]] of Object.entries(SHARES)) {
    const got = p(id, share);
    assert.ok(got, `${id} should read its share`);
    for (const [k, v] of Object.entries(want)) assert.equal(got[k], v, `${id} ${k}`);
    if (!id.startsWith('melodle-hard')) assert.equal(detectGame(share)?.game.id, id, `${id} detected as itself`);
  }
});

test('edited or wrong-mode pastes are refused', () => {
  const bad = {
    kegillion: 'Kegillion: 320 pts\n🟫🟩🟨🟧🟥🟪⬛',                                  // unlimited, no number
    curryillion: SHARES.curryillion[0].replace('350/700', '450/700'),                // squares no longer add up
    'rarest-answer': SHARES['rarest-answer'][0].replace(' · doubled', ' (no timer) · doubled'),
    waffle: SHARES.waffle[0].replace('3/5', '5/5'),                                  // stars don't match
    octordle: SHARES.octordle[0].replace('Score: 54', 'Score: 44'),
    dordle: SHARES.dordle[0].replace('4&6/7', '4&3/7'),
    spotle: 'Spotle.io #123\n\n📅👥📈🚻💽🌎\n🟩🟩🟩🟩🟩🟩\n🟩🟩🟨🟩🟩⬜',
    heardle: 'Heardle #264\n\n🟩🟥⬜⬜⬜⬜',
    'melodle-easy': '#Melodle easy 123 🎶\n🟩🟨⬜⬜🟪',                                  // never solved
    chronophoto: SHARES.chronophoto[0].replace('Round 2: 812', 'Round 2: 912'),
    emovi: '#Emovi 🎬 #123\n🦁\n🟩🟥⬜',
    elementle: SHARES.elementle[0].replace('3/8', '2/8'),
    minecraftle: SHARES.minecraftle[0].replace('2/10', '1/10'),
    semantle: 'Semantle #1784\n❌ 154 Guesses',
    redactle: 'I gave up on Redactle #1234 after 34 guesses.',
    loldle: 'I found #LoLdle champion #1234 with a quote in 2 shots',
  };
  for (const [id, share] of Object.entries(bad)) assert.equal(p(id, share), null, `${id} should refuse`);
});

test('misses and fails score below every solve', () => {
  assert.equal(p('waffle', '#waffle1234 X/5\n\n🟩🟩⬛🟩🟩\n🟩⬜⬛⬜🟩\n🟩🟩🟩🟩🟩\n⬛⬜🟩⬜🟩\n🟩🟩🟩🟩🟩').score, -1);
  assert.equal(p('heardle', 'Heardle #264\n\n🟥🟥🟥🟥🟥🟥').score, 7);
  assert.equal(p('wheretaken', '📷 #WhereTaken🌎 #500 (18.12.2026) X/6').score, 7);
  assert.equal(p('emovi', '#Emovi 🎬 #123\n🦁\n🟥🟥🟥').score, 4);
  assert.equal(p('dordle', 'Daily Dordle 0123 X&5/7\n' + '⬜⬜⬜⬜⬜ ⬜⬜⬜⬜⬜\n'.repeat(7)).score, 13);
  assert.equal(p('hexcodle', "I didn't get Hexcodle #612 :( Score: 40%\n\n⬆️").score, 40);
});

test('Waffle stars: display and manual entry', () => {
  const w = builtin('waffle');
  assert.equal(formatScore(w, 3), '3/5');
  assert.equal(formatScore(w, -1), 'X/5');
  assert.equal(parseManual(w, 'X'), -1);
  assert.equal(parseManual(w, '4'), 4);
  assert.equal(parseManual(w, '6'), null);
});

test('Athleticle: each event ranks its own way, and shows as the game shows it', () => {
  const g = builtin('athleticle');
  const s = (line, no = 17) => g.parse(`Athleticle #${no}\n${line}\nhttps://athleticle.com`)?.score ?? null;
  const today = s('Archery 🥇 28 pts · 20.8 cm from center');
  assert.equal(g.parse('Athleticle #17\nArchery 🥇 28 pts · 20.8 cm from center\nhttps://athleticle.com').puzzleNo, 17);
  assert.equal(formatScore(g, today), 'Archery: 28 pts · 20.8 cm');
  assert.equal(detectGame('Athleticle #17\nArchery 🥇 28 pts · 20.8 cm from center').game.id, 'athleticle');
  // Archery: points, then closer to the center.
  const archery = ['Archery 28 pts · 3.1 cm from center', 'Archery 🥇 28 pts · 20.8 cm from center', 'Archery 28 pts', 'Archery 🥈 27 pts · 1.0 cm from center', 'Archery No score'].map((l) => s(l));
  assert.deepEqual([...archery].sort((a, b) => b - a), archery);
  // 100m and slalom: faster wins; javelin and high jump: further wins; a foul or false start is last.
  const sprint = ['100m 🥇 10.52s', '100m 10.521s', '100m 11.04s', '100m False start'].map((l) => s(l));
  assert.deepEqual([...sprint].sort((a, b) => b - a), sprint);
  const jav = ['Javelin 🌍 82.47m', 'Javelin 64.10m', 'Javelin Foul'].map((l) => s(l));
  assert.deepEqual([...jav].sort((a, b) => b - a), jav);
  assert.ok(s('Slalom Skiing 48.31s') > s('Slalom Skiing 52.00s'));
  assert.ok(s('High Jump 2.15m') > s('High Jump 1.90m'));
  assert.equal(formatScore(g, s('100m 10.52s')), '100m: 10.52s');
  assert.equal(formatScore(g, s('Javelin Foul')), 'Javelin: Foul');
  // Wrong unit, an event we don't know yet, or a broken result line: refused.
  for (const bad of ['100m 10.52m', 'Shot Put 18.20m', 'Archery 28', 'Javelin 82m']) assert.equal(s(bad), null, bad);
  // Paste only: there is no hand-entered Athleticle result.
  assert.equal(parseManual(g, '28'), null);
});

test('Athleticle High Jump: height, then the take-off angle nearest 45° breaks a tie', () => {
  const g = builtin('athleticle');
  const s = (line) => g.parse(`Athleticle #19\n${line}\nhttps://athleticle.com`)?.score ?? null;
  // The share that was refused on 2026-12-20, once Athleticle added the angle.
  assert.equal(g.parse('Athleticle #19\nHigh Jump 🥈 2.28m · 45.22°\nhttps://athleticle.com').puzzleNo, 19);
  assert.equal(formatScore(g, s('High Jump 🥈 2.28m · 45.22°')), 'High Jump: 2.28m · 0.22° off 45°');
  const order = ['High Jump 2.31m · 39.00°', 'High Jump 2.28m · 44.90°', 'High Jump 🥈 2.28m · 45.22°', 'High Jump 2.28m · 47.10°',
    'High Jump 2.28m', 'High Jump 2.15m · 45.00°', 'High Jump No height'].map(s);
  assert.ok(order.every((x) => x !== null));
  assert.deepEqual([...order].sort((a, b) => b - a), order);
  assert.equal(s('High Jump 2.28m · 45.22 cm'), null);
  // A tiebreak added later to another event doesn't stop the result posting; the result itself still ranks.
  assert.ok(s('Javelin 82.47m · 38.5°') > s('Javelin 64.10m'));
  assert.equal(s('100m 10.52s · 0.143 s reaction'), s('100m 10.52s'));
});
