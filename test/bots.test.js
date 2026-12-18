import test from 'node:test';
import assert from 'node:assert/strict';
import { botScore, botHour, BOT_NAMES } from '../lib/bots.js';
import { addDays } from '../lib/dates.js';

test('practice players score on a bell curve around 320, never above 600', () => {
  const all = [];
  for (const n of BOT_NAMES) for (let i = 0; i < 300; i++) all.push(botScore(n, addDays('2026-01-01', i)));
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  const sorted = [...all].sort((a, b) => a - b), median = sorted[sorted.length >> 1];
  assert.ok(Math.abs(mean - 320) < 10, `mean ${mean}`);
  assert.ok(Math.abs(median - 320) < 15, `median ${median}`);
  assert.ok(Math.max(...all) <= 600 && Math.min(...all) >= 40);
  assert.ok(all.every((s) => s % 5 === 0));
  assert.equal(botScore('Sam', '2026-12-01'), botScore('Sam', '2026-12-01'));   // fixed once worked out
  const h = botHour('Sam', '2026-12-01'); assert.ok(h >= 7 && h <= 21);
});

test('the open league scores 125/115/108/102, then 96 down to 1 for 100 places; other leagues keep 10/7/5', async () => {
  const { rankDay, standings, OPEN_POINTS } = await import('../lib/points.js');
  const entries = Array.from({ length: 30 }, (_, i) => ({ user_id: i + 1, score: 600 - i * 10 }));
  const open = rankDay(entries, true, 1, OPEN_POINTS);
  assert.deepEqual([1, 2, 3, 24, 25, 30].map((u) => open.get(u).points), [125, 115, 108, 77, 76, 71]);
  const normal = rankDay(entries, true);
  assert.deepEqual([1, 2, 3, 7].map((u) => normal.get(u).points), [10, 7, 5, 1]);
  const games = { k: { id: 'k', higherBetter: true } };
  const rows = standings(entries.slice(0, 3).map((e) => ({ ...e, game_id: 'k', play_date: '2026-12-01' })), games,
    [1, 2, 3].map((id) => ({ id })), { points: OPEN_POINTS });
  assert.deepEqual(rows.map((r) => r.total), [125, 115, 108]);
});
