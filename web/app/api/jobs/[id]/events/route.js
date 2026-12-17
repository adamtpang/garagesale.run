import { botPrincipal, canWork, sha } from '../../../../../lib/accounts';
import { getJob, queueAll, addLog, json, redoing } from '../../../../../lib/store';
import { isApproved, skipsApproval, undoesApproval } from '../../../../../lib/newJob';
import { findTarget, followStage, marketplaceStop, placesToAvoid, readChannels, recommendChannels, recost, reportTarget } from '../../../../../lib/channels';
import { historyReady, noteOutcome, notePace, saveReports } from '../../../../../lib/groupStore';
import { MAX_GROUPS, readBrief, readSlate } from '../../../../../lib/slate';
import { markSold, nameOf, recordListing, rowsOf, syncListings, takeDowns } from '../../../../../lib/channelListings';
import { isUp } from '../../../../../lib/platforms';
import { replySent, takeInquiry } from '../../../../../lib/inbox';
import { notePlace, offerUpUsed, placeHistory, saveSnapshot } from '../../../../../lib/listingStore';
import { approveLink, originOf } from '../../../../../lib/tokens';
export const dynamic = 'force-dynamic';

export const POST = redoing(async (req, { params }) => {
  const who = await botPrincipal(req);
  if (!who) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  if (!body || !body.type) return json({ error: 'body must have a type' }, 400);
  let job = await getJob(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  if (!canWork(job, who)) return json({ error: 'This job belongs to another account.' }, 403);
  const moving = body.type === 'log' || body.type === 'stage' ? String(body.stage || '') : '';
  if (moving && skipsApproval(job, moving)) return json({ error: `This item can't move to ${moving} before your person approves it.`, reason: 'needs-approval', ...(job.stage === 'awaiting_approval' ? approveLink(job, originOf(req)) : {}) }, 409);
  if (moving && undoesApproval(job, moving)) return json({ error: 'This item is already approved.', reason: 'already-approved', hint: 'Go on with the approved event. To change the item, ask your person.' }, 409);
  // Saying where the listing is live counts as moving to live.
  const held = marketplaceStop(job, moving || ((body.type === 'result' && body.listing_url) || (body.type === 'channel_listing' && body.status === 'live' && body.platform === 'facebook_marketplace' && !job.listing_url) ? 'live' : ''));
  if (held) return json({ error: held.error, reason: held.reason, hint: held.hint }, held.status);
  if (body.type === 'result' && body.listing_url && skipsApproval(job, 'live')) return json({ error: "This item can't have a listing_url before your person approves it.", reason: 'needs-approval' }, 409);
  let outcome = null; let wentOut = false; let work = []; let buyer = null; let soldOn = null; let answerWith = {};
  syncListings(job); const wereUp = new Set(rowsOf(job).filter(isUp).map((r) => r.id));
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
  } else if (body.type === 'brief' || body.type === 'channels') {
    if (job.kind !== 'sell') return json({ error: 'Only sell jobs have places to sell.' }, 400);
    if (body.type === 'channels') job.offerup_used = await offerUpUsed(job);
    const read = body.type === 'channels' ? readChannels(job, body.channels, await placeHistory(job.owner)) : readBrief(job, body.brief);
    if (read.error) return json({ error: read.error, hint: read.hint }, 400);
    job[body.type] = read[body.type];
    addLog(job, body.type === 'channels' ? `Best places to sell it: ${job.channels.map((c) => c.name).join(', ')}` : `Who would buy it: ${job.brief.buyer_personas.map((p) => p.who).join(', ')}`, job.stage, 'worker');
  } else if (body.type === 'groups') {
    if (job.kind !== 'sell') return json({ error: 'Only sell jobs have places to sell.' }, 400);
    if (!job.brief) return json({ error: 'Send the item brief first.', reason: 'brief-first', hint: 'Post {"type": "brief", "brief": {...}}: who would buy it, and whether it can be shipped.' }, 409);
    if (!Array.isArray(body.groups) || !body.groups.length || body.groups.length > MAX_GROUPS) return json({ error: `groups must be a list of 1 to ${MAX_GROUPS} groups.`, hint: 'Send the ones that fit best, with what you saw on each page and a draft.' }, 400);
    if (!historyReady()) return json({ error: 'The Group Directory is off: the server has no secret set.', reason: 'directory-off' }, 503);
    let saved;
    // What the bot saw goes into the directory first, so the slate is built from the same facts every item gets.
    try { saved = await saveReports(who.account, body.groups, { dry: !!job.test }); } catch (e) { return json({ error: 'Could not save the groups just now.' }, 503); }
    if (saved.error) return json({ error: saved.error, hint: saved.hint, reason: saved.reason }, saved.status || 400);
    // Saving took a while. The person may have pressed Approve meanwhile, so carry on from the item as it is now.
    job = await getJob(params.id);
    if (!job) return json({ error: 'not found' }, 404);
    const slate = readSlate(job, body.groups, new Map(saved.groups.map((g) => [g.id, g])));
    if (slate.error) return json({ error: slate.error, hint: slate.hint, reason: slate.reason }, 400);
    job.groups = slate.groups; job.groups_left_out = slate.left_out;
    const n = job.groups.length;
    addLog(job, `${n ? `Found ${n} Facebook group${n === 1 ? '' : 's'} to choose from` : 'Found no Facebook groups that fit'}${slate.left_out.length ? `. Left out ${slate.left_out.length}` : ''}`, job.stage, 'worker');
  } else if (body.type === 'target') {
    const was = (findTarget(job, String(body.target || '')) || {}).state;
    const did = reportTarget(job, body);
    if (did.error) return json({ error: did.error, reason: did.reason, hint: did.hint }, did.status);
    const t = did.target;
    // The gap between two items' posts counts from when the post really went out, which can be long after it was sent to Garry.
    wentOut = t.id.startsWith('group-') && was !== 'in_review' && ['posted', 'in_review'].includes(t.state);
    if (t.state === 'posted') outcome = [t.id, { posted: job.id }];
    addLog(job, { working: `Working on ${t.name}`, posted: `Posted in ${t.name}`, in_review: `Sent to ${t.name}. A group admin has to approve it`, draft_ready: `Draft filled in on ${t.name}. Stopped at: ${t.stopped_at}`, failed: `${t.name}: ${t.problem}` }[t.state], job.stage, 'worker');
  } else if (body.type === 'question') {
    if (!body.message) return json({ error: 'message required' }, 400);
    job.question = { message: String(body.message).slice(0, 500), field: body.field ? String(body.field).slice(0, 60) : '', ts: new Date().toISOString() };
    addLog(job, `Question for seller: ${job.question.message}`, job.stage, 'worker');
  } else if (body.type === 'channel_listing') {
    if (job.kind !== 'sell') return json({ error: 'Only sell jobs have listings.' }, 400);
    const did = recordListing(job, body);
    if (did.error) return json({ error: did.error, reason: did.reason, hint: did.hint }, did.status);
    const r = did.row;
    if (did.sold && !job.sold) {
      work = markSold(job, { from: r.target, on: r.id, by: 'garry' });
      soldOn = r; if (r.platform === 'facebook_group') outcome = [r.target, { sale: job.id }];
      addLog(job, `${nameOf(r)} shows it sold`, job.stage, 'worker');
    } else addLog(job, r.sync_error ? `${nameOf(r)}: ${r.sync_error}` : did.looked ? `Checked ${nameOf(r)}` : `${nameOf(r)}: ${r.status.replace('_', ' ')}`, job.stage, 'worker');
    // Kept before the item is saved, so last_synced_at never claims a look that left no record.
    if (did.looked) { try { await saveSnapshot(job, r); } catch (e) { return json({ error: 'Could not save what you saw just now.' }, 503); } }
    answerWith = { channel_listing: r };
  } else if (body.type === 'inquiry') {
    const got = takeInquiry(job, body);
    if (got.error) return json({ error: got.error, reason: got.reason, hint: got.hint }, got.status);
    const q = got.inquiry; const ref = sha(`${job.id}:${q.id}`).slice(0, 16);
    buyer = q;
    // Which group the buyer came from, when the bot knows. Only a group this item was posted in counts.
    if (q.group) outcome = [q.group, { message: ref, offer: q.offer_price !== undefined ? ref : undefined }];
    if (got.news) addLog(job, `Buyer ${q.kind || 'message'} from ${q.buyer_name}${q.status === 'new' ? '' : '; reply drafted'}`, job.stage, 'worker');
    answerWith = { inquiry: q };
  } else if (body.type === 'inquiry_sent') {
    const q = replySent(job, body.id);
    if (!q) return json({ error: 'unknown inquiry' }, 404);
    addLog(job, `Reply sent to ${q.buyer_name}`, job.stage, 'worker');
  } else {
    return json({ error: 'unknown type' }, 400);
  }
  if (moving === 'awaiting_approval' && job.kind === 'sell' && !job.channels) { job.offerup_used = await offerUpUsed(job); job.channels = recommendChannels(job, await placeHistory(job.owner)); }
  // Worked out again each time, since the title, the price and the brief can change.
  if (job.channels) { recost(job); job.avoid = placesToAvoid(job); }
  followStage(job);
  syncListings(job);
  // A post that was already on its way when the item sold still has to come down.
  work = [...work, ...takeDowns(job)];
  await queueAll(job, work);
  // The report is saved, so a fault here must not make Garry report it again.
  if (wentOut) { try { await notePace(job); } catch (e) { console.error('pace not saved', e && e.message); } }
  if (outcome) await noteOutcome(job, ...outcome);
  for (const r of rowsOf(job)) if (isUp(r) && !wereUp.has(r.id)) await notePlace(job, r.platform, { listed: true });
  if (soldOn) await notePlace(job, soldOn.platform, { sale: true });
  if (buyer && buyer.platform) await notePlace(job, buyer.platform, { buyer: buyer.id, offer: buyer.offer_price !== undefined ? buyer.id : undefined });
  // The draft is ready: hand back the link to send the person. It is made here, never stored with the item.
  if (moving === 'awaiting_approval' && job.kind === 'sell') return json({ ...job, ...approveLink(job, originOf(req)), next: 'Send approve_url to your person. Do not post until you get the approved event.' });
  // Groups found after the listing was approved: a link to the slate, for the person.
  if (body.type === 'groups' && isApproved(job) && job.groups.length) return json({ ...job, ...approveLink(job, originOf(req)), next: 'Send approve_url to your person so they can tick the groups they want. Post in none of them until you get a target_approved event.' });
  return json({ ...job, ...answerWith });
});
