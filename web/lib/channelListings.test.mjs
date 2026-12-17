// The rules for the rows that track where an item is listed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { approveTarget, recommendChannels, readChannels, reportTarget } from './channels.js';
import { addListing, dropListing, listingId, listingSummary, markSold, recordListing, rowsOf, snapshotOf, syncListings, takeDowns, toCheck, undoSold } from './channelListings.js';
import { groupKey } from './groupDirectory.js';
import { PLATFORMS, conversion, readAddress } from './platforms.js';

const AT = '2026-12-17T10:00:00.000Z'; const MP = 'https://www.facebook.com/marketplace/item/123456789012'; const G = 'https://www.facebook.com/groups/austintrucks';
const POST = `${G}/posts/987654`; const CL = 'https://austin.craigslist.org/cto/d/austin-box-truck/7700001234.html'; const OU = 'https://offerup.com/item/detail/abc-123';
const truck = (more = {}) => {
  const j = { id: 'abc123def456', kind: 'sell', stage: 'approved', approved_at: AT, approved_price: 9000, location: 'Austin, TX', logs: [], results: { listing: { title: '2014 Isuzu NPR box truck', category: 'Trucks', price: 9000 } } };
  j.channels = recommendChannels(j);
  j.groups = [{ id: 'group-austintrucks', name: 'Austin Trucks', url: G, post_style: 'native', draft: 'Box truck', state: 'proposed', sales_allowed: 'yes' }];
  return Object.assign(j, more);
};
const on = (j, platform) => rowsOf(j).find((r) => r.platform === platform);
const live = () => { const j = truck({ stage: 'live', listing_url: MP }); syncListings(j, AT); return j; };
// Everywhere at once: Marketplace, one group, Craigslist and OfferUp.
const everywhere = () => {
  const j = live(); approveTarget(j, 'group-austintrucks', {}, AT); reportTarget(j, { target: 'group-austintrucks', state: 'posted', post_url: POST }, AT);
  assert.equal(addListing(j, { channel: 'craigslist', url: CL }, AT).error, undefined); assert.equal(addListing(j, { channel: 'offerup', url: OU }, AT).error, undefined);
  return syncListings(j, AT);
};

test('a row has the same id every time, and a different one per item, place and group', () => {
  assert.match(listingId('a', 'ebay', 'core'), /^[0-9a-f]{32}$/);
  assert.equal(listingId('a', 'ebay', 'core'), listingId('a', 'ebay', 'core'));
  assert.equal(new Set([listingId('a', 'ebay', 'core'), listingId('a', 'ebay', 'motors'), listingId('b', 'ebay', 'core'), listingId('a', 'offerup', null)]).size, 4);
});

test('an item from before the rows gets a Marketplace row, and saving it twice adds nothing', () => {
  const j = { id: 'old1', kind: 'sell', stage: 'live', approved_at: AT, listing_url: `${MP}?ref=share`, results: { listing: { price: 50 } }, logs: [{ stage: 'live', ts: '2026-11-01T00:00:00.000Z' }] };
  syncListings(j, AT); syncListings(j, AT);
  assert.equal(j.channel_listings.length, 1);
  const r = j.channel_listings[0];
  assert.deepEqual([r.status, r.listing_url, r.external_listing_id, r.listed_price, r.posted_at], ['live', MP, '123456789012', 50, '2026-11-01T00:00:00.000Z']);
  assert.deepEqual([r.views, r.clicks, r.saves, r.captured_at], [null, null, null, null], 'nothing is counted before anyone looked');
  assert.equal(syncListings({ id: 'b', kind: 'buy' }).channel_listings, undefined);
});

test('nothing goes live without the approval for that very place', () => {
  const held = truck({ approved_at: null, stage: 'awaiting_approval' });
  assert.equal(recordListing(held, { platform: 'facebook_marketplace', status: 'live', listing_url: MP }).reason, 'not-listed');
  const j = truck({ marketplace_held: true });
  assert.equal(recordListing(j, { platform: 'facebook_marketplace', status: 'live', listing_url: MP }).reason, 'not-listed', 'the person left Marketplace out');
  for (const p of ['craigslist', 'offerup', 'ebay', 'facebook_group', 'privateauto']) assert.equal(recordListing(truck(), { platform: p, status: 'live', listing_url: OU }).reason, 'not-listed', p);
  assert.equal(recordListing(truck(), { platform: 'constructor', status: 'live' }).reason, 'bad-request');
});

test('only Marketplace changes the item\'s own listing address', () => {
  const j = everywhere();
  assert.equal(j.listing_url, MP); assert.deepEqual(rowsOf(j).map((r) => [r.platform, r.status]), [['facebook_marketplace', 'live'], ['facebook_group', 'live'], ['craigslist', 'live'], ['offerup', 'live']]);
  assert.equal(on(j, 'facebook_group').target_id, groupKey(G)); assert.equal(on(j, 'facebook_group').group_id, groupKey(G));
  const k = truck(); syncListings(k, AT);
  assert.equal(recordListing(k, { platform: 'facebook_marketplace', status: 'live', listing_url: OU }).reason, 'bad-request', "another site's address isn't a Marketplace listing");
  assert.equal(recordListing(k, { platform: 'facebook_marketplace', status: 'live', listing_url: MP }, AT).error, undefined);
  assert.deepEqual([k.listing_url, k.stage], [MP, 'live']);
});

test('a draft Garry filled in is tracked, and goes live only with its link', () => {
  const j = live(); approveTarget(j, 'craigslist', {}, AT); syncListings(j, AT);
  assert.equal(on(j, 'craigslist').status, 'draft');
  reportTarget(j, { target: 'craigslist', state: 'draft_ready', stopped_at: 'Before payment' }, AT); syncListings(j, AT);
  assert.equal(on(j, 'craigslist').status, 'pending_approval');
  assert.equal(recordListing(j, { platform: 'craigslist', status: 'live' }).reason, 'bad-request');
  assert.equal(recordListing(j, { platform: 'craigslist', views: 4 }).reason, 'not-live');
  assert.equal(recordListing(j, { platform: 'craigslist', status: 'live', listing_url: CL }, AT).row.external_listing_id, '7700001234');
  const k = live(); approveTarget(k, 'craigslist', {}, AT); syncListings(k, AT); reportTarget(k, { target: 'craigslist', state: 'failed', problem: 'x' }, AT); syncListings(k, AT);
  assert.equal(on(k, 'craigslist'), undefined, 'a draft that came to nothing leaves no row');
});

test('a number nobody saw is unknown, never zero', () => {
  const j = everywhere();
  const mp = recordListing(j, { platform: 'facebook_marketplace', views: 120, saves: 0 }, AT).row;
  assert.deepEqual([mp.views, mp.clicks, mp.saves], [120, null, 0]); assert.deepEqual(mp.metrics, { views: 'seen', clicks: 'hidden', saves: 'seen' });
  const g = recordListing(j, { platform: 'facebook_group', views: 500, clicks: 9, comments_count: 3 }, AT);
  assert.deepEqual([g.row.views, g.row.clicks, g.row.comments_count], [null, null, 3]); assert.equal(g.row.metrics.views, 'unsupported');
  const snap = snapshotOf(j, g.row);
  assert.deepEqual([snap.views, snap.clicks, snap.channel_listing_id, snap.job_id, snap.price_at_snapshot], [null, null, g.row.id, j.id, 9000]);
  assert.equal(recordListing(j, { platform: 'craigslist', checked: true }, AT).row.metrics.views, 'unsupported');
  assert.equal(recordListing(j, { platform: 'craigslist', views: 7 }, AT).row.metrics.views, 'seen', 'unless the page really prints one');
  for (const bad of ['many', -1, 2.5]) assert.equal(recordListing(j, { platform: 'facebook_marketplace', views: bad }).reason, 'bad-request', String(bad));
});

test('a count from an earlier look is not shown as if it were seen again', () => {
  const j = live(); recordListing(j, { platform: 'facebook_marketplace', views: 10 }, AT);
  const r = recordListing(j, { platform: 'facebook_marketplace', checked: true }, '2026-12-18T10:00:00.000Z');
  assert.equal(r.row.views, null); assert.equal(r.looked, true); assert.equal(r.row.last_synced_at, '2026-12-18T10:00:00.000Z');
});

test('conversion needs a real view count', () => {
  assert.equal(conversion({ views: 50, inquiries_count: 5 }), 0.1);
  for (const views of [null, undefined, 0]) assert.equal(conversion({ views, inquiries_count: 5 }), null);
});

test('a check that got stuck says why, without contact details, until the next good look', () => {
  const j = live();
  const r = recordListing(j, { platform: 'facebook_marketplace', sync_error: 'Facebook asked to confirm a login' });
  assert.equal(r.row.sync_error, 'Facebook asked to confirm a login'); assert.equal(r.looked, undefined); assert.equal(r.row.last_synced_at, null);
  assert.equal(recordListing(j, { platform: 'facebook_marketplace', sync_error: 'Call 512-555-0134' }).reason, 'contact-details');
  assert.equal(recordListing(j, { platform: 'facebook_marketplace', views: 1 }).row.sync_error, null);
});

test('sold by the person: every other listing is queued to come down, once each', () => {
  const j = everywhere(); const work = markSold(j, { from: 'facebook_marketplace' }, AT);
  assert.equal(on(j, 'facebook_marketplace').status, 'sold'); assert.equal(j.stage, 'live'); assert.equal(j.sold.on, on(j, 'facebook_marketplace').id);
  assert.deepEqual(work.map(([e, p]) => [e, p.platform, p.action]), [['delist_needed', 'facebook_group', 'delist'], ['delist_needed', 'craigslist', 'delist'], ['delist_needed', 'offerup', 'mark_sold']]);
  assert.ok(work.every(([, p]) => p.channel_listing_id && p.listing_url));
  assert.deepEqual(takeDowns(j), [], 'asking twice queues nothing twice');
  assert.equal(recordListing(j, { platform: 'offerup', status: 'live' }).row.status, 'delist_needed', 'seeing it still up changes nothing');
  assert.equal(recordListing(j, { platform: 'offerup', status: 'sold' }).sold, false, 'taking it down is not a second sale');
  assert.equal(recordListing(j, { platform: 'craigslist', status: 'delisted' }).row.status, 'delisted');
  undoSold(j);
  assert.deepEqual(rowsOf(j).map((r) => r.status), ['live', 'live', 'delisted', 'sold'], 'only what never came down goes back to live');
});

test('sold somewhere else takes every listing down, and one that goes up late is caught', () => {
  const j = live(); approveTarget(j, 'group-austintrucks', {}, AT); reportTarget(j, { target: 'group-austintrucks', state: 'working' }, AT);
  assert.equal(markSold(j, { from: 'other' }, AT).length, 1); assert.equal(j.sold.on, null);
  reportTarget(j, { target: 'group-austintrucks', state: 'posted', post_url: POST }, AT); syncListings(j, AT);
  assert.deepEqual(takeDowns(j).map(([, p]) => p.platform), ['facebook_group']);
});

test('a listing seen as sold is a sale on that row only', () => {
  const j = everywhere(); const r = recordListing(j, { platform: 'craigslist', status: 'sold' }, AT);
  assert.equal(r.sold, true); assert.equal(on(j, 'facebook_marketplace').status, 'live', 'the server queues the rest, not the report');
  assert.equal(recordListing(j, { id: r.row.id, status: 'live' }).reason, 'conflict');
});

test('the person adds and removes listings of their own', () => {
  const j = live();
  assert.equal(addListing(j, { channel: 'offerup', url: 'https://evil.example/item/1' }).reason, 'bad-request');
  assert.equal(addListing(j, { channel: 'facebook_marketplace', url: MP }).reason, 'bad-request');
  assert.equal(addListing(truck({ approved_at: null, stage: 'awaiting_approval' }), { channel: 'offerup', url: OU }).reason, 'approve-item-first');
  const { row } = addListing(j, { channel: 'offerup', url: `${OU}?utm=1` }, AT);
  assert.equal(row.listing_url, OU); assert.equal(j.channels.find((c) => c.id === 'offerup').state, 'posted');
  recordListing(j, { id: row.id, views: 9 }, AT);
  assert.equal(dropListing(j, row.id).row.status, 'delisted'); assert.equal(dropListing(j, 'nope').reason, 'not-found');
  const again = addListing(j, { channel: 'offerup', url: 'https://offerup.com/item/detail/new-1' }, AT).row;
  assert.deepEqual([again.id, again.status, again.views], [row.id, 'live', null], 'a new listing starts its own counts');
  addListing(j, { channel: 'ebay', url: 'https://www.ebay.com/itm/334854286216' }, AT); assert.equal(on(j, 'ebay').target_id, 'motors');
});

test('the check list holds what is up, and never asks for views where there are none', () => {
  const j = everywhere(); const list = toCheck(j);
  assert.equal(list.length, 4); assert.ok(!list.find((l) => l.platform === 'facebook_group').read.includes('views')); assert.ok(list[0].read.includes('views'));
  assert.deepEqual(listingSummary(j), { to_check: 4, checked_at: undefined, offerup_vehicle_at: AT });
  for (const l of list) recordListing(j, { id: l.id, checked: true }, AT);
  assert.equal(listingSummary(j).checked_at, AT);
  dropListing(j, on(j, 'craigslist').id); assert.equal(toCheck(j).length, 3);
});

test('a listing past the end its site showed is expired, and the end is never guessed', () => {
  const j = everywhere(); assert.ok(rowsOf(j).every((r) => r.expires_at === null));
  recordListing(j, { platform: 'craigslist', expires_at: '2027-01-16T00:00:00Z' }, AT); syncListings(j, '2027-01-15T00:00:00.000Z'); assert.equal(on(j, 'craigslist').status, 'live');
  syncListings(j, '2027-01-17T00:00:00.000Z'); assert.equal(on(j, 'craigslist').status, 'expired');
  assert.equal(recordListing(j, { platform: 'craigslist', expires_at: 'soon' }).reason, 'bad-request');
});

test('each place accepts only its own addresses', () => {
  const ok = { facebook_marketplace: MP, facebook_group: POST, offerup: OU, craigslist: CL, ebay: 'https://www.ebay.com/itm/some-title/334854286216', nextdoor: 'https://nextdoor.com/for_sale_and_free/abc-1', privateauto: 'https://privateauto.com/listing/abc123' };
  for (const [p, url] of Object.entries(ok)) for (const q of Object.keys(ok)) assert.equal(!!readAddress(q, url), p === q, `${p} as ${q}`);
  for (const p of Object.keys(PLATFORMS)) assert.equal(readAddress(p, 'javascript:alert(1)'), null);
});

// ---- the router's newer rules ----
const at = (list, id) => list.find((c) => c.id === id);
test('OfferUp is free for one vehicle a month, and no price is made up for the second', () => {
  assert.equal(at(recommendChannels(truck()), 'offerup').cost, 'free');
  const second = at(recommendChannels(truck({ offerup_used: true })), 'offerup');
  assert.deepEqual([second.cost, second.fee.usd, second.selected], ['paid', null, false]);
  const desk = { id: 'd', kind: 'sell', offerup_used: true, results: { listing: { title: 'Wooden desk', price: 60 } } };
  assert.equal(at(recommendChannels(desk), 'offerup').cost, 'free', 'only vehicles are limited');
});
test('PrivateAuto is for private vehicle sellers, free to list', () => {
  const p = at(recommendChannels(truck()), 'privateauto'); assert.deepEqual([p.cost, p.selected], ['free_to_list', false]); assert.match(p.fee.note, /\$75/);
  assert.equal(at(recommendChannels(truck({ brief: { dealer: true } })), 'privateauto'), undefined);
  assert.equal(at(recommendChannels({ id: 'c', kind: 'sell', results: { listing: { title: 'Sony camera', price: 900 } } }), 'privateauto'), undefined);
});
test("eBay vehicles stay paid unless eBay itself shows $0, with 20 photos, before the offer ends", (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(AT) });
  const say = (source) => [{ id: 'ebay', reason: 'x', fee_usd: 0, fee_source: source }]; const cost = (photos, source = 'https://www.ebay.com/sl/sell') => at(readChannels(truck({ images: Array(photos).fill('p') }), say(source)).channels, 'ebay');
  assert.deepEqual([cost(10).cost, cost(10).fee.usd], ['paid', 34]); assert.equal(cost(20).cost, 'free'); assert.equal(cost(20, 'https://notebay.com/x').cost, 'paid');
  t.mock.timers.setTime(Date.parse('2027-01-01T08:00:00Z')); assert.equal(cost(20).cost, 'paid');
});
test('a place that sold for this account moves up among the free ones, and the record is shown as it is', () => {
  const list = recommendChannels(truck(), { nextdoor: { listings: 3, buyers: 4, sales: 1 }, craigslist: { listings: 9, buyers: 9, sales: 9 }, offerup: { listings: 2, buyers: 0, sales: 0 } });
  assert.deepEqual(list.slice(0, 2).map((c) => c.id), ['facebook_marketplace', 'nextdoor']); assert.ok(list.findIndex((c) => c.paid) > list.findIndex((c) => c.id === 'privateauto'), 'paid stays below free');
  assert.deepEqual(at(list, 'offerup').record, { listings: 2, buyers: 0, sales: 0 }); assert.equal(at(list, 'privateauto').record, undefined);
});
