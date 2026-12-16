import test from 'node:test';
import assert from 'node:assert/strict';
const { planArchive } = await import('./archive.js');
const { indexPath, summarize } = await import('./store.js');
const items = [
  { id: 'aaa111', kind: 'sell', title: '2014 Ford E-350 Box Truck' },
  { id: 'bbb222', kind: 'sell', title: 'Cardboard box of cables' },
  { id: 'ccc333', kind: 'sell', title: '' },
  { id: 'ddd444', kind: 'buy', title: 'box truck' },
];
const ids = (a) => a.map((x) => x.id);

test('everything of the kind is archived except what is named', () => {
  const p = planArchive(items, { keep: ['Box Truck'] });
  assert.deepEqual(ids(p.kept), ['aaa111']);
  assert.deepEqual(ids(p.archive), ['bbb222', 'ccc333']);
  assert.deepEqual(p.unmatched, []);
});

test('a name that matches nothing is reported, so the caller can refuse', () => {
  assert.deepEqual(planArchive(items, { keep: ['boat'] }).unmatched, ['boat']);
  assert.deepEqual(planArchive(items, { keep: ['  '] }).unmatched, ['  ']);
  assert.deepEqual(planArchive(items, { keepIds: ['ddd444'] }).unmatched, ['ddd444'], 'an item of the other kind is not kept by id');
});

test('an item can be kept by id', () => {
  assert.deepEqual(ids(planArchive(items, { keepIds: ['bbb222'] }).archive), ['aaa111', 'ccc333']);
});

test("an archived item's summary leaves the live index", () => {
  assert.equal(indexPath({ id: 'aaa111' }), 'jobs-index/aaa111.json');
  assert.equal(indexPath({ id: 'aaa111', archived_at: 'x' }), 'archive-index/aaa111.json');
  assert.equal(summarize({ id: 'aaa111', kind: 'sell', archived_at: 'x' }).archived_at, 'x');
});
