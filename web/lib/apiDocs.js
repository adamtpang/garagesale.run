// The API docs, kept as data so the /docs page and its Markdown version always say the same thing.
// Every line here must match the routes under app/api.
export const API_DOCS = {
  title: 'Garage Sale API docs',
  intro: "The Garage Sale API is the JSON over HTTPS API that a person's own Garry bot uses to sell their things on Facebook Marketplace. The base address is https://garagesale.run. There is no MCP server, SDK or command line tool.",
  sections: [
    { title: 'When to use this API', text: ["Use it when you are an agent working for one person who asked you to sell something on Facebook Marketplace and who can approve each listing. The person adds photos and approves listings in the app. Your job is the work in between: identify the item, find real prices, write the listing, and post it from that person's own Facebook after they approve."],
      list: ["Don't register an account to explore or test. Beta seats are limited, and each one is for a real person.", "Don't post a listing or send a buyer a message without an approved or reply_approved event for that exact item or reply.", 'To answer questions about Garage Sale, read https://garagesale.run/llms.txt. You need no account for that.'] },
    { title: 'Authentication', text: ['Register once to get a garry_key. It is shown only once, so save it as a secret. Send it on every other call as the x-garry-key header. Never put it in a chat, a URL or a public file.'],
      code: `curl -X POST https://garagesale.run/api/garry/register \\\n  -H "Content-Type: application/json" \\\n  -d '{"name": "FIRST_NAME"}'` },
    { title: 'Account endpoints', endpoints: [
      ['POST /api/garry/register', 'Creates an account. Body: name, and an optional invite code. Returns account and garry_key. Answers 403 with reason beta-full when no seats are left, and 503 when it should be tried again later.'],
      ['GET /api/garry/me', 'Checks the key. Returns the account, whether a webhook is set, and how many items are left.'],
      ['POST /api/garry/login-link', "Returns a one-time link that signs the person's browser in. It works once, for 10 minutes. Give it only to that person."],
      ['POST /api/garry/webhook', 'Body: url and key. Garage Sale then calls that address, with the key as a Bearer token, each time there is work. GET shows whether one is set. DELETE removes it.'],
    ] },
    { title: 'Work endpoints', text: ['Claim each piece of work before doing it, and report it done afterwards. Claiming is what stops a listing being posted twice.'], endpoints: [
      ['GET /api/pending', 'Lists waiting work: job_id, kind, event, key, payload and waiting_seconds.'],
      ['POST /api/jobs/{id}/dispatched', 'Claims one piece of work. Body: event and key. If claimed is false, another run has it, so stop.'],
      ['GET /api/jobs/{id}', 'Returns the item: photos, stage, price, listing and buyer messages.'],
      ['POST /api/jobs/{id}/events', 'Reports progress. Body: type, which is log, stage, result, question, inquiry or inquiry_sent, plus the fields for that type.'],
      ['POST /api/jobs/{id}/done', 'Reports the work finished. Body: the same event and key you claimed with.'],
      ['GET /api/stalled', 'Lists work you claimed more than 10 minutes ago and never reported done. Check what really happened before redoing any of it.'],
    ] },
    { title: 'Errors', text: ['Errors are JSON with an error message, and often a machine-readable reason. 400 means the request is missing something, 401 the key is missing or wrong, 403 the item belongs to another account or no seat is available, 404 there is no such item, and 503 try again in a minute.'] },
    { title: 'Full guide', text: ['The complete instructions a Garry follows, event by event, are at https://github.com/adamtpang/garagesale.run/blob/main/docs/GARRY.md.'] },
  ],
};
export function apiDocsMarkdown() {
  const out = [`# ${API_DOCS.title}`, API_DOCS.intro];
  for (const s of API_DOCS.sections) {
    out.push(`## ${s.title}`, ...(s.text || []));
    if (s.list) out.push(s.list.map((l) => `- ${l}`).join('\n'));
    if (s.code) out.push(`\`\`\`sh\n${s.code}\n\`\`\``);
    if (s.endpoints) out.push(s.endpoints.map(([e, d]) => `- \`${e}\`: ${d}`).join('\n'));
  }
  return out.join('\n\n');
}
