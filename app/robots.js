import { siteOrigin } from '@/lib/site';

// robots.txt: the public pages can be indexed; invites, profiles, leagues and account pages can't (they carry real names).
export default function robots() {
  return {
    rules: { userAgent: '*', allow: ['/', '/faq', '/privacy', '/signup', '/login'], disallow: ['/join/', '/u/', '/leagues', '/reset', '/admin', '/api/', '/settings', '/notifications', '/friends', '/duels', '/me', '/share', '/games'] },
    sitemap: `${siteOrigin()}/sitemap.xml`,
    host: siteOrigin(),
  };
}
