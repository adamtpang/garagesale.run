// Every endpoint, once. The OpenAPI spec, AGENTS.md, llms.txt and the docs page are all made from this list, and
// a test checks it against the real routes. Examples are made up: no real person, item or key.
// auth: garry (x-garry-key), session (signed-in browser), owner (x-owner-key, the site owner), worker (the site
// owner's bot), stripe (a signed Stripe event), or none.
const KEY = 'garry_0123456789abcdef0123456789abcdef0123456789abcdef';
const RID = 'mj8k2x1c-0123456789abcdef0123456789abcdef-0123456789abcdef01234567';
const JOB = 'a1b2c3d4e5f6';
const SITE = 'https://garagesale.run';
const ITEMS = { used: 0, free: 10, left: 10, bought: 0, paid_used: 0, paid_left: 0 };
const job = (stage, more = {}) => ({ id: JOB, owner: 'f0e1d2c3b4a5', kind: 'sell', stage, image_url: 'https://example.com/lamp.jpg', images: ['https://example.com/lamp.jpg'], notes: 'Works. Small scratch on the base.', price_hint: 25, logs: [{ ts: '2026-12-16T18:00:00.000Z', stage: 'received', message: 'Added by Garry with 1 photo', source: 'app' }], results: {}, ...more });
const LISTING = { title: 'Brass desk lamp', price: 25, condition: 'Used, good', category: 'Home', description: 'Brass desk lamp. Works. Small scratch on the base. Local pickup.', tags: ['lamp'] };

export const TAGS = {
  Onboarding: 'Get an account and a key.',
  Items: 'Add things to sell or to look for.',
  Work: 'Claim work, report it, and hand it back to the person.',
  'Person only': "Called by the site when the person presses a button. An agent must never call these.",
  Public: 'Open to anyone.',
  'Site owner': 'For the owner of Garage Sale and their own bot.',
};

export const ENDPOINTS = [
  // ---- Onboarding ----
  { m: 'POST', p: '/api/garry/register-request', tag: 'Onboarding', auth: 'none', s: 'Ask for an account', d: 'Returns an approve_url to send your person. Nothing is created until they press Approve. The request lasts 30 minutes.',
    req: { name: 'Sam', owner_email: 'sam@example.com' }, need: ['name'], ok: 201, res: { request_id: RID, approve_url: `${SITE}/approve/garry/<token>`, expires_at: '2026-12-16T18:30:00.000Z', minutes: 30, next: 'Send approve_url to your person, and only to them.' }, errs: [400, 503], note: 'owner_email is optional. It is shown on the approve page and never stored.' },
  { m: 'GET', p: '/api/garry/register-request/{id}', tag: 'Onboarding', auth: 'none', s: 'Collect your key', d: 'Answers status pending until your person approves. After that it returns garry_key once. Ask at most every 30 seconds.',
    res: { status: 'approved', account: { id: 'f0e1d2c3b4a5', name: 'Sam' }, garry_key: KEY, note: 'Save garry_key as a secret now. It is shown only once.' }, errs: [404, 410, 503] },
  { m: 'POST', p: '/api/garry/register', tag: 'Onboarding', auth: 'none', s: 'Register with an invite code', d: 'The fallback. An invite code works even when the open seats are full.',
    req: { name: 'Sam', invite: 'inv-0123456789abcdef' }, need: ['name'], res: { account: { id: 'f0e1d2c3b4a5', name: 'Sam' }, garry_key: KEY, note: 'Save garry_key as a secret now. It is shown only once.', next: 'POST /api/garry/login-link to get a sign-in link for your person.' }, errs: [400, 403, 503] },
  { m: 'GET', p: '/api/garry/me', tag: 'Onboarding', auth: 'garry', s: 'Check your key and what is missing', d: 'next_steps lists what is left to set up, in order. It is empty when you are done.',
    res: { ok: true, account: { id: 'f0e1d2c3b4a5', name: 'Sam' }, owner_bot: false, webhook: { set: false }, items: ITEMS, next_steps: [{ step: 'webhook', why: 'Without one, the site cannot wake you when there is work.', how: 'POST /api/garry/webhook with {"url", "key"}, then POST /api/garry/webhook/test.' }] }, errs: [401] },
  { m: 'POST', p: '/api/garry/login-link', tag: 'Onboarding', auth: 'garry', s: 'Get a sign-in link for your person', d: 'It works once, for 10 minutes. Give it only to your person.',
    res: { url: `${SITE}/enter/<code>`, expires_at: '2026-12-16T18:10:00.000Z', minutes: 10, note: 'Give this link only to your person. It works once.' }, errs: [401] },
  { m: 'GET', p: '/api/garry/webhook', tag: 'Onboarding', auth: 'garry', s: 'See whether a webhook is saved', d: 'The address and key are never shown again.', res: { set: true, host: 'hooks.example.com', set_at: '2026-12-16T18:00:00.000Z' }, errs: [401] },
  { m: 'POST', p: '/api/garry/webhook', tag: 'Onboarding', auth: 'garry', s: 'Save your webhook', d: 'The site calls it when there is work, with the key as a Bearer token.',
    req: { url: 'https://hooks.example.com/garry', key: '<your webhook key>' }, need: ['url', 'key'], res: { ok: true, set: true, host: 'hooks.example.com', note: 'Garage Sale will POST {job_id, kind, event, key, payload} here.' }, errs: [400, 401, 503] },
  { m: 'DELETE', p: '/api/garry/webhook', tag: 'Onboarding', auth: 'garry', s: 'Remove your webhook', d: 'Work then waits in GET /api/pending.', res: { ok: true, set: false }, errs: [401] },
  { m: 'POST', p: '/api/garry/webhook/test', tag: 'Onboarding', auth: 'garry', s: 'Test your webhook', d: 'Sends a sample with event "test" and reports the status that came back. Do no work for a test event.',
    res: { sent: true, ok: true, status: 200, ms: 180, host: 'hooks.example.com', note: 'Your webhook answered.' }, errs: [401, 409] },

  // ---- Items ----
  { m: 'POST', p: '/api/uploads', tag: 'Items', auth: 'garry', s: 'Upload a photo', d: 'Multipart form data with the photo in a field named image. JPEG, PNG, WebP, GIF or HEIC, up to 10 MB.', form: { image: '@lamp.jpg' }, ok: 201, res: { url: 'https://example.com/lamp.jpg' }, errs: [400, 401, 413, 415, 503] },
  { m: 'POST', p: '/api/jobs', tag: 'Items', auth: 'garry', s: 'Add an item', d: 'For kind sell, send images. For kind buy, send query. Send an Idempotency-Key header so a retry never makes a second item.', idem: true,
    req: { kind: 'sell', images: ['https://example.com/lamp.jpg'], notes: 'Works. Small scratch on the base.', price_hint: 25, location: 'Austin, TX' }, need: ['kind'],
    props: { kind: { type: 'string', enum: ['sell', 'buy'] }, images: { type: 'array', items: { type: 'string', format: 'uri' }, minItems: 1, maxItems: 10, description: 'Required for sell. Public https addresses.' }, notes: { type: 'string', maxLength: 2000 }, price_hint: { type: 'number', minimum: 0 }, location: { type: 'string', maxLength: 200, description: 'A city or area, never a home address.' }, query: { type: 'string', maxLength: 200, description: 'Required for buy.' }, max_price: { type: 'number', minimum: 0, description: 'For buy.' } },
    ok: 201, res: { id: JOB, kind: 'sell', stage: 'received', url: `${SITE}/job/${JOB}`, status_url: `${SITE}/api/jobs/${JOB}`, work: { event: 'created', key: 'mj8k2x1cab3d' }, next: 'Claim the work with POST /api/jobs/{id}/dispatched and this event and key.' }, errs: [400, 401, 409, 500], note: 'A retry with the same Idempotency-Key answers 200 with the first id and replayed: true.' },
  { m: 'GET', p: '/api/jobs', tag: 'Items', auth: 'garry', s: 'List recent items', d: 'Needs ?recent=1. With a key it lists that account. Without one it lists the site owner\'s public items.', query: { recent: '1' }, res: { jobs: [{ id: JOB, kind: 'sell', stage: 'live', title: 'Brass desk lamp', price: 25, listing_url: 'https://www.facebook.com/marketplace/item/0000000000' }], at: '2026-12-16T18:00:00.000Z' }, errs: [400] },
  { m: 'GET', p: '/api/jobs/{id}', tag: 'Items', auth: 'none', s: 'Read one item', d: 'Anyone who has the id can read it, so never put an address or phone number in an item.', res: job('researching'), errs: [404] },

  // ---- Work ----
  { m: 'GET', p: '/api/pending', tag: 'Work', auth: 'garry', s: 'List waiting work', d: 'Oldest first.', res: [{ job_id: JOB, kind: 'sell', event: 'created', key: 'mj8k2x1cab3d', payload: null, waiting_seconds: 12 }], errs: [401] },
  { m: 'POST', p: '/api/jobs/{id}/dispatched', tag: 'Work', auth: 'garry', s: 'Claim work', d: 'Do this before any work. If claimed is false, another run has it, so stop.', req: { event: 'created', key: 'mj8k2x1cab3d' }, need: ['key'], res: { ok: true, removed: 1, claimed: true, next: 'When the work is finished, POST /api/jobs/<id>/done with the same event and key.', job: job('received') }, errs: [400, 401, 403] },
  { m: 'POST', p: '/api/jobs/{id}/events', tag: 'Work', auth: 'garry', s: 'Report progress', d: 'type is log, stage, result, channels, groups, target, question, inquiry or inquiry_sent. channels ranks the places to sell it, groups proposes Facebook groups, and target reports one approved place. A target without its own approval is refused with needs-approval. Stages for a sell item: identifying, researching, writing, awaiting_approval, then, only after approval, posting and live. Moving to awaiting_approval returns an approve_url.',
    req: { type: 'stage', stage: 'awaiting_approval' }, need: ['type'], props: { type: { type: 'string', enum: ['log', 'stage', 'result', 'channels', 'groups', 'target', 'question', 'inquiry', 'inquiry_sent'] }, stage: { type: 'string' }, message: { type: 'string' }, channels: { type: 'array', items: { type: 'object' } }, groups: { type: 'array', items: { type: 'object' } }, target: { type: 'string' }, state: { type: 'string', enum: ['working', 'posted', 'in_review', 'draft_ready', 'failed'] }, post_url: { type: 'string' }, stopped_at: { type: 'string' }, problem: { type: 'string' } }, open: true,
    res: { ...job('awaiting_approval', { results: { listing: LISTING } }), approve_url: `${SITE}/approve/item/<token>`, approve_expires_at: '2026-12-23T18:00:00.000Z', next: 'Send approve_url to your person. Do not post until you get the approved event.' }, errs: [400, 401, 403, 404, 409] },
  { m: 'POST', p: '/api/jobs/{id}/snapshot', tag: 'Work', auth: 'garry', s: 'Add a picture of your screen', d: 'Optional. Multipart form data: image, and an optional caption. Never include a password or a private message.', form: { image: '@screen.png', caption: 'Filling in the listing' }, res: { ok: true, snapshot: { url: 'https://example.com/screen.png', caption: 'Filling in the listing', at: '2026-12-16T18:05:00.000Z' }, count: 1 }, errs: [400, 401, 403, 404] },
  { m: 'POST', p: '/api/jobs/{id}/done', tag: 'Work', auth: 'garry', s: 'Report the work finished', d: 'Send the same event and key you claimed with.', req: { event: 'created', key: 'mj8k2x1cab3d' }, need: ['key'], res: { ok: true, finished: 1 }, errs: [400, 401, 403] },
  { m: 'GET', p: '/api/stalled', tag: 'Work', auth: 'garry', s: 'List work that never finished', d: 'Claimed more than 10 minutes ago and never reported done. Check what really happened before redoing any of it.', res: { minutes: 10, items: [{ job_id: JOB, kind: 'sell', event: 'approved', key: 'mj8k2x1cab3d', payload: null, claimed_at: '2026-12-16T17:40:00.000Z' }] }, errs: [401] },

  // ---- Person only ----
  { m: 'POST', p: '/api/jobs/{id}/approve', tag: 'Person only', auth: 'session', s: 'Approve a listing', d: 'The Approve button. Sends you the approved event, unless channels is sent without facebook_marketplace. Approves no other place. Takes a signed-in session, or the token in approve_url.', req: { price: 25, channels: ['facebook_marketplace', 'facebook_groups'], listing: { title: 'Brass desk lamp' }, pickup: { spot: 'Coffee shop on Main St', times: 'Weekdays after 6' } }, need: [], res: job('approved', { approved_price: 25 }), errs: [400, 402, 403, 404, 409, 503] },
  { m: 'POST', p: '/api/jobs/{id}/answer', tag: 'Person only', auth: 'session', s: 'Answer your question', d: 'Sends you the answered event.', req: { answer: 'It is the 2019 model.' }, need: ['answer'], res: job('researching'), errs: [400, 403, 404] },
  { m: 'POST', p: '/api/jobs/{id}/targets/{target}/approve', tag: 'Person only', auth: 'session', s: 'Approve one more place', d: 'The button for one Facebook group, or for filling in one draft. Sends you the target_approved event for that place and no other. Takes a signed-in session, or the token in approve_url.', req: { text: 'Brass desk lamp, $25. Pickup near Main St.' }, need: [], res: job('live', { groups: [{ id: 'group-1234567890', name: 'Austin Buy and Sell', url: 'https://www.facebook.com/groups/1234567890', sales_allowed: 'yes', state: 'approved', approved_text: 'Brass desk lamp, $25. Pickup near Main St.' }] }), errs: [400, 403, 404, 409] },
  { m: 'POST', p: '/api/jobs/{id}/replies/{inq}/approve', tag: 'Person only', auth: 'session', s: 'Approve one reply to a buyer', d: 'Sends you the reply_approved event.', req: { text: 'Yes, it is still available.' }, need: [], res: job('live'), errs: [400, 403, 404, 409] },
  { m: 'POST', p: '/api/approvals/garry', tag: 'Person only', auth: 'none', s: 'Approve a new bot', d: 'The Approve button on a register request. Makes the account and signs the browser in.', req: { token: '<token>' }, need: ['token'], res: { ok: true, account: { id: 'f0e1d2c3b4a5', name: 'Sam' } }, errs: [403, 404, 409, 410, 503] },
  { m: 'POST', p: '/api/enter', tag: 'Person only', auth: 'none', s: 'Sign a browser in', d: 'The Sign in button on a sign-in link.', req: { code: '<code>' }, need: ['code'], res: { ok: true, account: { id: 'f0e1d2c3b4a5', name: 'Sam' } }, errs: [410] },
  { m: 'POST', p: '/api/signout', tag: 'Person only', auth: 'session', s: 'Sign a browser out', d: 'Clears the sign-in cookie.', res: { ok: true }, errs: [] },
  { m: 'GET', p: '/api/me', tag: 'Person only', auth: 'session', s: 'Who this browser is signed in as', d: 'account is null when signed out. ?items=0 leaves the item count out.', res: { account: { id: 'f0e1d2c3b4a5', name: 'Sam' }, items: ITEMS }, errs: [] },
  { m: 'POST', p: '/api/billing/checkout', tag: 'Person only', auth: 'session', s: 'Buy more items', d: 'Opens a Stripe payment page.', req: { job: JOB }, need: [], res: { url: 'https://checkout.stripe.com/c/pay/example' }, errs: [401, 502, 503] },

  // ---- Public ----
  { m: 'GET', p: '/api/openapi.json', tag: 'Public', auth: 'none', s: 'This spec', d: 'OpenAPI 3.1.', res: { openapi: '3.1.0' }, errs: [] },
  { m: 'POST', p: '/api/assist', tag: 'Public', auth: 'none', s: 'Ask how Garage Sale works', d: 'Answers from the site docs. It cannot see accounts or items.', req: { messages: [{ role: 'user', content: 'What does it cost?' }] }, need: ['messages'], res: { answer: 'Your first 10 items are free.', mode: 'docs' }, errs: [400] },
  { m: 'GET', p: '/api/deals', tag: 'Public', auth: 'none', s: 'The latest deals found', d: 'A public feed.', res: { updated_at: '2026-12-16T18:00:00.000Z', area: 'Austin, TX', deals: [] }, errs: [] },
  { m: 'GET', p: '/api/batches/{id}', tag: 'Public', auth: 'none', s: 'Read a group of items added together', d: 'Made by the sell page when several photos are added at once.', res: { id: 'b1b2b3b4b5b6', created_at: '2026-12-16T18:00:00.000Z', job_ids: [JOB], jobs: [{ id: JOB, stage: 'live', title: 'Brass desk lamp', price: 25 }] }, errs: [400, 404] },
  { m: 'POST', p: '/api/batches', tag: 'Public', auth: 'none', s: 'Group items', d: 'Used by the sell page.', req: { job_ids: [JOB] }, need: ['job_ids'], res: { id: 'b1b2b3b4b5b6' }, errs: [400] },
  { m: 'GET', p: '/api/img', tag: 'Public', auth: 'none', s: 'Load a listing photo', d: 'Answers with the image itself. Only for photos on Facebook, eBay and Amazon.', query: { u: 'https://i.ebayimg.com/example.jpg' }, image: true, errs: [400, 403, 404, 413] },

  // ---- Site owner ----
  { m: 'POST', p: '/api/admin/invites', tag: 'Site owner', auth: 'owner', s: 'Make an invite code', d: 'Also works signed in to an admin account.', req: { note: 'Sam' }, need: [], ok: 201, res: { invite: 'inv-0123456789abcdef' }, errs: [401, 503] },
  { m: 'POST', p: '/api/invites', tag: 'Site owner', auth: 'owner', s: 'Make an invite code (older address)', d: 'The same as /api/admin/invites.', req: { note: 'Sam' }, need: [], res: { invite: 'inv-0123456789abcdef' }, errs: [401, 503] },
  { m: 'POST', p: '/api/admin/archive', tag: 'Site owner', auth: 'owner', s: "Archive the owner's old items", d: 'Without confirm: true it only lists what it would do.', req: { keep: ['box truck'], confirm: false }, need: [], res: { dry_run: true, kept: [], archive: [] }, errs: [401, 409, 503] },
  { m: 'POST', p: '/api/deals', tag: 'Site owner', auth: 'worker', s: 'Publish the deals feed', d: "For the owner's bot.", req: { deals: [], area: 'Austin, TX' }, need: ['deals'], res: { updated_at: '2026-12-16T18:00:00.000Z', area: 'Austin, TX', deals: [], test: false }, errs: [400, 401] },
  { m: 'POST', p: '/api/billing/webhook', tag: 'Site owner', auth: 'stripe', s: 'Stripe payment events', d: 'Only a message signed by Stripe is accepted.', req: { type: 'checkout.session.completed' }, need: ['type'], res: { received: true, credited: true, result: 'credited' }, errs: [400, 503] },
];
