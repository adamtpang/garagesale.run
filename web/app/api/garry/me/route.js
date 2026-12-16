import { hasJobs, json } from '../../../../lib/store';
import { botPrincipal, hasSignedIn } from '../../../../lib/accounts';
import { webhookState } from '../../../../lib/wake';
import { itemUsage } from '../../../../lib/items';
import { nextSteps } from '../../../../lib/nextSteps';
export const dynamic = 'force-dynamic';
// Lets a Garry check that its key works, see how many items its person has left, and what is still missing.
export async function GET(req) {
  const who = await botPrincipal(req);
  if (!who) return json({ ok: false, error: 'unauthorized' }, 401);
  if (!who.account) return json({ ok: true, account: null, owner_bot: true, webhook: null, items: null, next_steps: [] });
  const [webhook, items, signedIn, hasJob] = await Promise.all([webhookState(who.account), itemUsage(who.account), hasSignedIn(who.account), hasJobs(who.account).catch(() => false)]);
  return json({ ok: true, account: { id: who.account, name: who.name }, owner_bot: false, webhook, items, next_steps: nextSteps({ webhook: webhook.set, signedIn, hasJob }) });
}
