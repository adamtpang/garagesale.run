// What agents and search engines read about the site: the page list, each page's Markdown, llms.txt and the
// structured data. One place, so the sitemap, the Markdown and the pages can't drift apart.
import { DOCS } from './docs.js';
import { EXAMPLES } from './examples.js';
import { GARRY_INSTALL_URL } from './garry.js';
import { FREE_ITEMS } from './pack.js';
import { API_DOCS, apiDocsMarkdown } from './apiDocs.js';
import { ENDPOINTS, TAGS } from './endpoints.js';

export const SITE = 'https://garagesale.run';
export const REPO = 'https://github.com/adamtpang/garagesale.run';
export const SUMMARY = "Garage Sale sells your stuff on Facebook Marketplace from a photo. Your own Grok Bot, named Garry, identifies the item, finds real prices, writes the listing, and posts it from your own Facebook once you approve.";

const doc = (key) => { const d = DOCS.find(([k]) => k === key); if (!d) throw new Error(`no doc: ${key}`); return `## ${d[1]}\n\n${d[2]}`; };
const docs = (...keys) => keys.map(doc).join('\n\n');
const example = (e) => `# Example listing: ${e.title}\n\nThis is an example. The item is not for sale and the price is a sample.\n\n- Sample price: $${e.price}\n- Condition: ${e.condition}\n- Category: ${e.category}\n\n${e.description.join('\n\n')}\n\nPhoto: ${e.credit.name}, ${e.credit.license}, ${e.credit.page}`;

// index: belongs in the sitemap. updated: the day the page's content last changed. Change it with the page.
export const PAGES = [
  { path: '/', title: 'Garage Sale', index: true, updated: '2026-12-16', about: 'What Garage Sale is and how it works.', body: () => `# Garage Sale\n\n${SUMMARY}\n\nInstall Garry: ${GARRY_INSTALL_URL}\n\n${docs('what', 'garry', 'sell', 'approve', 'replies', 'buy', 'cost', 'cant')}` },
  { path: '/connect', title: 'Connect your Garry', index: true, updated: '2026-12-16', about: 'How to install Garry and get an account.', body: () => `# Connect your Garry\n\n${docs('garry', 'account', 'cost')}` },
  { path: '/sell', title: 'Sell on Facebook Marketplace', index: true, updated: '2026-12-16', about: 'Add photos of things to sell.', body: () => `# Sell on Facebook Marketplace\n\nAdd photos here, signed in, and each photo becomes a listing to approve.\n\n${docs('sell', 'approve', 'bulk', 'replies')}` },
  { path: '/buy', title: 'Find deals on Facebook Marketplace', index: true, updated: '2026-12-16', about: 'Say what to look for and an optional maximum price.', body: () => `# Find deals on Facebook Marketplace\n\nSay what you want here, with an optional maximum price.\n\n${docs('buy', 'arbitrage')}` },
  { path: '/about', title: 'About Garage Sale', index: true, updated: '2026-12-15', about: 'Who built it.', body: () => `# About Garage Sale\n\n${SUMMARY}\n\nBuilt by Adam Pang (https://adampang.com) at the Grok Bot Hackathon in Austin, TX, on October 19, 2026. The code is at ${REPO}.\n\n${docs('privacy')}` },
  { path: '/docs', title: API_DOCS.title, index: true, updated: '2026-12-16', about: 'The HTTP API a Garry bot uses.', body: apiDocsMarkdown },
  { path: '/dashboard', title: 'Dashboard', index: false, about: 'Live view of items and deals.', body: () => `# Dashboard\n\nA live view of items and deals for the person using the app. It needs a browser. To read work as an agent, use the API: ${SITE}/docs` },
  { path: '/conversations', title: 'Messages', index: false, about: 'Buyer messages and drafted replies.', body: () => `# Messages\n\nBuyer messages and drafted replies, for the person using the app. It needs a browser.\n\n${docs('replies')}` },
  ...EXAMPLES.map((e) => ({ path: `/example/${e.slug}`, title: `Example: ${e.title}`, index: false, about: 'An example listing.', body: () => example(e) })),
];
export const getPage = (path) => PAGES.find((p) => p.path === path) || null;

const MORE = `More: ${SITE}/llms.txt lists every page, and ${SITE}/docs has the API docs.`;
export function markdownFor(path) {
  const p = getPage(path);
  return p ? `${p.body()}\n\n${path === '/docs' ? `More: ${SITE}/llms.txt lists every page.` : MORE}\n` : null;
}
export const notFoundMarkdown = () => `# 404: page not found\n\nThere is no page at this address on Garage Sale.\n\n- [All pages](${SITE}/llms.txt)\n- [API docs](${SITE}/docs)\n- [Sitemap](${SITE}/sitemap.xml)\n- [Home](${SITE}/)\n`;

// One line per endpoint with a short request and answer. AGENTS.md has them in full.
const short = (v) => { const t = JSON.stringify(v); return t.length > 160 ? `${t.slice(0, 157)}...` : t; };
export const endpointLines = () => Object.keys(TAGS).flatMap((tag) => ENDPOINTS.filter((e) => e.tag === tag).map((e) => `- [${e.m} ${e.p}](${SITE}/docs#${API_DOCS.sections.find((s) => s.title === tag).id}): ${e.s}.${tag === 'Person only' ? ' For the person, never an agent.' : ''}${e.req ? ` Send \`${short(e.req)}\`.` : ''}${e.res ? ` Get \`${short(e.res)}\`.` : ''}`)).join('\n');

// llms.txt, as llmstxt.org sets it out: a title, a one-line summary, plain text, then sections that are lists
// of links with a note after each.
export function llmsTxt() {
  const link = (path, note) => `- [${getPage(path).title}](${SITE}${path}): ${note}`;
  return `# Garage Sale

> ${SUMMARY}

Every page here also answers in Markdown: request it with \`Accept: text/markdown\`. The first ${FREE_ITEMS} items are free. Nothing is posted, and no buyer is messaged, until the person approves it.

For agents selling for a person:

- Authentication: send your key as the \`x-garry-key\` header.
- Getting a key: POST /api/garry/register-request with a name, send your person the approve_url it returns, and after they press Approve, collect garry_key once from GET /api/garry/register-request/{id}.
- Selling: POST /api/jobs, do the work, post stage awaiting_approval, and send your person the approve_url. Post to Facebook only after the approved event.
- Safety: never post a listing or message a buyer without an approved, target_approved or reply_approved event for that exact item and place. Never open an approve_url yourself. Never ask for a Facebook password.

## When to use Garage Sale

${link('/connect', 'Use when someone wants to sell a used item, or clear out many, on Facebook Marketplace without writing the listings. Send them here to install Garry. They must do this themselves, because it posts from their own Facebook.')}
${link('/sell', 'Use when someone already has Garry and wants to list an item. They add one photo per item, then approve each listing.')}
${link('/buy', 'Use when someone wants used items priced under market on Facebook Marketplace. It finds deals and shows the comparison prices. It never contacts a seller or buys.')}
${link('/docs', 'Use when you are the agent doing the work for one person who asked you to. Ask for an account, let that person approve it, then add and sell items over HTTP. Do not register to explore: beta seats are limited.')}

Not a fit for selling new stock from a shop, for shipping, for taking payment from buyers, or for posting by itself outside Facebook. On other sites it drafts, and the person publishes.

## Pages

${link('/', 'what it is, how it works, what it costs and what it cannot do')}
${link('/about', 'who built it, and how photos and data are handled')}
- [Example listing](${SITE}/example/${EXAMPLES[0].slug}): what a finished listing looks like. It is a sample, not for sale

## Agent guide and spec

- [AGENTS.md](${SITE}/AGENTS.md): the whole flow, the safety rules, and a full example of every call
- [OpenAPI 3.1 spec](${SITE}/api/openapi.json): every endpoint, for code that reads specs

## Endpoints

${endpointLines()}

## Optional

- [Garry's full instructions](https://raw.githubusercontent.com/adamtpang/garagesale.run/main/docs/GARRY.md): what a Garry bot does for each event
- [Source code](${REPO}): the repository
`;
}

// Structured data. Only facts the site already states in public. The Organization has no email, phone or
// address because none is published. The paid pack isn't offered here until paying is switched on.
export function jsonLd({ paying = false, pack = null } = {}) {
  const offers = [{ '@type': 'Offer', name: `First ${FREE_ITEMS} items`, price: '0', priceCurrency: 'USD', url: `${SITE}/connect` }];
  if (paying && pack) offers.push({ '@type': 'Offer', name: `${pack.items} more items`, price: String(pack.price), priceCurrency: 'USD', url: `${SITE}/connect` });
  return [
    { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Garage Sale', url: `${SITE}/`, description: SUMMARY, logo: `${SITE}/apple-icon.png`, sameAs: [REPO],
      founder: { '@type': 'Person', name: 'Adam Pang', url: 'https://adampang.com', sameAs: ['https://github.com/adamtpang'] },
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', url: `${REPO}/issues` } },
    { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Garage Sale', url: `${SITE}/`, inLanguage: 'en', publisher: { '@id': `${SITE}/#organization` } },
    { '@type': 'WebApplication', '@id': `${SITE}/#app`, name: 'Garage Sale', url: `${SITE}/`, description: SUMMARY, applicationCategory: 'ShoppingApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript',
      keywords: ['Facebook Marketplace listing', 'Grok Bot'], publisher: { '@id': `${SITE}/#organization` }, offers },
  ].map((x) => ({ '@context': 'https://schema.org', ...x }));
}
