import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
const { EXAMPLES, getExample } = await import('./examples.js');

test('the four landing page samples each open a finished example', () => {
  assert.deepEqual(EXAMPLES.map((e) => e.chip), ['Headphones', 'Game console', 'Office chair', 'Old iPhone']);
  for (const e of EXAMPLES) {
    assert.match(e.slug, /^[a-z-]+$/);
    assert.ok(e.title && e.price > 0 && e.description.length > 0, e.slug);
    if (e.photo) { assert.ok(fs.existsSync(path.join(process.cwd(), 'public', e.photo)), `${e.photo} is in the repo`); assert.ok(e.alt); } else assert.ok(e.icon);
  }
  assert.equal(getExample('nope'), null);
});
