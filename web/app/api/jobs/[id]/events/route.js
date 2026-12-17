import { botPrincipal, canWork, sha } from '../../../../../lib/accounts';
import { getJob, saveJob, addLog, json } from '../../../../../lib/store';
import { skipsApproval, undoesApproval } from '../../../../../lib/newJob';
import { findTarget, followStage, marketplaceStop, readChannels, readGroups, recommendChannels, reportTarget } from '../../../../../lib/channels';
import { noteOutcome } from '../../../../../lib/groupStore';
import { approveLink, originOf } from '../../../../../lib/tokens';
export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  const who = await botPrincipal(req);
  if (!who) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  if (!body || !body.type) return json({ error: 'body must have a type' }, 400);
  const job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  if (!canWork(job, who)) return json({ error: 'This job belongs to another account.' }, 403);
  const moving = body.type === 'log' || body.type === 'stage' ? String(body.stage || '') : '';
  if (moving && skipsApproval(job, moving)) return json({ error: `This item can't move to ${moving} before your person approves it.`, reason: 'needs-approval', ...(job.stage === 'awaiting_approval' ? approveLink(job, originOf(req)) : {}) }, 409);
  if (moving && undoesApproval(job, moving)) return json({ error: 'This item is already approved.', reason: 'already-approved', hint: 'Go on with the approved event. To change the item, ask your person.' }, 409);
  // Saying where the listing is live counts as moving to live.
  const held = marketplaceStop(job, moving || (body.type === 'result' && body.listing_url ? 'live' : ''));
  if (held) return json({ error: held.error, reason: held.reason, hint: held.hint }, held.status);
  if (body.type === 'result' && body.listing_url && skipsApproval(job, 'live')) return json({ error: "This item can't have a listing_url before your person approves it.", reason: 'needs-approval' }, 409);
  let outcome = null;
  if (body.type === 'log') {
    if (body.stage) job.stage = String(body.stage);
    addLog(job, body.message ?? '', body.stage || job.stage, 'worker');
  } else if (body.type === 'stage') {
    if (!body.stage) return json({ error: 'stage required' }, 400);
    job.stage = String(body.stage);
    addLog(job, `Stage: ${job.stage}`, job.stage, 'worker');
  } else if (body.type === 'result') {
    const { type, ...fields } = body;
    job.results = { ...(job.results || {}), ...fields };
    if (fields.listing_url) job.listing_url = fields.listing_url;
    addLog(job, `Result: ${Object.keys(fields).join(', ') || 'empty'}`, job.stage, 'worker');
  } else if (body.type === 'channels' || body.type === 'groups') {
    if (job.kind !== 'sell') return json({ error: 'Only sell jobs have places to sell.' }, 400);
    const read = body.type === 'channels' ? readChannels(job, body.channels) : readGroups(job, body.groups);
    if (read.error) return json({ error: read.error, hint: read.hint }, 400);
    job[body.type] = read[body.type];
    addLog(job, body.type === 'channels' ? `Best places to sell it: ${job.channels.map((c) => c.name).join(', ')}` : `Found ${job.groups.length} Facebook group${job.groups.length === 1 ? '' : 's'} to choose from`, job.stage, 'worker');
  } else if (body.type === 'target') {
    const did = reportTarget(job, body);
    if (did.error) return json({ error: did.error, reason: did.reason, hint: did.hint }, did.status);
    const t = did.target;
    if (t.state === 'posted') outcome = [t.id, { posted: job.id }];
    addLog(job, { working: `Working on ${t.name}`, posted: `Posted in ${t.name}`, in_review: `Sent to ${t.name}. A group admin has to approve it`, draft_ready: `Draft filled in on ${t.name}. Stopped at: ${t.stopped_at}`, failed: `${t.name}: ${t.problem}` }[t.state], job.stage, 'worker');
  } else if (body.type === 'question') {
    if (!body.message) return json({ error: 'message required' }, 400);
    job.question = { message: String(body.message).slice(0, 500), field: body.field ? String(body.field).slice(0, 60) : '', ts: new Date().toISOString() };
    addLog(job, `Question for seller: ${job.question.message}`, job.stage, 'worker');
  } else if (body.type === 'inquiry') {
    if (!body.id) return json({ error: 'id required' }, 400);
    job.inquiries = job.inquiries || [];
    const iid = String(body.id).slice(0, 60);
    const ex = job.inquiries.find((q) => q.id === iid);
    const rec = { id: iid, buyer_name: String(body.buyer_name || 'Buyer').slice(0, 80), message: String(body.message || '').slice(0, 2000), draft_reply: String(body.draft_reply || '').slice(0, 2000), status: body.status === 'new' ? 'new' : 'drafted', ts: new Date().toISOString() };
    // Which group the buyer came from, when the bot knows. Only a group this item was posted in counts.
    const from = body.group ? findTarget(job, String(body.group)) : null;
    if (from && from.id.startsWith('group-') && from.post_url) rec.group = from.id;
    if (body.intent) rec.intent = String(body.intent).slice(0, 80);
    if (body.offer_price !== undefined && body.offer_price !== null && body.offer_price !== '' && isFinite(Number(body.offer_price))) rec.offer_price = Number(body.offer_price);
    if (body.pickup_time) rec.pickup_time = String(body.pickup_time).slice(0, 120);
    if (body.pickup_place) rec.pickup_place = String(body.pickup_place).slice(0, 160);
    if (body.deal_stage) rec.deal_stage = String(body.deal_stage).slice(0, 40);
    if (ex) Object.assign(ex, rec); else job.inquiries.push(rec);
    const group = (ex || rec).group; const ref = sha(`${job.id}:${iid}`).slice(0, 16);
    if (group) outcome = [group, { message: ref, offer: (ex || rec).offer_price !== undefined ? ref : undefined }];
    addLog(job, `Buyer message from ${rec.buyer_name}${rec.status === 'new' ? '' : '; reply drafted'}`, job.stage, 'worker');
  } else if (body.type === 'inquiry_sent') {
    const q = (job.inquiries || []).find((x) => x.id === String(body.id));
    if (!q) return json({ error: 'unknown inquiry' }, 404);
    q.status = 'sent'; q.sent_at = new Date().toISOString();
    addLog(job, `Reply sent to ${q.buyer_name}`, job.stage, 'worker');
  } else {
    return json({ error: 'unknown type' }, 400);
  }
  if (moving === 'awaiting_approval' && job.kind === 'sell' && !job.channels) job.channels = recommendChannels(job);
  followStage(job);
  await saveJob(job);
  if (outcome) await noteOutcome(job, ...outcome);
  // The draft is ready: hand back the link to send the person. It is made here, never stored with the item.
  if (moving === 'awaiting_approval' && job.kind === 'sell') return json({ ...job, ...approveLink(job, originOf(req)), next: 'Send approve_url to your person. Do not post until you get the approved event.' });
  return json(job);
}
