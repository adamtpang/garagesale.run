import { markSignedIn, redeemLoginCode, sessionCookie } from '../../../lib/accounts';
import { json } from '../../../lib/store';
export const dynamic = 'force-dynamic';
// Signs a browser in with a one-time code from Garry. POST only: the code is used up here, and only when the
// person presses the button on /enter/<code>. Opening the link (a chat preview, a scanner, a prefetch) is a GET
// to that page and uses nothing up.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const account = await redeemLoginCode(body && body.code);
  if (!account) return json({ ok: false, error: 'That sign-in link was already used or has expired.', hint: 'Ask Garry for a new one: POST /api/garry/login-link.' }, 410);
  await markSignedIn(account.id).catch(() => null);
  const res = json({ ok: true, account: { id: account.id, name: account.name } });
  res.headers.append('set-cookie', sessionCookie(account.id));
  return res;
}
