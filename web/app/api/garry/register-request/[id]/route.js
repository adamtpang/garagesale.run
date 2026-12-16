import { json } from '../../../../../lib/store';
import { collectRequest } from '../../../../../lib/register';
export const dynamic = 'force-dynamic';

// The agent collects its key here, once, after its person approved.
export async function GET(_req, { params }) {
  const out = await collectRequest(params.id);
  if (out.error) return json({ error: out.error, reason: out.reason, hint: out.hint }, out.status);
  if (out.status === 'pending') return json({ status: 'pending', expires_at: out.expires_at, retry_after_seconds: 30, next: 'Your person has not approved yet. Ask again when they say they have, or every 30 seconds at most.' });
  return json({
    status: 'approved',
    account: { id: out.account.id, name: out.account.name },
    garry_key: out.key,
    note: 'Save garry_key as a secret now. It is shown only once. Send it as the x-garry-key header. Never print it or put it in a chat.',
    next: 'GET /api/garry/me lists what is left to set up.',
  });
}
