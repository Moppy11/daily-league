'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Avatar } from './ui';
import ThemeToggle from './ThemeToggle';
import LogoutButton from './LogoutButton';

const ITEMS = [
  ['/', '🏠', 'Today'],
  ['/leagues', '🏆', 'Leagues'],
  ['/games', '🎮', 'Games'],
  ['/friends', '👥', 'Friends'],
  ['/notifications', '🔔', 'Alerts'],
  ['/me', '📈', 'Stats'],
];
// The phone dock has room for four plus the post button; Friends and Alerts sit in the top bar there.
const DOCK = ['/', '/leagues', '/games', '/me'];

function Badge({ n }) {
  return n > 0 ? <b className="badge" aria-hidden="true">{n > 9 ? '9+' : n}</b> : null;
}

export default function Nav({ username, name, alerts = 0, leagues = [] }) {
  const path = usePathname();
  const active = (href) =>
    href === '/' ? path === '/' : href === '/me' ? path === '/me' || path === `/u/${username}` : path.startsWith(href);
  const item = ([href, icon, label]) => (
    <Link key={href} href={href} prefetch={href === '/notifications' ? false : undefined} className={active(href) ? 'on' : ''} aria-current={active(href) ? 'page' : undefined}>
      <span aria-hidden="true">{icon}</span><em>{label}</em>{href === '/notifications' && alerts > 0 && !active(href) && <span className="sr-only">, {alerts} new</span>}
      {href === '/notifications' && !active(href) && <Badge n={alerts} />}
    </Link>
  );
  return (
    <>
      {/* Computers: a sidebar. */}
      <nav className="side" aria-label="Main">
        <Link href="/" className="brand"><img src="/logo.png" alt="" width="28" height="28" /> Daily League</Link>
        <div className="side-nav">{ITEMS.map(item)}</div>
        <Link href="/share" className="btn primary side-post">＋ Post a result</Link>
        {leagues.length > 0 && <small className="side-label">Your leagues</small>}
        <div className="side-leagues">
          {leagues.map((l) => (
            <Link key={l.id} href={`/leagues/${l.id}`} className={'side-league' + (path.startsWith(`/leagues/${l.id}`) ? ' on' : '')} aria-current={path.startsWith(`/leagues/${l.id}`) ? 'page' : undefined}>
              <Avatar name={l.name} size={28} /><span>{l.name}</span>
            </Link>
          ))}
          <Link href="/leagues#create" className="side-new">＋ New league</Link>
        </div>
        <div className="side-foot">
          <Link href="/me" className="side-me"><Avatar name={name} size={36} /><span className="grow"><b>{name}</b><small>@{username}</small></span></Link>
          <div className="side-tools">
            <ThemeToggle />
            <Link href="/settings" className={'link' + (active('/settings') ? ' on' : '')} aria-label="Settings" aria-current={active('/settings') ? 'page' : undefined} title="Settings">⚙️</Link>
            <LogoutButton />
          </div>
        </div>
      </nav>

      <Link href="/friends" className={'top-alerts top-friends' + (active('/friends') ? ' on' : '')} aria-label="Friends and duels" aria-current={active('/friends') ? 'page' : undefined} title="Friends and duels">👥</Link>
      {/* Phones: alerts up top, a floating dock at the bottom with the post button in the middle. */}
      <Link href="/notifications" prefetch={false} className={'top-alerts' + (active('/notifications') ? ' on' : '')} aria-label={alerts > 0 && !active('/notifications') ? `Alerts, ${alerts} new` : 'Alerts'} aria-current={active('/notifications') ? 'page' : undefined} title="Alerts">
        🔔<Badge n={active('/notifications') ? 0 : alerts} />
      </Link>
      <Link href="/settings" className={'top-alerts top-settings' + (active('/settings') ? ' on' : '')} aria-label="Settings" aria-current={active('/settings') ? 'page' : undefined} title="Settings">⚙️</Link>
      <nav className="tabs dock" aria-label="Main menu">
        {ITEMS.filter(([h]) => DOCK.includes(h)).slice(0, 2).map(item)}
        <Link href="/share" className="fab" aria-label="Post a result">＋</Link>
        {ITEMS.filter(([h]) => DOCK.includes(h)).slice(2).map(item)}
      </nav>
    </>
  );
}
