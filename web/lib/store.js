import { put, list, del } from '@vercel/blob';
import crypto from 'crypto';
import { wakeGarry } from './wake.js';
import { describeError } from './errors.js';
import { listingSummary, syncListings } from './channelListings.js';

// Each write is a new immutable version: jobs/<id>/v-<number>.json, one higher than the version it was based on.
// Reads list the prefix and fetch the newest version, which avoids stale CDN caches on overwritten blobs.
// Storage refuses a number that is already taken, so of two saves based on the same version only one gets in. The
// other throws SaveConflict, and the whole change is made again on the newer version. Versions from before this
// were named v-<time>-<rand>.json. The time counts as their number, so they carry on as normal.
const prefix = (id) => `jobs/${id}/`;
export const validId = (id) => typeof id === 'string' && /^[a-z0-9]{6,40}$/i.test(id);
export const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

const numberOf = (pathname) => Number((/\/v-(\d+)[^/]*$/.exec(pathname) || [])[1]) || 0;
export class SaveConflict extends Error { constructor() { super('Something else was saved at the same moment.'); this.name = 'SaveConflict'; } }
// save_id tells our own save from someone else's when storage says the number is taken. It is never handed out.
const unwrap = ({ save_id, ...obj }) => obj;
async function saveNext(prefixKey, number, obj) {
  const key = `${prefixKey}v-${String(number + 1).padStart(15, '0')}.json`; const save_id = crypto.randomUUID();
  try {
    await put(key, JSON.stringify({ ...obj, save_id }), { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: false, cacheControlMaxAge: 60 });
  } catch (e) {
    // Refused, or an answer that got lost on the way. Look at what is there rather than trust the wording of an error.
    const b = (await list({ prefix: key, limit: 5 })).blobs.find((x) => x.pathname === key);
    const r = b && await fetch(b.url, { cache: 'no-store' });
    if (!r || !r.ok) throw e;
    if ((await r.json()).save_id !== save_id) throw new SaveConflict();
  }
  return number + 1;
}
// Runs a change again, from reading to saving, when another save got in first. Nothing may be queued or sent before
// the save inside it.
export async function redo(run, tries = 8) {
  for (let i = 1; ; i++) {
    try { return await run(); } catch (e) {
      if (!(e instanceof SaveConflict) || i >= tries) throw e;
      await new Promise((r) => setTimeout(r, Math.random() * 60 * i));
    }
  }
}
// The same for a whole route. Each try gets its own copy of the request, since a body can be read only once.
export const redoing = (handler) => async (req, ctx) => {
  try { return await redo(() => handler(req.clone(), ctx)); } catch (e) {
    if (!(e instanceof SaveConflict)) throw e;
    return json({ error: 'This changed several times just now. Nothing was saved. Try again.', reason: 'busy' }, 503);
  }
};
// The version each job in hand was read from.
const readFrom = new WeakMap();

// Where a job's dashboard summary lives. The site owner's jobs keep the old index. Each account has its own,
// so one account's activity never pushes another's jobs out of its feed.
const ACCT = /^[a-z0-9]{6,40}$/i;
export const indexPrefix = (owner) => (owner && ACCT.test(owner) ? `account-index/${owner}/` : 'jobs-index/');
// An archived job's summary is kept apart from the live ones, so archived items never fill up a feed.
export const ARCHIVE_INDEX = 'archive-index/';
export const indexPath = (job) => `${job.archived_at ? ARCHIVE_INDEX : indexPrefix(job.owner)}${job.id}.json`;
export function summarize(j) {
  const R = j.results || {};
  const L = R.listing || {}; const P = R.price || {}; const I = R.identification || {};
  const inq = Array.isArray(j.inquiries) ? j.inquiries : [];
  return {
    id: j.id, owner: j.owner || null, kind: j.kind, stage: j.stage, test: !!j.test, created_at: j.created_at, updated_at: j.updated_at,
    title: j.kind === 'buy' ? j.query : (L.title || I.name || ''), image_url: j.image_url || null,
    price: L.price ?? P.recommended ?? null, low: P.low ?? null, high: P.high ?? null, median: P.median ?? null,
    listing_url: j.listing_url || null, marketplace_held: j.marketplace_held || undefined, question: j.question ? j.question.message : null,
    inquiries: inq.length, inquiries_drafted: inq.filter((q) => q.status === 'drafted').length,
    max_price: j.max_price ?? null, archived_at: j.archived_at || undefined, ...(j.kind === 'sell' ? listingSummary(j) : {}), deals: j.kind === 'buy' && Array.isArray(R.deals) ? R.deals.slice(0, 20) : undefined,
  };
}

// list() is a paid Blob "advanced operation", and pages poll job state every few seconds. Read-only views share
// one listing per prefix through Next's Data Cache. Every write in this file clears the cache for its prefix, so a
// poll sees a new version on its next read. The time limit is only a backstop. Code that reads a job in order to
// change it uses the uncached getJob, so a write is never based on a cached listing.
// next/cache is loaded lazily so plain Node (the lib tests) can still import this file.
const tagOf = (pre) => `blob-list:${pre}`;
const nextCache = () => import('next/cache').catch(() => null);
async function forget(...prefixes) {
  const nc = await nextCache();
  for (const pre of prefixes) { try { nc.revalidateTag(tagOf(pre)); } catch (e) {} }
}
async function sharedList(pre, seconds, pages = 1) {
  const run = async () => {
    const all = []; let cursor;
    for (let i = 0; i < pages; i++) {
      const page = await list({ prefix: pre, limit: 1000, cursor });
      all.push(...page.blobs.map((b) => ({ url: b.url, pathname: b.pathname, uploadedAt: b.uploadedAt })));
      if (!page.hasMore) break;
      cursor = page.cursor;
    }
    return all;
  };
  const nc = await nextCache();
  return nc ? nc.unstable_cache(run, ['blob-list', pre], { revalidate: seconds, tags: [tagOf(pre)] })() : run();
}

// Records kept at one address, replaced as they change.
const FIXED = { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 };
// Throws SaveConflict when the job has changed since it was read. Call it inside redo or redoing.
export async function saveJob(job) {
  job.updated_at = now();
  syncListings(job);
  readFrom.set(job, await saveNext(prefix(job.id), readFrom.get(job) || 0, job));
  // Lightweight index for the dashboard; never let it break a job write. Only a save that got in may change it.
  await put(indexPath(job), JSON.stringify(summarize(job)), FIXED).catch(() => null);
  await forget(prefix(job.id), indexPrefix(job.owner));
  return job;
}

const HIDE = new Set(['3244216e263a']);
function isStale(j) {
  if (HIDE.has(j.id)) return true;
  if (j.stage !== 'received') return false;
  const age = Date.now() - new Date(j.created_at || 0).getTime();
  if (!(age > 15 * 60 * 1000)) return false;
  return !(Array.isArray(j.logs) && j.logs.some((l) => l && l.source === 'worker'));
}
// Cheap feed: one list() of the lightweight index, then fetch only the newest summaries.
// No per-job version listing (that was the main source of Blob list calls).
// owner: an account id, or null for the site owner's own jobs (everything from before accounts).
export async function recentJobs(limit = 15, owner = null) {
  limit = Math.min(limit, 15);
  let blobs = [];
  const pre = indexPrefix(owner);
  try { blobs = await sharedList(pre, 30); } catch (e) { return []; }
  const top = blobs
    .filter((b) => b.pathname.startsWith(pre) && /^[a-z0-9]+\.json$/i.test(b.pathname.slice(pre.length)) && !HIDE.has(b.pathname.slice(pre.length, -5)))
    .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))
    .slice(0, limit + 10);
  const sums = (await Promise.all(top.map(async (b) => {
    try { const r = await fetch(b.url, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  }))).filter(Boolean);
  return sums.filter((j) => !j.archived_at && (j.owner || null) === (owner || null)).filter((j) => !j.test && !isStale(j)).filter((s) => !/^test\b/i.test(String(s.title || ''))).sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at))).slice(0, limit);
}

// Every summary of an account's items, up to 300, whatever their stage. For the few places that need more than a feed.
export async function accountSummaries(owner) {
  const pre = indexPrefix(owner); const top = (await sharedList(pre, 30, 2)).slice().sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)).slice(0, 300);
  return (await readEach(top)).filter((j) => !j.archived_at && (j.owner || null) === (owner || null));
}

// An archived job reads as missing everywhere. Only the archive tool asks for it with { archived: true }.
export async function getJob(id, { archived = false } = {}) {
  if (!validId(id)) return null;
  const { blobs } = await list({ prefix: prefix(id), limit: 1000 });
  if (!blobs.length) return null;
  blobs.sort((a, b) => (a.pathname < b.pathname ? -1 : 1));
  const latest = blobs[blobs.length - 1];
  const r = await fetch(latest.url, { cache: 'no-store' });
  if (!r.ok) return null;
  const job = unwrap(await r.json());
  readFrom.set(job, numberOf(latest.pathname));
  if (blobs.length > 40) {
    try { await del(blobs.slice(0, -5).map((b) => b.url)); } catch (e) {}
    await forget(prefix(id));
  }
  return job.archived_at && !archived ? null : job;
}

// The same newest version, for pages that only show a job. Versions are immutable, so a cached listing can only
// be behind by versions written since, and saveJob clears it on every write.
export async function getJobCached(id) {
  if (!validId(id)) return null;
  const blobs = (await sharedList(prefix(id), 30)).slice();
  if (!blobs.length) return null;
  blobs.sort((a, b) => (a.pathname < b.pathname ? -1 : 1));
  const r = await fetch(blobs[blobs.length - 1].url, { cache: 'no-store' });
  const job = r.ok ? unwrap(await r.json()) : null;
  return job && job.archived_at ? null : job;
}

// Whether an account has any item yet.
export async function hasJobs(owner) {
  const { blobs } = await list({ prefix: indexPrefix(owner), limit: 1 });
  return blobs.length > 0;
}

// ---- archive: the site owner's own items only ----

// Every summary in the owner's live feed (or in the archive), however many there are.
export async function ownerSummaries({ archived = false } = {}) {
  const pre = archived ? ARCHIVE_INDEX : indexPrefix(null);
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: pre, limit: 1000, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const read = async (b) => {
    const r = await fetch(`${b.url}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`could not read ${b.pathname}`);
    return { ...(await r.json()), index_url: b.url };
  };
  const out = [];
  for (let i = 0; i < blobs.length; i += 20) out.push(...await Promise.all(blobs.slice(i, i + 20).map(read)));
  return out.filter((j) => !j.owner);
}
// Archives one item, or brings it back. The job and its photos stay: only its old summary is taken away.
export const setArchived = (summary, on) => redo(() => setArchivedOnce(summary, on));
async function setArchivedOnce(summary, on) {
  const job = await getJob(summary.id, { archived: true });
  if (!job || job.owner) return false;
  if (on) job.archived_at = now(); else delete job.archived_at;
  addLog(job, on ? 'Archived by the site owner' : 'Restored by the site owner');
  // The new summary must be written before the old one goes, or the item would be lost from both lists.
  await put(indexPath(job), JSON.stringify(summarize(job)), FIXED);
  await saveJob(job);
  await del(summary.index_url);
  await forget(indexPrefix(null));
  return true;
}
// Takes every archived item out of the bot's queue, so no one works on them. It looks at the whole archive, not
// just the latest batch, so a run that stopped halfway is put right by the next one.
export async function dropArchivedPending() {
  const { blobs } = await list({ prefix: 'pending/', limit: 1000 });
  if (!blobs.length) return 0;
  const gone = new Set();
  let cursor;
  do {
    const page = await list({ prefix: ARCHIVE_INDEX, limit: 1000, cursor });
    page.blobs.forEach((b) => gone.add(b.pathname.slice(ARCHIVE_INDEX.length, -5)));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const urls = blobs.filter((b) => { const m = PENDING_NAME.exec(b.pathname); return m && gone.has(m[2]); }).map((b) => b.url);
  if (urls.length) await del(urls);
  return urls.length;
}

export async function uploadImage(id, file) {
  const ext = ((file.type || '').split('/')[1] || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'jpg';
  const b = await put(`images/${id}.${ext}`, file, {
    access: 'public', contentType: file.type || 'image/jpeg', addRandomSuffix: true,
  });
  return b.url;
}

export function addLog(job, message, stage, source = 'app') {
  job.logs = job.logs || [];
  job.logs.push({ ts: now(), stage: stage || job.stage, message: String(message), source });
}

function validUrl(u) { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:'; } catch (e) { return false; } }

// Optional direct webhook. Skips silently when GST_WEBHOOK_URL is missing or invalid.
export async function fireWebhook(job, event, extra = {}) {
  const url = process.env.GST_WEBHOOK_URL;
  if (!url || !validUrl(url)) return { skipped: true };
  const header = process.env.GST_WEBHOOK_HEADER || 'Authorization';
  const pfx = process.env.GST_WEBHOOK_PREFIX ?? 'Bearer ';
  const headers = { 'content-type': 'application/json' };
  if (process.env.GST_WEBHOOK_KEY) headers[header] = pfx + process.env.GST_WEBHOOK_KEY;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 3000);
  try {
    const r = await fetch(url, { method: 'POST', headers, signal: ac.signal, body: JSON.stringify({ job_id: job.id, kind: job.kind, event, ...extra }) });
    return { ok: r.ok, status: r.status };
  } catch (e) { return { ok: false }; } finally { clearTimeout(t); }
}

// Pending queue for the relay: index blobs at pending/<id>__<kind>__<event>.json
export function markPending(job, event, payload) {
  job.pending_event = event;
  job.pending_at = now();
  if (payload !== undefined) job.pending_payload = payload; else delete job.pending_payload;
  addLog(job, 'Queued for the Grok Bot worker');
}
const EV = /^[a-z_]{1,30}$/;
// nonce: normally new each time. A retried create passes its own, so it can't queue the work twice.
export async function indexPending(job, event, payload, nonce = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)) {
  if (!EV.test(event)) throw new Error('bad event');
  await put(`pending/${job.id}__${job.kind}__${event}__${nonce}.json`, JSON.stringify({ job_id: job.id, owner: job.owner || null, kind: job.kind, event, payload: payload ?? null, at: now() }), FIXED);
  return nonce;
}
// Whether an item has any work waiting or being done.
export async function hasWork(id) {
  const [a, b] = await Promise.all(['pending', 'claimed'].map((p) => list({ prefix: `${p}/${id}__`, limit: 1 })));
  return a.blobs.length + b.blobs.length > 0;
}
export async function listPending() {
  const { blobs } = await list({ prefix: 'pending/', limit: 1000 });
  const items = await Promise.all(blobs.map(async (b) => {
    const m = PENDING_NAME.exec(b.pathname);
    if (!m) return null;
    let payload = null; let owner = null;
    try { const r = await fetch(b.url, { cache: 'no-store' }); if (r.ok) { const body = await r.json(); payload = body.payload ?? null; owner = body.owner || null; } } catch (e) {}
    return { job_id: m[2], owner, kind: m[3], event: m[4], key: m[5] || '', payload, at: b.uploadedAt };
  }));
  return items.filter(Boolean);
}
export async function clearPending(id, event, key) {
  const { blobs } = await list({ prefix: `pending/${id}__`, limit: 100 });
  const urls = blobs.filter((b) => {
    if (key) return b.pathname.endsWith(`__${key}.json`);
    return !event || b.pathname.includes(`__${event}__`) || b.pathname.endsWith(`__${event}.json`);
  }).map((b) => b.url);
  if (urls.length) await del(urls);
  return urls.length;
}
// Which queued items one claim covers. With a key: exactly that item. Without one (the site owner's older
// relay): every item of that event for the job, as before.
// An event name has single underscores only, so a key made of letters alone is never read as part of it.
export const PENDING_NAME = /^(pending|claimed)\/([a-z0-9]+)__([a-z]+)__([a-z]+(?:_[a-z]+)*)(?:__([a-z0-9]+))?\.json$/i;
export function claimMatches(pathname, event, key) {
  const m = PENDING_NAME.exec(pathname);
  if (!m) return false;
  if (key) return m[5] === key;
  return !event || m[4] === event;
}
// How long a claimed item may go without a "done" before it shows up as stalled.
export const STALL_MINUTES = 10;
export const isStalled = (claimedAtIso, nowMs = Date.now()) => nowMs - new Date(claimedAtIso).getTime() > STALL_MINUTES * 60000;

// An account's Garry claims an item: it leaves the queue and is kept as "claimed" until the bot reports it
// done. If the bot dies in between, the item shows up under /api/stalled instead of vanishing.
export async function claimPending(id, event, key) {
  const { blobs } = await list({ prefix: `pending/${id}__`, limit: 100 });
  const mine = blobs.filter((b) => claimMatches(b.pathname, event, key));
  const taken = [];
  const gone = [];
  for (const b of mine) {
    // The item is claimed only once its contents are in hand. If it can't be read (a network blip, or another
    // run took it a moment ago), it is left alone: not copied, not deleted, and not reported as taken.
    let body = null;
    try { const r = await fetch(b.url, { cache: 'no-store' }); if (r.ok) body = await r.json(); } catch (e) {}
    if (!body || !body.job_id) continue;
    await put(b.pathname.replace(/^pending\//, 'claimed/'), JSON.stringify({ ...body, claimed_at: now() }), FIXED);
    const m = PENDING_NAME.exec(b.pathname);
    taken.push({ event: m[4], key: m[5] || '' });
    gone.push(b.url);
  }
  if (gone.length) await del(gone);
  return taken;
}
export async function finishClaim(id, event, key) {
  const { blobs } = await list({ prefix: `claimed/${id}__`, limit: 100 });
  const urls = blobs.filter((b) => claimMatches(b.pathname, event, key)).map((b) => b.url);
  if (urls.length) await del(urls);
  return urls.length;
}
export async function listStalled(owner, nowMs = Date.now()) {
  const { blobs } = await list({ prefix: 'claimed/', limit: 1000 });
  const items = await Promise.all(blobs.map(async (b) => {
    const m = PENDING_NAME.exec(b.pathname);
    if (!m) return null;
    let body = null;
    try { const r = await fetch(b.url, { cache: 'no-store' }); if (r.ok) body = await r.json(); } catch (e) {}
    if (!body || (body.owner || null) !== (owner || null) || !isStalled(body.claimed_at, nowMs)) return null;
    return { job_id: m[2], kind: m[3], event: m[4], key: m[5] || '', payload: body.payload ?? null, claimed_at: body.claimed_at };
  }));
  return items.filter(Boolean).sort((a, b) => (a.claimed_at < b.claimed_at ? -1 : 1));
}
export const queue = (job, event, payload) => queueAll(job, [[event, payload]]);
// Several pieces of work at once. The job is saved once, before any bot is woken, so a fast bot's first report is
// never overwritten by a second save.
export async function queueAll(job, work) {
  for (const [event, payload] of work) {
    if (job.test) addLog(job, `Test job: "${event}" not queued for the worker`); else markPending(job, event, payload);
  }
  await saveJob(job);
  if (job.test) return job;
  for (const [event, payload] of work) {
    const key = await indexPending(job, event, payload);
    // An account's Garry is woken right away. If that fails, the work is still waiting in /api/pending.
    await wakeGarry(job, event, payload, key);
  }
  return job;
}
export const isTest = (req, form) => req.headers.get('x-gst-test') === '1' || (form && String(form.get('test') || '') === '1');

export async function saveVersioned(prefixKey, obj) {
  const key = `${prefixKey}v-${String(Date.now()).padStart(15, '0')}-${Math.random().toString(36).slice(2, 8)}.json`;
  await put(key, JSON.stringify(obj), { access: 'public', contentType: 'application/json', addRandomSuffix: false, cacheControlMaxAge: 60 });
  await forget(prefixKey);
}
export async function readLatest(prefixKey) {
  const blobs = (await sharedList(prefixKey, 60)).slice();
  if (!blobs.length) return null;
  blobs.sort((a, b) => (a.pathname < b.pathname ? -1 : 1));
  const r = await fetch(blobs[blobs.length - 1].url, { cache: 'no-store' });
  if (blobs.length > 40) { try { await del(blobs.slice(0, -5).map((b) => b.url)); } catch (e) {} await forget(prefixKey); }
  return r.ok ? r.json() : null;
}
// ---- folders of small records: <folder><id>/v-<number>.json, newest wins ----

// The newest version and its number, straight from storage, for code about to change it. The value is null only when
// there is none: if it is there and can't be read, this throws, so a change is never made on top of nothing.
export async function readNewest(prefixKey) {
  const { blobs } = await list({ prefix: prefixKey, limit: 1000 });
  if (!blobs.length) return { value: null, number: 0 };
  const newest = blobs.reduce((a, b) => (a.pathname > b.pathname ? a : b));
  const r = await fetch(newest.url, { cache: 'no-store' });
  if (!r.ok) throw new Error('could not read the newest version');
  return { value: unwrap(await r.json()), number: numberOf(newest.pathname) };
}
// Saves a new version over the one with this number and clears out old ones. The last few are kept, for a page still
// reading one, and so a slow save based on one of them still finds its number taken.
export async function saveNewest(folder, sub, obj, number) {
  await saveNext(`${folder}${sub}`, number, obj);
  await forget(folder);
  try {
    const { blobs } = await list({ prefix: `${folder}${sub}`, limit: 1000 });
    const old = blobs.sort((a, b) => (a.pathname < b.pathname ? -1 : 1)).slice(0, -5).map((b) => b.url);
    if (old.length) await del(old);
  } catch (e) {}
}
// Reads, changes and saves one record, again if someone else saved it meanwhile. change gets the old value or null, and
// may return null to leave it alone. dry works out the answer without saving.
export const changeNewest = (folder, sub, change, { dry = false } = {}) => redo(async () => {
  const { value, number } = await readNewest(`${folder}${sub}`); const next = change(value);
  if (next && !dry) await saveNewest(folder, sub, next, number);
  return next;
});
// The newest version of every record in a folder, most recently changed first, up to 400 records.
export async function listNewest(folder) {
  const newest = new Map();
  for (const b of await sharedList(folder, 60, 5)) {
    const sub = b.pathname.slice(folder.length).split('/')[0]; const had = newest.get(sub);
    if (!had || b.pathname > had.pathname) newest.set(sub, b);
  }
  const top = [...newest.values()].sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)).slice(0, 400);
  return readEach(top);
}
// The last few versions under a prefix, oldest first. Nothing is cleared out, unlike readLatest.
export async function readVersions(prefixKey, count) {
  return readEach((await sharedList(prefixKey, 60)).slice().sort((a, b) => (a.pathname < b.pathname ? -1 : 1)).slice(-count));
}
async function readEach(blobs) {
  const out = [];
  for (let i = 0; i < blobs.length; i += 25) out.push(...await Promise.all(blobs.slice(i, i + 25).map(async (b) => { try { const r = await fetch(b.url, { cache: 'no-store' }); return r.ok ? unwrap(await r.json()) : null; } catch (e) { return null; } })));
  return out.filter(Boolean);
}
// Approving a listing or sending a buyer reply acts on the owner's Facebook account, so it needs the owner key.
// GS_OWNER_KEY, or GS_LEDGER_KEY when that is the only one set. With no key on the server, nothing can be approved.
// Returns null when the caller may go on, or the response to send back.
export function ownerGate(req) {
  const want = process.env.GS_OWNER_KEY || process.env.GS_LEDGER_KEY || '';
  if (!want) return json({ error: 'Approving is off: no owner key is set on the server.', reason: 'server-has-no-owner-key' }, 503);
  const got = req.headers.get('x-owner-key') || '';
  const a = Buffer.from(got); const b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json({ error: 'Owner key needed to approve.', reason: got ? 'owner-key-does-not-match' : 'no-owner-key-sent' }, 401);
  return null;
}
export const workerOk = (req) => !!process.env.GST_WORKER_KEY && req.headers.get('x-worker-key') === process.env.GST_WORKER_KEY;

export const json = (data, status = 200) =>
  new Response(JSON.stringify(describeError(data, status)), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });
