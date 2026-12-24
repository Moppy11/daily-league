import './globals.css';
import { Inter, Bricolage_Grotesque } from 'next/font/google';
import { GAMES } from '@/lib/games';

const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-inter', display: 'swap' });
const bricolage = Bricolage_Grotesque({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-bricolage', display: 'swap' });
import Link from 'next/link';
import { getUser, userToday, userHour } from '@/lib/auth';
import { unreadCount, remainingToday } from '@/lib/notify';
import ThemeToggle from './ThemeToggle';
import TzSync from './TzSync';
import { siteOrigin } from '@/lib/site';
import Nav from './Nav';
import SiteAnalytics from './SiteAnalytics';
import AlertWatcher from './AlertWatcher';
import Moments from './Moments';
import { unseenMoments } from '@/lib/moments';
import VotePrompt from './VotePrompt';
import OncePopup from './OncePopup';
import { q, q1 } from '@/lib/db';
import { votePrompts } from '@/lib/votes';

const DESCRIPTION = `Rank your friends on Krillion and ${GAMES.length - 1} other daily games. Paste your score, get ranked, and someone wins every Sunday. Free, no app.`;

export const metadata = {
  alternates: { canonical: './' },
  metadataBase: new URL(siteOrigin()),
  title: { default: 'Daily League', template: '%s · Daily League' },
  description: DESCRIPTION,
  openGraph: { title: 'Daily League', description: DESCRIPTION, siteName: 'Daily League', type: 'website' },
  twitter: { card: 'summary_large_image', title: 'Daily League', description: DESCRIPTION },
  appleWebApp: { capable: true, title: 'Daily League', statusBarStyle: 'default' },
};
export const viewport = { width: 'device-width', initialScale: 1, themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f5f4f9' }, { media: '(prefers-color-scheme: dark)', color: '#0e0f12' }] };

export default async function RootLayout({ children }) {
  const user = await getUser();
  let alerts = 0, moments = [], votes = [], intro = false, leagues = [];
  if (user) {
    const [today, hour] = await Promise.all([userToday(), userHour()]);
    let seenIntro;
    // These don't depend on each other, so they run together.
    [leagues, moments, seenIntro, alerts] = await Promise.all([
      q(`select l.id, l.name, l.is_open from leagues l join league_members m on m.league_id = l.id where m.user_id = $1 order by l.is_open, l.id`, [user.id]),
      unseenMoments(user.id),
      q1(`select 1 from user_flags where user_id = $1 and key = 'news:handicap'`, [user.id]),
      unreadCount(user.id),
    ]);
    // The handicap announcement: once for everyone, after any moments.
    if (!moments.length) intro = !seenIntro;
    if (!moments.length && !intro) votes = await votePrompts(user.id, today);
    // From 6pm, games still to post count as one more alert.
    if (hour >= 18 && (await remainingToday(user.id, today)).length) alerts++;
  }
  return (
    <html lang="en" className={`${inter.variable} ${bricolage.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply a saved light/dark choice before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}" }} />
      </head>
      <body>
        {/* Page-view counts (no cookies, no personal data), so we can see which pages people reach and leave from. */}
        <SiteAnalytics />
        <TzSync />
        {user && <AlertWatcher />}
        {moments.length > 0 && <Moments moments={moments} me={user.id} />}
        {intro && (
          <OncePopup flag="news:handicap" title="⚖️ New: the handicap system" link={{ href: '/leagues', label: 'See my leagues' }}>
            <p>So the best players can&apos;t run away with every week, each league now has a <b>Handicap table</b>.</p>
            <p>Every Monday, everyone&apos;s average points per game is worked out. Whoever usually scores least starts the week on <b>0</b>; everyone else starts <b>behind</b>, by 85% of the extra points they&apos;d usually score in a week.</p>
            <p>Then the week plays out as normal. Find it under <b>Handicap</b> on your league&apos;s table. Your league&apos;s admin decides whether it picks the weekly winner.</p>
          </OncePopup>
        )}
        {votes.length > 0 && <VotePrompt prompts={votes} />}
        <a href="#main" className="skip-link">Skip to content</a>
        <header className={'top' + (user ? ' signed-in' : '')}>
          <Link href="/" className="brand" aria-label="Daily League, home"><img src="/logo.png" alt="" width="26" height="26" /> <span className="brand-text">Daily League</span></Link>
          {user && <Nav username={user.username} name={user.display_name} alerts={alerts} leagues={leagues} />}
          {!user && <ThemeToggle />}
          {user && <Link href="/settings" className="link" aria-label="Settings" title="Settings">⚙️</Link>}
          {!user && <Link href="/login" className="btn small">Log in</Link>}
        </header>
        <main id="main" tabIndex={-1} className={user ? 'signed-in' : ''}>{children}</main>
        <footer className={'foot' + (user ? ' with-nav signed-in' : '')}>
          <span>Daily League</span> · <Link href="/faq">FAQ</Link> · <Link href="/privacy">Privacy</Link> · <Link href={user ? "/games" : "/#games"}>Supported games</Link>
          {process.env.CONTACT_EMAIL && <> · <a href={`mailto:${process.env.CONTACT_EMAIL}`}>Contact</a></>}
          {!user && <> · <Link href="/signup">Sign up</Link></>}
        </footer>
      </body>
    </html>
  );
}
