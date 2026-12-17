import { approvalGate } from '../../../../../../lib/approver';
import { approveGroups } from '../../../../../../lib/channels';
import { heldUntil, notePace } from '../../../../../../lib/groupStore';
import { addLog, getJob, json, queueAll, redoing } from '../../../../../../lib/store';
export const dynamic = 'force-dynamic';

// The slate's button: every group the person ticked, with the words they left in each box. No other group is touched.
// Body: { groups: [{ id, text }], approve_token? }
export const POST = redoing(async (req, { params }) => {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop;
  if (job.kind !== 'sell') return json({ error: 'only sell jobs can be approved' }, 400);
  if (!Array.isArray(body.groups)) return json({ error: 'groups must be a list.', hint: 'Each entry is {"id", "text"}.' }, 400);
  if (!body.groups.length) return json(job);
  let pace;
  try { pace = await heldUntil(job); } catch (e) { return json({ error: 'Could not check when your last group post went out. Nothing was approved.' }, 503); }
  const out = approveGroups(job, body.groups, { after: pace.after });
  if (out.error) return json({ error: out.error, reason: out.reason, hint: out.hint, target: out.target }, out.status);
  addLog(job, `Seller approved ${out.names.length} group post${out.names.length === 1 ? '' : 's'}: ${out.names.join(', ')}`);
  if (out.work.length) await notePace(job, pace.number);
  await queueAll(job, out.work);
  return json(job);
});
