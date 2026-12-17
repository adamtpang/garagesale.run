// One inbox for every place: threads are never doubled, and nothing approved or sent is undone by a later check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { listingId } from './channelListings.js';
import { replySent, takeInquiry } from './inbox.js';

const AT = '2026-12-17T10:00:00.000Z';
const row = (platform, target = null, t = platform) => ({ id: listingId('j1', platform, target), platform, target_id: target, target: t, name: platform, status: 'live', listing_url: 'https://x' });
const one = () => ({ id: 'j1', kind: 'sell', channel_listings: [row('facebook_marketplace')] });
const two = () => ({ id: 'j1', kind: 'sell', channel_listings: [row('facebook_marketplace'), row('offerup')] });

test('a message is tagged with the listing it came from', () => {
  const j = one(); const { inquiry: q, news } = takeInquiry(j, { buyer_name: 'Sam', message: 'Still there?', draft_reply: 'Yes.' }, AT);
  assert.ok(news); assert.deepEqual([q.platform, q.channel_listing_id, q.status], ['facebook_marketplace', j.channel_listings[0].id, 'drafted']); assert.match(q.id, /^[0-9a-f]{32}$/);
  const k = two(); const r = takeInquiry(k, { buyer_name: 'Sam', message: 'Hi' });
  assert.equal(r.reason, 'which-listing'); assert.equal(k.inquiries.length, 0, 'it is never guessed');
  assert.equal(takeInquiry(k, { platform: 'offerup', buyer_name: 'Sam', message: 'Hi' }).inquiry.channel_listing_id, k.channel_listings[1].id);
  assert.equal(takeInquiry(k, { platform: 'unknown', buyer_name: 'Al', message: 'Hi' }).inquiry.platform, null);
  assert.equal(takeInquiry(k, { channel_listing_id: 'nope', message: 'Hi' }).reason, 'bad-request'); assert.equal(takeInquiry(k, { platform: 'myspace', message: 'Hi' }).reason, 'bad-request');
  assert.equal(takeInquiry(k, {}).reason, 'bad-request');
});

test('seeing the same thread again updates it, and leaves an approved or sent reply alone', () => {
  const j = two(); const say = { platform: 'offerup', external_thread_id: 't1', buyer_name: 'Sam', message: 'Would you take 80?', draft_reply: 'It is 90.' };
  const q = takeInquiry(j, say, AT).inquiry; assert.equal(takeInquiry(j, say).news, false); assert.equal(j.inquiries.length, 1);
  assert.equal(takeInquiry(j, { ...say, draft_reply: 'Sorry, 90.' }).news, true); assert.equal(q.draft_reply, 'Sorry, 90.');
  Object.assign(q, { status: 'sending', approved_text: 'Sorry, 90.', approved_at: AT });
  takeInquiry(j, { ...say, draft_reply: 'Something else' }); assert.deepEqual([q.status, q.approved_text, q.draft_reply], ['sending', 'Sorry, 90.', 'Sorry, 90.']);
  replySent(j, q.id, AT); takeInquiry(j, say); assert.equal(q.status, 'sent');
  assert.notEqual(takeInquiry(j, { ...say, platform: 'facebook_marketplace' }).inquiry.id, q.id, 'the same thread number on another site is another thread');
});

test('a new message in the thread needs its own approval, even while the last reply is going out', () => {
  const j = one(); const q = takeInquiry(j, { external_thread_id: 't1', buyer_name: 'Sam', message: 'One' }, AT).inquiry;
  Object.assign(q, { status: 'sending', approved_text: 'Reply one', approved_at: AT });
  takeInquiry(j, { external_thread_id: 't1', message: 'Two', draft_reply: 'Reply two' });
  assert.deepEqual([q.status, q.message, q.approved_text, q.approved_at, q.buyer_name], ['drafted', 'Two', undefined, undefined, 'Sam']);
  replySent(j, q.id, AT); assert.equal(q.status, 'drafted', 'the new draft was not sent'); assert.deepEqual([q.earlier[0].reply, q.earlier[0].sent_at], ['Reply one', AT]);
  assert.equal(replySent(j, 'nope'), null);
});

test('older reports with their own id still work', () => {
  const j = one(); takeInquiry(j, { id: 'a1', buyer_name: 'Sam', message: 'Hi', draft_reply: 'Hello' }); takeInquiry(j, { id: 'a1', buyer_name: 'Sam', message: 'Hi', draft_reply: 'Hello' });
  assert.deepEqual(j.inquiries.map((q) => q.id), ['a1']);
});

test('an offer is only an offer, and contact details are hidden', () => {
  const j = one(); const q = takeInquiry(j, { buyer_name: 'Sam', message: 'I will pay 80. Call 512-555-0134 or sam@example.com', offer_price: 80 }).inquiry;
  assert.equal(q.offer_price, 80); assert.equal(j.sold, undefined); assert.equal(j.channel_listings[0].status, 'live');
  assert.equal(q.message, 'I will pay 80. Call [phone number hidden] or [email hidden]');
});

test('a group is never credited with a buyer nobody placed', () => {
  const j = { id: 'j1', kind: 'sell', channel_listings: [row('facebook_group', 'k1', 'group-a')] };
  const q = takeInquiry(j, { buyer_name: 'Sam', message: 'Hi' }).inquiry; assert.deepEqual([q.platform, q.group], [null, undefined]);
  assert.equal(takeInquiry(j, { platform: 'facebook_group', buyer_name: 'Al', message: 'Hi' }).inquiry.group, 'group-a');
});

test('a group buyer points at that group', () => {
  const j = { id: 'j1', kind: 'sell', channel_listings: [row('facebook_marketplace'), row('facebook_group', 'k1', 'group-a')] };
  assert.equal(takeInquiry(j, { group: 'group-a', message: 'Hi' }).inquiry.platform, 'facebook_group');
  const q = takeInquiry(j, { channel_listing_id: j.channel_listings[1].id, message: 'Nice', kind: 'comment' }).inquiry; assert.deepEqual([q.group, q.kind], ['group-a', 'comment']);
});
