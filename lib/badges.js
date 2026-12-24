// Badges shown on a player's stats page, worked out from their results.
import { addDays, weekStart } from './dates.js';
import { rankDay, standings, withPositions, leaders } from './points.js';
import { countsOn } from './stretch.js';

function longestRun(dates) {
  let best = 0, run = 0, prev = null;
  for (const d of [...new Set(dates)].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

// Did this player win every game of a league on some day (at least two games, each against someone)?
function cleanSweep(userId, leagues) {
  for (const l of leagues) {
    const byDay = {};
    for (const s of l.scores) ((byDay[s.play_date] ??= {})[s.game_id] ??= []).push(s);
    for (const games of Object.values(byDay)) {
      const ids = Object.keys(games);
      if (ids.length < 2 || ids.length < Object.keys(l.games).length) continue;
      const swept = ids.every((gid) => games[gid].length > 1 && rankDay(games[gid], l.games[gid].higherBetter).get(userId)?.rank === 1);
      if (swept) return true;
    }
  }
  return false;
}

export const BADGES = [
  { id: 'streak7', emoji: '🔥', name: 'Week Warrior', desc: 'Post a result seven days in a row' },
  { id: 'streak30', emoji: '🌋', name: 'Unstoppable', desc: 'Post a result thirty days in a row' },
  { id: 'weekwin', emoji: '🏆', name: 'Week Winner', desc: 'Win a week in a league' },
  { id: 'weekwin5', emoji: '👑', name: 'Serial Winner', desc: 'Win five weeks' },
  { id: 'sweep', emoji: '🧹', name: 'Clean Sweep', desc: 'Win every game in a league on the same day' },
  { id: 'century', emoji: '💯', name: 'Century', desc: 'Post 100 results' },
  { id: 'allround', emoji: '🧩', name: 'All-rounder', desc: 'Play five different games' },
  { id: 'krill700', emoji: '🌟', name: 'One in a Krillion', desc: 'Get a One in a Krillion 🌟 on any Krillion dive' },
  { id: 'krill450', emoji: '🦐', name: 'Trench Dweller', desc: 'Score 450 or more on Krillion' },
  { id: 'wordle2', emoji: '🟩', name: 'Mind Reader', desc: 'Solve Wordle in two guesses or fewer' },
  { id: 'holes5', emoji: '⛳', name: 'Sniper', desc: 'Finish Daily Holes five under par or better' },
  { id: 'fermi2', emoji: '🧪', name: 'Napkin Maths', desc: 'Score 2× or better on Fermi' },
  // Krillion
  { id: 'krillperfect', emoji: '🌌', name: 'Seven Stars', desc: 'A perfect 700 on Krillion: all seven 🌟' },
  { id: 'krillstars', emoji: '✨', name: 'Star Collector', desc: 'Collect 25 🌟 across your Krillion dives' },
  { id: 'krilldeep', emoji: '🦑', name: 'Deep Diver', desc: 'A Krillion dive with no 🫧, 🤡 or ⬛' },
  { id: 'krillclown', emoji: '🤡', name: 'Full Clown', desc: 'Three or more 🤡 in one Krillion dive' },
  { id: 'krillcomeback', emoji: '📈', name: 'Comeback Kid', desc: 'Beat your own Krillion average by 150 or more' },
  // League and friends
  { id: 'bridesmaid', emoji: '🥈', name: 'Bridesmaid', desc: 'Finish a week 2nd three times' },
  { id: 'giantkiller', emoji: '🎯', name: 'Giant Killer', desc: "Beat that week's winner in a game on 10 different days" },
  { id: 'spoon', emoji: '🥄', name: 'Wooden Spoon', desc: 'Finish a week last (three or more players)' },
  { id: 'laughs', emoji: '😂', name: 'Laughing Stock', desc: 'Get 5 😂 on one of your all-time lows' },
  { id: 'tied', emoji: '🤝', name: 'Tied Up', desc: 'Share 1st place in a game with someone' },
  { id: 'hcaphero', emoji: '⚖️', name: 'Handicap Hero', desc: 'Win a week on the Handicap table while starting behind' },
  // Habit
  { id: 'earlybird', emoji: '🌅', name: 'Early Bird', desc: 'Post a result before 8am on 7 different days' },
  { id: 'nightowl', emoji: '🦉', name: 'Night Owl', desc: 'Post a result between 11pm and midnight on 7 different days' },
  { id: 'fullhouse', emoji: '📅', name: 'Full House', desc: "Post every one of a league's games on the same day" },
  { id: 'days100', emoji: '🗓️', name: '100 Club', desc: 'Post results on 100 different days' },
  // Other games
  { id: 'chainle3k', emoji: '🔗', name: 'Chain Master', desc: 'Score 3,000 or more on Chainle' },
  { id: 'timelord', emoji: '🕰️', name: 'Time Lord', desc: 'Score 45,000 or more on TimeGuessr' },
  { id: 'skyhigh', emoji: '🎈', name: 'Sky High', desc: 'Climb 10 km or more on Noillirk' },
  { id: 'kaboom', emoji: '💥', name: 'Kaboom', desc: 'Get 7/7 on Kabloom' },
  { id: 'flawless', emoji: '🟪', name: 'Flawless', desc: 'Solve Connections with no mistakes' },
];

// How many of an emoji are in a pasted share.
const count = (raw, emoji) => (raw ? raw.split(emoji).length - 1 : 0);

// Week-by-week facts from the player's leagues: 2nd places, last places, handicap wins, days they beat that
// week's winner, shared 1st places in a game, and days they posted every game a league counted.
function leagueFacts(userId, leagues, today) {
  const f = { seconds: 0, spoons: 0, hcapWins: 0, giantDays: new Set(), tied: false, fullHouse: false };
  const thisWeek = weekStart(today);
  for (const l of leagues) {
    const weeks = [...new Set(l.scores.map((s) => weekStart(s.play_date)))].filter((w) => w < thisWeek);
    for (const w of weeks) {
      const end = addDays(w, 6);
      const inWeek = l.scores.filter((s) => s.play_date >= w && s.play_date <= end);
      const table = withPositions(standings(inWeek, l.games, l.members, l.opts.win).filter((r) => r.played));
      const me = table.find((r) => r.user.id === userId);
      if (me && me.pos === 2) f.seconds++;
      if (me && table.length >= 3 && me.pos === table.at(-1).pos && me.pos > 1) f.spoons++;
      if (l.league.handicap_on && (l.handicaps?.[w]?.[userId] ?? 0) < 0) {
        const h = standings(inWeek, l.games, l.members, l.opts.hcap).filter((r) => r.played);
        if (h.length > 1 && leaders(h).some((r) => r.user.id === userId)) f.hcapWins++;
      }
      // Days this player beat that week's winner in a game.
      const champs = new Set(leaders(table).map((r) => r.user.id));
      if (champs.has(userId)) continue;
      const groups = {};
      for (const s of inWeek) ((groups[s.play_date + '|' + s.game_id] ??= [])).push(s);
      for (const [key, entries] of Object.entries(groups)) {
        const g = l.games[entries[0].game_id];
        if (!g || !entries.some((e) => e.user_id === userId)) continue;
        const ranks = rankDay(entries, g.higherBetter);
        const mine = ranks.get(userId).rank;
        if (entries.some((e) => champs.has(e.user_id) && ranks.get(e.user_id).rank > mine)) f.giantDays.add(key.split('|')[0]);
      }
    }
    // Shared 1st place in a game, and days with every counting game posted.
    const byDay = {};
    for (const s of l.scores) ((byDay[s.play_date] ??= {})[s.game_id] ??= []).push(s);
    for (const [day, games] of Object.entries(byDay)) {
      for (const [gid, entries] of Object.entries(games)) {
        const g = l.games[gid];
        if (!g || entries.length < 2 || !entries.some((e) => e.user_id === userId)) continue;
        const ranks = rankDay(entries, g.higherBetter);
        if (ranks.get(userId).rank === 1 && entries.filter((e) => ranks.get(e.user_id).rank === 1).length > 1) f.tied = true;
      }
      const counting = Object.keys(l.games).filter((gid) => {
        return countsOn(l.plan?.[gid], day);
      });
      if (counting.length >= 2 && counting.every((gid) => games[gid]?.some((e) => e.user_id === userId))) f.fullHouse = true;
    }
  }
  return f;
}

// A Krillion result with at least one 🌟 (a One in a Krillion). The pasted share shows it; for a result typed by
// hand, any score over 595 must include one, since seven 🏮 (85 each) is the most you can get without a star.
const krillionStar = (s) => s.game_id === 'krillion' && (s.star || Number(s.score) > 595);

// scores: this player's results (with `star`: their pasted share has a 🌟; `raw`: the pasted Krillion share;
// `hour` and `posted_day`: when they posted it, in their own time zone); leagues: loadLeague() data for their
// leagues; weekWins: total weeks won; extra: { today, maxLaughs } (the most 😂 on one of their all-time lows).
export function earnedBadges(userId, scores, leagues, weekWins, extra = {}) {
  const run = longestRun(scores.map((s) => s.play_date));
  const has = (game, test) => scores.some((s) => s.game_id === game && test(s.score));
  const earned = {
    streak7: run >= 7, streak30: run >= 30,
    weekwin: weekWins >= 1, weekwin5: weekWins >= 5,
    sweep: cleanSweep(userId, leagues),
    century: scores.length >= 100,
    allround: new Set(scores.map((s) => s.game_id)).size >= 5,
    krill700: scores.some(krillionStar), krill450: has('krillion', (v) => v >= 450),
    wordle2: has('wordle', (v) => v <= 2), holes5: has('dailyholes', (v) => v <= -5), fermi2: has('fermi', (v) => v <= 2),
  };
  // Krillion, from the pasted shares (a typed result has no emoji row)
  const krill = scores.filter((s) => s.game_id === 'krillion');
  earned.krillperfect = krill.some((s) => Number(s.score) >= 700);
  earned.krillstars = krill.reduce((n, s) => n + count(s.raw, '🌟'), 0) >= 25;
  earned.krilldeep = krill.some((s) => s.raw && ['🌟', '🏮', '🦑', '🐟'].reduce((n, e) => n + count(s.raw, e), 0) === 7);
  earned.krillclown = krill.some((s) => count(s.raw, '🤡') >= 3);
  earned.krillcomeback = krill.some((s, i) => {
    if (i < 5) return false;                                  // an average needs a few dives first
    const avg = krill.slice(0, i).reduce((a, b) => a + Number(b.score), 0) / i;
    return Number(s.score) >= avg + 150;
  });
  // Leagues and friends
  const f = leagueFacts(userId, leagues, extra.today ?? scores.at(-1)?.play_date ?? '9999-12-31');
  earned.bridesmaid = f.seconds >= 3;
  earned.spoon = f.spoons >= 1;
  earned.hcaphero = f.hcapWins >= 1;
  earned.giantkiller = f.giantDays.size >= 10;
  earned.tied = f.tied;
  earned.fullhouse = f.fullHouse;
  earned.laughs = (extra.maxLaughs ?? 0) >= 5;
  // Habit
  const daysWhere = (test) => new Set(scores.filter((s) => s.hour != null && test(s.hour)).map((s) => s.posted_day)).size;
  earned.earlybird = daysWhere((h) => h < 8) >= 7;
  earned.nightowl = daysWhere((h) => h === 23) >= 7;
  earned.days100 = new Set(scores.map((s) => s.play_date)).size >= 100;
  // Other games
  earned.chainle3k = has('chainle', (v) => v >= 3000);
  earned.timelord = has('timeguessr', (v) => v >= 45000);
  earned.skyhigh = has('noillirk', (v) => v >= 10000);
  earned.kaboom = has('kabloom', (v) => v >= 7);
  earned.flawless = has('connections', (v) => v === 0);
  // How far along the counting badges are ("Week Warrior 4/7"). Streaks count the current run (today or yesterday).
  const dates = new Set(scores.map((s) => s.play_date));
  let cur = 0;
  for (let d = dates.has(extra.today) ? extra.today : addDays(extra.today ?? '9999-12-31', -1); dates.has(d); d = addDays(d, -1)) cur++;
  const progress = {
    streak7: [cur, 7], streak30: [cur, 30], weekwin5: [weekWins, 5], century: [scores.length, 100],
    allround: [new Set(scores.map((s) => s.game_id)).size, 5], krillstars: [krill.reduce((n, s) => n + count(s.raw, '🌟'), 0), 25],
    bridesmaid: [f.seconds, 3], giantkiller: [f.giantDays.size, 10], earlybird: [daysWhere((h) => h < 8), 7],
    nightowl: [daysWhere((h) => h === 23), 7], days100: [dates.size, 100],
  };
  return BADGES.map((b) => ({ ...b, earned: !!earned[b.id], progress: !earned[b.id] && progress[b.id] && progress[b.id][0] > 0 ? progress[b.id] : null }));
}
