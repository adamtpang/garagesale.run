import { approvalGate } from '../../../../../lib/approver';
import { syncListings, toCheck } from '../../../../../lib/channelListings';
import { addLog, getJob, json, queue, redoing } from '../../../../../lib/store';
export const dynamic = 'force-dynamic';

const GAP_MINUTES = 10;
// The person asks Garry to look at this item's listings now: the numbers on each page, and any new buyer messages.
// Looking sends nothing. Each run uses the person's own Grok Bot, so it can't be asked again right away.
export const POST = redoing(async (req, { params }) => {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop;
  const listings = toCheck(syncListings(job));
  if (!listings.length) return json({ error: 'Nothing is listed yet, so there is nothing to check.', reason: 'nothing-live' }, 409);
  const wait = Date.parse(job.check_asked_at || '') + GAP_MINUTES * 60000 - Date.now();
  if (wait > 0) return json({ error: `Garry was asked to check a moment ago. Try again in ${Math.ceil(wait / 60000)} min.`, reason: 'too-soon' }, 409);
  job.check_asked_at = new Date().toISOString();
  addLog(job, 'Seller asked Garry to check the listings');
  await queue(job, 'sync_due', { listings });
  return json(job);
});
