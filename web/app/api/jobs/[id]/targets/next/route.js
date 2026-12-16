import { botPrincipal, canWork } from '../../../../../../lib/accounts';
import { approvalGate } from '../../../../../../lib/approver';
import { releaseNext } from '../../../../../../lib/channels';
import { addLog, getJob, json, queue } from '../../../../../../lib/store';
export const dynamic = 'force-dynamic';

// Sends out the next group post the person already approved, once enough time has passed since the last one.
// It approves nothing, so the item's own bot may ask for it when its person says so.
// Body: { approve_token? }
export async function POST(req, { params }) {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const who = await botPrincipal(req);
  if (!canWork(job, who)) { const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop; }
  const out = releaseNext(job);
  if (out.error) return json({ error: out.error, reason: out.reason, hint: out.hint, next_at: out.next_at }, out.status);
  addLog(job, `Next group post: ${out.target.name}`);
  await queue(job, out.event, out.payload);
  return json(job);
}
