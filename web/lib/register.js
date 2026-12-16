// Getting an account without an invite code. An agent asks, its person presses Approve on a page, and the agent
// collects its key once. Nothing is stored until the person approves.
import { kvGet, kvPut } from './kv.js';
import { createAccount, getAccount, markSignedIn, sessionSecret, sha, cleanName } from './accounts.js';
import { derive, newRequestId, openLink, readRequestId, requestPath, sealLink, REGISTER_MINUTES } from './tokens.js';

const OFF = { error: 'Accounts are off: the server has no secret set.', status: 503 };
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,24}$/i;
const iso = (ms) => new Date(ms).toISOString();

export function startRequest({ name, owner_email }, origin) {
  if (!sessionSecret()) return OFF;
  const person = cleanName(name);
  if (!person) return { error: 'name is required: the first name of the person you work for.', status: 400 };
  const email = String(owner_email || '').trim();
  if (email && !EMAIL.test(email)) return { error: 'owner_email is not a valid email address. You can leave it out.', status: 400 };
  const r = newRequestId();
  return { request_id: r.id, approve_url: `${origin}/approve/garry/${sealLink('garry', { n: person, e: email, i: r.nonce }, r.exp)}`, expires_at: iso(r.exp), minutes: REGISTER_MINUTES };
}

// What the approve page shows. state: ready, approved, expired or unknown.
export async function readApproval(token) {
  const t = openLink('garry', token);
  if (!t) return { state: 'unknown' };
  if (await kvGet(requestPath(t.data.i))) return { state: 'approved', name: t.data.n };
  return t.expired ? { state: 'expired' } : { state: 'ready', name: t.data.n, email: t.data.e || '' };
}

// The person pressed Approve. Creates the account and returns it, so their browser can be signed in. The account
// id comes from the request, so pressing twice makes one account.
export async function approveRequest(token) {
  const t = openLink('garry', token);
  if (!t) return { error: 'This approve link is not valid.', status: 404 };
  const path = requestPath(t.data.i);
  const done = await kvGet(path);
  if (done) return { error: 'This was already approved.', status: 409, reason: 'already-approved' };
  if (t.expired) return { error: 'This approve link has expired. Ask your bot for a new one.', status: 410, reason: 'expired' };
  const id = derive('account-id', t.data.i, 12);
  const made = (await getAccount(id)) ? { account: await getAccount(id) } : await createAccount({ id, name: t.data.n, joined: 'approved', capped: true });
  if (made.error) return made;
  await kvPut(path, { state: 'approved', account_id: id, at: iso(Date.now()) });
  await markSignedIn(id);
  return made;
}

// The agent's side. The key is handed over once. It is computed, not stored, so a retry that arrives at the same
// moment gets the same key rather than a second one.
export async function collectRequest(requestId) {
  if (!sessionSecret()) return OFF;
  const r = readRequestId(requestId);
  if (!r) return { error: 'There is no such request.', status: 404 };
  const path = requestPath(r.nonce);
  const rec = await kvGet(path);
  if (!rec) return r.expired ? { error: 'This request expired before it was approved.', status: 410, reason: 'expired', hint: 'Start again with POST /api/garry/register-request.' } : { status: 'pending', expires_at: iso(r.exp) };
  if (rec.state === 'collected') return { error: 'The key for this request was already collected.', status: 410, reason: 'already-collected', hint: 'The key is shown once. If it is lost, start again with POST /api/garry/register-request.' };
  if (Date.now() - Date.parse(rec.at) > REGISTER_MINUTES * 60000) return { error: 'The key was not collected within 30 minutes of the approval.', status: 410, reason: 'expired', hint: 'Start again with POST /api/garry/register-request.' };
  const account = await getAccount(rec.account_id);
  if (!account) return { error: 'Could not read the account just now.', status: 503 };
  const key = `garry_${derive('garry-key', r.nonce, 48)}`;
  await kvPut(`account-keys/${sha(key)}.json`, { account_id: account.id, created_at: iso(Date.now()) });
  await kvPut(path, { ...rec, state: 'collected' });
  return { status: 'approved', account, key };
}
