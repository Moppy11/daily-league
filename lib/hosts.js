// Which address is the site's home, and which older addresses should send people there.
// CANONICAL_HOST is set once the custom domain is live (e.g. dailyleague.app). Until then the home is
// dailyleague.vercel.app, and only Vercel's first address forwards to it.
// EXTRA_OLD_HOSTS (comma separated) is for testing the move locally.
export function canonicalHost() {
  return (process.env.CANONICAL_HOST || 'dailyleague.vercel.app').toLowerCase();
}

export function oldHosts() {
  const home = canonicalHost();
  const hosts = ['daily-league-alpha.vercel.app', 'dailyleague.vercel.app',
    ...(process.env.EXTRA_OLD_HOSTS || '').split(',')].map((h) => h.trim().toLowerCase()).filter(Boolean);
  return new Set(hosts.filter((h) => h !== home));
}

// Real addresses are https; a host with a port number is a local test server, which is plain http.
export function homeOrigin() {
  const host = canonicalHost();
  return `${/:\d+$/.test(host) ? 'http' : 'https'}://${host}`;
}
