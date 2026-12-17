// Where to sell an item, and the rules for going to each place. Pure, so every rule can be tested.
//
// The one rule that matters: nothing is posted anywhere until the person approves that very place. approved_at on
// a target is written only by approveTarget, which only the person's button reaches. A bot reports what it did
// with reportTarget, and that refuses any target without it.
import { isApproved } from './newJob.js';
import { nextGroupAt, nextWaiting } from './pacing.js';

// mode: listing (the normal Marketplace flow), groups (each group approved on its own), fill (Garry fills in the
// form and stops before paying or publishing), suggest (only a recommendation).
// Fees are ones the site itself publishes, with where and when that was read. No published price means no number.
const CHECKED = '2026-12-16';
export const CHANNELS = {
  facebook_marketplace: { name: 'Facebook Marketplace', mode: 'listing', url: 'https://www.facebook.com/marketplace/create' },
  facebook_groups: { name: 'Facebook Groups', mode: 'groups', url: 'https://www.facebook.com/groups' },
  craigslist: { name: 'Craigslist', mode: 'fill', url: 'https://post.craigslist.org' },
  commercial_truck_trader: { name: 'Commercial Truck Trader', mode: 'fill', paid: true, url: 'https://www.commercialtrucktrader.com/sell', fee: { usd: null, note: 'Paid packages. The price is shown before you pay.', source: 'https://www.commercialtrucktrader.com/sell', checked: CHECKED } },
  truckpaper: { name: 'TruckPaper', mode: 'suggest', paid: true, url: 'https://www.truckpaper.com/listinginput', fee: { usd: null, note: 'They quote a price when you list.', source: 'https://www.truckpaper.com/listinginput', checked: CHECKED } },
  ebay: { name: 'eBay', mode: 'suggest', paid: true, url: 'https://www.ebay.com/sl/sell', fee: { usd: null, note: 'Free to list for most sellers, then a fee when it sells.', source: 'https://www.ebay.com/sellercenter/selling/start-selling-on-ebay/seller-fees', checked: CHECKED } },
};
const CRAIGSLIST_VEHICLE_FEE = { usd: 5, note: '$5 for a car, truck, RV or motorcycle from its owner, in the US.', source: 'https://www.craigslist.org/about/help/posting_fees', checked: CHECKED };

const COMMERCIAL = /\b(box truck|semi|tractor[- ]trailer|day ?cab|sleeper cab|dump truck|flat ?bed|reefer|step ?van|cargo van|bucket truck|tow truck|cutaway|commercial truck|work truck|freightliner|peterbilt|kenworth|isuzu np|e-?350|e-?450|f-?[4-7]50|utility trailer|enclosed trailer)\b/i;
const VEHICLE = /\b(car|truck|pickup|suv|sedan|coupe|van|minivan|motorcycle|rv|camper|motorhome|vehicle)\b/i;
const NOT_VEHICLE = /\b(toy|model|diecast|poster|part|parts|seat cover|floor mats?|phone|audio|stereo|game)\b/i;
const SHIPS = /\b(camera|lens|phone|iphone|laptop|macbook|headset|headphones|console|watch|card|collectible|vintage|guitar|amp|audio|microphone|jewelry|handbag|electronics|raspberry|vision pro)\b/i;
const num = (v) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null; };
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// What kind of item it is, from what Garry worked out about it.
export function itemKind(job) {
  const R = job.results || {}; const L = R.listing || {}; const I = R.identification || {};
  const s = [L.title, L.category, I.name, I.category].filter(Boolean).join(' ');
  if (COMMERCIAL.test(s) && !NOT_VEHICLE.test(s)) return 'commercial_vehicle';
  if (VEHICLE.test(s) && !NOT_VEHICLE.test(s)) return 'vehicle';
  return SHIPS.test(s) ? 'ships_well' : 'local';
}

function entry(id, rank, reason, kind, more = {}) {
  const c = CHANNELS[id];
  const fee = id === 'craigslist' && kind !== 'local' && kind !== 'ships_well' ? CRAIGSLIST_VEHICLE_FEE : c.fee || null;
  const paid = !!c.paid || !!fee || !!more.paid;
  return { id, name: c.name, mode: c.mode, rank, reason, paid, fee: more.fee || fee, selected: !paid, state: 'proposed' };
}

// A ranked list for an item. Used when Garry hasn't ranked the places itself.
export function recommendChannels(job) {
  const R = job.results || {}; const kind = itemKind(job);
  const price = num((R.listing || {}).price) ?? num((R.price || {}).recommended);
  const near = text(job.location, 60) ? ` near ${text(job.location, 60)}` : ' near you';
  const list = [['facebook_marketplace', `Free, and where most local buyers look${near}.`]];
  if (kind === 'commercial_vehicle') {
    list.push(['facebook_groups', `Truck and contractor groups${near} reach people already looking for one.`]);
    list.push(['craigslist', 'Small businesses and contractors still search here for work trucks.']);
    list.push(['commercial_truck_trader', 'Buyers here are shopping only for commercial trucks.']);
    if (price === null || price >= 15000) list.push(['truckpaper', 'Reaches fleets and dealers, which suits a higher price.']);
  } else if (kind === 'vehicle') {
    list.push(['craigslist', 'Many private vehicle buyers search here.'], ['facebook_groups', `Local vehicle groups${near} often allow sales posts.`]);
  } else if (kind === 'ships_well') {
    if (price === null || price >= 40) list.push(['ebay', 'Easy to ship, so buyers across the country can pay more than local ones.']);
    list.push(['facebook_groups', 'Hobby and buy-sell groups reach people who know what it is worth.'], ['craigslist', 'Free, with more local buyers.']);
  } else {
    list.push(['craigslist', 'Free, with more local buyers for something picked up in person.'], ['facebook_groups', `Neighborhood buy-sell groups${near} are good for pickup items.`]);
  }
  return list.map(([id, reason], i) => entry(id, i + 1, reason, kind));
}

// Garry's own ranking. The order it sends is the rank. It can call a free place paid, never a paid one free, and
// a price is kept only with the page it was read on.
export function readChannels(job, raw) {
  if (!Array.isArray(raw) || !raw.length) return { error: 'channels must be a list, best place first.', hint: `Each needs an id and a reason. Known ids: ${Object.keys(CHANNELS).join(', ')}.` };
  const kind = itemKind(job); const before = new Map((job.channels || []).map((c) => [c.id, c])); const out = []; const seen = new Set();
  for (const c of raw.slice(0, 12)) {
    const id = c && String(c.id);
    if (!Object.hasOwn(CHANNELS, id)) return { error: `There is no channel called ${text(id, 40)}.`, hint: `Use one of: ${Object.keys(CHANNELS).join(', ')}.` };
    const reason = text(c.reason, 200);
    if (!reason) return { error: `Say in one line why ${id} suits this item.`, hint: 'Put it in reason.' };
    if (seen.has(id)) continue;
    seen.add(id);
    const usd = num(c.fee_usd); const source = /^https:\/\/\S{4,500}$/.test(String(c.fee_source || '')) ? String(c.fee_source) : '';
    const fee = usd !== null && usd >= 0 && source ? { usd, note: text(c.fee_note, 200) || `About $${usd}.`, source, checked: new Date().toISOString().slice(0, 10) } : undefined;
    const next = entry(id, out.length + 1, reason, kind, { paid: c.paid === true || (fee && fee.usd > 0), fee });
    const old = before.get(id);
    // What the person chose, and how far it got, is never changed by a new ranking.
    out.push(old && (old.state !== 'proposed' || old.chosen) ? { ...old, rank: next.rank, reason } : next);
  }
  // Marketplace is the place the Approve button is about, and a place already under way can't drop off the list.
  for (const old of before.values()) if (!seen.has(old.id) && old.state !== 'proposed') { seen.add(old.id); out.push({ ...old, rank: out.length + 1 }); }
  if (!seen.has('facebook_marketplace')) out.push(entry('facebook_marketplace', out.length + 1, 'Free, and where most local buyers look.', kind));
  return { channels: out };
}

const GROUP_URL = /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/([A-Za-z0-9._-]{2,80})\/?(?:[?#].*)?$/;
// A Facebook group's address, written one way, or null when it isn't one.
export function groupAddress(url) {
  const m = GROUP_URL.exec(String(url || '').trim());
  return m ? { slug: m[1], url: `https://www.facebook.com/groups/${m[1]}` } : null;
}
export const findTarget = (job, id) => (job.groups || []).find((g) => g.id === id) || (job.channels || []).find((c) => c.id === id) || null;
const isGroup = (t) => t.id.startsWith('group-');
const no = (error, reason, hint, status = 409) => ({ error, reason, hint, status });

// The person pressed the button for one place. Changes the target and returns the work to queue. This is the only
// function that writes approved_at on a target.
// after: until when another item's group post holds this one back, when there is one.
export function approveTarget(job, id, { text: words, after } = {}, at = new Date().toISOString()) {
  const t = findTarget(job, id);
  if (!t) return no('There is no such place on this item.', 'not-found', undefined, 404);
  if (job.sold) return no('This item is sold.', 'sold', 'Undo Sold first if that was a mistake.');
  if (!isApproved(job)) return no('Approve the listing itself first.', 'approve-item-first', 'The price and words have to be settled before they go anywhere else.');
  if (id === 'facebook_marketplace') {
    if (!job.marketplace_held) return no('This is already approved for Facebook Marketplace.', 'already-approved');
    delete job.marketplace_held; t.selected = true; t.chosen = true; t.approved_at = at; t.state = 'approved';
    return { target: t, event: 'approved', payload: { price: job.approved_price ?? null, pickup: job.pickup || null } };
  }
  if (!isGroup(t) && t.mode !== 'fill') return no(`${t.name} isn't something Garry posts to.`, 'not-postable');
  if (t.state !== 'proposed' && t.state !== 'failed') return no('This one is already approved.', 'already-approved');
  if (isGroup(t)) {
    if (t.sales_allowed === 'no') return no("This group doesn't allow sales posts.", 'group-rules', 'Choose another group.');
    if (t.post_style === 'marketplace_crosspost' && !liveListing(job)) return no(`${t.name} gets your Marketplace listing shared into it, so the listing has to be live first.`, 'listing-not-live', 'Approve it again once the listing is live.');
    const post = String(words ?? t.draft ?? '').trim().slice(0, 5000);
    if (!post) return no('Write the post first.', 'bad-request', undefined, 400);
    t.approved_text = post;
  }
  for (const k of ['post_url', 'stopped_at', 'problem', 'updated_at', 'released_at']) delete t[k];
  t.approved_at = at;
  if (!isGroup(t)) { t.state = 'approved'; t.selected = true; t.chosen = true; return { target: t, event: 'target_approved', payload: { target: id, action: 'fill', url: CHANNELS[id].url } }; }
  // Another group post went out a moment ago, so this one waits its turn. It is approved, but no work is queued.
  if (after) job.groups_after = after;
  if (nextGroupAt(job.groups, id, job.groups_after) > Date.parse(at)) { t.state = 'waiting'; return { target: t, event: null }; }
  return release(job, t, at);
}
const liveListing = (job) => (job.stage === 'live' && /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\/marketplace\/item\/\d+/.test(String(job.listing_url || '')) ? job.listing_url : null);
function release(job, t, at) {
  t.state = 'approved'; t.released_at = at;
  const share = t.post_style === 'marketplace_crosspost';
  return { target: t, event: 'target_approved', payload: { target: t.id, action: share ? 'crosspost' : 'post', url: t.url, text: t.approved_text, ...(share ? { listing_url: liveListing(job) } : {}) } };
}
// The ticked groups, in one press. All of them are approved or none is. At most one goes out now.
export function approveGroups(job, picks, { after } = {}, at = new Date().toISOString()) {
  const want = new Map((Array.isArray(picks) ? picks : []).map((p) => [String((p && p.id) || ''), p]));
  for (const id of want.keys()) if (!id.startsWith('group-') || !findTarget(job, id)) return no('There is no such group on this item.', 'not-found', undefined, 404);
  const trial = structuredClone(job); const work = []; const names = [];
  // In the order of the slate, a millisecond apart, so the best group goes first and the rest keep their places.
  for (const g of job.groups || []) {
    if (!want.has(g.id)) continue;
    const r = approveTarget(trial, g.id, { text: want.get(g.id).text, after }, new Date(Date.parse(at) + names.length).toISOString());
    if (r.error) return { ...r, target: g.id };
    names.push(g.name); if (r.event) work.push([r.event, r.payload]);
  }
  job.groups = trial.groups;
  if (trial.groups_after) job.groups_after = trial.groups_after;
  return { names, work };
}
// Sends out the next group the person already approved. It never approves anything.
export function releaseNext(job, { after } = {}, at = new Date().toISOString()) {
  if (job.sold) return no('This item is sold.', 'sold', 'Nothing more is posted for it.');
  const t = nextWaiting(job.groups);
  if (!t || !t.approved_at) return no('No approved group is waiting.', 'nothing-waiting', 'Your person approves each group with its own button.');
  if (after) job.groups_after = after;
  const due = nextGroupAt(job.groups, t.id, job.groups_after);
  if (due > Date.parse(at)) return { ...no('It is too soon for the next group post.', 'too-soon', 'Wait until next_at, then ask again. Groups go out one at a time so your person does not look like a spammer.'), next_at: new Date(due).toISOString() };
  return release(job, t, at);
}

const NEXT = { approved: ['working', 'posted', 'in_review', 'draft_ready', 'failed'], working: ['posted', 'in_review', 'draft_ready', 'failed'], in_review: ['posted', 'failed'] };
const POST_URL = /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/\S{3,400}$/;
// Garry reports what it did at one place.
export function reportTarget(job, body, at = new Date().toISOString()) {
  const id = String((body && body.target) || ''); const state = String((body && body.state) || ''); const t = findTarget(job, id);
  if (!t) return no('There is no such place on this item.', 'not-found', 'Use the target from the target_approved event.', 404);
  if (id === 'facebook_marketplace') return no('Report Facebook Marketplace with stages.', 'use-stages', 'Post stage posting, then the listing_url and stage live.', 400);
  if (!['working', 'posted', 'in_review', 'draft_ready', 'failed'].includes(state)) return no('state must be working, posted, in_review, draft_ready or failed.', 'bad-request', undefined, 400);
  if (!t.approved_at) return no(`Your person has not approved ${t.name}.`, 'needs-approval', 'Wait for the target_approved event for this exact place. Do nothing there until then.');
  if (t.state === 'waiting') return no(`${t.name} is approved, but it isn't its turn yet.`, 'not-its-turn', 'Wait for the target_approved event for this exact place. Do nothing there until then.');
  if (job.sold && state === 'working') return no('This item is sold.', 'sold', 'Do not post it. Report the work done and stop.');
  if (!isGroup(t) && (state === 'posted' || state === 'in_review')) return no(`You can't publish on ${t.name}. You only fill in the draft.`, 'draft-only', 'Stop before any payment or submit button, then report draft_ready with stopped_at.');
  if (isGroup(t) && state === 'draft_ready') return no('A group post is posted, in review, or failed.', 'bad-request', undefined, 400);
  if (!(NEXT[t.state] || []).includes(state)) return no(`This place is already ${t.state.replace('_', ' ')}.`, 'conflict');
  if (state === 'posted') {
    if (!POST_URL.test(String(body.post_url || ''))) return no('post_url is needed: the address of the post in the group.', 'bad-request', 'If an admin has to approve it first, report in_review instead.', 400);
    t.post_url = String(body.post_url);
  }
  if (state === 'draft_ready') {
    const step = text(body.stopped_at, 300);
    if (!step) return no('stopped_at is needed: the exact step where you stopped.', 'bad-request', 'For example: "Choose a package, before payment".', 400);
    t.stopped_at = step;
  }
  if (state === 'failed') t.problem = text(body.problem, 300) || 'Garry could not finish this one.';
  t.state = state; t.updated_at = at;
  return { target: t };
}

// Facebook Marketplace follows the item's own stages. It needs the person's Approve, with Marketplace ticked.
// Returns the refusal, or null to go on. Items made before this list existed keep their older rules.
export function marketplaceStop(job, stage) {
  if (job.kind !== 'sell' || job.test || !Array.isArray(job.channels) || !['approved', 'posting', 'live'].includes(String(stage))) return null;
  if (job.marketplace_held) return no('Your person left Facebook Marketplace out.', 'needs-approval', 'Do not post it there. An approved event comes if they change their mind.');
  return isApproved(job) ? null : no(`This item can't move to ${stage} before your person approves it.`, 'needs-approval', 'Wait for the approved event.');
}
// Copies how far the item got onto its Marketplace entry. Without the person's Approve it stays proposed.
export function followStage(job) {
  const t = (job.channels || []).find((c) => c.id === 'facebook_marketplace');
  if (!t || !job.approved_at || job.marketplace_held) return;
  t.approved_at = t.approved_at || job.approved_at;
  t.state = job.stage === 'live' ? 'posted' : job.stage === 'posting' ? 'working' : t.state === 'proposed' ? 'approved' : t.state;
  if (t.state === 'posted' && job.listing_url) t.post_url = job.listing_url;
}

// The person's checkboxes, saved when they approve the listing. Choosing a place here posts nothing there: it only
// decides what is offered next. ids undefined means an older page without checkboxes, which is Marketplace as before.
export function choose(job, ids) {
  if (ids === undefined || !Array.isArray(job.channels)) return { marketplace: true, findGroups: false };
  const want = new Set(Array.isArray(ids) ? ids.map(String) : []);
  if (!job.channels.some((c) => want.has(c.id))) return no('Pick at least one place to sell it.', 'no-channels', undefined, 400);
  for (const c of job.channels) { c.selected = want.has(c.id); c.chosen = true; }
  return { marketplace: want.has('facebook_marketplace'), findGroups: want.has('facebook_groups') && !(job.groups || []).length };
}
