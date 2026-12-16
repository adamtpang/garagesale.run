import { openapi } from '../../../lib/openapi';
import { SITE } from '../../../lib/agent';
export const dynamic = 'force-static';
export async function GET() {
  return new Response(JSON.stringify(openapi(SITE)), { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' } });
}
