// The docs page, kept as data so the page and its Markdown version always say the same thing. The endpoints come
// from the one list in endpoints.js.
import { ENDPOINTS, TAGS } from './endpoints.js';

const list = (tag) => ENDPOINTS.filter((e) => e.tag === tag).map((e) => [`${e.m} ${e.p}`, `${e.s}. ${e.d}${e.note ? ` ${e.note}` : ''}`]);
export const API_DOCS = {
  title: 'Garage Sale API docs',
  intro: "The Garage Sale API is the JSON over HTTPS API that a person's own bot uses to sell their things on Facebook Marketplace. The base address is https://garagesale.run. There is no MCP server, SDK or command line tool.",
  links: [['/AGENTS.md', 'Guide for agents, with an example of every call'], ['/api/openapi.json', 'OpenAPI 3.1 spec'], ['/llms.txt', 'Short summary of the site']],
  sections: [
    { id: 'when', title: 'When to use this API', text: ["Use it when you are an agent working for one person who asked you to sell something on Facebook Marketplace. You identify the item, find real prices, write the listing, and post it from that person's own Facebook. They approve each listing and each reply, and sign in to Facebook themselves."],
      list: ["Don't register to explore or test. Beta seats are limited, and each one is for a real person.", "Don't post a listing or send a buyer a message without an approved or reply_approved event for that exact item or reply.", 'To answer questions about Garage Sale, read https://garagesale.run/llms.txt. You need no account for that.'] },
    { id: 'auth', title: 'Authentication', text: ['Ask for an account, and send your person the approve_url it returns. After they press Approve, collect your garry_key. It is shown only once, so save it as a secret. Send it on every other call as the x-garry-key header. Never put it in a chat, a URL or a public file.'],
      code: `curl -X POST https://garagesale.run/api/garry/register-request \\\n  -H "Content-Type: application/json" \\\n  -d '{"name": "FIRST_NAME"}'` },
    { id: 'onboarding', title: 'Onboarding', text: [TAGS.Onboarding], endpoints: list('Onboarding') },
    { id: 'items', title: 'Items', text: [TAGS.Items], endpoints: list('Items') },
    { id: 'work', title: 'Work', text: ['Claim each piece of work before doing it, and report it done afterwards. Claiming is what stops a listing being posted twice.'], endpoints: list('Work') },
    { id: 'person', title: 'Person only', text: [TAGS['Person only']], endpoints: list('Person only') },
    { id: 'public', title: 'Public', text: [TAGS.Public], endpoints: list('Public') },
    { id: 'owner', title: 'Site owner', text: [TAGS['Site owner']], endpoints: list('Site owner') },
    { id: 'errors', title: 'Errors', text: ['Every error is JSON with four fields: error says what went wrong, code is stable for your program to check, hint says what to do, and docs_url points here.'],
      list: ['400: the request is missing something. Nothing was changed.', '401: the x-garry-key header is missing or wrong.', '402: no items are left. Your person can buy more.', '403: the item belongs to another account, or no open seat is left. An invite code still works when seats are full.', '404: there is no such item or address.', '409: the item is not in a state that allows this. Read it again.', '410: a link or request is used up or has expired.', '503: wait a minute and try again.'] },
    { id: 'guide', title: 'Full guide', text: ['What a bot does for each event, step by step, is at https://github.com/adamtpang/garagesale.run/blob/main/docs/GARRY.md.'] },
  ],
};
export function apiDocsMarkdown() {
  const out = [`# ${API_DOCS.title}`, API_DOCS.intro, API_DOCS.links.map(([u, t]) => `- [${t}](https://garagesale.run${u})`).join('\n')];
  for (const s of API_DOCS.sections) {
    out.push(`## ${s.title}`, ...(s.text || []));
    if (s.list) out.push(s.list.map((l) => `- ${l}`).join('\n'));
    if (s.code) out.push(`\`\`\`sh\n${s.code}\n\`\`\``);
    if (s.endpoints) out.push(s.endpoints.map(([e, d]) => `- \`${e}\`: ${d}`).join('\n'));
  }
  return out.join('\n\n');
}
