import { siteOrigin } from '@/lib/site';

// sitemap.xml: the pages worth finding in search.
export default function sitemap() {
  const base = siteOrigin();
  return [
    { url: base + '/', changeFrequency: 'daily', priority: 1 },
    { url: base + '/faq', changeFrequency: 'weekly', priority: 0.6 },
    { url: base + '/signup', changeFrequency: 'monthly', priority: 0.5 },
    { url: base + '/privacy', changeFrequency: 'yearly', priority: 0.2 },
  ];
}
