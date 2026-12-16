import { json, ownerGate } from '../../../../lib/store';
import { adminGate, createInvite } from '../../../../lib/accounts';
export const dynamic = 'force-dynamic';
// The site owner makes a one-time invite code. It works even when the open beta seats are full.
export async function POST(req) {
  const stop = await adminGate(req, ownerGate); if (stop) return stop;
  const body = await req.json().catch(() => ({}));
  return json({ invite: await createInvite(body && body.note) }, 201);
}
