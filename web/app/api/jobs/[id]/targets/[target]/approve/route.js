import { approvalGate } from '../../../../../../../lib/approver';
import { approveTarget } from '../../../../../../../lib/channels';
import { addLog, getJob, json, queue, saveJob } from '../../../../../../../lib/store';
export const dynamic = 'force-dynamic';

// The button for one place: one Facebook group, or filling in one draft. Each press covers that place and no other.
// Body: { text? (a group post, as the person edited it), approve_token? }
export async function POST(req, { params }) {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop;
  if (job.kind !== 'sell') return json({ error: 'only sell jobs can be approved' }, 400);
  const out = approveTarget(job, params.target, { text: body.text });
  if (out.error) return json({ error: out.error, reason: out.reason, hint: out.hint }, out.status);
  addLog(job, out.event === 'approved' ? 'Seller approved posting to Facebook Marketplace' : out.target.id.startsWith('group-') ? `Seller approved posting in ${out.target.name}` : `Seller asked for a draft on ${out.target.name}`);
  // A group that has to wait its turn is approved and saved, with no work sent to the bot yet.
  if (out.event) await queue(job, out.event, out.payload); else await saveJob(job);
  return json(job);
}
