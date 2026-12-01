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
