import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { jobIsOpen } from '@/lib/content';
import { siteUrl } from '@/lib/seo';
import { getContent } from '@/lib/site';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const content = await getContent();
  if (!content.seo.allowIndexing) return [];
  const base = siteUrl(content) || await requestOrigin();
  const pages = [{ key: 'home', path: '/', priority: 1 }, { key: 'hire', path: '/hire-the-center', priority: 0.8 }, { key: 'contact', path: '/contact', priority: 0.7 }, { key: 'privacy', path: '/privacy', priority: 0.3 }] as const;
  const careers = content.careers.jobs.filter(j => jobIsOpen(j)).map(j => ({ url: `${base}/careers/${j.id}`, changeFrequency: 'monthly' as const, priority: 0.5 }));
  const inPerson = content.pathways.filter(p => p.visible && p.active && p.applyMethod === 'in-person').map(p => ({ url: `${base}/how-to-apply/${p.id}`, changeFrequency: 'monthly' as const, priority: 0.7 }));
  return [...pages.filter(p => p.key === 'privacy' || !content.seo.pages[p.key].noindex).map(p => ({ url: `${base}${p.path === '/' ? '' : p.path}`, changeFrequency: 'monthly' as const, priority: p.priority })),
    { url: `${base}/careers`, changeFrequency: 'weekly' as const, priority: 0.6 }, ...careers, ...inPerson];
}

async function requestOrigin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  return host ? `${h.get('x-forwarded-proto') ?? 'https'}://${host}` : '';
}
