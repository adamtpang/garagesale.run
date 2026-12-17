// One row for every place an item is listed: job.channel_listings. Pure, so every rule can be tested.
//
// A row never goes live on a bot's word alone. Facebook rows follow the approvals that were already there, a form
// Garry filled in was approved as a draft first, and anywhere else the person adds the link themselves.
// job.listing_url stays the Facebook Marketplace address. No other row may change it.
import crypto from 'crypto';
import { CHANNELS, findTarget, itemKind } from './channels.js';
import { groupKey, plain } from './groupDirectory.js';
import { isApproved } from './newJob.js';
import { BEFORE, COUNTERS, PLATFORMS, isUp, platformName, readAddress, wasUp } from './platforms.js';
import { contactIn } from './postCheck.js';

const no = (error, reason, hint, status = 409) => ({ error, reason, hint, status });
const num = (v) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
export const listingId = (jobId, platform, target) => crypto.createHash('sha256').update(`${jobId}|${platform}|${target || ''}`).digest('hex').slice(0, 32);
export const rowsOf = (job) => job.channel_listings || [];
const askingPrice = (job) => num(job.approved_price) ?? num(((job.results || {}).listing || {}).price);
const isVehicle = (job) => ['vehicle', 'commercial_vehicle'].includes(itemKind(job));
// eBay lists vehicles apart from everything else.
export const targetOn = (job, platform) => (platform === 'ebay' ? (isVehicle(job) ? 'motors' : 'core') : null);
export const nameOf = (row) => row.name || platformName(row.platform);

const blank = (job, platform, target, at) => ({
  id: listingId(job.id, platform, target), platform, target_id: target || null, group_id: platform === 'facebook_group' ? target : null, target: null, name: platformName(platform),
  listing_url: null, external_listing_id: null, status: 'draft', listed_price: askingPrice(job), posted_at: null, expires_at: null, last_synced_at: null, sync_error: null,
  views: null, clicks: null, saves: null, inquiries_count: 0, comments_count: null, reactions_count: null, metrics: null, captured_at: null, created_at: at,
});
function goLive(row, address, at) {
  row.listing_url = address.url; row.external_listing_id = address.id; row.status = 'live'; row.posted_at = row.posted_at || at; row.sync_error = null;
}

// Brings the rows in line with the item. Every save runs it, so an approval, a post or a buyer shows up in the rows
// however it got there, and an item from before the rows existed gets its own.
export function syncListings(job, at = new Date().toISOString()) {
  if (job.kind !== 'sell') return job;
  const rows = [...rowsOf(job)]; const making = new Set();
  const row = (platform, target, more = {}) => {
    const id = listingId(job.id, platform, target); let r = rows.find((x) => x.id === id);
    if (!r) { r = blank(job, platform, target, at); rows.push(r); }
    making.add(id);
    return Object.assign(r, more);
  };
  const up = readAddress('facebook_marketplace', job.listing_url);
  if (up) {
    const r = row('facebook_marketplace', null, { target: 'facebook_marketplace' });
    const went = (job.logs || []).find((l) => l && l.stage === 'live');
    if (BEFORE.includes(r.status)) goLive(r, up, (went && went.ts) || at); else if (r.external_listing_id !== up.id) { r.posted_at = null; goLive(r, up, at); }
  } else if (job.approved_at && !job.marketplace_held) row('facebook_marketplace', null, { target: 'facebook_marketplace' });
  for (const g of job.groups || []) {
    if (!g.approved_at || g.state === 'failed' || g.state === 'proposed') continue;
    const r = row('facebook_group', groupKey(g.url), { target: g.id, name: g.name });
    const post = g.state === 'posted' && readAddress('facebook_group', g.post_url);
    if (post && BEFORE.includes(r.status)) goLive(r, post, g.updated_at || at);
  }
  for (const c of job.channels || []) {
    if (c.mode !== 'fill' || !c.approved_at || !['approved', 'working', 'draft_ready'].includes(c.state)) continue;
    const r = row(c.id, targetOn(job, c.id), { target: c.id });
    if (BEFORE.includes(r.status)) r.status = c.state === 'draft_ready' ? 'pending_approval' : 'draft';
  }
  // A draft that came to nothing leaves no row behind. Anything that was ever up stays.
  const kept = rows.filter((r) => wasUp(r) || making.has(r.id));
  for (const r of kept) {
    if (r.status === 'live' && r.expires_at && Date.parse(r.expires_at) < Date.parse(at)) r.status = 'expired';
    r.inquiries_count = (job.inquiries || []).filter((q) => q.channel_listing_id === r.id).length;
  }
  if (kept.length || job.channel_listings) job.channel_listings = kept;
  return job;
}

// ---- what a bot reports about one listing ----

// Reads the numbers printed on the page. What wasn't there is null, never 0.
function readCounts(platform, body) {
  const out = { metrics: {} };
  for (const k of [...COUNTERS, 'comments_count', 'reactions_count']) {
    const n = num(body[k]); const sent = body[k] !== undefined && body[k] !== null && body[k] !== '';
    if (sent && (n === null || !Number.isInteger(n))) return no(`${k} must be a whole number.`, 'bad-request', 'Send only a number you read on the page. Leave it out when the page does not show one.', 400);
    out[k] = sent ? n : null;
  }
  for (const k of COUNTERS) {
    const rule = PLATFORMS[platform].counts[k];
    if (rule === 'never') out[k] = null;
    out.metrics[k] = out[k] !== null ? 'seen' : rule === 'never' ? 'unsupported' : rule;
  }
  return out;
}
const SAID = ['live', 'paused', 'sold', 'delisted', 'expired'];
const NEXT = { live: SAID, paused: SAID, expired: SAID, delist_needed: ['live', 'paused', 'sold', 'delisted', 'expired'], sold: ['sold', 'delisted'], delisted: ['delisted'] };

// One listing, as Garry just saw it. Returns the row, whether it was looked at (so a snapshot is kept), and whether
// the place now shows it sold.
export function recordListing(job, body, at = new Date().toISOString()) {
  syncListings(job, at);
  const id = String(body.id || ''); const platform = String(body.platform || '');
  if (!id && !Object.hasOwn(PLATFORMS, platform)) return no('Say which listing.', 'bad-request', `Send its id from channel_listings, or platform: ${Object.keys(PLATFORMS).join(', ')}.`, 400);
  const there = rowsOf(job).filter((r) => (id ? r.id === id : r.platform === platform && (!body.target || r.target === body.target || r.target_id === body.target)));
  if (there.length > 1) return no(`This item has ${there.length} listings there.`, 'bad-request', 'Send the id of the one you mean, from channel_listings.', 400);
  const row = there[0];
  if (!row) return no(`There is no ${id ? 'such listing' : `listing on ${platformName(platform)}`} on this item.`, 'not-listed', 'Your person adds a place they listed it themselves, with "I listed it" on the item page. Do not post it there.', 404);
  const said = body.status === undefined ? null : String(body.status);
  if (said && !SAID.includes(said)) return no(`status must be ${SAID.join(', ')}.`, 'bad-request', undefined, 400);

  if (body.sync_error) {
    const why = plain(body.sync_error, 200);
    if (contactIn(why)) return no('sync_error has contact details in it.', 'contact-details', 'Say in a few words what stopped you.', 400);
    row.sync_error = why;
    return { row };
  }
  if (BEFORE.includes(row.status)) {
    if (said !== 'live') return no(`${nameOf(row)} isn't up yet.`, 'not-live', 'Report it live with its listing_url once it is.');
    if (row.platform === 'facebook_group') return no('Report a group post with type target.', 'use-target', 'Send {"type": "target", "target": "...", "state": "posted", "post_url": "..."}.', 400);
    const t = findTarget(job, row.target);
    if (!isApproved(job) || (row.platform === 'facebook_marketplace' ? job.marketplace_held : !(t && t.approved_at))) return no(`Your person has not approved ${nameOf(row)}.`, 'needs-approval', 'Do nothing there until then.');
  } else if (said && !(NEXT[row.status] || []).includes(said)) return no(`This listing is already ${row.status.replace('_', ' ')}.`, 'conflict', 'If it was listed again, your person adds the new link on the item page.');
  if (BEFORE.includes(row.status) || (row.status === 'expired' && said === 'live' && body.listing_url)) {
    const address = readAddress(row.platform, body.listing_url);
    if (!address) return no('listing_url is needed: the public address of the listing.', 'bad-request', `It has to be a listing on ${platformName(row.platform)}.`, 400);
    goLive(row, address, at);
    if (row.platform === 'facebook_marketplace') { job.listing_url = address.url; job.stage = 'live'; }
  }

  const looked = body.checked === true || [...COUNTERS, 'comments_count', 'reactions_count', 'listed_price'].some((k) => body[k] !== undefined);
  if (looked) {
    const counts = readCounts(row.platform, body); if (counts.error) return counts;
    const price = num(body.listed_price);
    if (body.listed_price !== undefined && body.listed_price !== null && price === null) return no('listed_price must be a number of dollars.', 'bad-request', undefined, 400);
    Object.assign(row, counts, { captured_at: at, last_synced_at: at, sync_error: null }, price !== null ? { listed_price: price } : {});
  }
  if (body.expires_at !== undefined) {
    const when = Date.parse(body.expires_at);
    if (body.expires_at !== null && !Number.isFinite(when)) return no('expires_at must be a date and time.', 'bad-request', 'Send the end time the site shows, or leave it out.', 400);
    row.expires_at = body.expires_at === null ? null : new Date(when).toISOString();
  }
  const was = row.status;
  // It still has to come down, so seeing it up changes nothing.
  if (said && !(was === 'delist_needed' && ['live', 'paused'].includes(said))) { row.status = said; if (said !== was) row.sync_error = null; }
  return { row, looked, sold: row.status === 'sold' && ['live', 'paused', 'expired'].includes(was) };
}
// What is kept of one look at a listing.
export const snapshotOf = (job, row) => ({ channel_listing_id: row.id, job_id: job.id, platform: row.platform, views: row.views, clicks: row.clicks, saves: row.saves, inquiries_count: row.inquiries_count, comments_count: row.comments_count, reactions_count: row.reactions_count, price_at_snapshot: row.listed_price, captured_at: row.captured_at });

// ---- what the person says ----

// "I listed it": a place the person posted to themselves, with its link.
export function addListing(job, { channel, url }, at = new Date().toISOString()) {
  const c = findTarget(job, String(channel || '')); const info = c && CHANNELS[c.id];
  if (!isApproved(job)) return no('Approve the listing itself first.', 'approve-item-first');
  if (!info || !['fill', 'suggest'].includes(info.mode)) return no('That place is not one you list on yourself.', 'bad-request', undefined, 400);
  const address = readAddress(c.id, url);
  if (!address) return no(`That isn't the address of a listing on ${c.name}.`, 'bad-request', 'Open your listing there and copy its address.', 400);
  syncListings(job, at);
  const target = targetOn(job, c.id); const id = listingId(job.id, c.id, target); let row = rowsOf(job).find((r) => r.id === id);
  if (!row) { row = blank(job, c.id, target, at); job.channel_listings = [...rowsOf(job), row]; }
  if (isUp(row) && row.listing_url === address.url) return { row };
  // A new link is a new listing, so it starts its own clock and its own counts.
  Object.assign(row, { target: c.id, posted_at: null, expires_at: null, listed_price: askingPrice(job), views: null, clicks: null, saves: null, comments_count: null, reactions_count: null, metrics: null, captured_at: null, last_synced_at: null });
  goLive(row, address, at);
  Object.assign(c, { state: 'posted', post_url: address.url, selected: true, chosen: true, updated_at: at });
  return { row };
}
// "I took it down".
export function dropListing(job, id) {
  syncListings(job);
  const row = rowsOf(job).find((r) => r.id === id);
  if (!row || !wasUp(row)) return no('There is no such listing on this item.', 'not-found', undefined, 404);
  Object.assign(row, { status: 'delisted', sync_error: null });
  return { row };
}

// ---- sold ----

// Sold in one place. on: the listing it sold on, or null when it sold somewhere else.
export function markSold(job, { from, on = null, by = 'person' }, at = new Date().toISOString()) {
  syncListings(job, at);
  const row = on ? rowsOf(job).find((r) => r.id === on) : rowsOf(job).find((r) => r.target === from && wasUp(r)) || null;
  job.sold = { at, from: from || (row && row.target) || 'other', on: row ? row.id : null, by };
  if (row) Object.assign(row, { status: 'sold', sync_error: null });
  return takeDowns(job);
}
// The listings that still have to come down for a sold item, as one piece of work each. A listing that went up after
// the sale is caught too. Asking twice gives nothing the second time.
export function takeDowns(job) {
  if (!job.sold) return [];
  return rowsOf(job).filter((r) => ['live', 'paused'].includes(r.status) && r.id !== job.sold.on).map((r) => {
    r.status = 'delist_needed';
    return ['delist_needed', { channel_listing_id: r.id, action: PLATFORMS[r.platform].down, platform: r.platform, name: nameOf(r), listing_url: r.listing_url }];
  });
}
// The sale fell through. What hasn't come down yet stays up.
export function undoSold(job) {
  const { on } = job.sold; delete job.sold;
  for (const r of rowsOf(job)) if (r.status === 'delist_needed' || (r.id === on && r.status === 'sold')) Object.assign(r, { status: 'live', sync_error: null });
}

// ---- checking in ----

// The listings of one item that are up, and what to read on each.
export const toCheck = (job) => rowsOf(job).filter((r) => isUp(r) && r.listing_url).map((r) => ({
  id: r.id, platform: r.platform, name: nameOf(r), listing_url: r.listing_url, status: r.status, last_synced_at: r.last_synced_at,
  read: [...COUNTERS.filter((k) => PLATFORMS[r.platform].counts[k] !== 'never'), 'comments_count', 'reactions_count', 'listed_price'],
}));
// For the item's one-line summary: how many listings to check, the longest any has gone unchecked, and whether this
// item used up the month's free vehicle on OfferUp.
export function listingSummary(job) {
  const rows = rowsOf(job); const up = rows.filter((r) => isUp(r) && r.listing_url); const ou = isVehicle(job) && rows.find((r) => r.platform === 'offerup' && wasUp(r));
  return { to_check: up.length || undefined, checked_at: up.length && up.every((r) => r.last_synced_at) ? up.map((r) => r.last_synced_at).sort()[0] : undefined, offerup_vehicle_at: ou ? ou.posted_at : undefined };
}
