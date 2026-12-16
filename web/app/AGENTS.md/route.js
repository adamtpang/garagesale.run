import { agentsMd } from '../../lib/agentGuide';
export const dynamic = 'force-static';
export const GET = () => new Response(agentsMd(), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
