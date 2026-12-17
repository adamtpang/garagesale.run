import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PENDING_NAME } from './store.js';
import { strayPrices } from './postCheck.js';
import { CHANNELS, approveTarget, choose, followStage, itemKind, marketplaceStop, placesToAvoid, readChannels, recommendChannels, recost, releaseNext, reportTarget } from './channels.js';
import { nextGroupAt } from './pacing.js';

const AT = '2026-12-16T18:00:00.000Z';
const truck = (more = {}) => ({ id: 'a1b2c3d4e5f6', kind: 'sell', owner: 'acct000001', stage: 'writing', location: 'Austin, TX', results: { listing: { title: '2018 Isuzu NPR box truck', price: 28000, category: 'Vehicles', description: 'Runs well.' } }, ...more });
const item = (title, price) => ({ kind: 'sell', results: { listing: { title, price } } });
const GROUP = { name: 'Central Texas Work Trucks', url: 'https://www.facebook.com/groups/1234567890/', members: 18400, sales_allowed: 'yes', rules: 'Include a price.', draft: 'Box truck, $28,000.' };
const G = 'group-1234567890';
// Slate rows, as slate.js leaves them.
const readGroups = (j, list) => ({ groups: list.map((g) => ({ id: `group-${g.url.replace(/\/$/, '').split('/').pop()}`, post_style: 'native', state: 'proposed', ...g, url: g.url.replace(/\/$/, '') })) });
// An item as it stands once Garry has sent channels and groups, and the person has approved the listing.
const ready = (more = {}) => { const j = truck(); j.channels = recommendChannels(j); j.groups = readGroups(j, [GROUP]).groups; return Object.assign(j, { stage: 'approved', approved_at: AT }, more); };
const at = (j, id) => [...j.channels, ...(j.groups || [])].find((t) => t.id === id);

// ---- the ranking ----
test('the ranking depends on the item, and each place says why and whether it is free', () => {
  assert.equal(itemKind(truck()), 'commercial_vehicle');
  assert.equal(itemKind(item('2012 Honda Civic sedan', 6000)), 'vehicle');
  assert.equal(itemKind(item('Toy dump truck', 10)), 'local');
  assert.equal(itemKind(item('Sony camera', 900)), 'ships_well');
  const ids = (j) => recommendChannels(j).map((c) => c.id);
  assert.deepEqual(ids(truck()), ['facebook_marketplace', 'facebook_groups', 'offerup', 'nextdoor', 'privateauto', 'craigslist', 'commercial_truck_trader', 'truckpaper', 'ebay']);
  assert.ok(!ids(item('Old box truck', 4000)).includes('truckpaper'), 'a cheap truck skips the dealer site');
  assert.ok(ids(item('Sony camera', 900)).includes('ebay'));
  assert.ok(!ids(item('Wooden desk', 60)).includes('commercial_truck_trader'));
  for (const c of recommendChannels(truck())) { assert.ok(c.reason && !/\n/.test(c.reason)); assert.equal(typeof c.paid, 'boolean'); assert.equal(c.state, 'proposed'); }
  assert.deepEqual(recommendChannels(truck()).map((c) => c.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('free places start ticked, paid ones do not, and every fee names its source', () => {
  for (const j of [truck(), item('Wooden desk', 60), item('Sony camera', 900), item('2012 Honda Civic sedan', 6000)]) {
    for (const c of recommendChannels(j)) {
      assert.equal(c.selected, c.cost === 'free', c.id); assert.equal(c.paid, c.cost === 'paid', c.id);
      if (c.cost !== 'free') { assert.ok(c.fee.note); assert.match(c.fee.source, /^https:/); }
    }
  }
  assert.equal(at({ channels: recommendChannels(truck()) }, 'craigslist').fee.usd, 5);
  assert.equal(at({ channels: recommendChannels(item('Wooden desk', 60)) }, 'craigslist').paid, false);
  assert.equal(at({ channels: recommendChannels(truck()) }, 'commercial_truck_trader').fee.usd, null, 'no published price, so no number');
});

test("Garry's own ranking is checked, and can't approve anything or make a paid place free", () => {
  const r = readChannels(truck(), [{ id: 'commercial_truck_trader', reason: 'Truck buyers.', paid: false, approved_at: AT, state: 'posted', selected: true }, { id: 'facebook_marketplace', reason: 'Local.' }]);
  assert.deepEqual(r.channels.map((c) => c.id), ['facebook_marketplace', 'commercial_truck_trader'], 'free places go first, whatever order it sent');
  const t = r.channels[1];
  assert.equal(t.paid, true); assert.equal(t.selected, false); assert.equal(t.state, 'proposed'); assert.equal(t.approved_at, undefined);
  assert.equal(readChannels(truck(), [{ id: 'commercial_truck_trader', reason: 'x', fee_usd: 50 }]).channels[1].fee.usd, null, 'a price without its page is not kept');
  assert.equal(readChannels(truck(), [{ id: 'commercial_truck_trader', reason: 'x', fee_usd: 50, fee_source: 'https://www.commercialtrucktrader.com/sell' }]).channels[1].fee.usd, 50);
  for (const bad of [null, [], [{ id: 'nope', reason: 'x' }], [{ id: 'ebay' }], [{ id: 'constructor', reason: 'x' }], [null]]) assert.ok(readChannels(truck(), bad).error, JSON.stringify(bad));
  assert.ok(readChannels(truck(), [{ id: 'ebay', reason: 'x' }]).channels.some((c) => c.id === 'facebook_marketplace'), 'Marketplace is always offered');
});

// ---- free first ----
const ranked = (j) => recommendChannels(j); const place = (j, id) => ranked(j).find((c) => c.id === id);
test('nothing paid ever ranks above something that costs nothing to list', () => {
  const tier = (c) => (c.paid ? 1 : 0);
  const all = Object.keys(CHANNELS).reverse().map((id) => ({ id, reason: 'x' }));
  for (const j of [truck(), item('Wooden desk', 60), item('Sony camera', 900), item('2012 Honda Civic sedan', 6000), item('Solar inverter', 400)]) {
    for (const list of [ranked(j), readChannels(j, all).channels]) {
      assert.equal(list[0].id, 'facebook_marketplace');
      assert.deepEqual(list.map(tier), list.map(tier).sort(), list.map((c) => c.id).join());
      assert.deepEqual(list.map((c) => c.rank), list.map((c, i) => i + 1));
    }
  }
  const own = readChannels(item('Sony camera', 900), [{ id: 'craigslist', reason: 'x' }, { id: 'offerup', reason: 'x' }, { id: 'ebay', reason: 'x' }]).channels;
  assert.deepEqual(own.map((c) => c.id), ['facebook_marketplace', 'craigslist', 'offerup', 'ebay'], 'its own order is kept among the free ones');
});

test('each place costs what its own page says, for this item and this seller', () => {
  const cost = (j, id) => { const c = place(j, id); return c && [c.cost, c.fee ? c.fee.usd : null]; };
  const car = (price) => item('2012 Honda Civic sedan', price); const dealer = (j) => ({ ...j, brief: { ...j.brief, dealer: true } });
  assert.deepEqual(cost(item('Sony camera', 900), 'ebay'), ['free_to_list', 0]); assert.equal(place(item('Sony camera', 900), 'ebay').selected, false, 'a sale there can owe a fee, so it is not ticked');
  assert.deepEqual(cost(car(6000), 'ebay'), ['paid', 34]); assert.deepEqual(cost(car(15000), 'ebay'), ['paid', 34]); assert.deepEqual(cost(car(15001), 'ebay'), ['paid', 79]); assert.deepEqual(cost(car(null), 'ebay'), ['paid', null]);
  assert.deepEqual(cost(item('Wooden desk', 60), 'craigslist'), ['free', null]); assert.deepEqual(cost(dealer(item('Wooden desk', 60)), 'craigslist'), ['paid', 5]);
  assert.ok(!place(dealer(item('Wooden desk', 60)), 'nextdoor'), 'Nextdoor does not allow business sellers');
  assert.match(place(car(6000), 'offerup').fee.note, /One free car or truck/); assert.doesNotMatch(place(item('Wooden desk', 60), 'offerup').fee.note, /truck/);
});

test('cars are cars, and things for cars are not', () => {
  const kind = (title, category) => itemKind({ results: { listing: { title, category } } });
  for (const [t, c] of [['2012 Honda Civic', 'Vehicles'], ['2012 Honda Civic', 'Cars & Trucks'], ['Tesla Model 3 sedan', 'Vehicles'], ['Tesla Model 3 sedan', ''], ['Yamaha R6', 'Motorcycles']]) assert.equal(kind(t, c), 'vehicle', t);
  for (const [t, c] of [['Graco car seat', 'Baby'], ['Oak desk, pickup only', 'Furniture'], ['Sofa, local pickup', 'Furniture'], ['Truck bed tool box', 'Tools'], ['Semi-gloss paint', 'Home'], ['Model car kit', 'Toys'], ['Brake pads', 'Vehicle parts']]) assert.equal(kind(t, c), 'local', t);
  for (const [t, c] of [['Volvo VNL semi', 'Vehicles'], ['2018 box truck lift gate', ''], ['Semi truck', '']]) assert.equal(kind(t, c), 'commercial_vehicle', t);
});

test('costs follow the brief and the price, and the ticks do not', () => {
  const j = { ...item('Wooden desk', 60) };
  j.channels = readChannels(j, [{ id: 'craigslist', reason: 'x' }, { id: 'nextdoor', reason: 'x' }, { id: 'offerup', reason: 'x', fee_usd: 3, fee_source: 'https://offerup.com/fees' }]).channels;
  assert.equal(at(j, 'craigslist').cost, 'free');
  j.brief = { dealer: true }; recost(j);
  assert.equal(at(j, 'craigslist').cost, 'paid'); assert.equal(at(j, 'craigslist').selected, false); assert.equal(at(j, 'nextdoor'), undefined, 'it bans businesses');
  assert.equal(at(j, 'offerup').fee.usd, 3, 'what Garry read on the site is kept'); assert.equal(at(j, 'offerup').paid, true);
  const car = item('2012 Honda Civic sedan', 20000); car.channels = recommendChannels(car); assert.equal(at(car, 'ebay').fee.usd, 79);
  choose(car, ['facebook_marketplace', 'craigslist']); car.approved_price = 9000; recost(car);
  assert.equal(at(car, 'ebay').fee.usd, 34); assert.equal(at(car, 'craigslist').selected, true); assert.equal(at(car, 'offerup').selected, false);
});

test('a sold item is not posted to Marketplace, but a post already up can be reported', () => {
  const j = { ...truck(), kind: 'sell', stage: 'approved', approved_at: AT, channels: recommendChannels(truck()), sold: { at: AT, from: 'other' } };
  assert.equal(marketplaceStop(j, 'posting').reason, 'sold'); assert.equal(marketplaceStop(j, 'live'), null);
  assert.equal(marketplaceStop({ ...j, sold: undefined }, 'posting'), null);
});

test('the brief decides whether it ships', () => {
  const desk = item('Wooden desk', 60);
  assert.equal(itemKind({ ...desk, brief: { ship_class: 'shippable' } }), 'ships_well');
  assert.equal(itemKind({ ...item('Sony camera', 900), brief: { ship_class: 'local_only' } }), 'local');
  assert.equal(itemKind({ ...desk, brief: { ship_class: 'unknown' } }), 'local');
});

test('solar gear names the places that ban sales, and they can never be proposed', () => {
  const j = item('Solar inverter', 400);
  assert.deepEqual(placesToAvoid(j).map((p) => p.name), ['r/solar', 'r/SolarDIY']); assert.deepEqual(placesToAvoid(item('Wooden desk', 60)), []);
  for (const id of ['r/solar', 'r/SolarDIY']) { assert.ok(!Object.hasOwn(CHANNELS, id)); assert.ok(readChannels(j, [{ id, reason: 'x' }]).error); }
  assert.ok(place(j, 'diy_solar_forum'));
});

// ---- groups ----

// ---- approval ----
test('nothing can be reported anywhere without the approval of that very place', () => {
  for (const owner of ['acct000001', null]) for (const stage of ['writing', 'awaiting_approval', 'approved', 'live']) {
    const j = ready({ owner, stage });
    for (const t of [...j.channels, ...j.groups]) for (const state of ['working', 'posted', 'in_review', 'draft_ready', 'failed']) {
      const r = reportTarget(j, { target: t.id, state, post_url: 'https://www.facebook.com/groups/1234567890/posts/1', stopped_at: 'x' }, AT);
      assert.ok(r.error, `${t.id} ${state}`); assert.equal(t.state, 'proposed');
      if (t.id !== 'facebook_marketplace') assert.equal(r.reason, 'needs-approval');
    }
  }
});

test('approving one place approves no other', () => {
  const j = ready(); j.groups = readGroups(j, [GROUP, { ...GROUP, url: 'https://www.facebook.com/groups/other.group' }]).groups;
  const r = approveTarget(j, G, { text: 'My words' }, AT);
  assert.equal(r.event, 'target_approved');
  assert.deepEqual(r.payload, { target: G, action: 'post', url: 'https://www.facebook.com/groups/1234567890', text: 'My words' });
  assert.deepEqual([...j.channels, ...j.groups].filter((t) => t.approved_at).map((t) => t.id), [G]);
  assert.equal(reportTarget(j, { target: 'group-other.group', state: 'posted', post_url: 'https://www.facebook.com/groups/other.group/posts/1' }).reason, 'needs-approval');
  assert.equal(approveTarget(j, G).reason, 'already-approved', 'a second press queues nothing');
});

test('a group goes approved, working, in review, posted, and needs the post address', () => {
  const j = ready(); approveTarget(j, G, {}, AT);
  assert.equal(at(j, G).approved_text, GROUP.draft);
  assert.ok(reportTarget(j, { target: G, state: 'working' }).target);
  assert.equal(reportTarget(j, { target: G, state: 'posted' }).status, 400);
  assert.equal(reportTarget(j, { target: G, state: 'posted', post_url: 'https://evil.com/groups/123' }).status, 400);
  assert.ok(reportTarget(j, { target: G, state: 'in_review' }).target);
  assert.ok(reportTarget(j, { target: G, state: 'posted', post_url: 'https://www.facebook.com/groups/1234567890/posts/99' }).target);
  assert.equal(at(j, G).post_url, 'https://www.facebook.com/groups/1234567890/posts/99');
  assert.equal(reportTarget(j, { target: G, state: 'working' }).reason, 'conflict');
});

test('group posts go out one at a time, at least 30 minutes apart', () => {
  const url = (x) => `https://www.facebook.com/groups/${x}`; const min = (n) => new Date(Date.parse(AT) + n * 60000).toISOString();
  const j = ready(); j.groups = readGroups(j, [GROUP, { ...GROUP, url: url('second') }, { ...GROUP, url: url('third') }]).groups;
  assert.equal(releaseNext(j, {}, AT).reason, 'nothing-waiting', 'a group that is only proposed is never sent out');
  assert.equal(approveTarget(j, G, {}, AT).event, 'target_approved');
  const held = approveTarget(j, 'group-second', { text: 'Second' }, min(1));
  assert.equal(held.event, null); assert.equal(held.target.state, 'waiting'); assert.equal(held.target.approved_text, 'Second');
  approveTarget(j, 'group-third', {}, min(2));
  for (const state of ['working', 'posted', 'failed']) assert.equal(reportTarget(j, { target: 'group-second', state, post_url: `${url('second')}/posts/1234` }).reason, 'not-its-turn');
  assert.equal(approveTarget(j, 'group-second', {}, min(3)).reason, 'already-approved');
  reportTarget(j, { target: G, state: 'posted', post_url: `${url('1234567890')}/posts/99` }, min(5));
  const early = releaseNext(j, {}, min(34)); assert.equal(early.reason, 'too-soon'); assert.equal(early.next_at, min(35));
  const r = releaseNext(j, {}, min(35)); assert.deepEqual(r.payload, { target: 'group-second', action: 'post', url: url('second'), text: 'Second' });
  assert.equal(releaseNext(j, {}, min(36)).reason, 'too-soon', 'the third waits for the second');
  assert.equal(releaseNext(j, {}, min(65)).target.id, 'group-third', 'a run that never reported back holds the rest up for one gap only');
});

test('pacing holds back groups only, and a retry of the same group does not wait for itself', () => {
  const j = ready(); approveTarget(j, G, {}, AT);
  assert.equal(approveTarget(j, 'commercial_truck_trader', {}, AT).event, 'target_approved');
  reportTarget(j, { target: G, state: 'failed', problem: 'x' }, AT);
  assert.equal(approveTarget(j, G, {}, AT).event, 'target_approved');
  assert.equal(nextGroupAt([], G), 0); assert.equal(nextGroupAt(undefined), 0);
});

test('a filled draft can never be published by a bot, and must say where it stopped', () => {
  const j = ready(); const id = 'commercial_truck_trader';
  const r = approveTarget(j, id, {}, AT);
  assert.equal(r.payload.action, 'fill');
  for (const state of ['posted', 'in_review']) assert.equal(reportTarget(j, { target: id, state, post_url: 'https://www.facebook.com/groups/1/posts/1234' }).reason, 'draft-only');
  assert.equal(reportTarget(j, { target: id, state: 'draft_ready' }).status, 400);
  assert.ok(reportTarget(j, { target: id, state: 'draft_ready', stopped_at: 'Choose a package, before payment' }).target);
  assert.equal(reportTarget(j, { target: id, state: 'posted' }).reason, 'draft-only', 'not even after the draft is ready');
});

test('Craigslist is filled in only after its own button, and can never be published by Garry', () => {
  const j = ready(); const id = 'craigslist';
  assert.equal(reportTarget(j, { target: id, state: 'draft_ready', stopped_at: 'Review' }).reason, 'needs-approval');
  assert.deepEqual(approveTarget(j, id, {}, AT).payload, { target: id, action: 'fill', url: 'https://post.craigslist.org' });
  assert.equal(reportTarget(j, { target: id, state: 'posted' }).reason, 'draft-only');
  assert.equal(reportTarget(j, { target: id, state: 'draft_ready' }).status, 400, 'it must say where it stopped');
  assert.equal(reportTarget(j, { target: id, state: 'draft_ready', stopped_at: 'Review your post, before publish' }).target.state, 'draft_ready');
  assert.equal(at(j, 'commercial_truck_trader').state, 'proposed', 'one press covers one place');
});

test('a failed place needs a new press before anything else happens there', () => {
  const j = ready(); approveTarget(j, G, {}, AT);
  reportTarget(j, { target: G, state: 'failed', problem: 'Not a member' });
  assert.equal(reportTarget(j, { target: G, state: 'posted', post_url: 'https://www.facebook.com/groups/1234567890/posts/99' }).reason, 'conflict');
  assert.equal(approveTarget(j, G, {}, AT).event, 'target_approved');
  assert.equal(at(j, G).problem, undefined);
});

test('the listing comes first, group rules hold, and suggestion places have no bot work', () => {
  assert.equal(approveTarget(ready({ stage: 'awaiting_approval', approved_at: undefined }), G).reason, 'approve-item-first');
  const j = ready(); j.groups = readGroups({ ...j, groups: [] }, [{ ...GROUP, sales_allowed: 'no' }]).groups;
  assert.equal(approveTarget(j, G).reason, 'group-rules');
  for (const id of ['truckpaper', 'ebay']) assert.equal(approveTarget({ ...j, channels: [...j.channels, { id: 'ebay', name: 'eBay', mode: 'suggest', state: 'proposed' }] }, id).reason, 'not-postable');
  assert.equal(approveTarget(j, 'nope').status, 404);
});

test('a new proposal from Garry changes nothing the person already approved', () => {
  const j = ready(); approveTarget(j, G, { text: 'My words' }, AT); approveTarget(j, 'commercial_truck_trader', {}, AT);
  const c = readChannels(j, [{ id: 'facebook_marketplace', reason: 'x' }]).channels.find((x) => x.id === 'commercial_truck_trader');
  assert.equal(c.approved_at, AT);
});

// ---- Facebook Marketplace and the checkboxes ----
test('Marketplace left unticked is not posted, until the person presses its own button', () => {
  const j = ready({ stage: 'awaiting_approval', approved_at: undefined });
  assert.equal(marketplaceStop(j, 'posting').reason, 'needs-approval');
  const p = choose(j, ['facebook_groups']);
  assert.deepEqual([p.marketplace, p.findGroups], [false, false], 'groups are already there, so no search');
  Object.assign(j, { stage: 'approved', approved_at: AT, marketplace_held: true }); followStage(j);
  assert.equal(at(j, 'facebook_marketplace').state, 'proposed');
  for (const s of ['approved', 'posting', 'live']) assert.equal(marketplaceStop(j, s).reason, 'needs-approval', s);
  assert.equal(approveTarget(j, 'facebook_marketplace', {}, AT).event, 'approved');
  assert.equal(marketplaceStop(j, 'live'), null);
  j.stage = 'live'; j.listing_url = 'https://www.facebook.com/marketplace/item/1'; followStage(j);
  assert.equal(at(j, 'facebook_marketplace').state, 'posted');
  assert.equal(approveTarget(j, 'facebook_marketplace').reason, 'already-approved');
});

test('Marketplace never shows as posted without an approval, on any kind of item', () => {
  for (const owner of ['acct000001', null]) {
    const j = ready({ owner, stage: 'writing', approved_at: undefined });
    for (const s of ['approved', 'posting', 'live']) assert.equal(marketplaceStop(j, s).reason, 'needs-approval');
    j.stage = 'live'; followStage(j);
    assert.equal(at(j, 'facebook_marketplace').state, 'proposed');
  }
});

test('the ticks are saved, an older page still works, and ticking nothing is refused', () => {
  const j = truck(); j.channels = recommendChannels(j);
  assert.deepEqual(choose(j, undefined), { marketplace: true, findGroups: false });
  assert.deepEqual(choose(j, ['facebook_marketplace', 'facebook_groups', 'evil']), { marketplace: true, findGroups: true });
  assert.deepEqual(j.channels.filter((c) => c.selected).map((c) => c.id), ['facebook_marketplace', 'facebook_groups']);
  assert.ok(!j.channels.some((c) => c.approved_at), 'a tick approves nothing');
  for (const none of [[], ['evil'], 'x', null]) assert.equal(choose(j, none).reason, 'no-channels');
  assert.equal(marketplaceStop(truck({ owner: null }), 'live'), null, 'older items without the list keep their own rules');
});

test("only approveTarget and followStage write a place's approval, and only the person's routes call them", () => {
  const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const events = src('../app/api/jobs/[id]/events/route.js');
  assert.ok(!/approveTarget|approved_at/.test(events), 'the bot route has no way to approve');
  for (const p of ['../app/api/jobs/[id]/targets/[target]/approve/route.js', '../app/api/jobs/[id]/approve/route.js']) {
    const s = src(p); assert.match(s, /approvalGate\(/); assert.ok(!/botPrincipal|workerOk/.test(s), p);
  }
  assert.ok(!/botPrincipal|workerOk|garry-key/.test(src('./approver.js')), "a bot's key is never enough");
});

test('a work key made only of letters is never read as part of the event name', () => {
  for (const ev of ['approved', 'target_approved', 'find_groups']) for (const key of ['mxqqdglbheir', 'mj8k2x1cab3d']) {
    const m = PENDING_NAME.exec(`pending/a1b2c3d4e5f6__sell__${ev}__${key}.json`);
    assert.deepEqual([m[4], m[5]], [ev, key]);
  }
  assert.equal(PENDING_NAME.exec('pending/a1b2c3d4e5f6__sell__reply_approved.json')[4], 'reply_approved');
});

test('a group post that names an older price is spotted', () => {
  assert.deepEqual(strayPrices('Truck, $28,000, Austin', 27000), [28000]);
  assert.deepEqual(strayPrices('Truck, $27,000, Austin', 27000), []);
  assert.deepEqual(strayPrices('Truck, make an offer', 27000), []);
});
