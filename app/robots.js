import { siteOrigin } from '@/lib/site';

// robots.txt: account pages are off limits. Invites and profiles can be crawled only so search engines see their
// "noindex" tag (a blocked page can still be listed by its address alone).
export default function robots() {
  return {
    rules: { userAgent: '*', allow: ['/', '/faq', '/privacy', '/signup', '/login'], disallow: ['/leagues', '/reset', '/admin', '/api/', '/settings', '/notifications', '/friends', '/duels', '/me', '/share', '/games'] },
    sitemap: `${siteOrigin()}/sitemap.xml`,
    host: siteOrigin(),
  };
}
