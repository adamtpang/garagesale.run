import { json } from '../../../lib/store';
import { sessionAccount } from '../../../lib/accounts';
import { itemUsage } from '../../../lib/items';
export const dynamic = 'force-dynamic';
// Who this browser is signed in as, or null. items is { used, free, left }, or null when it couldn't be read.
// ?items=0 skips the item count (three paid Blob list() calls) for callers that only show the name, like the nav.
export async function GET(req) {
  const a = await sessionAccount(req);
  const wantItems = new URL(req.url).searchParams.get('items') !== '0';
  return json({ account: a ? { id: a.id, name: a.name } : null, items: a && wantItems ? await itemUsage(a.id) : null });
}
