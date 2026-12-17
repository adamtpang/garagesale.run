// Where to sell an item, and the rules for going to each place. Pure, so every rule can be tested.
//
// The one rule that matters: nothing is posted anywhere until the person approves that very place. approved_at on
// a target is written only by approveTarget, which only the person's button reaches. A bot reports what it did
// with reportTarget, and that refuses any target without it.
import { isApproved } from './newJob.js';
import { nextGroupAt, nextWaiting } from './pacing.js';

// mode: listing (the normal Marketplace flow), groups (each group approved on its own), fill (Garry fills in the
// form and stops before paying or publishing), suggest (only a recommendation).
const CHECKED = '2026-12-16';
export const CHANNELS = {
  facebook_marketplace: { name: 'Facebook Marketplace', mode: 'listing', url: 'https://www.facebook.com/marketplace/create' },
  facebook_groups: { name: 'Facebook Groups', mode: 'groups', url: 'https://www.facebook.com/groups' },
  craigslist: { name: 'Craigslist', mode: 'fill', url: 'https://post.craigslist.org' },
  offerup: { name: 'OfferUp', mode: 'suggest', url: 'https://offerup.com' },
  nextdoor: { name: 'Nextdoor', mode: 'suggest', url: 'https://nextdoor.com/for_sale_and_free/' },
  privateauto: { name: 'PrivateAuto', mode: 'suggest', url: 'https://privateauto.com/sell/' },
  diy_solar_forum: { name: 'DIY Solar Forum', mode: 'suggest', url: 'https://diysolarforum.com/categories/marketplace.38/' },
  ebay: { name: 'eBay', mode: 'suggest', url: 'https://www.ebay.com/sl/sell' },
  commercial_truck_trader: { name: 'Commercial Truck Trader', mode: 'fill', url: 'https://www.commercialtrucktrader.com/sell' },
  truckpaper: { name: 'TruckPaper', mode: 'suggest', url: 'https://www.truckpaper.com/listinginput' },
};
// What a place costs for this item: free, free_to_list (nothing now, a cut when it sells) or paid (before it is up).
// Every fee is one the site itself publishes, with the page it was read on. No published price means no number.
// The $0 offer the routing spec describes for eBay vehicles: at least 20 photos, before this moment. eBay's own fee page
// doesn't mention it (read 2026-12-17), so it counts only when Garry reads $0 on ebay.com for this very item.
const EBAY_OFFER_ENDS = Date.parse('2027-01-01T07:59:00Z'); const EBAY_OFFER_PHOTOS = 20;
export const ebayOffer = (item, fee, at = Date.now()) => !!fee && fee.usd === 0 && /^https:\/\/(?:[a-z0-9-]+\.)*ebay\.com\//.test(fee.source) && item.photos >= EBAY_OFFER_PHOTOS && !item.trailer && at < EBAY_OFFER_ENDS;
function costOf(id, { kind, dealer, price, trailer, offerupUsed }) {
  const vehicle = kind === 'vehicle' || kind === 'commercial_vehicle';
  const say = (cost, usd, note, source) => ({ cost, fee: { usd, note, source, checked: CHECKED } });
  const CL = 'https://www.craigslist.org/about/help/posting_fees';
  if (id === 'craigslist' && dealer) return say('paid', 5, '$5 for each dealer post in the US.', CL);
  if (id === 'craigslist' && vehicle && !trailer) return say('paid', 5, '$5 for a car, truck, RV or motorcycle from its owner, in the US.', CL);
  if (id === 'offerup' && vehicle && !trailer && offerupUsed) return say('paid', null, "You already had your free car or truck listing this month. OfferUp shows its price before you pay.", 'https://help.offerup.com/hc/en-us/articles/13072929390228-About-free-listing-limits');
  if (id === 'privateauto') return { cost: 'free_to_list', fee: { usd: 0, note: 'Free to list. $75 for you and $75 for the buyer, only if you close through its Secure Checkout.', source: 'https://privateauto.com/sell/', checked: '2026-12-17' } };
  if (id === 'offerup') return say('free', 0, `No fee or commission when you sell in person.${vehicle && !trailer ? ' One free car or truck listing a month.' : ''}`, vehicle && !trailer ? 'https://help.offerup.com/hc/en-us/articles/13072929390228-About-free-listing-limits' : 'https://help.offerup.com/hc/en-us/articles/360031989092-What-is-OfferUp');
  if (id === 'ebay' && vehicle) return say('paid', price === null ? null : price > 15000 ? 79 : 34, 'Vehicles cost $34 to list, or $79 when the price is over $15,000. Not refundable.', 'https://www.ebay.com/help/selling/fees-credits-invoices/motors-fees?id=4127');
  if (id === 'ebay') return say('free_to_list', 0, 'Free to list. When it sells, eBay takes 13.6% in most categories, plus a small fee per order.', 'https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees?id=4822');
  if (id === 'commercial_truck_trader') return say('paid', null, 'Paid packages. The price is shown before you pay.', 'https://www.commercialtrucktrader.com/sell');
  if (id === 'truckpaper') return say('paid', null, 'They quote a price when you list.', 'https://www.truckpaper.com/listinginput');
  if (id === 'nextdoor') return say('free', 0, 'Its help pages mention no fee to list.', 'https://help.nextdoor.com/s/article/Guideline-3-6-For-Sale-and-Free?language=en_US');
  if (id === 'diy_solar_forum') return say('free', 0, 'Its marketplace page mentions no fee to list.', 'https://diysolarforum.com/categories/marketplace.38/');
  return { cost: 'free', fee: null };
}

const COMMERCIAL = /\b(box truck|semi[- ]?(?:truck|trailer|tractor)|semis?(?=[.,]|$)|tractor[- ]trailer|day ?cab|sleeper cab|dump truck|flat ?bed(?! (?:scanner|printer|frame|sheet))|reefer|step ?van|cargo van|bucket truck|tow truck|cutaway|commercial truck|work truck|freightliner|peterbilt|kenworth|isuzu np|e-?350|e-?450|f-?[4-7]50|utility trailer|enclosed trailer)s?\b/i;
const VEHICLE = /\b(car|truck|pickup|suv|sedan|coupe|van|minivan|motorcycle|rv|camper|motorhome|vehicle)s?\b/i;
// A category that is only for vehicles settles it, whatever the title leaves out: "2012 Honda Civic".
const VEHICLE_CATEGORY = /^\s*(?:vehicles?|cars?|trucks?|cars? (?:&|and) trucks?|motorcycles?|rvs?|rvs? (?:&|and) campers?)\s*$/i;
// "Car seat" isn't a car, and "pickup only" isn't a truck.
const NOT_THE_THING = /\b(?:car|truck|pickup|suv|van|rv|motorcycle|vehicle)s? (?:seats?|covers?|chargers?|mounts?|racks?|mats?|vacuums?|jacks?|battery|batteries|tires?|wheels?|rims?|ramps?|beds?|tool ?box(?:es)?|toppers?|caps?|hitch(?:es)?|helmets?|jackets?|organizers?|speakers?|radios?)\b|\b(?:local|free|porch|curbside|for|cash) pick ?up\b|\bpick ?up (?:only|in|at|near|today|required|preferred|available)\b/gi;
const NOT_VEHICLE = /\b(toy|(?:scale|plastic) model|model (?:car|truck|train|kit|plane|airplane|ship)s?|die-?cast|poster|part|parts|seat cover|floor mats?|phone|audio|stereo|game)\b/i;
const SHIPS = /\b(camera|lens|phone|iphone|laptop|macbook|headset|headphones|console|watch|card|collectible|vintage|guitar|amp|audio|microphone|jewelry|handbag|electronics|raspberry|vision pro)\b/i;
const num = (v) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null; };
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const words = (job) => { const R = job.results || {}; const L = R.listing || {}; const I = R.identification || {}; return [L.title, L.category, I.name, I.category].filter(Boolean).join('. '); };
// What kind of item it is, from what Garry worked out about it. The brief decides whether it ships, once there is one.
export function itemKind(job) {
  const s = words(job); const ships = (job.brief || {}).ship_class;
  if (ships === 'shippable') return 'ships_well';
  if (COMMERCIAL.test(s) && !NOT_VEHICLE.test(s)) return 'commercial_vehicle';
  const R = job.results || {};
  if ([R.listing, R.identification].some((x) => x && VEHICLE_CATEGORY.test(String(x.category || '')))) return 'vehicle';
  if (VEHICLE.test(s.replace(NOT_THE_THING, ' ')) && !NOT_VEHICLE.test(s)) return 'vehicle';
  return ships !== 'local_only' && SHIPS.test(s) ? 'ships_well' : 'local';
}

const SOLAR = /\b(solar|powerwall|photovoltaic|neurio|enphase|solaredge|micro ?inverter|hybrid inverter|tesla gateway)\b/i;
// Communities where buyers are but for-sale posts are banned. They are shown so nobody tries them, and they are never
// in the list of places, so nothing can be ticked, drafted or approved there.
const NO_SALES = [['r/solar', 'https://www.reddit.com/r/solar/'], ['r/SolarDIY', 'https://www.reddit.com/r/SolarDIY/']];
export const placesToAvoid = (job) => (SOLAR.test(words(job)) ? NO_SALES.map(([name, url]) => ({ name, url, why: "It doesn't allow for-sale posts." })) : []);

const about = (job) => { const R = job.results || {}; return { kind: itemKind(job), dealer: (job.brief || {}).dealer === true, price: num(job.approved_price) ?? num((R.listing || {}).price) ?? num((R.price || {}).recommended), trailer: /\b(utility|enclosed) trailer\b/i.test(words(job)), offerupUsed: job.offerup_used === true, photos: (job.images || []).length }; };
function entry(id, reason, item, more = {}) {
  const c = CHANNELS[id]; const own = costOf(id, item); const offer = id === 'ebay' && own.cost === 'paid' && !more.paid && ebayOffer(item, more.fee); const cost = more.paid ? 'paid' : offer ? 'free' : own.cost;
  return { id, name: c.name, mode: c.mode, url: c.url, reason, cost, paid: cost === 'paid', fee: more.fee && (more.paid || offer || more.fee.usd > 0 || own.cost !== 'paid') ? more.fee : own.fee, said: more.paid || more.fee ? { paid: !!more.paid, fee: more.fee } : undefined, selected: cost === 'free', state: 'proposed' };
}
// These are for private sellers only.
const PRIVATE_ONLY = ['nextdoor', 'diy_solar_forum', 'privateauto'];
// Works the costs out again. The brief, the title and the price can all change after the places were ranked, and each
// can change what a place costs. What the person ticked, and what Garry read on a site itself (said), stay as they were.
export function recost(job) {
  if (!Array.isArray(job.channels)) return;
  const item = about(job); const settled = (c) => c.chosen || c.state !== 'proposed';
  job.channels = freeFirst(job.channels.filter((c) => settled(c) || !item.dealer || !PRIVATE_ONLY.includes(c.id)).map((c) => {
    const next = entry(c.id, c.reason, item, c.said);
    return { ...c, cost: next.cost, paid: next.paid, fee: next.fee, selected: settled(c) ? c.selected : next.selected };
  }));
}
// Marketplace first, then everything that costs nothing to list, then paid places. Otherwise the order it came in.
const tier = (c) => (c.id === 'facebook_marketplace' ? 0 : c.paid ? 2 : 1);
const freeFirst = (list) => [...list].sort((a, b) => tier(a) - tier(b)).map((c, i) => ({ ...c, rank: i + 1 }));

// How this account has done at a place so far. It is shown, and a place that has sold for them moves ahead of the other
// free ones. Views are never part of it: some places don't show any, and that isn't a zero.
const recordAt = (past, id) => (past || {})[id === 'facebook_groups' ? 'facebook_group' : id];
const withRecord = (c, past) => { const r = recordAt(past, c.id); return r && r.listings ? { ...c, record: { listings: r.listings, buyers: r.buyers, sales: r.sales } } : c; };
const soldFirst = (list) => [...list].sort((a, b) => ((b.record || {}).sales ? 1 : 0) - ((a.record || {}).sales ? 1 : 0));

// A ranked list for an item. Used when Garry hasn't ranked the places itself.
export function recommendChannels(job, past) {
  const item = about(job); const { kind, dealer, price } = item;
  const near = text(job.location, 60) ? ` near ${text(job.location, 60)}` : ' near you';
  const list = [['facebook_marketplace', `Free, and where most local buyers look${near}.`]];
  const nextdoor = () => { if (!dealer) list.push(['nextdoor', 'Neighbors close enough to come and get it. Personal items only, no resellers.']); };
  const privateauto = () => { if (!dealer && !item.trailer) list.push(['privateauto', 'Private sellers only, and its listings also show up on AutoTempest.']); };
  const forum = () => { if (SOLAR.test(words(job)) && !dealer) list.push(['diy_solar_forum', 'Its marketplace is for people selling spare solar gear. Individuals only.']); };
  if (kind === 'commercial_vehicle') {
    list.push(['facebook_groups', `Truck and contractor groups${near} reach people already looking for one.`], ['offerup', 'Local buyers who pay in person.']); nextdoor(); privateauto();
    list.push(['craigslist', 'Small businesses and contractors still search here for work trucks.'], ['commercial_truck_trader', 'Buyers here are shopping only for commercial trucks.']);
    if (price === null || price >= 15000) list.push(['truckpaper', 'Reaches fleets and dealers, which suits a higher price.']);
    list.push(['ebay', 'Reaches buyers across the country who will travel for the right truck.']);
  } else if (kind === 'vehicle') {
    list.push(['facebook_groups', `Local vehicle groups${near} often allow sales posts.`], ['offerup', 'Local buyers who pay in person.']); nextdoor(); privateauto();
    list.push(['craigslist', 'Many private vehicle buyers search here.'], ['ebay', 'Reaches buyers across the country who will travel for the right one.']);
  } else if (kind === 'ships_well') {
    if (price === null || price >= 40) list.push(['ebay', 'Easy to ship, so buyers across the country can pay more than local ones.']);
    list.push(['facebook_groups', 'Hobby and buy-sell groups reach people who know what it is worth.']);
    list.push(['offerup', 'Local buyers who pay in person. It no longer ships.']); forum(); list.push(['craigslist', 'More local buyers.']);
  } else {
    list.push(['facebook_groups', `Neighborhood buy-sell groups${near} are good for pickup items.`]); forum(); list.push(['craigslist', 'More local buyers for something picked up in person.'], ['offerup', 'Local buyers who pay in person.']); nextdoor();
  }
  return freeFirst(soldFirst(list.map(([id, reason]) => withRecord(entry(id, reason, item), past))));
}

// Garry's own ranking. Its order counts within the free places and within the paid ones. It can call a free place
// paid, never a paid one free, and a price is kept only with the page it was read on.
export function readChannels(job, raw, past) {
  if (!Array.isArray(raw) || !raw.length) return { error: 'channels must be a list, best place first.', hint: `Each needs an id and a reason. Known ids: ${Object.keys(CHANNELS).join(', ')}.` };
  const item = about(job); const before = new Map((job.channels || []).map((c) => [c.id, c])); const out = []; const seen = new Set();
  for (const c of raw.slice(0, 12)) {
    const id = c && String(c.id);
    if (!Object.hasOwn(CHANNELS, id)) return { error: `There is no channel called ${text(id, 40)}.`, hint: `Use one of: ${Object.keys(CHANNELS).join(', ')}.` };
    const reason = text(c.reason, 200);
    if (!reason) return { error: `Say in one line why ${id} suits this item.`, hint: 'Put it in reason.' };
    if (seen.has(id)) continue;
    seen.add(id);
    const usd = num(c.fee_usd); const source = /^https:\/\/\S{4,500}$/.test(String(c.fee_source || '')) ? String(c.fee_source) : '';
    const fee = usd !== null && usd >= 0 && source ? { usd, note: text(c.fee_note, 200) || `About $${usd}.`, source, checked: new Date().toISOString().slice(0, 10) } : undefined;
    const next = entry(id, reason, item, { paid: c.paid === true || (fee && fee.usd > 0), fee });
    const old = before.get(id);
    // What the person chose, and how far it got, is never changed by a new ranking.
    out.push(old && (old.state !== 'proposed' || old.chosen) ? { ...old, reason, cost: next.cost, paid: next.paid, fee: next.fee, said: next.said } : next);
  }
  // Marketplace is the place the Approve button is about, and a place already under way can't drop off the list.
  for (const old of before.values()) if (!seen.has(old.id) && old.state !== 'proposed') { seen.add(old.id); out.push(old); }
  if (!seen.has('facebook_marketplace')) out.push(entry('facebook_marketplace', 'Free, and where most local buyers look.', item));
  return { channels: freeFirst(out.map((c) => withRecord(c, past))) };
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
  // A post that already went up before the sale can still be reported live.
  if (job.sold && stage !== 'live') return no('This item is sold.', 'sold', 'Do not post it. Report the work done and stop.');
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
