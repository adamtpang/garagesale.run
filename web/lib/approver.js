// Who may press Approve on an item. An account's item needs that account signed in, or the approve link made for
// that very item. The site owner's own items need the owner key. A bot's key is never enough.
import { canAct, ownerOf, sessionAccount } from './accounts.js';
import { json, ownerGate } from './store.js';
import { linkApproves } from './tokens.js';

// Returns null to go on, or the response to send back.
export async function approvalGate(req, job, token) {
  if (job.test) return null;
  if (!ownerOf(job)) return ownerGate(req);
  const me = await sessionAccount(req);
  if (canAct(job, { sessionAccount: me && me.id }) || linkApproves(job, token)) return null;
  return json({ error: 'Sign in as the account this item belongs to. Ask your Garry for a sign-in link.', reason: 'not-your-job' }, 403);
}
