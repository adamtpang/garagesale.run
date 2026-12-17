import { botPrincipal, sessionAccount } from '../../../lib/accounts';
import { wakeGarry } from '../../../lib/wake';
import { getJob, hasWork, recentJobs, saveJob, uploadImage, addLog, fireWebhook, markPending, isTest, indexPending, newId, now, json, SaveConflict } from '../../../lib/store';
import { fingerprint, readIdempotencyKey, readJob } from '../../../lib/newJob';
import { derive, originOf } from '../../../lib/tokens';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function OPTIONS() {
  return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type,x-worker-key,x-garry-key,idempotency-key' } });
}

export async function GET(req) {
  const u = new URL(req.url);
  if (u.searchParams.get('recent') !== '1') return json({ error: 'use ?recent=1' }, 400);
  // A bot sees its own account's items. Everyone else sees what they always did.
  const bot = await botPrincipal(req);
  const me = bot ? null : await sessionAccount(req);
  return json({ jobs: await recentJobs(15, bot ? bot.account : me ? me.id : null), at: now() });
}

// Adds an item. The app sends a photo as form data, as before. An agent sends JSON with its x-garry-key.
export async function POST(req) {
  const ct = req.headers.get('content-type') || '';
  const sentKey = !!(req.headers.get('x-garry-key') || req.headers.get('x-worker-key') || req.headers.get('authorization'));
  const bot = sentKey ? await botPrincipal(req) : null;
  // A key that doesn't work must not quietly turn into an item that belongs to no one.
  if (sentKey && !bot) return json({ error: 'That key is not valid.' }, 401);
  const me = bot ? null : await sessionAccount(req);
  const owner = bot ? bot.account : me ? me.id : null;
  const known = !!(bot || me);

  const idem = readIdempotencyKey(req.headers.get('idempotency-key'));
  if (idem === null) return json({ error: 'Idempotency-Key must be 1 to 200 visible characters, with no spaces.' }, 400);
  if (idem && !known) return json({ error: 'Idempotency-Key needs a garry_key.' }, 401);
  // The same key always gives the same id, so a retry finds the first item instead of making a second.
  const id = idem ? derive('idempotency', `${owner || 'owner'}:${idem}`, 12) : newId();
  const job = { id, created_at: now(), stage: 'received', logs: [], results: {} };
  if (owner) job.owner = owner;
  const workKey = idem ? `i${derive('idempotency-work', id, 15)}` : undefined;
  // Puts the item in the queue and wakes whoever does the work. The site owner's bot has its own webhook.
  const start = async (j) => {
    const key = await indexPending(j, 'created', undefined, workKey);
    if (!j.owner) await fireWebhook(j, 'created'); else await wakeGarry(j, 'created', null, key);
    return key;
  };
  const about = (j) => (bot ? { kind: j.kind, stage: j.stage, url: `${originOf(req)}/job/${j.id}`, status_url: `${originOf(req)}/api/jobs/${j.id}` } : {});

  let test = isTest(req);
  try {
    let file = null;
    if (ct.includes('multipart/form-data')) {
      const form = await req.formData();
      test = test || isTest(req, form);
      if (form.get('batch_id')) job.batch_id = String(form.get('batch_id')).slice(0, 40);
      file = form.get('image');
      if (!file || typeof file === 'string') return json({ error: "multipart field 'image' is required" }, 400);
      if (file.type && !file.type.startsWith('image/')) return json({ error: 'image must be an image file' }, 400);
      job.kind = 'sell';
      if (idem) job.idem = 'form';
    } else {
      const body = await req.json().catch(() => null);
      const got = readJob(body);
      if (got.error) return json(got, 400);
      if (got.job.kind === 'sell' && !known) return json({ error: 'A garry_key is needed to add a sell item with JSON.' }, 401);
      test = test || body.test === 1 || body.test === '1' || body.test === true;
      Object.assign(job, got.job);
      if (idem) job.idem = fingerprint(got.job);
    }
    if (idem) {
      const first = await getJob(id, { archived: true });
      if (first && first.idem !== job.idem) return json({ error: 'This Idempotency-Key was already used for a different item.', reason: 'idempotency-key-reused' }, 409);
      if (first) {
        // If the first try saved the item but failed before queueing it, this retry queues it. pending_event is
        // cleared when the work is claimed, so an item already picked up is left alone.
        const waiting = !first.test && !first.archived_at && first.pending_event === 'created';
        if (waiting && !(await hasWork(id))) await start(first);
        return json({ id, ...about(first), ...(bot && waiting ? { work: { event: 'created', key: workKey } } : {}), replayed: true });
      }
    }
    if (file) { job.image_url = await uploadImage(id, file); addLog(job, 'Photo received and stored'); }
    else if (job.kind === 'sell') addLog(job, `Added by ${bot ? 'Garry' : 'the app'} with ${job.images.length} photo${job.images.length === 1 ? '' : 's'}`);
    else addLog(job, `Buy request received: "${job.query}"${job.max_price ? ` under $${job.max_price}` : ''}`);
    if (test) {
      job.test = true;
      addLog(job, 'Test job: not queued for the worker');
      await saveJob(job);
      return json({ id, test: true, ...about(job) });
    }
    markPending(job, 'created');
    await saveJob(job);
    const pendingKey = await start(job);
    if (!bot) return json({ id });
    return json({ id, ...about(job), work: { event: 'created', key: pendingKey }, next: `Claim the work with POST /api/jobs/${id}/dispatched and this event and key. If claimed is false, your webhook run already has it.` }, 201);
  } catch (e) {
    // The same request twice at once. The other one saved the item and queues it, so this one only answers.
    const first = e instanceof SaveConflict ? await getJob(id, { archived: true }) : null;
    if (first && first.idem !== job.idem) return json({ error: 'This Idempotency-Key was already used for a different item.', reason: 'idempotency-key-reused' }, 409);
    if (first) return json({ id, ...about(first), ...(bot && !first.test ? { work: { event: 'created', key: workKey } } : {}), replayed: true });
    return json({ error: 'failed to create job', detail: String(e.message || e) }, 500);
  }
}
