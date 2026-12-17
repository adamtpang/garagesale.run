// One inbox for every place: messages, comments and leads, each tagged with the listing it came from. Pure, so every
// rule can be tested. Nothing here sends anything: a reply goes out only after the person approves that reply.
import crypto from 'crypto';
import { rowsOf, nameOf } from './channelListings.js';
import { PLATFORMS, wasUp } from './platforms.js';
import { hideContact } from './postCheck.js';

const bad = (error, hint, reason = 'bad-request', status = 400) => ({ error, hint, reason, status });
const str = (v, max) => String(v ?? '').slice(0, max);

// The listing a buyer wrote about. row is null when the bot says it can't tell, which is better than a guess.
function sourceOf(job, body, known) {
  const up = rowsOf(job).filter(wasUp);
  if (body.channel_listing_id) { const row = up.find((r) => r.id === String(body.channel_listing_id)); return row ? { row } : bad('There is no such listing on this item.', 'Use an id from channel_listings.'); }
  if (body.group) return { row: up.find((r) => r.platform === 'facebook_group' && r.target === String(body.group)) || null };
  const platform = body.platform ? String(body.platform) : '';
  if (platform === 'unknown') return { row: null };
  if (platform && !Object.hasOwn(PLATFORMS, platform)) return bad('platform is not one this site knows.', `Use one of: ${Object.keys(PLATFORMS).join(', ')}, or unknown.`);
  const mine = platform ? up.filter((r) => r.platform === platform) : up;
  // A group is credited with a buyer only when the bot says so. Its record decides where the next item goes.
  if (mine.length === 1) return { row: platform || mine[0].platform !== 'facebook_group' ? mine[0] : null };
  if (known) return { row: null, keep: true };
  if (!mine.length) return { row: null, platform: platform || null };
  return bad('Say which listing this buyer wrote about.', `Send channel_listing_id: ${mine.map((r) => `${r.id} is ${nameOf(r)}`).join(', ')}. If you can't tell, send "platform": "unknown".`, 'which-listing');
}

// Adds what a buyer wrote, or updates the thread it belongs to. Seeing the same message again changes nothing that
// was already approved or sent, so a check can report every thread it sees without a reply ever going out twice.
export function takeInquiry(job, body, at = new Date().toISOString()) {
  job.inquiries = job.inquiries || [];
  const given = str(body.id, 60); const thread = str(body.external_thread_id, 120);
  const name = hideContact(str(body.buyer_name || 'Buyer', 80)); const message = hideContact(str(body.message, 2000));
  if (!given && !thread && !message) return bad('Say what the buyer wrote.', 'Send external_thread_id, or id, with buyer_name and message.');
  let old = job.inquiries.find((q) => (given && q.id === given) || (thread && q.external_thread_id === thread && (!body.platform || !q.platform || q.platform === body.platform)));
  const from = sourceOf(job, body, old); if (from.error) return from;
  const row = from.row; const platform = row ? row.platform : from.platform || null;
  const id = old ? old.id : given || crypto.createHash('sha256').update(thread ? `${platform}|${thread}` : `${platform}|${row ? row.id : ''}|${name}|${message}`).digest('hex').slice(0, 32);
  old = old || job.inquiries.find((q) => q.id === id);

  const about = {};
  if (row) Object.assign(about, { channel_listing_id: row.id, platform: row.platform }); else if (!from.keep && !(old && old.platform)) about.platform = platform;
  if (row && row.platform === 'facebook_group') about.group = row.target;
  if (thread) about.external_thread_id = thread;
  if (['comment', 'lead'].includes(body.kind)) about.kind = body.kind;
  if (body.intent) about.intent = str(body.intent, 80);
  if (body.offer_price !== undefined && body.offer_price !== null && body.offer_price !== '' && isFinite(Number(body.offer_price))) about.offer_price = Number(body.offer_price);
  if (body.pickup_time) about.pickup_time = str(body.pickup_time, 120);
  if (body.pickup_place) about.pickup_place = str(body.pickup_place, 160);
  if (body.deal_stage) about.deal_stage = str(body.deal_stage, 40);
  const draft = { draft_reply: str(body.draft_reply, 2000), status: body.status === 'new' ? 'new' : 'drafted' };

  if (!old) { const q = { id, buyer_name: name, message, ...draft, ts: at, ...about }; job.inquiries.push(q); return { inquiry: q, news: true }; }
  const same = !message || old.message === message;
  Object.assign(old, about, { buyer_name: body.buyer_name ? name : old.buyer_name });
  if (same) {
    if (['sending', 'sent'].includes(old.status)) return { inquiry: old, news: false };
    const news = !!draft.draft_reply && old.draft_reply !== draft.draft_reply;
    if (draft.draft_reply) Object.assign(old, draft);
    return { inquiry: old, news };
  }
  // They wrote again. What was said before is kept, and the new message needs a reply of its own.
  old.earlier = [...(old.earlier || []), { message: old.message, at: old.ts, ...(old.approved_text ? { reply: old.approved_text, sent_at: old.sent_at || null } : {}) }].slice(-10);
  for (const k of ['approved_text', 'approved_at', 'sent_at']) delete old[k];
  Object.assign(old, { message, ts: at }, draft);
  return { inquiry: old, news: true };
}

// Garry sent an approved reply. If the buyer wrote again in between, the sent one is the earlier one, and the new
// draft still waits for the person.
export function replySent(job, id, at = new Date().toISOString()) {
  const q = (job.inquiries || []).find((x) => x.id === String(id));
  if (!q) return null;
  const before = (q.earlier || []).findLast((e) => e.reply && !e.sent_at);
  if (q.status !== 'sending' && before) before.sent_at = at; else Object.assign(q, { status: 'sent', sent_at: at });
  return q;
}
