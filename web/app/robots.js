import { SITE } from '../lib/agent';
// Private links, for signing in and approving, are the only things crawlers are asked to leave alone.
export default function robots() {
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/enter/', '/approve/'] }], sitemap: `${SITE}/sitemap.xml` };
}
