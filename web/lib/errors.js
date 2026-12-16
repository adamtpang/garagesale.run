// Every API error has the same shape: { error, code, hint, docs_url }. A route gives the error, and a reason when
// it has one. This fills in the rest, so no route can forget. reason stays as it was, for callers that read it.
export const DOCS_URL = 'https://garagesale.run/docs';

const BY_STATUS = {
  400: ['bad-request', 'Check the request body against the docs.'],
  401: ['unauthorized', 'Check the x-garry-key header. It must hold the garry_key you got when you registered. If it is lost, start again with POST /api/garry/register-request.'],
  402: ['payment-needed', 'Your person can buy more items at https://garagesale.run/connect.'],
  403: ['forbidden', 'This key or sign-in belongs to another account. Use the one that owns the item.'],
  404: ['not-found', 'Check the address and the id. Every endpoint is listed at https://garagesale.run/api/openapi.json.'],
  409: ['conflict', 'Read the item again with GET /api/jobs/{id}. Its stage has probably changed.'],
  410: ['gone', 'This link or request is used up or has expired. Make a new one.'],
  413: ['too-large', 'Send a smaller file.'],
  415: ['wrong-type', 'Send one of the accepted file types.'],
  500: ['server-error', 'This is a fault on our side. Try again in a minute.'],
  502: ['upstream-error', 'A service we depend on failed. Try again in a minute.'],
  503: ['try-again', 'Wait a minute, then try again.'],
};
const REGISTER = 'Use POST /api/garry/register-request and send your person the approve_url, or register with an invite code: {"name": "...", "invite": "inv-..."}.';
const BY_CODE = {
  'beta-full': 'No open seats are left. An invite code from Adam still works: POST /api/garry/register with {"name": "...", "invite": "inv-..."}.',
  'bad-invite': `An invite code works once. Ask for a new one, or go without: ${REGISTER}`,
  'seats-unknown': 'Wait a minute, then send the same request again.',
  'not-your-job': 'Only the account that owns this item can do this. Your person can open the approve_url, or sign in with a link from POST /api/garry/login-link.',
  'needs-approval': 'Send your person the approve_url. Wait for the approved event before posting anything.',
  'no-items-left': 'Your person can buy more items at https://garagesale.run/connect. Nothing was posted.',
  'webhook-not-set': 'Save one first: POST /api/garry/webhook with {"url": "...", "key": "..."}.',
  'idempotency-key-reused': 'Use a new Idempotency-Key for a different job. Reuse one only to retry the same request.',
  'no-owner-key-sent': 'Only the site owner can do this. Send the owner key as the x-owner-key header.',
  'owner-key-does-not-match': 'Only the site owner can do this. The x-owner-key header does not match.',
  'sign-in': 'Your person must be signed in on the site. Get them a link with POST /api/garry/login-link.',
};

export function describeError(data, status) {
  if (status < 400 || !data || typeof data !== 'object' || data.error === undefined) return data;
  const [code, hint] = BY_STATUS[status] || BY_STATUS[status >= 500 ? 500 : 400];
  const c = data.code || data.reason || code;
  return { ...data, code: c, hint: data.hint || BY_CODE[c] || hint, docs_url: data.docs_url || `${DOCS_URL}#errors` };
}
