// Links an agent hands to its person. Each carries its own sealed contents (AES-256-GCM), so nothing is stored
// until the person presses Approve, and a link can't be read, changed, or used for another purpose.
import crypto from 'crypto';
import { sessionSecret, sha } from './accounts.js';

export const REGISTER_MINUTES = 30;
export const APPROVE_DAYS = 7;
const keyFor = (purpose) => crypto.createHash('sha256').update(`gs-link:${purpose}:${sessionSecret()}`).digest();
// A value only this server can compute. Used for ids and keys that must come out the same on a retry.
export const derive = (purpose, value, hexChars) => crypto.createHmac('sha256', keyFor(purpose)).update(String(value)).digest('hex').slice(0, hexChars);

export function sealLink(purpose, data, expiresMs) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyFor(purpose), iv);
  const body = Buffer.concat([c.update(JSON.stringify({ ...data, x: expiresMs }), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}
// { data, expired } for a link this server made, or null for anything else.
export function openLink(purpose, token, nowMs = Date.now()) {
  if (!sessionSecret() || typeof token !== 'string' || token.length > 2000 || !/^[A-Za-z0-9_-]{40,}$/.test(token)) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', keyFor(purpose), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'));
    return { data, expired: !(data.x > nowMs) };
  } catch (e) { return null; }
}

// A register request's id: when it expires, a random part, and a signature. The server can tell a real one
// from a made-up one without having stored it.
export function newRequestId(nowMs = Date.now()) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const exp = nowMs + REGISTER_MINUTES * 60000;
  return { id: `${exp.toString(36)}-${nonce}-${derive('request-id', `${exp}:${nonce}`, 24)}`, nonce, exp };
}
export function readRequestId(id, nowMs = Date.now()) {
  const m = /^([a-z0-9]{6,12})-([a-f0-9]{32})-([a-f0-9]{24})$/.exec(String(id || ''));
  if (!m || !sessionSecret()) return null;
  const exp = parseInt(m[1], 36);
  const want = Buffer.from(derive('request-id', `${exp}:${m[2]}`, 24));
  if (!crypto.timingSafeEqual(want, Buffer.from(m[3]))) return null;
  return { nonce: m[2], exp, expired: !(exp > nowMs) };
}
export const requestPath = (nonce) => `register-requests/${sha(nonce)}.json`;

export const originOf = (req) => process.env.GARAGESALE_BASE_URL || new URL(req.url).origin;
// The page where a person approves one item. The site owner's own items keep the item page and the owner key.
export function approveLink(job, origin, nowMs = Date.now()) {
  if (!job.owner) return { approve_url: `${origin}/job/${job.id}` };
  const exp = nowMs + APPROVE_DAYS * 86400000;
  return { approve_url: `${origin}/approve/item/${sealLink('item', { j: job.id, a: job.owner }, exp)}`, approve_expires_at: new Date(exp).toISOString() };
}
// True when the link was made for this very item and account, and is still good.
export function linkApproves(job, token, nowMs = Date.now()) {
  const t = openLink('item', token, nowMs);
  return !!t && !t.expired && !!job.owner && t.data.j === job.id && t.data.a === job.owner;
}
