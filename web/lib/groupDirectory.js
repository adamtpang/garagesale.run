// The Group Directory's rules. Pure, so they can be tested without storage (that part is in groupStore.js).
// Two kinds of record, never mixed:
//   facts    what anyone can see about a public group. Shared, so the next item doesn't start from nothing.
//   history  what happened for one account: joined, posts, buyer messages, offers. Never shared.
import crypto from 'crypto';
import { groupAddress } from './channels.js';

export const FRESH_DAYS = 30;
export const ACTIVE_POSTS = 3;
export const MAX_REPORT = 10;
export const MAX_PER_ACCOUNT = 200;
const DAY = 86400000;

// Other people's bots read these words, so they are kept short, on one line, and without links.
export const plain = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\b(?:https?:\/\/|www\.)\S+/gi, '').replace(/\s+/g, ' ').trim().slice(0, max);
const words = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => plain(x, 40).toLowerCase()).filter(Boolean))].slice(0, 12) : []);
const count = (v) => { if (v === undefined || v === null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n) : undefined; };
const oneOf = (v, list) => (list.includes(v) ? v : null);
const bool = (v) => (typeof v === 'boolean' ? v : null);
const recent = (iso, days, nowMs) => { const t = Date.parse(iso || ''); return Number.isFinite(t) && nowMs - t <= days * DAY; };

// The same group always gets the same id, whichever way its address was written.
export function groupKey(url) {
  const a = groupAddress(url);
  return a ? crypto.createHash('sha256').update(a.url.toLowerCase()).digest('hex').slice(0, 32) : null;
}

export const JOIN = ['none', 'requested', 'joined', 'removed'];
const bad = (error, hint) => ({ error, hint });
// Checks what a bot says it saw. Anything left out stays unknown. The site sets the dates, not the bot.
export function readReport(raw, at = new Date().toISOString()) {
  const a = groupAddress(raw && raw.url);
  if (!a) return bad('Every group needs its Facebook address.', 'Like https://www.facebook.com/groups/1234567890.');
  const name = plain(raw.name, 120);
  if (!name) return bad('Every group needs its name.', 'Use the name on the group page.');
  const facts = { id: groupKey(a.url), name, url: a.url, visibility: oneOf(raw.visibility, ['public', 'private']), last_checked: at };
  const region = plain(raw.region, 80); const scope = oneOf(raw.scope, ['local', 'national']);
  if (region) facts.region = region;
  if (scope) facts.scope = scope;
  for (const k of ['tags', 'personas']) { const list = words(raw[k]); if (list.length) facts[k] = list; }
  const members = count(raw.member_count);
  if (members === undefined) return bad(`member_count for ${name} must be a number.`, 'Leave it out if you could not see it.');
  if (members !== null) { facts.member_count = members; facts.member_count_at = at; }
  if (raw.activity && typeof raw.activity === 'object') {
    const posts = count(raw.activity.posts_with_buyer_comments_14d);
    if (posts === undefined) return bad(`posts_with_buyer_comments_14d for ${name} must be a number.`, 'Count the sales posts from the last 14 days that a buyer commented on. Leave it out if you did not count.');
    if (posts !== null) facts.activity = { posts_with_buyer_comments_14d: posts, sampled_at: at };
  }
  if (raw.rules && typeof raw.rules === 'object') {
    const allowed = bool(raw.rules.for_sale_allowed); const summary = plain(raw.rules.summary, 400);
    if (allowed !== null && !summary) return bad(`Say what the rules of ${name} are.`, 'Put one line in rules.summary. If you could not see the rules, leave rules out.');
    if (allowed !== null) facts.rules = { for_sale_allowed: allowed, commercial_ok: bool(raw.rules.commercial_ok), required_format: plain(raw.rules.required_format, 200) || null, post_style: oneOf(raw.rules.post_style, ['marketplace_crosspost', 'native']), summary, checked_at: at };
  }
  const join = raw.join_status === undefined ? null : oneOf(raw.join_status, JOIN);
  if (raw.join_status !== undefined && !join) return bad(`join_status for ${name} must be ${JOIN.join(', ')}.`, 'Leave it out if you are not sure.');
  return { facts, join_status: join };
}

// New facts over old ones. Something left out of a report never wipes what was already known.
// The last time anyone found sales posts banned is kept, even after a later report says they are allowed.
export function mergeFacts(old, next) {
  const out = { ...(old || {}), ...next, first_seen: (old && old.first_seen) || next.last_checked };
  if (!next.visibility) out.visibility = (old && old.visibility) || null;
  const ban = next.rules && next.rules.for_sale_allowed === false ? next.rules.checked_at : old && old.last_ban_at;
  if (ban) out.last_ban_at = ban;
  return out;
}

// Whether a group may be proposed. blocked: sales posts are banned, until someone reads the rules again.
// check: read the rules first. ready: the rules were read lately and allow it.
export function standing(facts, nowMs = Date.now()) {
  const r = (facts && facts.rules) || null;
  if (!r) return { status: 'check', why: 'No one has read its rules yet.' };
  if (r.for_sale_allowed === false) return { status: 'blocked', why: 'Its rules do not allow sales posts.' };
  if (!recent(r.checked_at, FRESH_DAYS, nowMs)) return { status: 'check', why: `Its rules were last read more than ${FRESH_DAYS} days ago.` };
  if (recent(facts.last_ban_at, FRESH_DAYS, nowMs)) return { status: 'check', why: 'Another check this month found that sales posts are not allowed.' };
  return { status: 'ready', why: 'Its rules allow sales posts.' };
}
// true or false from a count made lately, or null when no one has counted.
export function isActive(facts, nowMs = Date.now()) {
  const a = facts && facts.activity;
  return a && recent(a.sampled_at, FRESH_DAYS, nowMs) ? a.posts_with_buyer_comments_14d >= ACTIVE_POSTS : null;
}

// ---- one account's history ----
// Posts, messages and offers are kept as a list of which ones, not as a number, so a report sent twice counts once.
const REFS = 500;
const add = (list, ref) => (!ref || (list || []).includes(ref) ? list || [] : [...(list || []), ref].slice(-REFS));
export function mergeHistory(old, { name, url, join_status, facts, posted, message, offer, sale, unsale, checked }, at = new Date().toISOString()) {
  const h = { ...(old || {}), id: groupKey(url), url: groupAddress(url).url, name: plain(name, 120) || (old && old.name) || '', updated_at: at };
  if (join_status) h.join_status = join_status;
  if (facts) h.facts = mergeFacts(old && old.facts, facts);
  // null: the group is shared now, so this account's own copy would only go stale and hide the newer facts.
  if (facts === null) delete h.facts;
  if (checked) h.checked_at = at;
  if (posted && !(h.posts || []).includes(posted)) { h.posts = add(h.posts, posted); h.last_post_at = at; }
  h.dms = add(h.dms, message);
  h.offers = add(h.offers, offer);
  h.sales = add((h.sales || []).filter((r) => r !== unsale), sale);
  return h;
}
// What the bot sees: how many, never which.
export const tally = (h) => ({ join_status: (h && h.join_status) || null, posts: ((h && h.posts) || []).length, dms: ((h && h.dms) || []).length, offers: ((h && h.offers) || []).length, sales: ((h && h.sales) || []).length, last_post_at: (h && h.last_post_at) || null, checked_at: (h && h.checked_at) || null });

// ---- search ----
const split = (v) => [...new Set(String(v || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))].slice(0, 12);
const RANK = { ready: 0, check: 1, blocked: 2 };
// facts: shared records. histories: this account's own. q: words about the item. area: a city or state.
export function searchGroups({ facts = [], histories = [], q = '', area = '', limit = 20 }, nowMs = Date.now()) {
  const mine = new Map(histories.map((h) => [h.id, h])); const all = new Map(facts.map((f) => [f.id, { f, shared: true }]));
  // A private group is known only to the account that found it.
  for (const h of histories) if (h.facts || !all.has(h.id)) all.set(h.id, { f: h.facts || { id: h.id, name: h.name, url: h.url, visibility: null }, shared: false });
  const want = split(q); const near = split(area); const out = [];
  for (const { f, shared } of all.values()) {
    const about = new Set(split([f.name, ...(f.tags || []), ...(f.personas || [])].join(' ').slice(0, 2000)).concat((f.tags || []).flatMap(split), (f.personas || []).flatMap(split)));
    const hits = want.filter((w) => about.has(w) || about.has(`${w}s`) || (w.endsWith('s') && about.has(w.slice(0, -1)))).length;
    if (want.length && !hits) continue;
    const place = new Set([...split(f.region), ...split(f.name)]);
    if (near.length && f.scope !== 'national' && !near.some((w) => w.length > 2 && place.has(w))) continue;
    const s = standing(f, nowMs);
    out.push({ ...f, standing: s.status, why: s.why, active: isActive(f, nowMs), shared, yours: tally(mine.get(f.id)), hits });
  }
  out.sort((a, b) => RANK[a.standing] - RANK[b.standing] || b.hits - a.hits || (b.active === true) - (a.active === true) || (a.name < b.name ? -1 : 1));
  return { groups: out.slice(0, limit).map(({ hits, ...g }) => g), total: out.length };
}
