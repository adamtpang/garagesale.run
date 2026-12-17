import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// A small stand-in for the storage API. Like the real one, it refuses a taken name unless overwriting is allowed.
const files = new Map(); let refused = 0; let loseNextAnswer = false;
const server = http.createServer((q, r) => {
  const parts = []; q.on('data', (c) => parts.push(c)); q.on('end', () => {
    const u = new URL(q.url, 'http://x'); const send = (o, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    const rec = (p) => ({ url: `${base}/f/${p}`, downloadUrl: `${base}/f/${p}`, pathname: p, size: 1, uploadedAt: files.get(p).at });
    const body = Buffer.concat(parts).toString();
    if (u.pathname.startsWith('/f/')) { const f = files.get(u.pathname.slice(3)); r.writeHead(f ? 200 : 404); return r.end(f && f.body); }
    if (q.method === 'POST') { for (const x of JSON.parse(body).urls) files.delete(x.slice(base.length + 3)); return send({}); }
    if (q.method === 'GET') { const pre = u.searchParams.get('prefix') || ''; return send({ blobs: [...files.keys()].filter((k) => k.startsWith(pre)).sort().map(rec), hasMore: false }); }
    const p = u.searchParams.get('pathname') || decodeURIComponent(u.pathname.slice(1));
    if (files.has(p) && q.headers['x-allow-overwrite'] !== '1') { refused++; return send({ error: { code: 'bad_request', message: 'This blob already exists' } }, 400); }
    files.set(p, { body, at: new Date().toISOString() });
    if (loseNextAnswer) { loseNextAnswer = false; return send({ error: { code: 'bad_request', message: 'lost' } }, 400); }
    return send(rec(p));
  });
});
await new Promise((done) => server.listen(0, done)); const base = `http://localhost:${server.address().port}`;
process.env.VERCEL_BLOB_API_URL = base; process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_secret';
const { SaveConflict, changeNewest, getJob, queue, readNewest, redo, redoing, saveJob, saveNewest } = await import('./store.js');
after(() => server.close());
const versions = (pre) => [...files.keys()].filter((k) => k.startsWith(pre)).sort();

test('a save based on an old copy is refused, and the newer one stays', async () => {
  await saveJob({ id: 'aaaaaa', n: 1 });
  const a = await getJob('aaaaaa'); const b = await getJob('aaaaaa');
  a.approved = true; await saveJob(a); b.n = 2;
  await assert.rejects(saveJob(b), SaveConflict);
  const now = await getJob('aaaaaa'); assert.equal(now.approved, true); assert.equal(now.n, 1); assert.equal('save_id' in now, false);
  a.n = 3; await saveJob(a); assert.equal((await getJob('aaaaaa')).n, 3, 'saving the same job twice in a row is fine');
});

test('many changes at the same moment all survive', async () => {
  await saveJob({ id: 'bbbbbb', seen: [] }); const before = refused;
  await Promise.all([1, 2, 3, 4, 5].map((n) => redo(async () => { const j = await getJob('bbbbbb'); j.seen.push(n); await saveJob(j); }, 50)));
  assert.deepEqual((await getJob('bbbbbb')).seen.sort(), [1, 2, 3, 4, 5]); assert.ok(refused > before, 'they really did collide');
});

test('a save whose answer got lost still counts as saved', async () => {
  await saveJob({ id: 'cccccc' }); const j = await getJob('cccccc'); j.ok = true; loseNextAnswer = true; await saveJob(j);
  assert.equal((await getJob('cccccc')).ok, true);
});

test('items saved before versions were numbered carry on', async () => {
  files.set('jobs/dddddd/v-001797474501000-abcdef.json', { body: JSON.stringify({ id: 'dddddd', old: true }), at: new Date().toISOString() });
  const j = await getJob('dddddd'); j.more = 1; await saveJob(j);
  assert.equal(versions('jobs/dddddd/').pop(), 'jobs/dddddd/v-001797474501001.json'); assert.deepEqual([j.old, (await getJob('dddddd')).more], [true, 1]);
});

test('work is queued once, only by the save that got in', async () => {
  await saveJob({ id: 'eeeeee', kind: 'sell', stage: 'awaiting_approval' });
  const press = redoing(async (req) => {
    const job = await getJob('eeeeee'); const { price } = await req.json();
    if (job.stage !== 'awaiting_approval') return new Response('', { status: 409 });
    job.stage = 'approved'; job.price = price; await queue(job, 'approved', {}); return new Response('');
  });
  const ask = () => press(new Request('http://x/', { method: 'POST', body: '{"price": 5}' }));
  assert.deepEqual((await Promise.all([ask(), ask(), ask()])).map((r) => r.status).sort(), [200, 409, 409]);
  assert.equal(versions('pending/eeeeee__').length, 1); assert.equal((await getJob('eeeeee')).price, 5);
});

test('a route that never gets in says so, and other faults are not hidden', async () => {
  let runs = 0; const r = await redoing(async () => { runs++; throw new SaveConflict(); })(new Request('http://x/'));
  assert.deepEqual([r.status, (await r.json()).reason, runs], [503, 'busy', 8]);
  await assert.rejects(redoing(async () => { throw new Error('storage is down'); })(new Request('http://x/')), /storage is down/);
});

test('small records: one of two saves from the same copy gets in, and changes add up', async () => {
  const { number } = await readNewest('pace/last/');
  const two = await Promise.allSettled([saveNewest('pace/', 'last/', { job: 'a' }, number), saveNewest('pace/', 'last/', { job: 'b' }, number)]);
  assert.deepEqual(two.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  await Promise.all([1, 2, 3].map((n) => changeNewest('facts/', 'g/', (old) => ({ seen: [...((old && old.seen) || []), n] }))));
  assert.deepEqual((await readNewest('facts/g/')).value.seen.sort(), [1, 2, 3]);
  assert.equal(await changeNewest('facts/', 'none/', () => null), null); assert.equal((await readNewest('facts/none/')).value, null);
});
