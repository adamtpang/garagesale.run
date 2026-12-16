import { markdownFor, notFoundMarkdown } from '../../../lib/agent';
export const dynamic = 'force-dynamic';
// The Markdown version of a page. Middleware sends requests here when they ask for text/markdown.
export async function GET(_req, { params }) {
  const path = `/${(params.path || []).join('/')}`;
  const body = markdownFor(path);
  return new Response(body || notFoundMarkdown(), {
    status: body ? 200 : 404,
    headers: { 'content-type': 'text/markdown; charset=utf-8', vary: 'Accept', 'cache-control': 'public, max-age=0, must-revalidate' },
  });
}
