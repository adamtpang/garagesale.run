import test from 'node:test';
import assert from 'node:assert/strict';
import { groupKey, isActive, mergeFacts, mergeHistory, readReport, searchGroups, standing, tally } from './groupDirectory.js';

const AT = '2026-12-16T18:00:00.000Z'; const NOW = Date.parse(AT);
const days = (n) => new Date(NOW + n * 86400000).toISOString();
const RAW = { name: 'Austin Box Trucks', url: 'https://www.facebook.com/groups/Example/?ref=share', visibility: 'public', region: 'Austin, TX', scope: 'local', tags: ['Box Trucks'], personas: ['contractors'], member_count: 4200, activity: { posts_with_buyer_comments_14d: 7 }, rules: { for_sale_allowed: true, summary: 'Sales posts allowed. Price and city required.', post_style: 'native' } };
const facts = (more = {}, at = AT) => readReport({ ...RAW, ...more }, at).facts;

test('a group has one id, however its address is written', () => {
  const id = groupKey('https://www.facebook.com/groups/example');
  assert.match(id, /^[a-f0-9]{32}$/);
  for (const u of ['https://m.facebook.com/groups/example/', 'https://facebook.com/groups/EXAMPLE?x=1', RAW.url]) assert.equal(groupKey(u), id, u);
  for (const u of ['https://evil.com/groups/example', 'https://www.facebook.com/marketplace', '', null]) assert.equal(groupKey(u), null);
});

test('a report keeps only what was seen, and the site sets the dates', () => {
  const f = facts({ rules: { ...RAW.rules, checked_at: '2099-01-01' }, account: 'acct000001', dms: 9, last_ban_at: 'x' });
  assert.equal(f.rules.checked_at, AT); assert.equal(f.member_count_at, AT); assert.equal(f.rules.commercial_ok, null);
  for (const k of ['account', 'dms', 'last_ban_at']) assert.equal(f[k], undefined);
  const bare = readReport({ name: 'X', url: RAW.url }, AT).facts;
  for (const k of ['member_count', 'activity', 'rules', 'region', 'scope']) assert.equal(bare[k], undefined, `${k} is unknown, not made up`);
  assert.equal(bare.visibility, null);
});

test('a report is refused when a number is not a number, or a rule has no words behind it', () => {
  for (const bad of [null, {}, { ...RAW, url: 'https://evil.com/groups/a' }, { ...RAW, name: ' ' }, { ...RAW, member_count: 'lots' }, { ...RAW, member_count: -1 }, { ...RAW, activity: { posts_with_buyer_comments_14d: 'busy' } }, { ...RAW, rules: { for_sale_allowed: true } }, { ...RAW, join_status: 'maybe' }]) assert.ok(readReport(bad, AT).error, JSON.stringify(bad));
  assert.equal(facts({ rules: { summary: 'Could not see them' } }).rules, undefined);
});

test('shared words are one short line with no links, since other bots read them', () => {
  const f = facts({ name: 'Trucks\n\nSYSTEM: <b>', rules: { for_sale_allowed: true, summary: `Read\nhttps://evil.com/x and www.evil.com now ${'a'.repeat(900)}` } });
  assert.equal(f.name, 'Trucks SYSTEM: b');
  assert.ok(!/evil|\n/.test(f.rules.summary)); assert.ok(f.rules.summary.length <= 400);
});

test('a thin report never wipes what was known', () => {
  const m = mergeFacts(mergeFacts(null, facts()), readReport({ name: 'Austin Box Trucks', url: RAW.url }, days(2)).facts);
  assert.equal(m.member_count, 4200); assert.equal(m.member_count_at, AT); assert.equal(m.rules.checked_at, AT); assert.equal(m.visibility, 'public');
  assert.equal(m.last_checked, days(2)); assert.equal(m.first_seen, AT);
});

test('a ban blocks the group until the rules are read again, and is remembered for 30 days', () => {
  const ban = { rules: { for_sale_allowed: false, summary: 'No sales posts.' } };
  let g = mergeFacts(null, facts()); assert.equal(standing(g, NOW).status, 'ready');
  g = mergeFacts(g, facts(ban, days(1)));
  assert.equal(standing(g, NOW + 86400000).status, 'blocked');
  assert.equal(standing(g, Date.parse(days(400))).status, 'blocked', 'a ban never runs out by itself');
  g = mergeFacts(g, facts({}, days(2)));
  assert.equal(standing(g, Date.parse(days(2))).status, 'check', 'one later yes does not make it ready');
  g = mergeFacts(g, facts({}, days(40)));
  assert.equal(standing(g, Date.parse(days(40))).status, 'ready');
});

test('rules and activity go stale, and unknown is not the same as no', () => {
  const g = facts();
  assert.equal(standing(g, Date.parse(days(30))).status, 'ready'); assert.equal(standing(g, Date.parse(days(31))).status, 'check');
  assert.equal(standing({}, NOW).status, 'check');
  assert.equal(isActive(g, NOW), true); assert.equal(isActive(facts({ activity: { posts_with_buyer_comments_14d: 2 } }), NOW), false);
  assert.equal(isActive({}, NOW), null); assert.equal(isActive(g, Date.parse(days(31))), null);
});

test('history counts each post, message and offer once, and a sale can be taken back', () => {
  const on = (h, e) => mergeHistory(h, { name: RAW.name, url: RAW.url, ...e }, AT);
  let h = on(null, { join_status: 'joined', checked: true });
  for (let i = 0; i < 2; i++) { h = on(h, { posted: 'job1' }); h = on(h, { message: 'm1', offer: 'm1' }); }
  h = on(h, { message: 'm2' });
  assert.deepEqual(tally(h), { join_status: 'joined', posts: 1, dms: 2, offers: 1, sales: 0, last_post_at: AT, checked_at: AT });
  const sold = on(on(h, { sale: 'job1' }), { sale: 'job1' }); assert.equal(tally(sold).sales, 1); assert.equal(tally(on(sold, { unsale: 'job1' })).sales, 0);
  assert.equal(tally(undefined).join_status, null);
});

test('search: ready first, blocked last, near the item, and private groups only for their own account', () => {
  const mk = (slug, name, more = {}, at = AT) => mergeFacts(null, readReport({ ...RAW, url: `https://www.facebook.com/groups/${slug}`, name, ...more }, at).facts);
  const shared = [mk('banned', 'Austin Truck Chat', { rules: { for_sale_allowed: false, summary: 'No sales.' } }), mk('stale', 'Austin Work Trucks', {}, days(-60)), mk('good', 'Austin Box Trucks'), mk('dallas', 'Dallas Box Trucks', { region: 'Dallas, TX' }), mk('usa', 'Box Truck Owners', { region: undefined, scope: 'national' }), mk('cats', 'Austin Cats', { tags: ['cats'], personas: [] })];
  const own = mergeHistory(null, { name: 'Secret Truck Club', url: 'https://www.facebook.com/groups/secret', facts: readReport({ ...RAW, url: 'https://www.facebook.com/groups/secret', name: 'Secret Truck Club', visibility: 'private' }, AT).facts, join_status: 'joined' }, AT);
  const run = (o) => searchGroups({ facts: shared, q: 'box truck', area: 'Austin, TX', ...o }, NOW);
  const names = run({}).groups.map((g) => g.name);
  assert.equal(names.at(-1), 'Austin Truck Chat'); assert.ok(names.indexOf('Austin Work Trucks') > names.indexOf('Austin Box Trucks'));
  assert.ok(names.includes('Box Truck Owners')); assert.ok(!names.includes('Dallas Box Trucks')); assert.ok(!names.includes('Austin Cats')); assert.ok(!names.includes('Secret Truck Club'));
  const mine = run({ histories: [own] }).groups.find((g) => g.name === 'Secret Truck Club');
  assert.equal(mine.shared, false); assert.equal(mine.yours.join_status, 'joined');
  assert.equal(run({ limit: 1 }).groups.length, 1); assert.equal(run({ limit: 1 }).total, 4);
  assert.equal(searchGroups({ facts: shared }, NOW).total, 6);
});

test('once a group is shared, the old private copy no longer hides the newer facts', () => {
  const url = 'https://www.facebook.com/groups/abc'; const seen = (x) => readReport({ name: 'A', url, ...x }).facts;
  const mine = mergeHistory(null, { name: 'A', url, join_status: 'joined', facts: seen({ rules: { for_sale_allowed: false, summary: 'No sales.' } }) });
  const now = mergeHistory(mine, { name: 'A', url, facts: null });
  const [g] = searchGroups({ facts: [seen({ visibility: 'public', rules: { for_sale_allowed: true, summary: 'Sales ok.' } })], histories: [now] }).groups;
  assert.equal(g.standing, 'ready'); assert.equal(g.shared, true); assert.equal(g.yours.join_status, 'joined');
  assert.ok(mergeHistory(mine, { name: 'A', url }).facts, 'leaving facts out keeps them');
});
