// Small JSON records for accounts, keys, invites and sign-in codes.
// Blob when BLOB_READ_WRITE_TOKEN is set, otherwise files under web/.data/kv so a plain dev server works.
// Nothing secret is stored in the clear: keys and codes are stored only as SHA-256 hashes, and the hash is
// the record's path, so a record can only be found by someone who already holds the key or code.
import { put, list, del } from '@vercel/blob';
import fs from 'fs';
import path from 'path';

const blobOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const SAFE = /^[a-z0-9-]+\/[a-z0-9]+\.json$/i;
const file = (p) => path.join(process.cwd(), '.data', 'kv', ...p.split('/'));

// Blob list() is a paid "advanced operation", while reading a blob by its URL is free on a cache hit.
// A blob saved with addRandomSuffix: false lives at a fixed URL: https://<store id>.public.blob.vercel-storage.com/<path>,
// where the store id is the fourth "_" part of BLOB_READ_WRITE_TOKEN. The base is learned from a real URL once
// one is seen, so a wrong guess corrects itself.
let learnedBase = '';
const learn = (url, p) => { if (typeof url === 'string' && url.endsWith(`/${p}`)) learnedBase = url.slice(0, -p.length); };
function blobBase() {
  if (learnedBase) return learnedBase;
  const id = (process.env.BLOB_READ_WRITE_TOKEN || '').split('_')[3];
  return id && /^[a-z0-9]+$/i.test(id) ? `https://${id.toLowerCase()}.public.blob.vercel-storage.com/` : '';
}

// Reads a JSON blob that is written once and never changed, by its fixed URL (no list(), and the CDN may serve it).
// Only for paths that are never overwritten: a changed blob could be served stale from the cache for up to a minute.
// When the URL read misses, it asks the store with list(), which is exact, so a missing or misplaced blob still
// reads the same as before.
export async function readOnce(p) {
  const base = blobBase();
  if (base) {
    try { const r = await fetch(base + p, { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) {}
  }
  const { blobs } = await list({ prefix: p, limit: 5 });
  const b = blobs.find((x) => x.pathname === p);
  if (!b) return null;
  learn(b.url, p);
  const r = await fetch(b.url, { cache: 'no-store' });
  return r.ok ? r.json() : null;
}
// Records that are written once and never overwritten, so they can be read by URL. Invites and sign-in codes are
// not here: they are used up by deleting them, and a cached copy must never make one work twice.
const WRITE_ONCE = /^(accounts|account-keys)\//;

export async function kvPut(p, obj) {
  if (!SAFE.test(p)) throw new Error('bad kv path');
  if (blobOn()) { const b = await put(p, JSON.stringify(obj), { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 }); learn(b && b.url, p); return; }
  fs.mkdirSync(path.dirname(file(p)), { recursive: true });
  fs.writeFileSync(file(p), JSON.stringify(obj));
}

export async function kvGet(p) {
  if (!SAFE.test(p)) return null;
  if (blobOn()) {
    if (WRITE_ONCE.test(p)) { try { return await readOnce(p); } catch (e) { return null; } }
    try {
      const { blobs } = await list({ prefix: p, limit: 5 });
      const b = blobs.find((x) => x.pathname === p);
      if (!b) return null;
      const r = await fetch(`${b.url}?t=${Date.now()}`, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  try { return JSON.parse(fs.readFileSync(file(p), 'utf8')); } catch (e) { return null; }
}

export async function kvDel(p) {
  if (!SAFE.test(p)) return;
  if (blobOn()) {
    try { const { blobs } = await list({ prefix: p, limit: 5 }); const urls = blobs.filter((x) => x.pathname === p).map((x) => x.url); if (urls.length) await del(urls); } catch (e) {}
    return;
  }
  try { fs.unlinkSync(file(p)); } catch (e) {}
}

// The records under a folder such as "accounts/", oldest first: [{ name, at }]. name is the file name without
// ".json". Returns null when the folder can't be read, so a caller can refuse rather than guess.
export async function kvList(folder) {
  if (!/^[a-z0-9-]+\/$/i.test(folder)) return null;
  let rows;
  if (blobOn()) {
    try {
      const { blobs } = await list({ prefix: folder, limit: 1000 });
      rows = blobs.filter((b) => SAFE.test(b.pathname)).map((b) => ({ name: b.pathname.slice(folder.length, -5), at: new Date(b.uploadedAt).getTime() }));
    } catch (e) { return null; }
  } else {
    const dir = file(folder.slice(0, -1));
    try {
      rows = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ name: f.slice(0, -5), at: fs.statSync(path.join(dir, f)).mtimeMs }));
    } catch (e) { if (e && e.code === 'ENOENT') return []; return null; }
  }
  return rows.sort((a, b) => (a.at - b.at) || (a.name < b.name ? -1 : 1));
}
