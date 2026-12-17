import { approvalGate } from '../../../../../lib/approver';
import { findTarget } from '../../../../../lib/channels';
import { noteOutcome } from '../../../../../lib/groupStore';
import { isApproved } from '../../../../../lib/newJob';
import { addLog, getJob, json, saveJob, redoing } from '../../../../../lib/store';
export const dynamic = 'force-dynamic';

// The person says the item sold, and where the buyer came from. A bot can't say it for them.
// Body: { from: "facebook_marketplace" | a group's id | "other", undo?, approve_token? }
export const POST = redoing(async (req, { params }) => {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop;
  if (job.kind !== 'sell' || !isApproved(job)) return json({ error: 'Only an approved item can be marked as sold.' }, 409);
  if (body.undo === true) {
    if (!job.sold) return json(job);
    const { from } = job.sold; delete job.sold;
    addLog(job, 'Seller took back Sold');
    await saveJob(job);
    if (from.startsWith('group-')) await noteOutcome(job, from, { unsale: job.id });
    return json(job);
  }
  if (job.sold) return json({ error: 'This item is already marked as sold.', reason: 'already-sold' }, 409);
  const t = body.from === 'other' ? null : findTarget(job, String(body.from || ''));
  if (body.from !== 'other' && !(t && (t.id === 'facebook_marketplace' || t.post_url || t.state === 'draft_ready'))) return json({ error: 'Say where it sold.', hint: 'Send from: a place this item was posted, or "other".' }, 400);
  job.sold = { at: new Date().toISOString(), from: t ? t.id : 'other' };
  addLog(job, `Seller marked it sold${t ? `, from ${t.name}` : ''}`);
  await saveJob(job);
  if (t && t.id.startsWith('group-')) await noteOutcome(job, t.id, { sale: job.id });
  return json(job);
});
