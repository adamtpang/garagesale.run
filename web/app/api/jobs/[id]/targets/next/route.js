import { botPrincipal, canWork } from '../../../../../../lib/accounts';
import { approvalGate } from '../../../../../../lib/approver';
import { releaseNext } from '../../../../../../lib/channels';
import { heldUntil, notePace } from '../../../../../../lib/groupStore';
import { addLog, getJob, json, queue, saveJob, redoing } from '../../../../../../lib/store';
export const dynamic = 'force-dynamic';

// Sends out the next group post the person already approved, once enough time has passed since the last one.
// It approves nothing, so the item's own bot may ask for it when its person says so.
// Body: { approve_token? }
export const POST = redoing(async (req, { params }) => {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const who = await botPrincipal(req);
  if (!canWork(job, who)) { const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop; }
  let pace; const knew = job.groups_after;
  try { pace = await heldUntil(job); } catch (e) { return json({ error: 'Could not check when the last group post went out. Nothing was sent.' }, 503); }
  const out = releaseNext(job, { after: pace.after });
  // Another item's post is in the way: keep the time, so the page can show it.
  if (out.reason === 'too-soon' && job.groups_after !== knew) await saveJob(job);
  if (out.error) return json({ error: out.error, reason: out.reason, hint: out.hint, next_at: out.next_at }, out.status);
  addLog(job, `Next group post: ${out.target.name}`);
  await notePace(job, pace.number);
  await queue(job, out.event, out.payload);
  return json(job);
});
