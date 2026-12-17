import test from 'node:test';
import assert from 'node:assert/strict';
import { approveGroups, releaseNext, reportTarget } from './channels.js';
import { mergeFacts, readReport } from './groupDirectory.js';
import { contactIn, reprice, sameOpening, strayPrices, unbackedClaims } from './postCheck.js';
import { coversArea, leftOut, readBrief, readSlate, scoreGroup, settlePrice, slatePrice } from './slate.js';

const AT = '2026-12-16T18:00:00.000Z'; const NOW = Date.parse(AT);
const min = (n) => new Date(NOW + n * 60000).toISOString();
const url = (s) => `https://www.facebook.com/groups/${s}`;
const BRIEF = { ship_class: 'local_only', ship_reason: 'It is a truck.', category: 'Commercial trucks', buyer_personas: [{ id: 'contractors', who: 'Contractors', cares_about: ['payload'] }, { id: 'movers', who: 'Moving companies' }], rings: { 1: ['box truck buy sell'], 2: ['moving company owners'] } };
const job = (more = {}) => { const j = { id: 'a1b2c3d4e5f6', kind: 'sell', owner: 'acct000001', stage: 'writing', location: 'Austin, TX', notes: 'Lift gate works. Runs well.', results: { identification: { confidence: 90 }, price: { recommended: 28000 }, listing: { title: '2018 Isuzu NPR box truck', price: 28000 } }, channels: [], ...more }; j.brief = readBrief(j, more.raw || BRIEF).brief; return j; };
const G = (slug, name, draft, more = {}) => ({ url: url(slug), name, draft, visibility: 'public', region: 'Austin, TX', scope: 'local', member_count: 4200, activity: { posts_with_buyer_comments_14d: 4 }, rules: { for_sale_allowed: true, summary: 'Sales posts allowed.', post_style: 'native' }, ...more });
const known = (raw, yours = {}) => new Map(raw.map((g) => { const f = mergeFacts(null, readReport(g, AT).facts); return [f.id, { ...f, shared: true, yours: yours[g.name] || {} }]; }));
const slate = (j, raw, yours) => readSlate(j, raw, known(raw, yours), NOW);
const ONE = G('one', 'Austin Contractors', 'Crew truck for sale in Austin, $28,000. 16 ft box.', { persona: 'contractors' });
const TWO = G('two', 'Austin Movers', 'Moving company owners: here is a 16 ft box truck with a lift gate, $28,000.', { persona: 'movers' });

test('the brief needs a ship class and a buyer, and takes the ZIP only from the person', () => {
  for (const bad of [null, {}, { ...BRIEF, ship_class: 'maybe' }, { ...BRIEF, buyer_personas: [] }]) assert.ok(readBrief(job(), bad).error);
  const b = readBrief(job({ answers: [{ field: 'pickup_zip', answer: 'sure, 78701' }] }), { ...BRIEF, pickup_zip: '90210' }).brief;
  assert.equal(b.pickup_zip, '78701'); assert.equal(b.rings[3], 'local'); assert.equal(b.area, 'Austin, TX'); assert.equal(b.low_confidence, false);
  assert.equal(readBrief(job(), { ...BRIEF, pickup_zip: '90210', ship_class: 'unknown' }).brief.pickup_zip, null);
  assert.equal(readBrief(job({ results: { identification: { confidence: 40 } } }), BRIEF).brief.low_confidence, true);
});

test('whether a group covers the pickup area, with null when there is no telling', () => {
  const c = (region, area = 'Austin, TX', name = 'Trucks', said) => coversArea({ region, name }, area, said);
  for (const r of ['Austin, TX', 'Greater Austin', 'Houston and Austin', 'Central Texas', 'Texas', 'TX']) assert.equal(c(r), true, r);
  for (const r of ['Dallas, Texas', 'San Marcos, TX', 'Houston TX']) assert.equal(c(r), false, r);
  assert.equal(c('San Marcos, TX', 'San Antonio, TX'), false); assert.equal(c(undefined), null); assert.equal(c('', 'Austin, TX', 'Austin Trucks'), true);
  assert.equal(c('Round Rock, TX', 'Austin, TX', 'x', true), true, 'the bot saw that it does'); assert.equal(c('Austin, TX', null), null);
});

test('a group is left out, with the reason, unless its rules, activity and area all check out', () => {
  const f = (more) => mergeFacts(null, readReport(G('xx', 'X', 'd', more), AT).facts); const b = job().brief; const ok = { covers: true };
  assert.equal(leftOut(f(), b, ok, NOW), null);
  assert.match(leftOut(f({ rules: { for_sale_allowed: false, summary: 'No.' } }), b, ok, NOW), /do not allow/);
  assert.match(leftOut(f({ rules: undefined }), b, ok, NOW), /read its rules/);
  assert.match(leftOut(f(), b, ok, NOW + 31 * 86400000), /30 days/);
  assert.match(leftOut(f({ activity: undefined }), b, ok, NOW), /counted/); assert.match(leftOut(f({ activity: { posts_with_buyer_comments_14d: 2 } }), b, ok, NOW), /quiet/);
  assert.match(leftOut(f(), b, { covers: false }, NOW), /doesn't cover Austin/); assert.match(leftOut(f(), b, {}, NOW), /no telling/);
  assert.equal(leftOut(f({ scope: 'national' }), b, { covers: false }, NOW), null, 'a national group stays, lower down');
  const dealers = f({ rules: { for_sale_allowed: true, commercial_ok: false, summary: 'No dealers.' } });
  assert.equal(leftOut(dealers, b, ok, NOW), null); assert.match(leftOut(dealers, { ...b, dealer: true }, ok, NOW), /dealers/);
  const disputed = { ...f(), last_ban_at: AT };
  assert.ok(leftOut(disputed, b, ok, NOW)); assert.equal(leftOut(disputed, b, { ...ok, justRead: true }, NOW), null);
});

test('the score: buyers first, then activity, area, format and history. Size earns nothing', () => {
  const facts = mergeFacts(null, readReport(G('xx', 'X', '', { rules: { for_sale_allowed: true, summary: 's', required_format: 'Price and city first' } }), AT).facts); const b = job().brief;
  const s = (o) => scoreGroup(o.facts || facts, { brief: b, price: 28000, covers: true, ...o });
  assert.equal(s({ ring: 2, persona: b.buyer_personas[0] }), 40 + 20 + 15); assert.equal(s({ ring: 1 }), 25 + 20 + 15);
  assert.equal(s({ ring: 1, draft: '$28,000, Austin.' }), 70); assert.equal(s({ ring: 1, draft: '$28,000.' }), 60, 'the format asks for the city too');
  assert.equal(s({ ring: 1, yours: { sales: 1, offers: 2, dms: 9 } }), 70); assert.equal(s({ ring: 1, covers: false }), 45);
  assert.equal(s({ ring: 1, facts: { ...facts, member_count: 9e6 } }), 60);
});

test('the slate is ranked, national groups come last for a pickup item, and nothing on it is approved', () => {
  const raw = [G('usa', 'Box Truck Owners', 'For owners across the country: one 16 ft box truck, $28,000.', { persona: 'movers', scope: 'national', region: undefined, activity: { posts_with_buyer_comments_14d: 50 } }), G('buy', 'Austin Buy Sell', '', { ring: 1, rules: { for_sale_allowed: true, summary: 'Anything goes.' } }), ONE, G('dead', 'Austin Dead', 'x', { activity: { posts_with_buyer_comments_14d: 0 } })];
  const r = slate(job(), raw);
  assert.deepEqual(r.groups.map((g) => g.name), ['Austin Contractors', 'Austin Buy Sell', 'Box Truck Owners']); assert.deepEqual(r.left_out.map((g) => g.name), ['Austin Dead']);
  for (const g of r.groups) { assert.equal(g.state, 'proposed'); assert.equal(g.approved_at, undefined); }
  assert.equal(r.groups[0].for, 'Contractors'); assert.equal(r.groups[1].post_style, 'marketplace_crosspost'); assert.equal(r.groups[1].draft, '2018 Isuzu NPR box truck, $28,000, Austin, TX');
  assert.ok(!JSON.stringify(slate(job(), [ONE], { 'Austin Contractors': { join_status: 'joined', posts: 3, last_post_at: AT } }).groups).includes('last_post'), 'private history stays out of the item');
  assert.match(slate(job(), [{ ...ONE, persona: 'pilots' }]).error, /no buyer called pilots/);
});

test('a draft with a made-up price, claim or contact detail is refused', () => {
  const why = (draft, more) => slate(job(more), [{ ...ONE, draft }]).reason;
  assert.equal(why('Box truck, $26,000.'), 'wrong-price'); assert.equal(why('Box truck, $28,000, worth $35k.'), 'wrong-price'); assert.equal(why('Box truck, $28k.'), undefined);
  assert.equal(why('Box truck. Clean title.'), 'unbacked-claim'); assert.equal(why('Box truck. Runs well.'), undefined, 'the person said so');
  assert.equal(why('Clean title.', { notes: 'No clean title, it is salvage.' }), 'unbacked-claim'); assert.equal(why('Clean title.', { answers: [{ field: 'title', answer: 'Clean title in hand' }] }), undefined);
  assert.equal(why('Box truck. Call 512-555-0188.'), 'contact-details');
  assert.equal(slatePrice(job({ approved_price: 27000 })), 27000); assert.equal(slatePrice({ price_hint: 99 }), null, 'a price hint is never the price');
});

test('two drafts may not open the same way, even next to one already approved', () => {
  const twin = { ...TWO, draft: 'Crew truck for sale in Austin, $28,000! It has a lift gate.' };
  assert.equal(slate(job(), [ONE, twin]).reason, 'same-opening'); assert.equal(slate(job(), [ONE, TWO]).error, undefined);
  const j = job({ stage: 'approved', approved_at: AT }); j.groups = slate(j, [ONE]).groups; approveGroups(j, [{ id: 'group-one' }], {}, AT);
  assert.equal(slate(j, [twin]).reason, 'same-opening');
  const again = slate(j, [ONE, TWO]); assert.equal(again.groups.find((g) => g.id === 'group-one').approved_at, AT, 'a new proposal never changes an approval');
});

test('word checks on their own', () => {
  assert.deepEqual(strayPrices('$45, or $1,200.50 new', 45), [1200.5]); assert.deepEqual(strayPrices('no price', null), []);
  assert.equal(reprice('Now $28,000, was $30,000', 28000, 26500), 'Now $26,500, was $30,000');
  assert.equal(sameOpening('', ''), false); assert.equal(contactIn('OEM 1152100-14-J, 16 ft box'), null); assert.ok(contactIn('me@example.com')); assert.ok(contactIn('Pick up at 1204 Oak Street'));
  assert.deepEqual(unbackedClaims('The photo shows it like new.', ''), []); assert.deepEqual(unbackedClaims('Cold AC and one owner', ''), ['working AC', 'one owner']);
});

test('the ticked groups are approved together or not at all, and one goes out', () => {
  const j = job({ stage: 'approved', approved_at: AT }); j.groups = slate(j, [TWO, ONE, G('buy', 'Austin Buy Sell', '', { ring: 1, rules: { for_sale_allowed: true, summary: 'ok' } })]).groups;
  const shut = approveGroups(j, [{ id: 'group-one' }, { id: 'group-buy' }], {}, AT);
  assert.equal(shut.reason, 'listing-not-live'); assert.equal(shut.target, 'group-buy'); assert.ok(j.groups.every((g) => g.state === 'proposed'), 'nothing changed');
  assert.equal(approveGroups(j, [{ id: 'facebook_marketplace' }], {}, AT).reason, 'not-found');
  const r = approveGroups(j, [{ id: 'group-two', text: 'Mine' }, { id: 'group-one' }], {}, AT);
  assert.equal(r.work.length, 1); assert.deepEqual(j.groups.map((g) => g.state).sort(), ['approved', 'proposed', 'waiting']);
  j.stage = 'live'; j.listing_url = 'https://www.facebook.com/marketplace/item/123456';
  assert.equal(approveGroups(j, [{ id: 'group-buy' }], {}, min(1)).work.length, 0);
  assert.equal(releaseNext(j, {}, min(31)).payload.action, 'post');
  const share = releaseNext(j, {}, min(62)).payload; assert.equal(share.action, 'crosspost'); assert.equal(share.listing_url, j.listing_url);
});

test("another item's group post holds this one back, and a sold item is never posted", () => {
  const j = job({ stage: 'approved', approved_at: AT }); j.groups = slate(j, [ONE, TWO]).groups;
  assert.equal(approveGroups(j, [{ id: 'group-one' }], { after: min(20) }, AT).work.length, 0);
  assert.equal(releaseNext(j, {}, min(19)).next_at, min(20));
  j.sold = { at: AT, from: 'other' };
  assert.equal(releaseNext(j, {}, min(21)).reason, 'sold'); assert.equal(approveGroups(j, [{ id: 'group-two' }], {}, min(99)).reason, 'sold');
  delete j.sold; assert.ok(releaseNext(j, {}, min(21)).event); j.sold = { at: AT, from: 'other' };
  assert.equal(reportTarget(j, { target: 'group-one', state: 'working' }).reason, 'sold');
  assert.ok(reportTarget(j, { target: 'group-one', state: 'posted', post_url: `${url('one')}/posts/1234` }).target, 'one already up is still recorded');
});

test('a new price reaches the drafts not yet approved, and only those', () => {
  const j = job({ stage: 'approved', approved_at: AT }); j.groups = slate(j, [ONE, TWO]).groups; approveGroups(j, [{ id: 'group-one' }], {}, AT);
  j.approved_price = 26500; settlePrice(j, 28000);
  assert.match(j.groups.find((g) => g.id === 'group-two').draft, /\$26,500/); assert.match(j.groups.find((g) => g.id === 'group-one').approved_text, /\$28,000/);
});

test('a price without a dollar sign, and a phone number without dashes, are still caught', () => {
  assert.deepEqual(strayPrices('Asking 26,000.', 28000), [26000]); assert.deepEqual(strayPrices('26k firm', 28000), [26000]); assert.deepEqual(strayPrices('USD 26000 or best offer', 28000), [26000]);
  assert.deepEqual(strayPrices('Asking 28,000 OBO', 28000), []);
  assert.deepEqual(strayPrices('2018 NPR, 112k miles, 16 ft, 4k screen, 5 kW', 28000), []);
  assert.equal(reprice('Asking 28,000 firm. 112,000 miles.', 28000, 27000), 'Asking $27,000 firm. 112,000 miles.');
  for (const p of ['Text 5125551234', '(512)555-1234', '512-555-1234', '+1 512 555 1234', '15125551234']) assert.equal(contactIn(p), 'a phone number', p);
  for (const p of ['112000 miles, 2018 model', '28,000 and 112,000', 'OEM 1707000-11-J']) assert.equal(contactIn(p), null, p);
});

test('the same city name in another state is not the same place', () => {
  assert.equal(coversArea({ name: 'x', region: 'Portland, ME' }, 'Portland, OR'), false); assert.equal(coversArea({ name: 'x', region: 'Portland, Oregon' }, 'Portland, OR'), true);
  assert.equal(coversArea({ name: 'x', region: 'Albany, New York' }, 'Albany, NY 12207'), true);
});
