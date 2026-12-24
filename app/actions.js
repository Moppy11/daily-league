'use server';

import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { randomBytes, createHash } from 'node:crypto';
import { emailEnabled, validEmail, sendEmail, siteUrl, escapeHtml } from '@/lib/email';
import { q, q1 } from '@/lib/db';
import { createSession, destroySession, requireUser, userToday, gamesByIds, validZone, canSee } from '@/lib/auth';
import { GAMES, parseManual, manualHint, expectedPuzzle, puzzleDate, detectGame } from '@/lib/games';
import { addDays, todayIn, prettyDate, weekStart, daysBetween } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { signFlash } from '@/lib/flash';
import { REACTIONS } from '@/lib/reactions';
import { joinOpenLeague, openRank, addToOpen, OPEN_MAX } from '@/lib/open';
import { scheduleLeagueGames, NOT_REMOVED, postImpact } from '@/lib/league';
import { ordinal } from '@/lib/points';
import { announceNewBadges } from '@/lib/newbadges';
import { after } from 'next/server';
import { sendPush } from '@/lib/push';
import { checkMoments } from '@/lib/moments';
import { openBallotWeek, ballot, resolveTie, MAX_GAMES } from '@/lib/votes';
import { formatScore } from '@/lib/games';
import { safePath } from '@/lib/safepath';
import { isAdminName } from '@/lib/admin';
import { clientIp, tooMany, noteAttempt } from '@/lib/ratelimit';

// Compared against when no account matches, so a wrong username takes as long as a wrong password.
const DUMMY_HASH = '$2a$10$i1QLFdNghR5Zgncdqxak8.z.okP/e7a/iKC/KIjCaBFWIGhOeCRo2';
const SLOW_DOWN = 'Too many tries. Wait 15 minutes and try again.';

const str = (fd, k) => String(fd.get(k) ?? '').trim();

function fail(path, msg) {
  redirect(`${path}${path.includes('?') ? '&' : '?'}err=${encodeURIComponent(msg)}&s=${signFlash(msg)}`);
}
function ok(path, msg) {
  redirect(msg ? `${path}${path.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}&s=${signFlash(msg)}` : path);
}
// Only allow redirects back into this site.
const safeNext = safePath;

/* ---------- landing page demo ---------- */

// Reads a pasted result for the front page's "try it" box. Nothing is saved and no account is needed.
export async function previewResult(text) {
  const found = detectGame(String(text ?? '').slice(0, 2000));
  if (!found) return { ok: false };
  const { game, puzzleNo, score } = found;
  const expected = expectedPuzzle(game, await userToday());
  const isToday = puzzleNo === null || expected === null ? null : Math.abs(puzzleNo - expected) <= 1;
  const rank = isToday === false ? null : await openRank(game.id, score, game.higherBetter, puzzleDate(game, puzzleNo) ?? await userToday()).catch(() => null);
  if (rank) rank.near = rank.near.map((r) => ({ ...r, score: formatScore(game, r.score) }));
  return { ok: true, id: game.id, name: game.name, emoji: game.emoji, score: formatScore(game, score), puzzleNo: game.epoch?.date === '2020-01-01' ? null : puzzleNo, higherBetter: game.higherBetter, isToday, rank };
}

/* ---------- accounts ---------- */

export async function signup(fd) {
  // People often type their name ("Mia Smith"): that becomes the username mia_smith, and "Mia Smith" is what
  // friends see. Only a username and password are asked for; an email can be added in settings for resets.
  const typed = str(fd, 'username').replace(/^@/, '').slice(0, 40);
  const username = typed.toLowerCase().replace(/[\s.-]+/g, '_');
  const display = str(fd, 'display_name') || (/[\sA-Z]/.test(typed) ? typed.replace(/\s+/g, ' ') : username);
  const email = str(fd, 'email').toLowerCase();
  const password = String(fd.get('password') ?? '');
  const next = safeNext(str(fd, 'next'));
  const paste = String(fd.get('paste') ?? '').slice(0, 2000).trim();
  const back = `/signup?next=${encodeURIComponent(next)}&u=${encodeURIComponent(typed)}`;   // keeps what they typed
  // A handful of new accounts an hour from one address is plenty for a family sharing wifi.
  const ip = await clientIp();
  if (await tooMany(`signup:${ip}`, 8, 60)) fail(back, 'Too many new accounts from here. Try again in an hour.');
  if (username.length < 3 || username.length > 20) fail(back, 'Usernames are 3 to 20 characters long.');
  if (!/^[a-z0-9_]+$/.test(username)) fail(back, 'Usernames can only use letters, numbers and _ (no emoji or symbols).');
  const taken = `@${username} is taken. Try another, or log in if it's yours.`;
  if (isAdminName(username)) fail(back, taken);
  // Email is optional: it's only used to reset a forgotten password.
  if (email && !validEmail(email)) fail(back, 'Enter a valid email address, or leave it empty.');
  if (password.length < 8) fail(back, 'Password must be at least 8 characters.');
  if (display.length > 30) fail(back, 'Display name is too long.');
  if (await q1('select 1 from users where username = $1', [username])) fail(back, taken);
  const emailTaken = 'An account already uses that email. Log in, or reset your password from the log-in page.';
  if (email && await q1('select 1 from users where lower(email) = $1', [email])) fail(back, emailTaken);
  await noteAttempt(`signup:${ip}`);
  const hash = await bcrypt.hash(password, 10);
  const user = await q1(
    'insert into users (username, display_name, pass_hash, email) values ($1, $2, $3, $4) on conflict do nothing returning id, username, display_name',
    [username, display, hash, email || null]
  );
  // Someone else took the username or email in the moment between the checks and the insert.
  if (!user) fail(back, (await q1('select 1 from users where username = $1', [username])) ? taken : emailTaken);
  await createSession(user.id);
  // Announcements made before they joined aren't news to them.
  await q(`insert into user_flags (user_id, key) values ($1, 'news:handicap') on conflict do nothing`, [user.id]);
  const today = await userToday();
  // Signing up from an invite link: join that league straight away, rather than landing back on the invite.
  const invite = next.match(/^\/join\/([a-z0-9]{4,40})$/i);
  let to = next, inviteName = '';
  if (invite) {
    const league = await q1('select id, name, owner_id from leagues where code = $1 and not is_open', [invite[1].toLowerCase()]);
    if (league) {
      await q('insert into league_members (league_id, user_id, joined_on) values ($1, $2, $3) on conflict do nothing', [league.id, user.id, today]);
      await notify([league.owner_id], { kind: 'join', link: `/leagues/${league.id}`, body: `${user.display_name} joined ${league.name}` });
      to = `/leagues/${league.id}`;
      inviteName = league.name;
    }
  }
  // Everyone also joins the open league, so there's someone to be ranked against from the first result.
  const open = await joinOpenLeague(user.id, today);
  const loginNote = username !== typed ? ` You log in as @${username}.` : '';
  // A result pasted on the landing page before signing up is posted now (a problem with it never loses the account).
  if (paste) {
    const found = detectGame(paste);
    if (found) {
      const pf = new FormData();
      pf.set('game', found.game.id); pf.set('text', paste);
      pf.set('edited', fd.get('paste_edited') === '0' ? '0' : '1');   // typed or changed on the front page: marked
      const saved = await recordScore(user, pf, to);
      if (!invite && open && next === '/') to = `/leagues/${open.id}`;   // straight to where it ranks
      ok(to, `Welcome! Your ${saved.game.name} ${formatScore(saved.game, saved.score)} is saved and ranked.${loginNote}`);
    }
  }
  ok(to, (inviteName ? `Welcome to ${inviteName}! Post a result below: results count from today.`
    : open ? 'Welcome! You\'re in The Krillion Open: post today\'s results below to get ranked.'
    : 'Welcome! Pick the games you play to get started.') + loginNote);
}

export async function login(fd) {
  const username = str(fd, 'username').toLowerCase();
  const password = String(fd.get('password') ?? '');
  const next = safeNext(str(fd, 'next'));
  // Either the username or the email address works.
  const back = `/login?next=${encodeURIComponent(next)}`;
  // 10 wrong passwords for one account, or 30 from one address, in 15 minutes and it waits.
  const ip = await clientIp();
  if (await tooMany(`login:${username}`, 10, 15) || await tooMany(`login-ip:${ip}`, 30, 15)) fail(back, SLOW_DOWN);
  const user = await q1('select id, pass_hash from users where username = $1 or lower(email) = $1', [username]);
  if (!(await bcrypt.compare(password, user?.pass_hash ?? DUMMY_HASH)) || !user) {
    await noteAttempt(`login:${username}`); await noteAttempt(`login-ip:${ip}`);
    fail(back, 'Wrong username, email or password.');
  }
  await createSession(user.id);
  // A result pasted on the front page ("Save my rank") by someone who already has an account is posted now.
  const paste = String(fd.get('paste') ?? '').slice(0, 2000);
  const found = paste ? detectGame(paste) : null;
  if (found) {
    const me = await q1('select * from users where id = $1', [user.id]);
    const pf = new FormData();
    pf.set('game', found.game.id); pf.set('text', paste);
    pf.set('edited', fd.get('paste_edited') === '0' ? '0' : '1');
    const saved = await recordScore(me, pf, next);
    ok(next, `Welcome back! Your ${saved.game.name} ${formatScore(saved.game, saved.score)} is saved and ranked.`);
  }
  redirect(next);
}

/* ---------- email and reset links ---------- */

const tokenHash = (t) => createHash('sha256').update(t).digest('hex');

// Email a one-hour reset link. The reply is the same whether or not the account exists or has an email,
// so the form can't be used to find out who has an account.
export async function requestReset(fd) {
  const who = str(fd, 'who').toLowerCase().replace(/^@/, '');
  if (!emailEnabled()) fail('/forgot', "Reset by email isn't switched on yet. Use a recovery code instead.");
  if (!who) fail('/forgot', 'Enter your username or email.');
  const user = await q1('select id, username, email from users where (username = $1 or lower(email) = $1) and email is not null', [who]);
  if (user) {
    const recent = await q1(`select count(*) as n from password_resets where user_id = $1 and created_at > now() - interval '1 hour'`, [user.id]);
    if (recent.n < 3) {
      const token = randomBytes(32).toString('base64url');
      await q(`insert into password_resets (token_hash, user_id, expires) values ($1, $2, now() + interval '1 hour')`, [tokenHash(token), user.id]);
      await q(`delete from password_resets where expires < now() - interval '1 day'`);
      const link = `${await siteUrl()}/reset/${token}`;
      await sendEmail({
        to: user.email,
        subject: 'Reset your Daily League password',
        text: `Hi ${user.username},\n\nUse this link to choose a new Daily League password. It works once, for the next hour:\n\n${link}\n\nIf you didn't ask for this, you can ignore this email; your password hasn't changed.`,
        html: `<p>Hi ${escapeHtml(user.username)},</p><p>Use this link to choose a new Daily League password. It works once, for the next hour:</p>`
          + `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#2f6bff;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Reset my password</a></p>`
          + `<p style="color:#666">If you didn't ask for this, you can ignore this email; your password hasn't changed.</p>`,
      });
    }
  }
  ok('/forgot', "If that account has an email address, a reset link is on its way. Check your inbox (and spam folder); the link works for one hour.");
}

export async function resetWithLink(fd) {
  const token = str(fd, 'token');
  const back = `/reset/${encodeURIComponent(token)}`;
  const password = String(fd.get('password') ?? '');
  if (password.length < 8) fail(back, 'Password must be at least 8 characters.');
  // Used and checked in one step, so a link can never work twice.
  const row = await q1(
    `update password_resets set used_at = now() where token_hash = $1 and used_at is null and expires > now() returning user_id`,
    [tokenHash(token)]
  );
  if (!row) fail('/forgot', 'That reset link has expired or already been used. Ask for a new one.');
  await q('update users set pass_hash = $1 where id = $2', [await bcrypt.hash(password, 10), row.user_id]);
  await q('delete from sessions where user_id = $1', [row.user_id]);
  await q('update password_resets set used_at = now() where user_id = $1 and used_at is null', [row.user_id]);
  await createSession(row.user_id);
  ok('/', 'Password changed. You are logged in.');
}

export async function setEmail(fd) {
  const user = await requireUser();
  const email = str(fd, 'email').toLowerCase();
  const row = await q1('select pass_hash from users where id = $1', [user.id]);
  if (!validEmail(email)) fail('/settings', 'Enter a valid email address.');
  if (await tooMany(`pw:${user.id}`, 5, 15)) fail('/settings', SLOW_DOWN);
  if (!(await bcrypt.compare(String(fd.get('password') ?? ''), row.pass_hash))) { await noteAttempt(`pw:${user.id}`); fail('/settings', 'Wrong password. Your email was not changed.'); }
  if (await q1('select 1 from users where lower(email) = $1 and id <> $2', [email, user.id])) fail('/settings', 'Another account already uses that email.');
  await q('update users set email = $1 where id = $2', [email, user.id]);
  ok('/settings', 'Email saved.');
}

// The name everyone sees in tables and chat. No password needed.
export async function setDisplayName(fd) {
  const user = await requireUser();
  const name = str(fd, 'display_name').replace(/\s+/g, ' ');
  if (name.length < 1 || name.length > 30) fail('/settings', 'Display name must be 1–30 characters.');
  await q('update users set display_name = $1 where id = $2', [name, user.id]);
  revalidatePath('/', 'layout');
  ok('/settings', 'Display name saved.');
}

// The @username used to log in and in profile links. Needs the password, like changing email.
export async function setUsername(fd) {
  const user = await requireUser();
  const username = str(fd, 'username').toLowerCase().replace(/^@/, '');
  const row = await q1('select pass_hash from users where id = $1', [user.id]);
  if (username === user.username) fail('/settings', 'That is already your username.');
  if (!/^[a-z0-9_]{3,20}$/.test(username)) fail('/settings', 'Username must be 3–20 letters, numbers or underscores.');
  if (await tooMany(`pw:${user.id}`, 5, 15)) fail('/settings', SLOW_DOWN);
  if (!(await bcrypt.compare(String(fd.get('password') ?? ''), row.pass_hash))) { await noteAttempt(`pw:${user.id}`); fail('/settings', 'Wrong password. Your username was not changed.'); }
  // The site admin dashboard is tied to usernames, so admin names can't be taken or given up here.
  const admins = (process.env.ADMIN_USERNAMES ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (admins.includes(user.username)) fail('/settings', 'Your username opens the admin dashboard. Change ADMIN_USERNAMES in Vercel first, then change it here.');
  if (admins.includes(username)) fail('/settings', 'That username is taken.');
  // Two people taking the same name at the same moment: the second hits the unique index, which means "taken".
  // A display name that was just the old username follows it.
  const res = await q(`update users set username = $1, display_name = case when display_name = username then $1 else display_name end
    where id = $2 and not exists (select 1 from users where username = $1) returning id`, [username, user.id])
    .catch((e) => { if (e.code === '23505') return []; throw e; });
  if (!res.length) fail('/settings', 'That username is taken.');
  revalidatePath('/', 'layout');
  ok('/settings', `Username changed to @${username}. Use it next time you log in.`);
}

// One-time code for resetting a forgotten password. Shown once; only its hash is kept.
// It needs the current password, so someone holding an unlocked phone can't make a code and use it to take over.
export async function createRecoveryCode(_prev, fd) {
  const user = await requireUser();
  const row = await q1('select pass_hash from users where id = $1', [user.id]);
  if (await tooMany(`pw:${user.id}`, 5, 15)) return { error: SLOW_DOWN };
  if (!(await bcrypt.compare(String(fd?.get('password') ?? ''), row.pass_hash))) { await noteAttempt(`pw:${user.id}`); return { error: 'Wrong password. No new code was made.' }; }
  const code = randomBytes(10).toString('hex').match(/.{4}/g).join('-');
  await q('update users set recovery_hash = $1 where id = $2', [await bcrypt.hash(code, 10), user.id]);
  await notify([user.id], { kind: 'account', link: '/settings', body: 'A new recovery code was made for your account. If that wasn\'t you, change your password now.' });
  return { code };
}

export async function resetPassword(fd) {
  const username = str(fd, 'username').toLowerCase();
  const code = str(fd, 'code').toLowerCase().replace(/\s/g, '');
  const password = String(fd.get('password') ?? '');
  if (password.length < 8) fail('/reset', 'Password must be at least 8 characters.');
  const ip = await clientIp();
  if (await tooMany(`reset:${username}`, 5, 15) || await tooMany(`reset-ip:${ip}`, 20, 15)) fail('/reset', SLOW_DOWN);
  const user = await q1('select id, recovery_hash from users where username = $1', [username]);
  // Same message whether the username or the code is wrong.
  if (!(await bcrypt.compare(code, user?.recovery_hash ?? DUMMY_HASH)) || !user?.recovery_hash) {
    await noteAttempt(`reset:${username}`); await noteAttempt(`reset-ip:${ip}`);
    fail('/reset', 'That username and recovery code don\'t match.');
  }
  await q('update users set pass_hash = $1, recovery_hash = null where id = $2', [await bcrypt.hash(password, 10), user.id]);
  await q('delete from sessions where user_id = $1', [user.id]);
  await createSession(user.id);
  await notify([user.id], { kind: 'account', link: '/settings', body: 'Password reset. Your recovery code has been used, so create a new one.' });
  redirect('/');
}

// Which notifications reach the player's phone: the evening reminder (on unless turned off) and every
// result posted in their leagues (off unless turned on). Kept as flags on the account.
export async function setPushPrefs(fd) {
  const user = await requireUser();
  const set = async (key, on) => on
    ? q('insert into user_flags (user_id, key) values ($1, $2) on conflict do nothing', [user.id, key])
    : q('delete from user_flags where user_id = $1 and key = $2', [user.id, key]);
  await set('push:no-reminder', !fd.get('reminder'));
  await set('push:scores', !!fd.get('scores'));
  for (const k of ['chat', 'reaction', 'nudge', 'winner', 'friend', 'duel']) await set(`push:no-${k}`, !fd.get(k));
  ok('/settings', 'Notification settings saved.');
}

export async function deleteAccount(fd) {
  const user = await requireUser();
  const row = await q1('select pass_hash from users where id = $1', [user.id]);
  if (await tooMany(`pw:${user.id}`, 5, 15)) fail('/settings', SLOW_DOWN);
  if (!(await bcrypt.compare(String(fd.get('password') ?? ''), row.pass_hash))) { await noteAttempt(`pw:${user.id}`); fail('/settings', 'Wrong password. Your account was not deleted.'); }
  // Leagues this player runs pass to their longest-standing other member; empty ones close.
  const owned = await q('select id from leagues where owner_id = $1', [user.id]);
  for (const l of owned) {
    const heir = await q1(`select m.user_id from league_members m join users u on u.id = m.user_id
      where m.league_id = $1 and m.user_id <> $2 and not u.is_bot order by m.joined_at limit 1`, [l.id, user.id]);
    if (heir) await q('update leagues set owner_id = $1 where id = $2', [heir.user_id, l.id]);
  }
  await q('delete from users where id = $1', [user.id]);
  await destroySession();
  redirect('/');
}

export async function logout() {
  await destroySession();
  redirect('/login');
}

/* ---------- games ---------- */

export async function toggleGame(fd) {
  const user = await requireUser();
  const id = str(fd, 'game');
  const games = await gamesByIds([id]);
  if (!games[id]) fail('/games', 'Unknown game.');
  // "Playing" means it's on your Today page: picked by you, or played by one of your leagues and not turned off.
  const playing = await q1(
    `select 1 where exists (select 1 from user_games where user_id = $1 and game_id = $2)
       or (exists (select 1 from league_games g join league_members m on m.league_id = g.league_id
                   where m.user_id = $1 and g.game_id = $2 and ${NOT_REMOVED})
           and not exists (select 1 from hidden_games where user_id = $1 and game_id = $2))`,
    [user.id, id]
  );
  if (playing) {
    await q('delete from user_games where user_id = $1 and game_id = $2', [user.id, id]);
    await q('insert into hidden_games (user_id, game_id) values ($1, $2) on conflict do nothing', [user.id, id]);
  } else {
    await q('insert into user_games (user_id, game_id) values ($1, $2) on conflict do nothing', [user.id, id]);
    await q('delete from hidden_games where user_id = $1 and game_id = $2', [user.id, id]);
  }
  revalidatePath('/');
  revalidatePath('/games');
}

export async function createCustomGame(fd) {
  const user = await requireUser();
  const name = str(fd, 'name');
  let url = str(fd, 'url');
  const unit = str(fd, 'unit') || 'pts';
  const higher = str(fd, 'direction') === 'higher';
  if (name.length < 2 || name.length > 40) fail('/games', 'Give the game a name (2–40 characters).');
  if (unit.length > 12) fail('/games', 'Unit is too long.');
  if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  if (url.length > 200) fail('/games', 'Link is too long.');
  const row = await q1(
    'insert into custom_games (name, url, higher_better, unit, created_by) values ($1, $2, $3, $4, $5) returning id',
    [name, url || null, higher, unit, user.id]
  );
  await q('insert into user_games (user_id, game_id) values ($1, $2)', [user.id, 'c' + row.id]);
  ok('/games', `${name} added.`);
}

export async function submitScore(fd) {
  const user = await requireUser();
  const back = safeNext(fd.get('back'));
  const { game, date, today, impacts } = await recordScore(user, fd, back);
  ok(back, (date === today ? `${game.name} saved.` : `${game.name} saved for ${prettyDate(date)}.`) + impactLine(impacts));
}

// The one paste box on Today: work out which game it is, then post it as that game.
export async function submitAny(fd) {
  const user = await requireUser();
  const back = safeNext(fd.get('back') || '/');
  const text = String(fd.get('text') ?? '').slice(0, 2000).trim();
  if (!text) fail(back, 'Paste a result first: tap Share in the game, then paste here.');
  const found = detectGame(text);
  if (!found) fail(back, "That doesn't look like a result from a game we know. Paste it under the game below, or type the score there.");
  const pf = new FormData();
  pf.set('game', found.game.id); pf.set('text', text); pf.set('edited', fd.get('edited') ?? '1');
  const { game, date, today, impacts } = await recordScore(user, pf, back);
  ok(back, (date === today ? `${game.name} saved.` : `${game.name} saved for ${prettyDate(date)}.`) + impactLine(impacts));
}

// Check and save a result for this player; on a problem, go back to `back` with the reason.
async function recordScore(user, fd, back) {
  const id = str(fd, 'game');
  const text = String(fd.get('text') ?? '').slice(0, 2000).trim();
  const manualInput = str(fd, 'manual');
  const game = (await gamesByIds([id]))[id];
  if (!game) fail(back, 'Unknown game.');

  // The day is the player's local day (from the zone kept on their account, which can't be switched back and
  // forth), but never more than a day away from UTC.
  const today = user.tz && validZone(user.tz) ? todayIn(user.tz) : await userToday();
  let date = today;
  const utc = todayIn('UTC');
  if (date < addDays(utc, -1) || date > addDays(utc, 1)) fail(back, 'Your device date looks wrong.');

  let score = null, puzzleNo = null, manual = false, flagged = false;
  if (text && game.parse) {
    const parsed = game.parse(text);
    const other = !parsed ? detectGame(text) : null;
    if (other && other.game.id !== game.id) fail(back, `That's a ${other.game.name} result, not ${game.name}. Post it under ${other.game.name}.`);
    if (!parsed) fail(back, `That isn't a complete ${game.name} result. Use the game's Share button and paste everything it copies, unedited.`);
    ({ score, puzzleNo } = parsed);
    // The paste box reports when the pasted text was changed before posting; such results count but are marked.
    if (fd.get('edited') === '1') manual = true;
    // Games whose share is short enough to type: unless it carries a link to the game itself, or the game's
    // grid (3+ lines), it is marked unverified too.
    const host = (() => { try { return new URL(game.url).hostname.replace(/^www\./, ''); } catch { return null; } })();
    const linked = host && new RegExp(`https?://(?:[a-z0-9-]+\\.)*${host.replace(/\./g, '\\.')}`, 'i').test(text);
    if (game.weak && !linked && text.split('\n').filter((l) => l.trim()).length < 3) manual = true;
  } else {
    score = parseManual(game, manualInput);
    if (score === null && !String(manualInput ?? '').trim()) fail(back, game.pasteOnly || game.parse
      ? `Paste your ${game.name} result first: tap Share in the game, then paste it in the box.`
      : `Type your ${game.name} score first.`);
    if (score === null) fail(back, `That isn't a ${game.name} score. Type it like this: ${manualHint(game)}.`);
    manual = true;
  }
  // Games with no share text (Kabloom) need their picture with the score, so the league can check it.
  let proof = null;
  if (game.proofRequired) {
    const file = fd.get('image');
    if (!file || typeof file.arrayBuffer !== 'function' || !file.size) fail(back, `Add the ${game.name} picture with your score: it's the only proof there is.`);
    if (file.size > 900_000) fail(back, 'That picture is too large.');
    proof = Buffer.from(await file.arrayBuffer());
    if (proof.length < 100 || proof[0] !== 0xff || proof[1] !== 0xd8) fail(back, 'That file isn\'t a picture.');
    manual = false;                       // typing the score in is the only way for this game, so it isn't marked
  }

  if (puzzleNo !== null) {
    // Reject results from a different day's puzzle.
    const expected = expectedPuzzle(game, today);
    if (expected !== null && Math.abs(puzzleNo - expected) > 1) {
      fail(back, `That ${game.name} result isn't from today's puzzle.`);
    }
    // File the result under the day its puzzle belongs to, so a league always compares the same puzzle.
    date = puzzleDate(game, puzzleNo) ?? today;
    // A week is over once the next one has started: last Sunday's puzzle can't be added on Monday, after the board
    // and the weekly winner have been seen.
    if (weekStart(date) < weekStart(today) && date < addDays(today, -1)) fail(back, `That's last week's ${game.name}. The week has finished, so it can't be added now.`);
    // Where the puzzle number can't be worked out, compare with what others posted today.
    if (expected === null) {
      const other = await q1(
        `select puzzle_no from scores where game_id = $1 and play_date = $2 and puzzle_no is not null
         group by puzzle_no order by count(*) desc limit 1`,
        [id, date]
      );
      if (other && Math.abs(other.puzzle_no - puzzleNo) > 1) flagged = true;
      // Also against the player's own last result for this game: the number should have moved on by the days since.
      const prev = await q1(
        `select puzzle_no, play_date::text as play_date from scores where user_id = $1 and game_id = $2 and puzzle_no is not null
         order by play_date desc limit 1`, [user.id, id]);
      if (prev && Math.abs(prev.puzzle_no + daysBetween(prev.play_date, date) - puzzleNo) > 1) flagged = true;
    }
    const reused = await q1(
      'select 1 from scores where user_id = $1 and game_id = $2 and puzzle_no = $3',
      [user.id, id, puzzleNo]
    );
    if (reused) fail(back, `You've already submitted ${game.name} ${game.epoch?.date === '2020-01-01' ? `for ${prettyDate(puzzleDate(game, puzzleNo))}` : `#${puzzleNo}`}.`);   // dated games have no real number
  }

  const res = await q(
    `insert into scores (user_id, game_id, play_date, score, puzzle_no, raw, manual, flagged)
     values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (user_id, game_id, play_date) do nothing returning id`,
    [user.id, id, date, score, puzzleNo, text || null, manual, flagged]
  );
  if (!res.length) fail(back, `You've already submitted ${game.name} for ${date === today ? 'today' : prettyDate(date)}. Scores are locked once posted.`);
  if (proof) await q(`insert into proofs (score_id, mime, data) values ($1, 'image/jpeg', $2)`, [res[0].id, proof]);
  await q('insert into user_games (user_id, game_id) values ($1, $2) on conflict do nothing', [user.id, id]);
  await q('delete from hidden_games where user_id = $1 and game_id = $2', [user.id, id]); // posting a game turns it back on
  // What it did in each league that counts this game: shown to the player, put in each friends' league chat,
  // and sent to league-mates with where it stands. (A failure here never loses the saved result.)
  const leagueRows = await q(
    `select m.league_id from league_members m
     join league_games g on g.league_id = m.league_id and g.game_id = $2 and ${NOT_REMOVED}
     join leagues lo on lo.id = m.league_id where m.user_id = $1 order by lo.is_open, m.league_id`, [user.id, id]);
  const impacts = [];
  for (const { league_id } of leagueRows) {
    try { const i = await postImpact(league_id, user.id, res[0].id, today); if (i) impacts.push(i); } catch (e) { console.error('impact', e); }
  }
  const told = new Set();
  const mark = manual ? (text ? ' (not verified)' : ' (entered by hand)') : '';
  for (const i of impacts.filter((x) => !x.league.is_open)) {
    const place = date === today && i.rank ? ` · ${ordinal(i.rank)} so far` : '';
    await q(`insert into league_messages (league_id, user_id, kind, body, game_id) values ($1, $2, 'result', $3, $4)`,
      [i.league.id, user.id, `${formatScore(game, score)}${place}${mark}`, id]);
    // Each league-mate hears once, from the first league they share.
    const mates = (await q('select user_id from league_members where league_id = $1 and user_id <> $2', [i.league.id, user.id]))
      .map((r) => r.user_id).filter((u) => !told.has(u));
    mates.forEach((u) => told.add(u));
    await notify(mates, { kind: 'score', link: `/leagues/${i.league.id}`,
      body: `${user.display_name} posted ${game.name}: ${formatScore(game, score)}${place}${mark}` });
  }
  // Personal bests and worsts, and league records: pop-ups (a failure here never loses the saved result).
  try { await checkMoments(user, game, res[0].id, Number(score), date, today); } catch (e) { console.error('moments', e); }
  // New badges are announced in the league chats once the reply has gone (it takes a moment to work out).
  after(async () => { try { await announceNewBadges(user, today); } catch (e) { console.error('badges', e); } });
  return { game, date, today, score, impacts };
}

// "1st in The Group Chat · +10 pts · up 2 places": what a new result did, for the message after posting.
function impactLine(impacts) {
  const i = impacts.find((x) => !x.league.is_open) ?? impacts[0];
  if (!i || !i.rank) return '';
  const moved = i.was && i.pos && i.was !== i.pos
    ? (i.pos < i.was ? ` · up ${i.was - i.pos} place${i.was - i.pos === 1 ? '' : 's'} to ${ordinal(i.pos)}` : ` · down to ${ordinal(i.pos)}`)
    : i.pos ? ` · ${ordinal(i.pos)} this week` : '';
  return ` ${ordinal(i.rank)} of ${i.of} in ${i.league.name} so far · +${i.points} pts${moved}.`;
}

/* ---------- the weekly games vote ---------- */

export async function castVote(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league')), gameId = str(fd, 'game'), vote = str(fd, 'vote');
  const path = `/leagues/${id}/vote`;
  const league = await membership(id, user.id);
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  if (league.is_open) fail(`/leagues/${id}`, 'The open league has no chat, game votes or reminders.');
  const week = openBallotWeek(await userToday());
  if (!week) fail(path, 'Voting is open from Friday until Sunday at 11:59pm your time.');
  if (!(await ballot(id, week)).some((i) => i.game.id === gameId)) fail(path, 'That game is not on this week\'s ballot.');
  if (vote !== 'yes' && vote !== 'no') fail(path, 'Vote yes or no.');
  // A vote can be changed any time until voting closes.
  await q(
    `insert into game_votes (league_id, week, game_id, user_id, vote) values ($1, $2, $3, $4, $5)
     on conflict (league_id, week, game_id, user_id) do update set vote = excluded.vote, created_at = now()`,
    [id, week, gameId, user.id, vote === 'yes']);
  revalidatePath('/', 'layout');
  ok(path);
}

// Admin: put a game in or out whatever the votes say, or hand it back to the vote.
export async function overrideVote(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league')), gameId = str(fd, 'game'), decision = str(fd, 'decision');
  const path = `/leagues/${id}/vote`;
  const league = await membership(id, user.id);
  if (!league || league.owner_id !== user.id) fail(path, 'Only the league admin can override the vote.');
  const week = openBallotWeek(await userToday());
  if (!week) fail(path, 'The vote is open from Friday until Sunday at 11:59pm your time.');
  const items = await ballot(id, week);
  const item = items.find((i) => i.game.id === gameId);
  if (!item) fail(path, 'That game is not on this week\'s ballot.');
  if (decision === 'in' && item.decision !== 'in' && items.filter((i) => i.decision === 'in').length >= MAX_GAMES) {
    fail(path, `${MAX_GAMES} games are already set to always in, the most a league can have.`);
  }
  if (decision === 'in' || decision === 'out') {
    await q(`insert into vote_overrides (league_id, week, game_id, decision) values ($1, $2, $3, $4)
             on conflict (league_id, week, game_id) do update set decision = excluded.decision`, [id, week, gameId, decision]);
    const others = await q('select user_id from league_members where league_id = $1 and user_id <> $2', [id, user.id]);
    await notify(others.map((r) => r.user_id), { kind: 'request', link: path,
      body: `${league.name}: the admin set ${item.game.name} to ${decision === 'in' ? 'always in' : 'always out'} for next week, whatever the vote says.` });
  } else {
    await q('delete from vote_overrides where league_id = $1 and week = $2 and game_id = $3', [id, week, gameId]);
  }
  revalidatePath('/', 'layout');
  ok(path, decision === 'in' ? `${item.game.name} is in next week.` : decision === 'out' ? `${item.game.name} is out next week.` : `${item.game.name} is back to the vote.`);
}

// "Keep all current games": a yes vote on every game the league plays now (games put forward are left alone).
export async function keepAllGames(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const path = `/leagues/${id}/vote`;
  const league = await membership(id, user.id);
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  if (league.is_open) fail(`/leagues/${id}`, 'The open league has no chat, game votes or reminders.');
  const week = openBallotWeek(await userToday());
  if (!week) fail(path, 'Voting is open from Friday until Sunday at 11:59pm your time.');
  const keep = (await ballot(id, week)).filter((i) => i.inNow).map((i) => i.game.id);
  await q(
    `insert into game_votes (league_id, week, game_id, user_id, vote) select $1, $2, unnest($3::text[]), $4, true
     on conflict (league_id, week, game_id, user_id) do update set vote = true, created_at = now()`,
    [id, week, keep, user.id]);
  revalidatePath('/', 'layout');
  ok(path, `You voted to keep all ${keep.length} games.`);
}

export async function nominateGame(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league')), gameId = str(fd, 'game');
  const path = `/leagues/${id}/vote`;
  const league = await membership(id, user.id);
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  if (league.is_open) fail(`/leagues/${id}`, 'The open league has no chat, game votes or reminders.');
  const week = openBallotWeek(await userToday());
  if (!week) fail(path, 'Games can be put forward from Friday until Sunday at 11:59pm your time.');
  const game = (await gamesByIds([gameId]))[gameId];
  if (!game) fail(path, 'Pick a game to put forward.');
  if ((await ballot(id, week)).some((i) => i.game.id === gameId)) fail(path, `${game.name} is already on the ballot.`);
  await q('insert into vote_nominations (league_id, week, game_id, user_id) values ($1, $2, $3, $4) on conflict do nothing', [id, week, gameId, user.id]);
  const others = await q('select user_id from league_members where league_id = $1 and user_id <> $2', [id, user.id]);
  await notify(others.map((r) => r.user_id), { kind: 'request', link: path, body: `${user.display_name} put ${game.name} on ${league.name}'s games vote. Give it a try, then vote.` });
  ok(path, `${game.name} is on the ballot. Everyone has been asked to try it.`);
}

// Admin: settle a tie for the last places in the games vote.
export async function settleTie(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const path = `/leagues/${id}/vote`;
  const league = await membership(id, user.id);
  if (!league || league.owner_id !== user.id) fail(path, 'Only the league admin can settle a tie.');
  const r = await resolveTie(id, await userToday(), fd.getAll('game').map(String));
  if (r.error) fail(path, r.error);
  revalidatePath('/', 'layout');
  ok(path, 'Tie settled. Everyone has been told.');
}

// "Later": the Friday reminder stays away for the rest of today.
export async function dismissVotePrompt(fd) {
  const user = await requireUser();
  const today = await userToday();
  for (const id of fd.getAll('league').map(Number).filter(Boolean)) {
    await q('insert into vote_prompt_seen (user_id, league_id, day) values ($1, $2, $3) on conflict do nothing', [user.id, id, today]);
  }
  revalidatePath('/', 'layout');
}

/* ---------- one-off pop-ups ---------- */

export async function dismissFlag(fd) {
  const user = await requireUser();
  const key = str(fd, 'key');
  if (/^[a-z0-9:-]{1,60}$/.test(key)) await q('insert into user_flags (user_id, key) values ($1, $2) on conflict do nothing', [user.id, key]);
  revalidatePath('/', 'layout');
}

/* ---------- pop-up moments ---------- */

export async function dismissMoment(fd) {
  const user = await requireUser();
  await q('update moments set seen_at = now() where id = $1 and user_id = $2', [Number(fd.get('moment')), user.id]);
  revalidatePath('/', 'layout');
}

// Laugh at a league's worst-ever result. Its holder hears about every laugh.
/* ---------- reactions on results ---------- */

// Toggle a reaction on someone's result. Anyone who shares a friends' league with them can react; the owner
// of the result hears about it once (no pile of alerts for a popular result).
export async function react(fd) {
  const user = await requireUser();
  const scoreId = Number(fd.get('score')), emoji = str(fd, 'emoji');
  const back = safeNext(str(fd, 'back') || '/');
  if (!REACTIONS.includes(emoji)) fail(back, 'Pick one of the reactions.');
  const score = await q1('select s.id, s.user_id, s.game_id, s.play_date::text as play_date from scores s where s.id = $1', [scoreId]);
  if (!score || !(await canSee(user.id, score.user_id))) fail(back, 'That result isn\'t in one of your leagues.');
  const removed = await q('delete from reactions where score_id = $1 and user_id = $2 and emoji = $3 returning 1', [scoreId, user.id, emoji]);
  if (!removed.length) {
    await q('insert into reactions (score_id, user_id, emoji) values ($1, $2, $3) on conflict do nothing', [scoreId, user.id, emoji]);
    if (score.user_id !== user.id) {
      const game = (await gamesByIds([score.game_id]))[score.game_id];
      await notify([score.user_id], { kind: 'reaction', link: back.split('?')[0], once: true,
        body: `${user.display_name} reacted ${emoji} to your ${game?.name ?? 'result'}` });
    }
  }
  revalidatePath(back.split('?')[0]);
  redirect(back);
}

export async function laughRecord(fd) {
  const user = await requireUser();
  const eventId = Number(fd.get('event'));
  const ev = await q1(
    `select e.id, e.user_id, e.game_id, e.score, e.league_id, l.name from record_events e join leagues l on l.id = e.league_id
     join league_members m on m.league_id = e.league_id and m.user_id = $2 where e.id = $1 and e.kind = 'worst'`,
    [eventId, user.id]
  );
  if (fd.get('moment')) await q('update moments set seen_at = now() where id = $1 and user_id = $2', [Number(fd.get('moment')), user.id]);
  if (ev && ev.user_id !== user.id) {
    const added = await q('insert into record_laughs (event_id, user_id) values ($1, $2) on conflict do nothing returning 1', [ev.id, user.id]);
    if (added.length) {
      const game = (await gamesByIds([ev.game_id]))[ev.game_id];
      await notify([ev.user_id], { kind: 'laugh', link: `/leagues/${ev.league_id}`,
        body: `😂 ${user.display_name} laughed at your record-low ${game?.name ?? ''} ${game ? formatScore(game, Number(ev.score)) : ''} in ${ev.name}` });
    }
  }
  revalidatePath('/', 'layout');
}

/* ---------- leagues ---------- */

async function membership(leagueId, userId) {
  return q1(
    `select l.*, (m.user_id is not null) as is_member from leagues l
     left join league_members m on m.league_id = l.id and m.user_id = $2 where l.id = $1`,
    [leagueId, userId]
  );
}

// Close the weekly recap for this player (it stays available from the league page).
export async function dismissRecap(fd) {
  const user = await requireUser();
  const league = Number(fd.get('league')), week = String(fd.get('week') ?? '');
  if (!league || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return;
  await q('insert into recap_seen (user_id, league_id, week) values ($1, $2, $3) on conflict do nothing', [user.id, league, week]);
  revalidatePath('/');
  revalidatePath(`/leagues/${league}`);
}

export async function createLeague(fd) {
  const user = await requireUser();
  const name = str(fd, 'name');
  const ids = fd.getAll('games').map(String);
  if (name.length < 2 || name.length > 40) fail('/leagues', 'Give the league a name (2–40 characters).');
  const games = await gamesByIds(ids);
  if (!Object.keys(games).length) fail('/leagues', 'Pick at least one game.');
  if (Object.keys(games).length > MAX_GAMES) fail('/leagues', `Pick ${MAX_GAMES} games at most, so the league never feels like a chore.`);
  const code = randomBytes(5).toString('hex');
  const league = await q1('insert into leagues (name, code, owner_id) values ($1, $2, $3) returning id', [name, code, user.id]);
  await q('insert into league_members (league_id, user_id, joined_on) values ($1, $2, $3)', [league.id, user.id, await userToday()]);
  for (const id of Object.keys(games)) {
    await q('insert into league_games (league_id, game_id) values ($1, $2)', [league.id, id]);
  }
  // Invite the friends ticked on the form. Only accepted friends can be invited this way.
  const wanted = fd.getAll('invite').map(Number).filter(Number.isInteger);
  const invited = wanted.length
    ? await q(
        `insert into league_invites (league_id, user_id, invited_by)
         select $1, u, $2 from unnest($3::int[]) u
         where exists (select 1 from friendships f where f.status = 'accepted'
           and ((f.user_id = $2 and f.friend_id = u) or (f.user_id = u and f.friend_id = $2)))
         on conflict do nothing returning user_id`,
        [league.id, user.id, wanted]
      )
    : [];
  await notify(invited.map((r) => r.user_id), { kind: 'invite', link: '/', body: `${user.display_name} invited you to ${name}` });
  if (invited.length) ok(`/leagues/${league.id}`, `League created. ${invited.length} invite${invited.length === 1 ? '' : 's'} sent.`);
  redirect(`/leagues/${league.id}`);
}

export async function joinLeague(fd) {
  const user = await requireUser();
  // Accept either a bare code or a pasted invite link.
  const code = (str(fd, 'code').toLowerCase().match(/[0-9a-f]{10}/) ?? [''])[0];
  const ip = await clientIp();
  if (await tooMany(`join:${ip}`, 20, 15)) fail('/leagues', SLOW_DOWN);
  const league = await q1('select id, name, owner_id, is_open from leagues where code = $1', [code]);
  if (!league) { await noteAttempt(`join:${ip}`); fail('/leagues', 'No league found for that invite code.'); }
  if (await banned(league.id, user.id)) fail('/leagues', `The admin removed you from ${league.name}, so you can't rejoin with the link. Ask them to invite you.`);
  if (league.is_open) await joinOpen(league, user);
  const joined = await q('insert into league_members (league_id, user_id, joined_on) values ($1, $2, $3) on conflict do nothing returning 1', [league.id, user.id, await userToday()]);
  await q('delete from league_invites where league_id = $1 and user_id = $2', [league.id, user.id]);
  if (joined.length) await notify([league.owner_id], { kind: 'join', link: `/leagues/${league.id}`, body: `${user.display_name} joined ${league.name}` });
  redirect(`/leagues/${league.id}`);
}

export async function leaveLeague(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const league = await membership(id, user.id);
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  if (league.owner_id === user.id) {
    // The owner leaving hands the league to the longest-standing member, or closes it if empty.
    const heir = await q1(
      `select m.user_id from league_members m join users u on u.id = m.user_id
       where m.league_id = $1 and m.user_id <> $2 and not u.is_bot order by m.joined_at limit 1`,
      [id, user.id]
    );
    if (heir) await q('update leagues set owner_id = $1 where id = $2', [heir.user_id, id]);
    else {
      await q('delete from leagues where id = $1', [id]);
      ok('/leagues', 'League closed.');
    }
  }
  await q('delete from league_members where league_id = $1 and user_id = $2', [id, user.id]);
  ok('/leagues', 'You left the league.');
}

export async function setLeagueGames(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const league = await membership(id, user.id);
  const path = `/leagues/${id}`;
  if (!league || league.owner_id !== user.id) fail('/leagues', 'Only the league admin can change its settings.');
  const name = str(fd, 'name') || league.name;
  if (name.length < 2 || name.length > 40) fail(path, 'League name must be 2–40 characters.');
  const games = await gamesByIds(fd.getAll('games').map(String));
  if (!Object.keys(games).length) fail(path, 'A league needs at least one game.');
  if (Object.keys(games).length > MAX_GAMES) fail(path, `A league can have at most ${MAX_GAMES} games, so it never feels like a chore. Untick ${Object.keys(games).length - MAX_GAMES}.`);
  const cap = Number(fd.get('daily_cap'));
  // Check every starting score before saving anything, so a bad one can't leave the settings half saved.
  const members = await q('select user_id from league_members where league_id = $1', [id]);
  for (const { user_id } of members) {
    const raw = str(fd, `hc_${user_id}`);
    const v = Math.round(Number(raw));
    if (raw !== '' && (!Number.isFinite(v) || v < 0 || v > 500)) fail(path, 'A starting score is 0 to 500 points behind.');
  }
  await q('update leagues set name = $1, is_public = $2, drop_worst = $3, daily_cap = $4, handicap_on = $6, winner_table = $7 where id = $5', [
    name, fd.get('is_public') === 'on', fd.get('drop_worst') === 'on', Number.isInteger(cap) && cap >= 1 && cap <= 10 ? cap : null, id,
    fd.get('handicap_on') === 'on', str(fd, 'winner_table') === 'handicap' ? 'handicap' : 'scratch',
  ]);
  // Handicap overrides: a number sets how far behind that player starts each week, from this week on; empty = automatic.
  const week = weekStart(await userToday());
  for (const { user_id } of members) {
    const raw = str(fd, `hc_${user_id}`);
    if (raw === '') { await q('delete from league_handicaps where league_id = $1 and user_id = $2', [id, user_id]); continue; }
    const v = Math.round(Number(raw));
    await q(`insert into league_handicaps (league_id, user_id, weekly, from_week) values ($1, $2, $3, $4)
             on conflict (league_id, user_id) do update set weekly = $3,
               from_week = case when league_handicaps.weekly = $3 then league_handicaps.from_week else $4 end`, [id, user_id, v, week]);
  }
  const weights = {};
  for (const gid of Object.keys(games)) { const w = Number(fd.get('weight_' + gid)); weights[gid] = [1, 2, 3].includes(w) ? w : 1; }
  const { added, removed } = await scheduleLeagueGames(id, Object.keys(games), weights, await userToday());
  if (added.length || removed.length) {
    const named = await gamesByIds([...added, ...removed]);
    const list = (ids) => ids.map((g) => named[g]?.name ?? g).join(', ');
    const parts = [added.length && `${list(added)} start${added.length === 1 ? 's' : ''} counting`, removed.length && `${list(removed)} stop${removed.length === 1 ? 's' : ''} counting`].filter(Boolean);
    const msg = `${parts.join(' and ')} tomorrow. Today's results still count as they are.`;
    const members = await q('select user_id from league_members where league_id = $1 and user_id <> $2', [id, user.id]);
    await notify(members.map((r) => r.user_id), { kind: 'request', link: path, body: `${league.name}: ${msg}` });
    ok(path, `Saved. ${msg}`);
  }
  ok(path, 'League settings saved.');
}

// Admin: hand the league to another member, or remove a member.
export async function manageMember(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const target = Number(fd.get('member'));
  const league = await membership(id, user.id);
  const path = `/leagues/${id}`;
  if (!league || league.owner_id !== user.id) fail('/leagues', 'Only the league admin can manage members.');
  if (target === user.id || !(await q1('select 1 from league_members where league_id = $1 and user_id = $2', [id, target]))) fail(path, 'Pick another member of this league.');
  if (str(fd, 'do') === 'admin') {
    await q('update leagues set owner_id = $1 where id = $2', [target, id]);
    await notify([target], { kind: 'admin', link: path, body: `${user.display_name} made you the admin of ${league.name}` });
    ok(path, 'Admin role handed over.');
  }
  await q('delete from league_members where league_id = $1 and user_id = $2', [id, target]);
  // Removed players can't walk straight back in with the invite link; an invite from the admin lets them back.
  await q('insert into league_bans (league_id, user_id) values ($1, $2) on conflict do nothing', [id, target]);
  await notify([target], { kind: 'admin', link: '/leagues', body: `You were removed from ${league.name} by the admin` });
  ok(path, 'Player removed.');
}

// Any member can query a league-mate's result; the admin is told and decides.
export async function queryScore(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const scoreId = Number(fd.get('score'));
  const league = await membership(id, user.id);
  const path = fd.get('back') ? safeNext(str(fd, 'back')) : `/leagues/${id}`;
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  const score = await q1(
    `select s.id, s.user_id, s.game_id, u.display_name from scores s join users u on u.id = s.user_id
     join league_members m on m.user_id = s.user_id and m.league_id = $2 where s.id = $1`,
    [scoreId, id]
  );
  if (!score || score.user_id === user.id) fail(path, 'You can only query another player\'s result.');
  const added = await q('insert into score_flags (score_id, user_id, league_id) values ($1, $2, $3) on conflict do nothing returning 1', [scoreId, user.id, id]);
  if (added.length) {
    const game = (await gamesByIds([score.game_id]))[score.game_id];
    await notify([league.owner_id], { kind: 'flag', link: path, body: `${user.display_name} queried ${score.display_name}'s ${game?.name ?? 'result'} in ${league.name}` });
  }
  ok(path, league.owner_id === user.id ? 'Result marked as queried.' : 'The admin has been told.');
}

// Admin: keep a queried result (clears the query) or take it out of this league's tables.
// A button that picks its own action can't also carry a value, so each choice is its own action.
export async function keepScore(fd) { return decideScore(fd, 'keep'); }
export async function removeScore(fd) { return decideScore(fd, 'remove'); }
export async function lastScore(fd) { return decideScore(fd, 'last'); }

// Undo a removal: the result counts again, and the penalty that came with the removal is dropped
// (a "rank last" on the same result stays).
export async function restoreScore(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const scoreId = Number(fd.get('score'));
  const league = await membership(id, user.id);
  const path = fd.get('back') ? safeNext(str(fd, 'back')) : `/leagues/${id}`;
  if (!league || league.owner_id !== user.id) fail('/leagues', 'Only the league admin can do that.');
  const gone = await q('delete from league_exclusions where league_id = $1 and score_id = $2 returning 1', [id, scoreId]);
  if (!gone.length) fail(path, 'That result is not removed.');
  await q(`delete from league_penalties where league_id = $1 and score_id = $2 and kind <> 'last'`, [id, scoreId]);
  const score = await q1(`select s.game_id, s.score, s.user_id, s.play_date::text as play_date, u.display_name from scores s join users u on u.id = s.user_id where s.id = $1`, [scoreId]);
  const game = (await gamesByIds([score.game_id]))[score.game_id];
  const shown = `${game?.name ?? 'a game'} ${formatScore(game, Number(score.score))} on ${prettyDate(score.play_date)}`;
  await notify([score.user_id], { kind: 'admin', link: path, body: `The admin put your ${shown} back in ${league.name}: it counts again.` });
  await q(`insert into league_messages (league_id, user_id, kind, game_id, body) values ($1, $2, 'notice', $3, $4)`,
    [id, user.id, score.game_id, `${score.display_name}'s ${shown} was put back by the admin: it counts again.`]);
  ok(path, `Put back. ${score.display_name}'s result counts again.`);
}

async function decideScore(fd, choice) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const scoreId = Number(fd.get('score'));
  const league = await membership(id, user.id);
  const path = fd.get('back') ? safeNext(str(fd, 'back')) : `/leagues/${id}`;
  if (!league || league.owner_id !== user.id) fail('/leagues', 'Only the league admin can do that.');
  const score = await q1(
    `select s.id, s.user_id, s.game_id, s.score, s.play_date::text as play_date, u.display_name from scores s
     join users u on u.id = s.user_id join league_members m on m.user_id = s.user_id and m.league_id = $2 where s.id = $1`,
    [scoreId, id]
  );
  if (!score) fail(path, 'That result is not in this league.');
  await q('delete from score_flags where score_id = $1 and league_id = $2', [scoreId, id]);
  if (choice === 'last') {
    // The result stays, but ranks below everyone else in that game that day: last place's points, no more.
    const done = await q1(`select 1 from league_penalties where league_id = $1 and kind = 'last' and score_id = $2`, [id, scoreId]);
    if (done) fail(path, 'That result is already ranked last.');
    const game = (await gamesByIds([score.game_id]))[score.game_id];
    const gname = game?.name ?? 'a game';
    const reason = str(fd, 'reason').replace(/\s+/g, ' ').slice(0, 140);
    await q(
      `insert into league_penalties (league_id, user_id, game_id, score_id, kind, on_date, points, reason, created_by)
       values ($1, $2, $3, $4, 'last', $5, 0, $6, $7)`,
      [id, score.user_id, score.game_id, scoreId, score.play_date, reason || null, user.id]);
    const extra = str(fd, 'penalty');
    const today = await userToday();
    const more = extra === 'ban' ? { kind: 'ban', on: addDays(today, 1), points: 0, text: `banned from ${gname} tomorrow` }
      : extra === 'points5' ? { kind: 'points', on: today, points: 5, text: 'minus 5 points this week' }
      : extra === 'points10' ? { kind: 'points', on: today, points: 10, text: 'minus 10 points this week' } : null;
    if (more) await q(
      `insert into league_penalties (league_id, user_id, game_id, score_id, kind, on_date, points, reason, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, score.user_id, score.game_id, scoreId, more.kind, more.on, more.points, reason || null, user.id]);
    const shown = `${gname} ${formatScore(game, Number(score.score))} on ${prettyDate(score.play_date)}`;
    const why = reason ? ` Reason: ${reason}` : '';
    const also = more ? ` Also: ${more.text}.` : '';
    await notify([score.user_id], { kind: 'admin', link: path,
      body: `The admin ranked your ${shown} last in ${league.name}: it still counts, for last place's points.${also}${why}` });
    const others = await q('select user_id from league_members where league_id = $1 and user_id not in ($2, $3)', [id, user.id, score.user_id]);
    await notify(others.map((r) => r.user_id), { kind: 'admin', link: path,
      body: `⚖️ ${league.name}: ${score.display_name}'s ${shown} was ranked last by the admin.${also}` });
    await q(`insert into league_messages (league_id, user_id, kind, game_id, body) values ($1, $2, 'notice', $3, $4)`,
      [id, user.id, score.game_id, `${score.display_name}'s ${shown} was ranked last for that day by the admin (it still gets last place's points).${also}${why}`]);
    ok(path, `Ranked last.${also} ${score.display_name} and the league have been told.`);
  }
  if (choice === 'remove') {
    const added = await q('insert into league_exclusions (league_id, score_id) values ($1, $2) on conflict do nothing returning 1', [id, scoreId]);
    if (!added.length) fail(path, 'That result was already removed.');
    const game = (await gamesByIds([score.game_id]))[score.game_id];
    const gname = game?.name ?? 'a game';
    // The penalty the admin picked. A ban is for tomorrow (the player's result for that game won't count in this
    // league that day); points come off today, so they hit this week's table.
    const kind = str(fd, 'penalty');
    const reason = str(fd, 'reason').replace(/\s+/g, ' ').slice(0, 140);
    const today = await userToday();
    const pen = kind === 'ban' ? { kind: 'ban', on: addDays(today, 1), points: 0, text: `banned from ${gname} tomorrow` }
      : kind === 'points5' ? { kind: 'points', on: today, points: 5, text: 'minus 5 points this week' }
      : kind === 'points10' ? { kind: 'points', on: today, points: 10, text: 'minus 10 points this week' }
      : { kind: 'none', on: today, points: 0, text: '' };
    await q(
      `insert into league_penalties (league_id, user_id, game_id, score_id, kind, on_date, points, reason, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, score.user_id, score.game_id, scoreId, pen.kind, pen.on, pen.points, reason || null, user.id]
    );
    const shown = `${gname} ${formatScore(game, Number(score.score))} on ${prettyDate(score.play_date)}`;
    const why = reason ? ` Reason: ${reason}` : '';
    const penalty = pen.text ? ` Penalty: ${pen.text}.` : '';
    await notify([score.user_id], { kind: 'admin', link: path,
      body: `The admin removed your ${shown} from ${league.name}.${penalty}${why}` });
    const others = await q('select user_id from league_members where league_id = $1 and user_id not in ($2, $3)', [id, user.id, score.user_id]);
    await notify(others.map((r) => r.user_id), { kind: 'admin', link: path,
      body: `⚖️ ${league.name}: ${score.display_name}'s ${shown} was removed by the admin.${penalty}` });
    // On the record in the league chat, for everyone to see.
    await q(`insert into league_messages (league_id, user_id, kind, game_id, body) values ($1, $2, 'notice', $3, $4)`,
      [id, user.id, score.game_id, `${score.display_name}'s ${shown} was removed from the league.${penalty}${why}`]);
    ok(path, `Result removed.${penalty} ${score.display_name} and the league have been told.`);
  }
  ok(path, 'Result kept.');
}

export async function inviteFriend(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const friendId = Number(fd.get('friend'));
  const league = await membership(id, user.id);
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  const friends = await q1(
    `select 1 from friendships where status = 'accepted'
     and ((user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1))`,
    [user.id, friendId]
  );
  if (!friends) fail(`/leagues/${id}`, 'You can only invite friends directly. Share the invite link instead.');
  const already = await q1('select 1 from league_members where league_id = $1 and user_id = $2', [id, friendId]);
  // Only a new invite notifies: inviting again while one is waiting doesn't buzz them again.
  if (league.is_open) fail(`/leagues/${id}`, 'The open league fills up by itself, so there are no invites to it.');
  // The admin's invite replaces a member's pending one, so it can let back in someone the admin removed.
  const fresh = !already && (await q(
    `insert into league_invites (league_id, user_id, invited_by) values ($1, $2, $3)
     on conflict (league_id, user_id) do update set invited_by = excluded.invited_by
       where excluded.invited_by = (select owner_id from leagues where id = $1) and league_invites.invited_by <> excluded.invited_by
     returning 1`,
    [id, friendId, user.id])).length;
  if (fresh) await notify([friendId], { kind: 'invite', link: '/', body: `${user.display_name} invited you to ${league.name}` });
  ok(`/leagues/${id}`, 'Invite sent.');
}

export async function respondInvite(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const pending = await q1(
    `select invited_by = (select owner_id from leagues where id = $1) as from_admin from league_invites where league_id = $1 and user_id = $2`, [id, user.id]);
  if (pending && str(fd, 'answer') === 'accept' && !pending.from_admin && await banned(id, user.id)) {
    fail('/', "The admin removed you from that league, so only the admin can invite you back.");   // the invite stays
  }
  const invite = await q1('delete from league_invites where league_id = $1 and user_id = $2 returning league_id', [id, user.id]);
  if (invite && str(fd, 'answer') === 'accept') {
    await q('delete from league_bans where league_id = $1 and user_id = $2', [id, user.id]);   // an admin invite lifts a removal
    await q('insert into league_members (league_id, user_id, joined_on) values ($1, $2, $3) on conflict do nothing', [id, user.id, await userToday()]);
    const league = await q1('select name, owner_id from leagues where id = $1', [id]);
    if (league) await notify([league.owner_id], { kind: 'join', link: `/leagues/${id}`, body: `${user.display_name} joined ${league.name}` });
    redirect(`/leagues/${id}`);
  }
  revalidatePath('/');
}

const banned = async (leagueId, userId) => !!(await q1('select 1 from league_bans where league_id = $1 and user_id = $2', [leagueId, userId]));

/* ---------- league chat, game requests, reminders ---------- */

export async function postMessage(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const body = String(fd.get('body') ?? '').trim().slice(0, 500);
  const league = await membership(id, user.id);
  const path = `/leagues/${id}/chat`;
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  if (league.is_open) fail(`/leagues/${id}`, 'The open league has no chat, game votes or reminders.');
  if (!body) fail(path, 'Write a message first.');
  await q('insert into league_messages (league_id, user_id, body) values ($1, $2, $3)', [id, user.id, body]);
  const others = await q('select user_id from league_members where league_id = $1 and user_id <> $2', [id, user.id]);
  await notify(others.map((r) => r.user_id), { kind: 'chat', link: path, body: `New messages in ${league.name}`, once: true });
  redirect(path);
}

export async function requestGame(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const gameId = str(fd, 'game');
  const league = await membership(id, user.id);
  const path = `/leagues/${id}/chat`;
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  if (league.is_open) fail(`/leagues/${id}`, 'The open league has no chat, game votes or reminders.');
  const game = (await gamesByIds([gameId]))[gameId];
  if (!game) fail(path, 'Pick a game to request.');
  if (await q1(`select 1 from league_games g where league_id = $1 and game_id = $2 and ${NOT_REMOVED}`, [id, gameId])) fail(path, `${game.name} already counts in this league.`);
  // While the games vote is open (Friday to Sunday), asking for a game puts it on the ballot for everyone to vote on,
  // so there's one way to suggest a game. The rest of the week it goes to the admin as before.
  if (openBallotWeek(await userToday())) return nominateGame(fd);
  if (await q1(`select 1 from league_messages where league_id = $1 and game_id = $2 and kind = 'request' and status = 'pending'`, [id, gameId])) {
    fail(path, `${game.name} has already been requested.`);
  }
  await q(`insert into league_messages (league_id, user_id, kind, game_id, status) values ($1, $2, 'request', $3, 'pending')`, [id, user.id, gameId]);
  await notify([league.owner_id], { kind: 'request', link: path, body: `${user.display_name} asked to add ${game.name} to ${league.name}` });
  ok(path, league.owner_id === user.id ? 'Request posted.' : 'Request sent to the admin.');
}

export async function decideRequest(fd) {
  const user = await requireUser();
  const msg = await q1(
    `select m.id, m.league_id, m.user_id, m.game_id, l.owner_id, l.name from league_messages m
     join leagues l on l.id = m.league_id where m.id = $1 and m.kind = 'request' and m.status = 'pending'`,
    [Number(fd.get('message'))]
  );
  if (!msg) fail('/leagues', 'That request has already been handled.');
  const path = `/leagues/${msg.league_id}/chat`;
  if (msg.owner_id !== user.id) fail(path, 'Only the league admin can decide game requests.');
  const game = (await gamesByIds([msg.game_id]))[msg.game_id];
  const approve = str(fd, 'answer') === 'approve' && game;
  if (approve) {
    const current = (await q(`select game_id from league_games g where league_id = $1 and ${NOT_REMOVED}`, [msg.league_id])).map((r) => r.game_id);
    if (!current.includes(msg.game_id) && current.length >= MAX_GAMES) {
      fail(path, `The league already has ${MAX_GAMES} games, the most a league can have. Remove one in settings first, or put ${game.name} to Friday's games vote.`);
    }
    const w = Object.fromEntries((await q('select game_id, weight from league_games where league_id = $1', [msg.league_id])).map((r) => [r.game_id, r.weight]));
    await scheduleLeagueGames(msg.league_id, [...new Set([...current, msg.game_id])], w, await userToday());
  }
  await q('update league_messages set status = $1 where id = $2', [approve ? 'approved' : 'declined', msg.id]);
  const name = game?.name ?? 'That game';
  if (approve) {
    const members = await q('select user_id from league_members where league_id = $1 and user_id <> $2', [msg.league_id, user.id]);
    await notify(members.map((r) => r.user_id), { kind: 'request', link: `/leagues/${msg.league_id}`, body: `${name} counts in ${msg.name} from tomorrow` });
  } else {
    await notify([msg.user_id], { kind: 'request', link: path, body: `The admin declined ${name} for ${msg.name}` });
  }
  ok(path, approve ? `${name} added. It starts counting tomorrow.` : 'Request declined.');
}

// Remind league-mates who haven't posted a game today. Each player gets at most one reminder per game per day.
export async function nudge(fd) {
  const user = await requireUser();
  const id = Number(fd.get('league'));
  const gameId = str(fd, 'game');
  const league = await membership(id, user.id);
  const path = `/leagues/${id}`;
  if (!league?.is_member) fail('/leagues', 'You are not in that league.');
  if (league.is_open) fail(`/leagues/${id}`, 'The open league has no chat, game votes or reminders.');
  const game = (await gamesByIds([gameId]))[gameId];
  if (!game || !(await q1(`select 1 from league_games g where league_id = $1 and game_id = $2 and ${NOT_REMOVED}`, [id, gameId]))) fail(path, 'That game is not in this league.');
  const today = await userToday();
  // Named, so it's a friend asking rather than the app. Still one per game per league a day, whoever sends it.
  const tail = ` is waiting on your ${game.name} in ${league.name}`;
  const body = `${user.display_name}${tail}`;
  const targets = await q(
    `select m.user_id from league_members m where m.league_id = $1 and m.user_id <> $2
       and not exists (select 1 from scores s where s.user_id = m.user_id and s.game_id = $3 and s.play_date = $4)
       and not exists (select 1 from notifications n where n.user_id = m.user_id and n.kind = 'nudge'
                       and (n.body like '%' || $5 || '%' or n.body = $6) and n.created_at > now() - interval '18 hours')`,
    [id, user.id, gameId, today, tail, `Reminder: play today's ${game.name} for ${league.name}`]
  );
  await notify(targets.map((r) => r.user_id), { kind: 'nudge', link: '/', body });
  ok(path, targets.length ? `Reminder sent to ${targets.length} player${targets.length === 1 ? '' : 's'}.` : 'Everyone still to play has already been reminded today.');
}

/* ---------- push notifications and screenshot proof ---------- */

export async function savePushSub(sub) {
  const user = await requireUser();
  const endpoint = String(sub?.endpoint ?? ''), p256dh = String(sub?.keys?.p256dh ?? ''), auth = String(sub?.keys?.auth ?? '');
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) return false;
  await q(
    `insert into push_subs (endpoint, user_id, p256dh, auth, host) values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update set user_id = $2, p256dh = $3, auth = $4, host = $5`,
    [endpoint, user.id, p256dh, auth, ((await headers()).get('host') || '').toLowerCase().slice(0, 200) || null]
  );
  return true;
}

export async function removePushSub(endpoint) {
  const user = await requireUser();
  await q('delete from push_subs where endpoint = $1 and user_id = $2', [String(endpoint), user.id]);
  return true;
}

export async function testPush() {
  const user = await requireUser();
  return (await sendPush([user.id], { body: 'Notifications are working on this device.', url: '/notifications' })) > 0;
}

// Attach a screenshot to one of your own results. The browser sends a shrunk JPEG.
export async function addProof(fd) {
  const user = await requireUser();
  const file = fd.get('image');
  const score = await q1('select id from scores where id = $1 and user_id = $2', [Number(fd.get('score')), user.id]);
  if (!score) return { error: 'That result isn\'t yours.' };
  if (!file || typeof file.arrayBuffer !== 'function' || file.size > 900_000) return { error: 'That picture is too large.' };
  const data = Buffer.from(await file.arrayBuffer());
  if (data.length < 100 || data[0] !== 0xff || data[1] !== 0xd8) return { error: 'That file isn\'t a picture.' };
  // Once someone has queried the result, its screenshot is evidence: it can't be swapped for another.
  if (await q1('select 1 from score_flags where score_id = $1', [score.id]) && await q1('select 1 from proofs where score_id = $1', [score.id])) {
    return { error: 'This result has been queried, so its screenshot can\'t be changed now.' };
  }
  await q(
    `insert into proofs (score_id, mime, data) values ($1, 'image/jpeg', $2)
     on conflict (score_id) do update set data = $2, created_at = now()`,
    [score.id, data]
  );
  // Screenshots are kept for a month, except the ones a game requires (Kabloom), which are its only record.
  const required = GAMES.filter((g) => g.proofRequired).map((g) => g.id);
  await q(`delete from proofs p using scores s where s.id = p.score_id and p.created_at < now() - interval '30 days'
           and not (s.game_id = any($1::text[])) and not exists (select 1 from score_flags f where f.score_id = s.id)`, [required]);
  return { ok: true };
}

/* ---------- chat moderation ---------- */

export async function reportMessage(fd) {
  const user = await requireUser();
  const msg = await q1(
    `select m.id, m.league_id, m.user_id, l.owner_id, l.name from league_messages m join leagues l on l.id = m.league_id
     join league_members lm on lm.league_id = m.league_id and lm.user_id = $2 where m.id = $1 and m.kind = 'chat'`,
    [Number(fd.get('message')), user.id]
  );
  if (!msg) fail('/leagues', 'That message is no longer there.');
  const path = `/leagues/${msg.league_id}/chat`;
  if (msg.user_id === user.id) fail(path, 'You can delete your own message instead.');
  const added = await q('insert into message_reports (message_id, user_id) values ($1, $2) on conflict do nothing returning 1', [msg.id, user.id]);
  if (added.length) await notify([msg.owner_id], { kind: 'flag', link: path, body: `${user.display_name} reported a message in ${msg.name}`, once: true });
  ok(path, 'Reported to the admin.');
}

// The author or the league admin can delete a chat message.
export async function deleteMessage(fd) {
  const user = await requireUser();
  const msg = await q1(
    `select m.id, m.league_id, m.user_id, l.owner_id from league_messages m join leagues l on l.id = m.league_id where m.id = $1 and m.kind = 'chat'`,
    [Number(fd.get('message'))]
  );
  if (!msg) fail('/leagues', 'That message is no longer there.');
  const path = `/leagues/${msg.league_id}/chat`;
  if (msg.user_id !== user.id && msg.owner_id !== user.id) fail(path, 'Only the author or the admin can delete a message.');
  await q('delete from league_messages where id = $1', [msg.id]);
  ok(path, 'Message deleted.');
}

export async function blockUser(fd) {
  const user = await requireUser();
  const other = await q1('select id, username, display_name from users where id = $1', [Number(fd.get('user'))]);
  if (!other || other.id === user.id) fail('/friends', 'Player not found.');
  await q('insert into blocks (user_id, blocked_id) values ($1, $2) on conflict do nothing', [user.id, other.id]);
  await q('delete from friendships where (user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)', [user.id, other.id]);
  await q(`update duels set status = 'declined' where status in ('pending', 'accepted') and ((challenger_id = $1 and opponent_id = $2) or (challenger_id = $2 and opponent_id = $1))`, [user.id, other.id]);
  ok(`/u/${other.username}`, `${other.display_name} is blocked.`);
}

export async function unblockUser(fd) {
  const user = await requireUser();
  await q('delete from blocks where user_id = $1 and blocked_id = $2', [user.id, Number(fd.get('user'))]);
  ok(fd.get('back') ? safeNext(str(fd, 'back')) : '/settings', 'Unblocked.');
}

// True when `targetId` has blocked `senderId`.
async function blockedBy(targetId, senderId) {
  return !!(await q1('select 1 from blocks where user_id = $1 and blocked_id = $2', [targetId, senderId]));
}

/* ---------- duels ---------- */

export async function createDuel(fd) {
  const user = await requireUser();
  const other = await q1('select id, username, display_name from users where id = $1', [Number(fd.get('opponent'))]);
  const gameId = str(fd, 'game');
  const game = (await gamesByIds([gameId]))[gameId];
  if (!other || other.id === user.id) fail('/duels', 'Pick someone to challenge.');
  const back = `/u/${other.username}`;
  // Friends, or anyone in one of your friends' leagues.
  if (!(await canSee(user.id, other.id)) || (await blockedBy(other.id, user.id)) || (await blockedBy(user.id, other.id))) fail(back, 'You can only challenge friends and league-mates.');
  if (!game) fail(back, 'Pick a game for the duel.');
  const today = await userToday();
  const open = await q1(
    `select 1 from duels where game_id = $3 and status in ('pending', 'accepted') and week_start > $4::date - 7
     and ((challenger_id = $1 and opponent_id = $2) or (challenger_id = $2 and opponent_id = $1))`,
    [user.id, other.id, gameId, today]
  );
  if (open) fail(back, `You already have a ${game.name} duel with ${other.display_name}.`);
  await q('insert into duels (challenger_id, opponent_id, game_id, week_start) values ($1, $2, $3, $4)', [user.id, other.id, gameId, today]);
  await notify([other.id], { kind: 'duel', link: '/duels', body: `${user.display_name} challenged you to a week of ${game.name}` });
  ok('/duels', `Challenge sent to ${other.display_name}.`);
}

export async function acceptDuel(fd) { return answerDuel(fd, 'accepted'); }
export async function declineDuel(fd) { return answerDuel(fd, 'declined'); }

async function answerDuel(fd, status) {
  const user = await requireUser();
  const duel = await q1(
    `update duels set status = $3 where id = $1 and opponent_id = $2 and status = 'pending' returning challenger_id, game_id`,
    [Number(fd.get('duel')), user.id, status]
  );
  if (!duel) fail('/duels', 'That challenge is no longer open.');
  const game = (await gamesByIds([duel.game_id]))[duel.game_id];
  await notify([duel.challenger_id], { kind: 'duel', link: '/duels', body: `${user.display_name} ${status} your ${game?.name ?? ''} duel` });
  ok('/duels', status === 'accepted' ? 'Duel on.' : 'Challenge declined.');
}

/* ---------- public leagues ---------- */

// Joining the open league from its invite link or the public list: only while it has room, and without
// telling its admin (a busy league would bury them in "joined" alerts).
async function joinOpen(league, user) {
  if (!(await addToOpen(league.id, user.id, await userToday()))) fail('/leagues', `${league.name} is full (${OPEN_MAX} players). Start a league with friends instead.`);
  redirect(`/leagues/${league.id}`);
}

export async function joinPublic(fd) {
  const user = await requireUser();
  const league = await q1('select id, name, owner_id, is_open from leagues where id = $1 and is_public', [Number(fd.get('league'))]);
  if (!league) fail('/leagues', 'That league is not open to join.');
  if (await banned(league.id, user.id)) fail('/leagues', `The admin removed you from ${league.name}, so you can't rejoin. Ask them to invite you.`);
  if (league.is_open) await joinOpen(league, user);
  const joined = await q('insert into league_members (league_id, user_id, joined_on) values ($1, $2, $3) on conflict do nothing returning 1', [league.id, user.id, await userToday()]);
  if (joined.length) await notify([league.owner_id], { kind: 'join', link: `/leagues/${league.id}`, body: `${user.display_name} joined ${league.name}` });
  redirect(`/leagues/${league.id}`);
}

/* ---------- friends ---------- */

export async function addFriend(fd) {
  const user = await requireUser();
  const username = str(fd, 'username').toLowerCase().replace(/^@/, '');
  const back = fd.get('back') ? safeNext(str(fd, 'back')) : '/friends';
  const other = await q1('select id, display_name from users where username = $1', [username]);
  if (!other) fail(back, `No player called @${username}.`);
  if (other.id === user.id) fail(back, "That's you.");
  if (await blockedBy(other.id, user.id)) fail(back, "That player isn't accepting friend requests.");
  await q('delete from blocks where user_id = $1 and blocked_id = $2', [user.id, other.id]); // adding someone unblocks them
  const existing = await q1(
    'select user_id, status from friendships where (user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)',
    [user.id, other.id]
  );
  if (existing?.status === 'accepted') fail(back, 'You are already friends.');
  if (existing && existing.user_id === user.id) fail(back, 'Request already sent.');
  if (existing) {
    // They had already asked us: accept.
    await q(`update friendships set status = 'accepted' where user_id = $1 and friend_id = $2`, [other.id, user.id]);
    await notify([other.id], { kind: 'friend', link: `/u/${user.username}`, body: `${user.display_name} accepted your friend request` });
    ok(back, `You and ${other.display_name} are now friends.`);
  }
  await q('insert into friendships (user_id, friend_id) values ($1, $2)', [user.id, other.id]);
  await notify([other.id], { kind: 'friend', link: '/friends', body: `${user.display_name} sent you a friend request` });
  ok(back, 'Friend request sent.');
}

export async function respondFriend(fd) {
  const user = await requireUser();
  const from = Number(fd.get('from'));
  if (str(fd, 'answer') === 'accept') {
    const done = await q(`update friendships set status = 'accepted' where user_id = $1 and friend_id = $2 and status = 'pending' returning 1`, [from, user.id]);
    if (done.length) await notify([from], { kind: 'friend', link: `/u/${user.username}`, body: `${user.display_name} accepted your friend request` });
  } else {
    await q(`delete from friendships where user_id = $1 and friend_id = $2 and status = 'pending'`, [from, user.id]);
  }
  if (fd.get('back')) redirect(safeNext(str(fd, 'back')));
  revalidatePath('/friends');
}

export async function removeFriend(fd) {
  const user = await requireUser();
  const other = Number(fd.get('friend'));
  await q(
    'delete from friendships where (user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)',
    [user.id, other]
  );
  revalidatePath('/friends');
}

export async function setVisibility(fd) {
  const user = await requireUser();
  const v = str(fd, 'visibility');
  if (!['public', 'mates', 'friends', 'private'].includes(v)) fail(`/u/${user.username}`, 'Pick who can see your stats.');
  await q('update users set stats_visibility = $1 where id = $2', [v, user.id]);
  ok(`/u/${user.username}`, 'Privacy setting saved.');
}

