import { botPrincipal, canWork } from '../../../../../lib/accounts';
import { getJob, saveJob, clearPending, claimPending, validId, json, redo } from '../../../../../lib/store';
export const dynamic = 'force-dynamic';
export async function POST(req, { params }) {
  const who = await botPrincipal(req);
  if (!who) return json({ error: 'unauthorized' }, 401);
  if (!validId(params.id)) return json({ error: 'bad id' }, 400);
  const mine = await getJob(params.id);
  if (mine && !canWork(mine, who)) return json({ error: 'This job belongs to another account.' }, 403);
  const body = await req.json().catch(() => ({}));
  const event = body && body.event ? String(body.event) : '';
  const key = body && body.key ? String(body.key).replace(/[^a-z0-9]/gi, '') : '';
  // A Garry must name the one item it is claiming. Without a key a claim would take every item of that event.
  if (who.account && !key) return json({ error: 'key is required: send the key from the wake call or from /api/pending.' }, 400);
  // An account's Garry claims: the item is kept as "claimed" until the bot reports it done. The site owner's
  // relay just clears, as before.
  const removed = who.account ? (await claimPending(params.id, event, key)).length : await clearPending(params.id, event, key);
  // Only this part is ever run again: a second claim would find the work gone and answer claimed: false.
  const job = await redo(async () => {
    const j = await getJob(params.id);
    if (j && (!event || j.pending_event === event)) {
      delete j.pending_event; delete j.pending_at; delete j.pending_payload; j.dispatched_at = new Date().toISOString();
      await saveJob(j);
    }
    return j;
  });
  // claimed: this call took the work. false means another run already took it, and the caller must not do it.
  return json({ ok: true, removed, claimed: removed > 0, next: who.account ? 'When the work is finished, POST /api/jobs/<id>/done with the same event and key.' : undefined, job });
}
