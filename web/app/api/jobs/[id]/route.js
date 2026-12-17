import { syncListings } from '../../../../lib/channelListings';
import { getJobCached, json } from '../../../../lib/store';
export const dynamic = 'force-dynamic';
export async function GET(_req, { params }) {
  const job = await getJobCached(params.id);
  if (!job) return json({ error: 'not found' }, 404);
  // An item from before the listing rows existed gets them worked out here. Nothing is saved.
  return json(syncListings(job));
}
