// The OpenAPI 3.1 document, made from the endpoint list.
import { ENDPOINTS, TAGS } from './endpoints.js';

const SECURITY = { garry: [{ garryKey: [] }], session: [{ session: [] }], owner: [{ ownerKey: [] }], worker: [{ workerKey: [] }], stripe: [{ stripeSignature: [] }], none: [] };
const MEANS = { 400: 'The request is missing something or is not valid.', 401: 'The key or sign-in is missing or wrong.', 402: 'No items are left on this account.', 403: 'Not allowed for this account, or no open seat is left.', 404: 'There is nothing with this id.', 409: 'The item is not in a state that allows this.', 410: 'Used up or expired.', 413: 'Too large.', 415: 'File type not accepted.', 500: 'A fault on our side.', 502: 'A service we depend on failed.', 503: 'Try again in a minute.' };
const typeOf = (v) => {
  if (Array.isArray(v)) return { type: 'array', items: v.length ? typeOf(v[0]) : {} };
  if (v === null) return {};
  if (typeof v === 'object') return { type: 'object', properties: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeOf(x)])) };
  return { type: typeof v };
};
const id = (e) => `${e.m.toLowerCase()}${e.p.replace(/^\/api/, '').replace(/[{}]/g, '').split(/[/.-]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('')}`;

function operation(e) {
  const op = { operationId: id(e), tags: [e.tag], summary: e.s, description: [e.d, e.note].filter(Boolean).join(' '), security: SECURITY[e.auth] };
  const params = [...e.p.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
  for (const [name, example] of Object.entries(e.query || {})) params.push({ name, in: 'query', required: name === 'recent', schema: { type: 'string' }, example });
  if (e.idem) params.push({ name: 'Idempotency-Key', in: 'header', required: false, description: 'Any unique text of up to 200 characters. Repeat it only to retry the same request.', schema: { type: 'string', maxLength: 200 } });
  if (params.length) op.parameters = params;
  if (e.req) {
    const schema = { ...typeOf(e.req), ...(e.need && e.need.length ? { required: e.need } : {}) };
    if (e.props) schema.properties = { ...schema.properties, ...e.props };
    if (e.open) schema.additionalProperties = true;
    op.requestBody = { required: true, content: { 'application/json': { schema, example: e.req } } };
  }
  if (e.form) op.requestBody = { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['image'], properties: Object.fromEntries(Object.keys(e.form).map((k) => [k, k === 'image' ? { type: 'string', contentMediaType: 'application/octet-stream' } : { type: 'string' }])) } } } };
  op.responses = { [e.ok || 200]: e.image ? { description: 'The image.', content: { 'image/*': { schema: { type: 'string', contentMediaType: 'image/*' } } } } : { description: 'Done.', content: { 'application/json': { schema: typeOf(e.res), example: e.res } } } };
  if (e.idem) op.responses[200] = { description: 'A retry: the first item, not a new one.', content: { 'application/json': { schema: { type: 'object' }, example: { id: e.res.id, kind: 'sell', stage: 'researching', replayed: true } } } };
  for (const s of e.errs) op.responses[s] = { description: MEANS[s], content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
  return op;
}

export function openapi(site) {
  const paths = {};
  for (const e of ENDPOINTS) (paths[e.p] = paths[e.p] || {})[e.m.toLowerCase()] = operation(e);
  return {
    openapi: '3.1.0',
    info: { title: 'Garage Sale API', version: '1.0.0', summary: "Sell a person's things on Facebook Marketplace, with their approval.", description: `Read ${site}/AGENTS.md first. Never post a listing or message a buyer without an approved, target_approved or reply_approved event.` },
    servers: [{ url: site }],
    externalDocs: { description: 'Guide for agents', url: `${site}/AGENTS.md` },
    tags: Object.entries(TAGS).map(([name, description]) => ({ name, description })),
    paths,
    components: {
      securitySchemes: {
        garryKey: { type: 'apiKey', in: 'header', name: 'x-garry-key', description: 'The garry_key you collected when you registered.' },
        session: { type: 'apiKey', in: 'cookie', name: 'gs_session', description: "The person's signed-in browser." },
        ownerKey: { type: 'apiKey', in: 'header', name: 'x-owner-key', description: 'Held by the site owner.' },
        workerKey: { type: 'apiKey', in: 'header', name: 'x-worker-key', description: "Held by the site owner's bot." },
        stripeSignature: { type: 'apiKey', in: 'header', name: 'stripe-signature', description: 'Made by Stripe.' },
      },
      schemas: { Error: { type: 'object', required: ['error', 'code', 'hint', 'docs_url'], properties: { error: { type: 'string', description: 'What went wrong, in words.' }, code: { type: 'string', description: 'Stable, for your code to check.' }, hint: { type: 'string', description: 'What to do about it.' }, docs_url: { type: 'string', format: 'uri' } }, additionalProperties: true, example: { error: 'unauthorized', code: 'unauthorized', hint: 'Check the x-garry-key header.', docs_url: `${site}/docs#errors` } } },
    },
  };
}
