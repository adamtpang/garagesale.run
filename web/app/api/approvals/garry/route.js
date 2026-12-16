import { json } from '../../../../lib/store';
import { approveRequest } from '../../../../lib/register';
import { sessionCookie } from '../../../../lib/accounts';
export const dynamic = 'force-dynamic';

// The Approve button on /approve/garry/<token>. Makes the account and signs this browser in to it. Opening the
// link does nothing, so a chat preview or a link scanner can't approve anything.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const out = await approveRequest(body && body.token);
  if (out.error) return json({ error: out.error, reason: out.reason }, out.status);
  const res = json({ ok: true, account: { id: out.account.id, name: out.account.name } });
  res.headers.append('set-cookie', sessionCookie(out.account.id));
  return res;
}
