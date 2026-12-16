import { SITE } from '../lib/agent';
// One-time sign-in links are the only thing crawlers are asked to leave alone.
export default function robots() {
  return { rules: [{ userAgent: '*', allow: '/', disallow: '/enter/' }], sitemap: `${SITE}/sitemap.xml` };
}
