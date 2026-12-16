import { json } from '../../../../lib/store';
import { startRequest } from '../../../../lib/register';
import { originOf } from '../../../../lib/tokens';
export const dynamic = 'force-dynamic';

// An agent asks for an account. Nothing is stored and no seat is used until its person presses Approve.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const out = startRequest(body || {}, originOf(req));
  if (out.error) return json({ error: out.error, reason: out.reason }, out.status);
  return json({
    ...out,
    next: 'Send approve_url to your person, and only to them. Keep request_id to yourself. After they approve, GET /api/garry/register-request/{request_id} once to collect your key.',
  }, 201);
}
