import Link from 'next/link';
import { q, q1 } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { deleteAccount, unblockUser, setEmail, setDisplayName, setUsername, setPushPrefs } from '../actions';
import Flash from '../Flash';
import Submit from '../Submit';
import RecoveryCode from './RecoveryCode';
import PushToggle from './PushToggle';
import SoundToggle from './SoundToggle';
import ThemeToggle from '../ThemeToggle';
import LogoutButton from '../LogoutButton';
import { isSiteAdmin } from '@/lib/admin';
import { vapidKeys } from '@/lib/push';

export const metadata = { title: 'Settings' };

export default async function Settings({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser('/settings');
  const row = await q1('select recovery_hash is not null as has_code, email from users where id = $1', [user.id]);

  const flags = new Set((await q(`select key from user_flags where user_id = $1 and key like 'push:%'`, [user.id])).map((r) => r.key));
  const blocked = await q('select u.id, u.display_name, u.username from blocks b join users u on u.id = b.blocked_id where b.user_id = $1 order by u.display_name', [user.id]);

  return (
    <>
      <h1>Settings</h1>
      <p className="muted">Signed in as <b>@{user.username}</b></p>
      {isSiteAdmin(user) && <Link href="/admin" className="card list-row"><span className="emoji">📊</span><span className="grow"><b>Admin dashboard</b><small className="muted">Accounts, sign-ups and activity. Only you can see it.</small></span><span>→</span></Link>}
      <Flash sp={sp} />
      {/* Phones keep the top bar clear, so the theme switch and Log out live here (computers have them in the sidebar too). */}
      <section className="card row settings-quick">
        <span className="grow">Dark mode</span><ThemeToggle />
        <LogoutButton className="btn small" />
      </section>

      <h2>Your name</h2>
      <section className="card">
        <form action={setDisplayName} className="stack">
          <label>Display name
            <input name="display_name" defaultValue={user.display_name} required maxLength={30} autoComplete="nickname" />
          </label>
          <p className="muted small">Shown in league tables, chat and on your profile. You can change it any time.</p>
          <Submit className="btn">Save display name</Submit>
        </form>
      </section>
      <section className="card">
        <form action={setUsername} className="stack">
          <label>Username
            <input name="username" defaultValue={user.username} required minLength={3} maxLength={20} pattern="@?[A-Za-z0-9_]{3,20}" autoCapitalize="none" autoComplete="username" spellCheck={false} />
          </label>
          <p className="muted small">You log in with this, and it&apos;s in your profile link (/u/{user.username}). 3–20 letters, numbers or underscores. Old profile links stop working when you change it.</p>
          <label>Your password<input name="password" type="password" required autoComplete="current-password" /></label>
          <Submit className="btn">Change username</Submit>
        </form>
      </section>

      <h2>Email</h2>
      <section className="card">
        <p className="muted">
          {row.email ? <>Your email is <b>{row.email}</b>. It&apos;s used for password reset links and is never shown to other players.</>
            : <>You haven&apos;t added an email yet. Add one so you can reset your password if you forget it.</>}
        </p>
        <form action={setEmail} className="stack">
          <label>{row.email ? 'New email' : 'Email'}<input name="email" type="email" required maxLength={254} autoComplete="email" autoCapitalize="none" /></label>
          <label>Your password<input name="password" type="password" required autoComplete="current-password" /></label>
          <Submit className="btn">{row.email ? 'Change email' : 'Add email'}</Submit>
        </form>
      </section>

      <h2>Notifications on this device</h2>
      <section className="card stack"><PushToggle publicKey={(await vapidKeys()).publicKey} /><SoundToggle /></section>
      <section className="card">
        <form action={setPushPrefs} className="stack">
          <p className="muted">What buzzes your phone, once notifications are on. Everything still shows in Alerts.</p>
          <label className="check"><input type="checkbox" name="reminder" defaultChecked={!flags.has('push:no-reminder')} />
            <span>Evening reminder when you&apos;ve still got games to post (once a day)</span></label>
          <label className="check"><input type="checkbox" name="scores" defaultChecked={flags.has('push:scores')} />
            <span>Every time someone in your leagues posts a result</span></label>
          {[
            ['nudge', 'When a league-mate reminds you to play'],
            ['reaction', 'Reactions to your results'],
            ['chat', 'League chat messages'],
            ['winner', 'Who won the week, on Monday morning'],
            ['friend', 'Friend requests'],
            ['duel', 'Duel challenges and results'],
          ].map(([k, label]) => (
            <label className="check" key={k}><input type="checkbox" name={k} defaultChecked={!flags.has(`push:no-${k}`)} /><span>{label}</span></label>
          ))}
          <Submit className="btn small">Save</Submit>
        </form>
      </section>

      <h2>Recovery code (backup)</h2>
      <section className="card">
        <p className="muted">
          A backup way back in if you forget your password and can&apos;t get to your email.
          Use it on the <Link href="/reset">recovery code page</Link>.
        </p>
        <RecoveryCode hasCode={row.has_code} />
      </section>

      <h2>Privacy</h2>
      <p className="card muted">Choose who can see your stats on <Link href="/me">your stats page</Link>. Read the <Link href="/privacy">privacy policy</Link>.</p>

      <h2>Blocked players</h2>
      {blocked.length === 0 && <p className="card muted">Nobody is blocked. You can block someone from their profile; their chat messages are hidden from you and they can&apos;t send you friend requests or challenges.</p>}
      <div className="list">
        {blocked.map((b) => (
          <form action={unblockUser} className="card list-row" key={b.id}>
            <input type="hidden" name="user" value={b.id} />
            <span className="grow"><b>{b.display_name}</b><small className="muted">@{b.username}</small></span>
            <Submit className="btn small">Unblock</Submit>
          </form>
        ))}
      </div>

      <h2>Delete account</h2>
      <details className="card">
        <summary>Delete my account and everything I&apos;ve posted</summary>
        <form action={deleteAccount} className="stack">
          <p className="muted">
            This permanently removes your account, scores, messages and friendships. Leagues you run pass to
            their longest-standing member. It can&apos;t be undone.
          </p>
          <label>Your password<input name="password" type="password" required autoComplete="current-password" /></label>
          <Submit className="btn danger">Delete my account</Submit>
        </form>
      </details>
    </>
  );
}
