import { SITE, PAGES } from '../lib/agent';
export default function sitemap() {
  return PAGES.filter((p) => p.index).map((p) => ({ url: p.path === '/' ? `${SITE}/` : `${SITE}${p.path}`, lastModified: p.updated }));
}
