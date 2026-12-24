import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';
import { safePath } from '@/lib/safepath';
import { q1 } from '@/lib/db';
import { signup } from '../actions';
import Flash from '../Flash';
import Submit from '../Submit';
import SignupPaste from '../SignupPaste';

export const metadata = { title: 'Sign up' };

export default async function Page({ searchParams }) {
  const sp = await searchParams;
  const next = typeof sp.next === 'string' ? sp.next : '/';
  if (await getUser()) redirect(safePath(next));
  // Coming from an invite link: say which league they're about to join.
  const code = next.match(/^\/join\/([a-z0-9]{4,40})$/i)?.[1]?.toLowerCase();
  const league = code && await q1(
    `select l.name, u.display_name as owner from leagues l join users u on u.id = l.owner_id where l.code = $1`, [code]);
  return (
    <section className="card narrow">
      {league
        ? <><p className="muted signup-kicker">{league.owner} invited you to</p><h1>🏆 {league.name}</h1></>
        : <h1>Start playing</h1>}
      <p className="muted">Free, no app to download. Takes 20 seconds.</p>
      <Flash sp={sp} />
      <form action={signup} className="stack">
        <input type="hidden" name="next" value={next} />
        <label>Username
          <input name="username" required autoCapitalize="none" autoComplete="username" placeholder="e.g. mia_smith"
            defaultValue={typeof sp.u === 'string' ? sp.u.slice(0, 40) : ''} aria-describedby="username-hint" />
          <small id="username-hint" className="muted">You log in with this. Letters, numbers and _ (you can set the name friends see later).</small>
        </label>
        <label>Password
          <input name="password" type="password" required minLength={8} autoComplete="new-password" aria-describedby="pw-rule" />
          <small id="pw-rule" className="muted">At least 8 characters.</small>
        </label>
        <SignupPaste />
        <Submit>{league ? 'Join the league' : 'Create my account'}</Submit>
      </form>
      <p className="muted small">You can add a display name and an email for password resets later, in settings.
        By signing up you agree to the <Link href="/privacy">privacy policy</Link>.</p>
      <p className="muted">Already playing? <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></p>
    </section>
  );
}
