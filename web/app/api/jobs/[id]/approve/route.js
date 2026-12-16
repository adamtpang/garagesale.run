import { canAct, ownerOf, sessionAccount } from '../../../../../lib/accounts';
import { getJob, addLog, queue, json, ownerGate } from '../../../../../lib/store';
import { takeItem } from '../../../../../lib/items';
import { readEdits } from '../../../../../lib/newJob';
import { linkApproves } from '../../../../../lib/tokens';
export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = await req.json().catch(() => ({}));
  // An account's job needs that account signed in, or the approve link made for this very item. The site owner's
  // own jobs need the owner key.
  if (!job.test) {
    if (ownerOf(job)) {
      const me = await sessionAccount(req);
      if (!canAct(job, { sessionAccount: me && me.id }) && !linkApproves(job, body && body.approve_token)) return json({ error: 'Sign in as the account this item belongs to. Ask your Garry for a sign-in link.', reason: 'not-your-job' }, 403);
    } else { const stop = ownerGate(req); if (stop) return stop; }
  }
  if (job.kind !== 'sell') return json({ error: 'only sell jobs can be approved' }, 400);
  if (ownerOf(job) && job.approved_at) return json({ error: 'This item is already approved.', reason: 'already-approved' }, 409);
  if (job.stage !== 'awaiting_approval') return json({ error: `job is ${job.stage}, not awaiting_approval` }, 409);
  // An account's item takes a free place here, or a paid one, once. The site owner's own jobs are not counted.
  if (!job.test && ownerOf(job)) {
    const took = await takeItem(ownerOf(job), job.id);
    if (!took.ok) return json({ error: took.error, reason: took.reason, items: took.usage, buy: took.buy || null }, took.status);
  }
  const price = Number(body && body.price);
  job.stage = 'approved';
  job.approved_at = new Date().toISOString();
  const edits = readEdits(body && body.listing);
  if (Object.keys(edits).length) {
    job.results = job.results || {};
    job.results.listing = { ...(job.results.listing || {}), ...edits };
    addLog(job, `Seller edited: ${Object.keys(edits).join(', ')}`);
  }
  if (body && body.price !== undefined && body.price !== null && body.price !== '' && isFinite(price) && price >= 0) {
    job.approved_price = price;
    if (job.results && job.results.listing) job.results.listing.price = price;
  }
  const pk = body && body.pickup;
  if (pk && (pk.spot || pk.times)) job.pickup = { spot: String(pk.spot || '').slice(0, 200), times: String(pk.times || '').slice(0, 200) };
  addLog(job, `Approved by seller${job.approved_price !== undefined ? ` at $${job.approved_price}` : ''}${job.pickup ? `. Pickup: ${job.pickup.spot || 'flexible'}${job.pickup.times ? `, ${job.pickup.times}` : ''}` : ''}`, 'approved');
  await queue(job, 'approved', { price: job.approved_price ?? null, pickup: job.pickup || null });
  return json(job);
}
