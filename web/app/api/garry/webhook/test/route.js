import { json } from '../../../../../lib/store';
import { botPrincipal } from '../../../../../lib/accounts';
import { testWebhook } from '../../../../../lib/wake';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Sends a sample event to the webhook this account saved, and reports the status that came back.
export async function POST(req) {
  const who = await botPrincipal(req);
  if (!who || !who.account) return json({ error: 'A garry_key is needed.' }, 401);
  const out = await testWebhook(who.account);
  if (out.error) return json({ error: out.error, reason: out.reason }, out.status);
  return json({ ...out, note: out.ok ? 'Your webhook answered. The sample had event "test": do no work for it.' : 'Your webhook did not accept the sample. Check the url and key you saved. Work still waits in GET /api/pending.' });
}
