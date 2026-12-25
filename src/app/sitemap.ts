import type { MetadataRoute } from 'next';
import { isCareersMode } from '@/config/siteMode';
import { getSystems } from '@/lib/repo';
import { site } from '@/lib/site';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = site.url.replace(/\/$/, '');
  const now = new Date();

  if (isCareersMode()) {
    // No date: search engines stop trusting a site that says every page changed just now
    return ['', '/resume-check', '/guides/two-column-resume', '/guides/high-ats-score-no-interview-calls', '/guides/bcom-fresher-resume', '/about', '/privacy', '/terms', '/refund-policy', '/shipping-policy', '/contact'].map((p) => ({
      url: `${base}${p}`,
      changeFrequency: (p === '' ? 'weekly' : 'monthly') as 'weekly' | 'monthly',
      priority: p === '' ? 1.0 : p === '/resume-check' ? 0.9 : 0.6,
    }));
  }

  const pages = ['', '/services', '/how-it-works', '/pricing', '/integrations', '/about', '/contact'].map((p) => ({
    url: `${base}${p}`,
    lastModified: now,
    changeFrequency: (p === '' ? 'weekly' : 'monthly') as 'weekly' | 'monthly',
    priority: p === '' ? 1.0 : 0.8,
  }));
  const systems = (await getSystems()).map((s) => ({
    url: `${base}/services/${s.slug}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));
  return [...pages, ...systems];
}
