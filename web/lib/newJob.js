// Checks what an agent sends to POST /api/jobs. Pure, so it can be tested without storage.
import crypto from 'crypto';
import { checkWebhookUrl } from './wake.js';

export const MAX_IMAGES = 10;
const bad = (error, hint) => ({ error, hint });
const words = (v, max) => String(v ?? '').trim().slice(0, max);
// A number of dollars, or undefined when nothing was sent, or null when what was sent isn't one.
const dollars = (v) => { if (v === undefined || v === null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 10000000 ? n : null; };

// The site never fetches these addresses. It stores them, and the agent and the page load them.
export function readJob(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('Send a JSON object.', 'For example: {"kind": "sell", "images": ["https://..."]}.');
  const job = { kind: body.kind };
  const notes = words(body.notes, 2000); const location = words(body.location, 200);
  if (notes) job.notes = notes;
  if (location) job.location = location;
  if (body.kind === 'buy') {
    job.query = words(body.query, 200);
    if (!job.query) return bad('query is required for a buy job.', 'Say what to look for, such as "road bike, size 54".');
    const max = dollars(body.max_price);
    if (max === null) return bad('max_price must be a number of dollars.', 'For example: 250. Leave it out for no limit.');
    if (max !== undefined) job.max_price = max;
    return { job };
  }
  if (body.kind !== 'sell') return bad('kind must be "sell" or "buy".', 'Use "sell" with images, or "buy" with a query.');
  const raw = body.images;
  if (!Array.isArray(raw) || !raw.length) return bad('images is required for a sell job: at least one https address.', 'Upload a photo with POST /api/uploads to get an address, or send one that is public.');
  if (raw.length > MAX_IMAGES) return bad(`images can hold at most ${MAX_IMAGES} addresses.`, 'Send the clearest ones.');
  const images = [];
  for (const u of raw) {
    const ok = typeof u === 'string' && u.length <= 2000 ? checkWebhookUrl(u) : { error: true };
    if (ok.error) return bad('Every entry in images must be a public https address.', 'Upload the photo with POST /api/uploads and use the url it returns.');
    images.push(ok.url);
  }
  job.image_url = images[0];
  job.images = images;
  const hint = dollars(body.price_hint);
  if (hint === null) return bad('price_hint must be a number of dollars.', 'For example: 40. Leave it out if your person gave no price.');
  if (hint !== undefined) job.price_hint = hint;
  return { job };
}

// An Idempotency-Key header: undefined when absent, null when it can't be used.
export function readIdempotencyKey(v) {
  if (v === null || v === undefined) return undefined;
  const k = String(v).trim();
  return /^[\x21-\x7e]{1,200}$/.test(k) ? k : null;
}
export const fingerprint = (job) => crypto.createHash('sha256').update(JSON.stringify(Object.keys(job).sort().map((k) => [k, job[k]]))).digest('hex').slice(0, 32);

const AFTER_APPROVAL = new Set(['approved', 'posting', 'live']);
const bound = (job) => job.kind === 'sell' && !!job.owner;
// approved_at is written only when the person presses Approve, so passing through some other stage can't fake or
// lose it. An item approved before that mark existed is recognised by its stage.
export const isApproved = (job) => !!job.approved_at || AFTER_APPROVAL.has(job.stage);
// A bot can't move an account's sell item past approval. Only the person's Approve does that.
export const skipsApproval = (job, stage) => bound(job) && AFTER_APPROVAL.has(String(stage)) && !isApproved(job);
// Nor can it put an approved item back up for approval, which would let one item be posted twice.
export const undoesApproval = (job, stage) => bound(job) && isApproved(job) && String(stage) === 'awaiting_approval';

// What a person may change on the approve page. Empty fields are left as they were.
export function readEdits(listing) {
  const out = {};
  if (!listing || typeof listing !== 'object') return out;
  for (const [k, max] of [['title', 150], ['description', 5000], ['condition', 60], ['category', 80]]) {
    if (typeof listing[k] === 'string' && listing[k].trim()) out[k] = listing[k].trim().slice(0, max);
  }
  return out;
}
