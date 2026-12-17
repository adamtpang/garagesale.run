import { syncListings } from '../../../../../lib/channelListings';
import { listingHistory } from '../../../../../lib/listingStore';
import { getJobCached, json } from '../../../../../lib/store';
export const dynamic = 'force-dynamic';
// What Garry saw on each listing over time. A number no one saw is null, never 0.
export async function GET(_req, { params }) {
  const job = await getJobCached(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  try { return json({ listings: await listingHistory(syncListings(job)) }); } catch (e) { return json({ error: 'Could not read the history just now.' }, 503); }
}
