import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

// No Blob token, so records land in web/.data/kv. The secret is made up for the test.
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.GS_SESSION_SECRET = 'test-session-secret-0123456789';
process.env.GS_BETA_SEATS = '100000';
const T = await import('./tokens.js');
const R = await import('./register.js');
const A = await import('./accounts.js');
const J = await import('./newJob.js');
const { describeError } = await import('./errors.js');
const { nextSteps } = await import('./nextSteps.js');
const { ENDPOINTS } = await import('./endpoints.js');
const { openapi } = await import('./openapi.js');
const { agentsMd, SHARED } = await import('./agentGuide.js');
const { fill } = await import('../scripts/sync-garry.mjs');
const { needsProxy } = await import('./imageHosts.js');
const MIN = 60000;
const tokenOf = (r) => r.approve_url.split('/').pop();
const bot = (key) => A.botPrincipal(new Request('http://x', { headers: { 'x-garry-key': key } }));

// ---- links ----
test('a link opens only for its own purpose, unchanged, and reports when it has expired', () => {
  const t = T.sealLink('garry', { n: 'Sam' }, 1000);
  assert.equal(T.openLink('garry', t, 999).expired, false);
  assert.equal(T.openLink('garry', t, 1000).expired, true);
  assert.equal(T.openLink('item', t, 1), null);
  const mid = Math.floor(t.length / 2);
  assert.equal(T.openLink('garry', t.slice(0, mid) + (t[mid] === 'A' ? 'B' : 'A') + t.slice(mid + 1), 1), null);
  for (const x of ['', null, undefined, 'abc', '../../etc', 'A'.repeat(5000)]) assert.equal(T.openLink('garry', x), null);
});

test('a request id is recognised without being stored, and a made-up one is not', () => {
  const t0 = Date.UTC(2026, 11, 16);
  const r = T.newRequestId(t0);
  assert.equal(T.readRequestId(r.id, t0 + 1).nonce, r.nonce);
  assert.equal(T.readRequestId(r.id, t0 + 30 * MIN - 1).expired, false);
  assert.equal(T.readRequestId(r.id, t0 + 30 * MIN).expired, true);
  const [, nonce, mac] = r.id.split('-');
  assert.equal(T.readRequestId(`${(10 ** 13).toString(36)}-${nonce}-${mac}`), null, 'a later expiry does not pass');
  assert.equal(T.readRequestId('nope'), null);
});

test('an approve link works for that item and account only', () => {
  const job = { id: 'job000001', owner: 'acct000001' };
  const { approve_url } = T.approveLink(job, 'https://x.test', 0);
  const t = approve_url.split('/').pop();
  assert.equal(T.linkApproves(job, t, 1), true);
  assert.equal(T.linkApproves({ ...job, id: 'job000002' }, t, 1), false);
  assert.equal(T.linkApproves({ ...job, owner: 'acct000002' }, t, 1), false);
  assert.equal(T.linkApproves(job, t, 8 * 86400000), false, 'expired');
  assert.equal(T.linkApproves(job, undefined), false);
  assert.equal(T.approveLink({ id: 'job000001' }, 'https://x.test').approve_url, 'https://x.test/job/job000001', "the site owner's items keep the owner key");
});

// ---- registering ----
test('ask, approve, collect once', async () => {
  const req = R.startRequest({ name: 'Sam', owner_email: 'sam@example.com' }, 'https://x.test');
  assert.ok(!req.approve_url.includes(req.request_id.split('-')[1]), 'the link does not show the request id');
  assert.equal((await R.collectRequest(req.request_id)).status, 'pending');
  const seen = await R.readApproval(tokenOf(req));
  assert.deepEqual(seen, { state: 'ready', name: 'Sam', email: 'sam@example.com' });
  assert.equal((await R.collectRequest(req.request_id)).status, 'pending', 'looking at the page approves nothing');
  const ok = await R.approveRequest(tokenOf(req));
  assert.equal(ok.account.name, 'Sam');
  assert.equal(JSON.stringify(ok.account).includes('sam@example.com'), false, 'the email is not stored');
  assert.equal((await R.approveRequest(tokenOf(req))).reason, 'already-approved');
  const got = await R.collectRequest(req.request_id);
  assert.equal(got.status, 'approved');
  assert.equal((await bot(got.key)).account, ok.account.id);
  const again = await R.collectRequest(req.request_id);
  assert.equal(again.status, 410); assert.equal(again.reason, 'already-collected'); assert.equal(again.key, undefined);
  assert.equal(await A.hasSignedIn(ok.account.id), true);
});

test('two presses or two collects at once still make one account and one key', async () => {
  const req = R.startRequest({ name: 'Pat' }, 'https://x.test');
  const [a, b] = await Promise.all([R.approveRequest(tokenOf(req)), R.approveRequest(tokenOf(req))]);
  const ids = [a, b].filter((x) => x.account).map((x) => x.account.id);
  assert.equal(new Set(ids).size, 1);
  const keys = (await Promise.all([R.collectRequest(req.request_id), R.collectRequest(req.request_id)])).map((x) => x.key).filter(Boolean);
  assert.equal(new Set(keys).size, 1);
});

test('a request needs a name, and a real email if one is given', () => {
  assert.equal(R.startRequest({}, 'https://x.test').status, 400);
  assert.equal(R.startRequest({ name: 'Sam', owner_email: '<script>' }, 'https://x.test').status, 400);
});

test('approving still respects the beta seats, and an invite code still works when they are full', async () => {
  const code = await A.createInvite('test');
  process.env.GS_BETA_SEATS = '0';
  const req = R.startRequest({ name: 'Sam' }, 'https://x.test');
  assert.equal((await R.approveRequest(tokenOf(req))).reason, 'beta-full');
  assert.match((await A.registerGarry({ invite: code, name: 'Sam' })).key, /^garry_[a-f0-9]{48}$/);
  assert.equal((await A.registerGarry({ invite: code, name: 'Sam' })).reason, 'bad-invite');
  process.env.GS_BETA_SEATS = '100000';
});

// ---- adding items ----
test('a sell item needs public https photos, and a buy needs a query', () => {
  const ok = J.readJob({ kind: 'sell', images: ['https://example.com/a.jpg', 'https://example.com/b.jpg'], notes: ' works ', price_hint: '25', location: 'Austin' }).job;
  assert.deepEqual(ok, { kind: 'sell', notes: 'works', location: 'Austin', image_url: 'https://example.com/a.jpg', images: ['https://example.com/a.jpg', 'https://example.com/b.jpg'], price_hint: 25 });
  for (const images of [undefined, [], 'https://example.com/a.jpg', ['http://example.com/a.jpg'], ['https://localhost/a.jpg'], ['https://10.0.0.1/a.jpg'], ['javascript:alert(1)'], [5], Array(11).fill('https://example.com/a.jpg')]) assert.ok(J.readJob({ kind: 'sell', images }).error, JSON.stringify(images));
  assert.ok(J.readJob({ kind: 'sell', images: ['https://example.com/a.jpg'], price_hint: 'cheap' }).error);
  assert.deepEqual(J.readJob({ kind: 'buy', query: 'bike', max_price: 100 }).job, { kind: 'buy', query: 'bike', max_price: 100 });
  for (const b of [null, [], {}, { kind: 'rent' }, { kind: 'buy' }, { kind: 'buy', query: 'x', max_price: -1 }]) assert.ok(J.readJob(b).error);
});

test('the same request has the same fingerprint in any order, and a different one does not', () => {
  assert.equal(J.fingerprint({ a: 1, b: 2 }), J.fingerprint({ b: 2, a: 1 }));
  assert.notEqual(J.fingerprint({ a: 1 }), J.fingerprint({ a: 2 }));
  assert.equal(J.readIdempotencyKey(null), undefined);
  assert.equal(J.readIdempotencyKey('abc-1'), 'abc-1');
  for (const k of ['', 'a b', 'x'.repeat(201)]) assert.equal(J.readIdempotencyKey(k), null);
});

test('a bot cannot move past approval, or undo one', () => {
  const j = (stage, more) => ({ kind: 'sell', owner: 'acct000001', stage, ...more });
  for (const to of ['approved', 'posting', 'live']) assert.equal(J.skipsApproval(j('awaiting_approval'), to), true, to);
  assert.equal(J.skipsApproval(j('approved'), 'posting'), false);
  assert.equal(J.skipsApproval(j('posting'), 'live'), false);
  assert.equal(J.skipsApproval(j('writing'), 'awaiting_approval'), false);
  assert.equal(J.skipsApproval(j('writing', { owner: null }), 'live'), false, "the site owner's own bot is unchanged");
  assert.equal(J.undoesApproval(j('approved'), 'awaiting_approval'), true);
  // Going through a stage in between changes nothing: what counts is whether the person approved.
  for (const mid of ['done', 'anything', 'writing', undefined]) assert.equal(J.skipsApproval(j(mid), 'live'), true, String(mid));
  const was = { approved_at: '2026-12-16T18:00:00.000Z' };
  for (const mid of ['writing', 'anything']) { assert.equal(J.undoesApproval(j(mid, was), 'awaiting_approval'), true, mid); assert.equal(J.skipsApproval(j(mid, was), 'posting'), false, mid); }
  assert.equal(J.undoesApproval(j('awaiting_approval'), 'awaiting_approval'), false, 'asking again for a fresh link is fine');
});

test('only the listing words a person may edit are taken', () => {
  assert.deepEqual(J.readEdits({ title: ' New ', description: '', price: 1, evil: 'x', condition: 'Used' }), { title: 'New', condition: 'Used' });
  assert.deepEqual(J.readEdits(null), {});
});

// ---- errors and next steps ----
test('every error has error, code, hint and docs_url, and keeps its older fields', () => {
  const e = describeError({ error: 'unauthorized' }, 401);
  assert.equal(e.code, 'unauthorized'); assert.match(e.hint, /x-garry-key/); assert.match(e.docs_url, /^https:/);
  const full = describeError({ error: 'Full.', reason: 'beta-full' }, 403);
  assert.equal(full.code, 'beta-full'); assert.equal(full.reason, 'beta-full'); assert.match(full.hint, /invite/);
  assert.match(describeError({ error: 'x', reason: 'bad-invite' }, 403).hint, /register-request/);
  assert.equal(describeError({ error: 'x' }, 418).code, 'bad-request');
  assert.deepEqual(describeError({ ok: true }, 200), { ok: true });
});

test('next steps list only what is missing', () => {
  const names = (o) => nextSteps(o).map((s) => s.step);
  assert.deepEqual(names({}), ['owner_sign_in', 'webhook', 'first_job']);
  assert.deepEqual(names({ signedIn: true }), ['webhook', 'first_job']);
  assert.deepEqual(names({ hasJob: true, webhook: true }), []);
});

test('photos are loaded through the site only for hosts that need it', () => {
  assert.equal(needsProxy('https://scontent.xx.fbcdn.net/a.jpg'), true);
  assert.equal(needsProxy('https://example.com/a.jpg'), false);
  assert.equal(needsProxy('nope'), false);
});

// ---- documents ----
const api = path.join(process.cwd(), 'app', 'api');
const routes = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? routes(path.join(dir, d.name)) : d.name === 'route.js' ? [path.join(dir, d.name)] : []));
test('the endpoint list matches the real routes exactly', () => {
  const real = routes(api).filter((f) => !f.includes('[...path]')).flatMap((f) => {
    const p = `/api/${path.relative(api, path.dirname(f)).split(path.sep).join('/')}`.replace(/\[(\w+)\]/g, '{$1}');
    return [...fs.readFileSync(f, 'utf8').matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => `${m[1]} ${p}`);
  }).sort();
  assert.deepEqual(ENDPOINTS.map((e) => `${e.m} ${e.p}`).sort(), real);
});

test('every route that changes an item can do it again when another save got in first', () => {
  for (const f of routes(path.join(api, 'jobs', '[id]'))) { const s = fs.readFileSync(f, 'utf8'); if (/\b(?:saveJob|queue|queueAll)\(/.test(s)) assert.match(s, /\bredo(?:ing)?\(/, f); }
});

test('the spec is whole: unique ids, every endpoint, errors share one shape', () => {
  const d = openapi('https://garagesale.run');
  assert.equal(d.openapi, '3.1.0');
  const ops = Object.values(d.paths).flatMap((p) => Object.values(p));
  assert.equal(ops.length, ENDPOINTS.length);
  assert.equal(new Set(ops.map((o) => o.operationId)).size, ops.length);
  for (const o of ops) for (const [s, r] of Object.entries(o.responses)) if (Number(s) >= 400) assert.equal(r.content['application/json'].schema.$ref, '#/components/schemas/Error');
  for (const [p, item] of Object.entries(d.paths)) for (const o of Object.values(item)) for (const m of p.matchAll(/\{(\w+)\}/g)) assert.ok(o.parameters.some((x) => x.in === 'path' && x.name === m[1]), p);
});

test('AGENTS.md shows every endpoint, and no ready-made call for what only the person may do', () => {
  const t = agentsMd();
  for (const e of ENDPOINTS) assert.ok(t.includes(`#### \`${e.m} ${e.p}\``), e.p);
  assert.equal(/curl[^\n]*\/approve"/.test(t), false);
  assert.equal(/curl[^\n]*\/api\/(enter|approvals)/.test(t), false);
});

test('docs/GARRY.md carries the same shared parts as AGENTS.md', () => {
  const md = fs.readFileSync(path.join(process.cwd(), '..', 'docs', 'GARRY.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(fill(md), md, 'run: node web/scripts/sync-garry.mjs');
  for (const part of Object.values(SHARED)) assert.ok(agentsMd().includes(part));
});
