import { botPrincipal } from '../../../lib/accounts';
import { checkIn, placeHistory } from '../../../lib/listingStore';
import { json } from '../../../lib/store';
export const dynamic = 'force-dynamic';
// The listings the calling bot should look at now, the ones left longest first, and how each place has done so far.
export async function GET(req) {
  const who = await botPrincipal(req);
  if (!who) return json({ error: 'unauthorized' }, 401);
  try { const [due, places] = await Promise.all([checkIn(who.account || null), placeHistory(who.account || null)]); return json({ ...due, places }); } catch (e) { return json({ error: 'Could not read the listings just now.' }, 503); }
}
