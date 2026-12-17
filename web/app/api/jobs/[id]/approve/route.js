import { ownerOf } from '../../../../../lib/accounts';
import { approvalGate } from '../../../../../lib/approver';
import { choose, followStage, recost } from '../../../../../lib/channels';
import { getJob, addLog, queueAll, json } from '../../../../../lib/store';
import { takeItem } from '../../../../../lib/items';
import { settlePrice, slatePrice } from '../../../../../lib/slate';
import { readEdits } from '../../../../../lib/newJob';
export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  let job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = await req.json().catch(() => ({}));
  const stop = await approvalGate(req, job, body && body.approve_token); if (stop) return stop;
  if (job.kind !== 'sell') return json({ error: 'only sell jobs can be approved' }, 400);
  if (ownerOf(job) && job.approved_at) return json({ error: 'This item is already approved.', reason: 'already-approved' }, 409);
  const notReady = () => (job.stage !== 'awaiting_approval' ? json({ error: `job is ${job.stage}, not awaiting_approval` }, 409) : null);
  if (notReady()) return notReady();
  // The ticked places. Only Marketplace is posted by this press. Every other place has a button of its own.
  let picked = choose(job, body ? body.channels : undefined);
  if (picked.error) return json({ error: picked.error, reason: picked.reason }, picked.status);
  // An account's item takes a free place here, or a paid one, once. The site owner's own jobs are not counted.
  if (!job.test && ownerOf(job)) {
    const took = await takeItem(ownerOf(job), job.id);
    if (!took.ok) return json({ error: took.error, reason: took.reason, items: took.usage, buy: took.buy || null }, took.status);
    // Counting it took a while. Garry may have sent groups meanwhile, so approve the item as it is now.
    job = await getJob(params.id);
    if (!job) return json({ error: 'not found' }, 404);
    if (notReady()) return notReady();
    picked = choose(job, body ? body.channels : undefined);
    if (picked.error) return json({ error: picked.error, reason: picked.reason }, picked.status);
  }
  const price = Number(body && body.price);
  const priceBefore = slatePrice(job);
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
  settlePrice(job, priceBefore);
  recost(job);
  const pk = body && body.pickup;
  if (pk && (pk.spot || pk.times)) job.pickup = { spot: String(pk.spot || '').slice(0, 200), times: String(pk.times || '').slice(0, 200) };
  addLog(job, `Approved by seller${job.approved_price !== undefined ? ` at $${job.approved_price}` : ''}${job.pickup ? `. Pickup: ${job.pickup.spot || 'flexible'}${job.pickup.times ? `, ${job.pickup.times}` : ''}` : ''}`, 'approved');
  if (!picked.marketplace) { job.marketplace_held = true; addLog(job, 'Seller left out Facebook Marketplace'); }
  followStage(job);
  // Looking for groups posts nothing, so it needs no more than the tick.
  await queueAll(job, [
    ...(picked.marketplace ? [['approved', { price: job.approved_price ?? null, pickup: job.pickup || null }]] : []),
    ...(picked.findGroups ? [['find_groups', { location: job.location || null }]] : []),
  ]);
  return json(job);
}
