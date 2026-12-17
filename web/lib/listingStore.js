// What is kept about listings outside the item itself.
//   analytics/<listing>/           one small record per look, so an item never carries its own history around.
//   channel-history/<hash>/<place>/  how each place has done for one account. The hash needs the server's secret, as
//   in groupStore.js. Which items and buyers are kept, so the same report twice counts once.
import { sha } from './accounts.js';
import { itemKind } from './channels.js';
import { historyFolder, historyReady } from './groupStore.js';
import { rowsOf, snapshotOf, toCheck } from './channelListings.js';
import { wasUp } from './platforms.js';
import { accountSummaries, changeNewest, getJob, listNewest, readVersions, saveVersioned } from './store.js';

const LOOKS = 30;
export const saveSnapshot = (job, row) => (job.test ? null : saveVersioned(`analytics/${row.id}/`, snapshotOf(job, row)));
// Each listing's last looks, oldest first.
export const listingHistory = (job) => Promise.all(rowsOf(job).filter(wasUp).map(async (r) => ({ channel_listing_id: r.id, platform: r.platform, name: r.name, snapshots: await readVersions(`analytics/${r.id}/`, LOOKS) })));

const folder = (account) => historyFolder(account, 'channel-history');
const add = (list, ref) => (!ref || (list || []).includes(ref) ? list || [] : [...(list || []), ref].slice(-500));
// What happened at one place, added to this account's record. The report itself is already saved, so a fault here is
// left alone rather than making the bot send it again.
export async function notePlace(job, platform, { listed, buyer, offer, sale, unsale }) {
  if (job.test || !platform || !historyReady()) return;
  const ref = (v) => (v ? sha(`${job.id}:${v}`).slice(0, 16) : null);
  try {
    await changeNewest(folder(job.owner), `${platform.replace(/_/g, '-')}/`, (old) => ({ ...(old || {}), platform, listings: add((old || {}).listings, listed && ref('listed')), buyers: add((old || {}).buyers, ref(buyer)), offers: add((old || {}).offers, ref(offer)), sales: add(((old || {}).sales || []).filter((r) => r !== (unsale && ref('sale'))), sale && ref('sale')), updated_at: new Date().toISOString() }));
  } catch (e) { console.error('place history not saved', e && e.message); }
}
// How each place has done for this account: how many, never which.
export async function placeHistory(account) {
  if (!historyReady()) return {};
  try { return Object.fromEntries((await listNewest(folder(account))).map((h) => [h.platform, { listings: h.listings.length, buyers: h.buyers.length, offers: h.offers.length, sales: h.sales.length }])); } catch (e) { return {}; }
}

// OfferUp gives one free car or truck listing a month. True when another of this account's items had it this month.
export async function offerUpUsed(job, at = new Date().toISOString()) {
  if (!['vehicle', 'commercial_vehicle'].includes(itemKind(job))) return false;
  try { return (await accountSummaries(job.owner || null)).some((s) => s.id !== job.id && String(s.offerup_vehicle_at || '').slice(0, 7) === at.slice(0, 7)); } catch (e) { return false; }
}

// The listings a bot should look at now: the items that went longest without a look first, a few at a time, so one
// run still takes only minutes.
export async function checkIn(account, limit = 5) {
  const due = (await accountSummaries(account)).filter((s) => s.kind === 'sell' && !s.test && (s.to_check || (s.to_check === undefined && s.stage === 'live' && s.listing_url)));
  due.sort((a, b) => String(a.checked_at || '').localeCompare(String(b.checked_at || '')));
  const items = [];
  for (const s of due.slice(0, limit)) { const job = await getJob(s.id); const listings = job ? toCheck(job) : []; if (listings.length) items.push({ job_id: job.id, title: s.title, sold: !!job.sold, listings, buyers: (job.inquiries || []).map((q) => ({ id: q.id, channel_listing_id: q.channel_listing_id || null, external_thread_id: q.external_thread_id || null, status: q.status })) }); }
  return { items, more: Math.max(0, due.length - limit) };
}
