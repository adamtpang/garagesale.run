import { readOnce } from '../../../../lib/kv';
import { getJobCached, validId, json } from '../../../../lib/store';
export const dynamic = 'force-dynamic';
export async function GET(_req, { params }) {
  if (!validId(params.id)) return json({ error: 'bad id' }, 400);
  // A batch is written once under a random id, so it is read by its fixed URL rather than a paid list().
  const b = await readOnce(`batches/${params.id}.json`);
  if (!b) return json({ error: 'not found' }, 404);
  const jobs = await Promise.all(b.job_ids.map(async (id) => {
    const j = await getJobCached(id).catch(() => null);
    if (!j) return { id, stage: 'unknown' };
    const R = j.results || {};
    return { id, stage: j.stage, image_url: j.image_url, title: (R.listing && R.listing.title) || (R.identification && R.identification.name) || '', price: (R.listing && R.listing.price) ?? (R.price && R.price.recommended), listing_url: j.listing_url, test: !!j.test };
  }));
  return json({ ...b, jobs });
}
