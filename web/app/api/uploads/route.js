import { json, newId, uploadImage } from '../../../lib/store';
import { botPrincipal, sessionAccount } from '../../../lib/accounts';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
const MAX_MB = 10;

// Stores one photo and returns its address, to use in POST /api/jobs. Needs a key or a signed-in person, so
// this can't be used as free storage by strangers.
export async function POST(req) {
  const who = (await botPrincipal(req)) || (await sessionAccount(req));
  if (!who) return json({ error: 'A garry_key is needed to upload.' }, 401);
  const form = await req.formData().catch(() => null);
  const file = form && (form.get('image') || form.get('file'));
  if (!file || typeof file === 'string') return json({ error: "Send the photo as multipart form data, in a field named 'image'.", hint: 'For example: curl -F "image=@photo.jpg" -H "x-garry-key: ..." https://garagesale.run/api/uploads' }, 400);
  if (!TYPES.includes(file.type)) return json({ error: `That file type is not accepted: ${String(file.type || 'unknown').slice(0, 60)}.`, hint: `Send one of: ${TYPES.join(', ')}.` }, 415);
  if (file.size > MAX_MB * 1024 * 1024) return json({ error: `The photo is larger than ${MAX_MB} MB.` }, 413);
  try { return json({ url: await uploadImage(newId(), file) }, 201); } catch (e) { return json({ error: 'Could not store the photo just now.' }, 503); }
}
