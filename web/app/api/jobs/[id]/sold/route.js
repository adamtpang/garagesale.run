import { approvalGate } from '../../../../../lib/approver';
import { findTarget } from '../../../../../lib/channels';
import { markSold, rowsOf, syncListings, undoSold } from '../../../../../lib/channelListings';
import { notePlace } from '../../../../../lib/listingStore';
import { noteOutcome } from '../../../../../lib/groupStore';
import { isApproved } from '../../../../../lib/newJob';
import { addLog, clearPending, getJob, json, queueAll, saveJob, redoing } from '../../../../../lib/store';
export const dynamic = 'force-dynamic';

// The person says the item sold, and where the buyer came from. Every other listing that is still up is then queued to
// come down, one piece of work each.
// Body: { from: "facebook_marketplace" | a group's id | another place's id | "other", undo?, approve_token? }
export const POST = redoing(async (req, { params }) => {
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  const body = (await req.json().catch(() => null)) || {};
  const stop = await approvalGate(req, job, body.approve_token); if (stop) return stop;
  if (job.kind !== 'sell' || !isApproved(job)) return json({ error: 'Only an approved item can be marked as sold.' }, 409);
  if (body.undo === true) {
    if (!job.sold) return json(job);
    const { from } = job.sold; const place = rowsOf(job).find((r) => r.id === job.sold.on); undoSold(job);
    addLog(job, 'Seller took back Sold');
    await saveJob(job);
    // Whatever hasn't been taken down yet no longer has to be.
    await clearPending(job.id, 'delist_needed');
    if (place) await notePlace(job, place.platform, { unsale: true });
    if (from.startsWith('group-')) await noteOutcome(job, from, { unsale: job.id });
    return json(job);
  }
  if (job.sold) return json({ error: 'This item is already marked as sold.', reason: 'already-sold' }, 409);
  const t = body.from === 'other' ? null : findTarget(job, String(body.from || ''));
  syncListings(job);
  if (body.from !== 'other' && !(t && (t.id === 'facebook_marketplace' || t.post_url || t.state === 'draft_ready'))) return json({ error: 'Say where it sold.', hint: 'Send from: a place this item was posted, or "other".' }, 400);
  const work = markSold(job, { from: t ? t.id : 'other' }); const place = rowsOf(job).find((r) => r.id === job.sold.on);
  addLog(job, `Seller marked it sold${t ? `, from ${t.name}` : ''}${work.length ? `. ${work.length} other listing${work.length === 1 ? '' : 's'} to take down` : ''}`);
  await queueAll(job, work);
  if (place) await notePlace(job, place.platform, { sale: true });
  if (t && t.id.startsWith('group-')) await noteOutcome(job, t.id, { sale: job.id });
  return json(job);
});
