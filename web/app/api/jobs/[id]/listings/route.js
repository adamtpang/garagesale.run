import { approvalGate } from '../../../../../lib/approver';
import { addListing, dropListing, nameOf, takeDowns } from '../../../../../lib/channelListings';
import { notePlace } from '../../../../../lib/listingStore';
import { addLog, getJob, json, queueAll, redoing } from '../../../../../lib/store';
export const dynamic = 'force-dynamic';

// The person listed it somewhere themselves, or took such a listing down. This only keeps track: it posts nothing.
// Body: { channel, url, approve_token? } or { listing, status: "delisted", approve_token? }
export const POST = redoing(async (req, { params }) => {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop;
  if (job.kind !== 'sell') return json({ error: 'Only sell jobs have listings.' }, 400);
  const down = body.status === 'delisted';
  const out = down ? dropListing(job, String(body.listing || '')) : addListing(job, body);
  if (out.error) return json({ error: out.error, reason: out.reason, hint: out.hint }, out.status);
  addLog(job, down ? `Seller took down the listing on ${nameOf(out.row)}` : `Seller listed it on ${nameOf(out.row)}`);
  await queueAll(job, takeDowns(job));
  if (!down) await notePlace(job, out.row.platform, { listed: true });
  return json(job);
});
