import { NextResponse } from 'next/server';
import { wantsMarkdown, servedAsUsual } from './lib/negotiate';

// Markdown for agents: the same address answers Markdown when the request prefers text/markdown.
// The matcher only fires when the Accept header names text/markdown, so ordinary visits never run this.
export function middleware(req) {
  const { pathname } = req.nextUrl;
  if (servedAsUsual(pathname) || !wantsMarkdown(req.headers.get('accept'))) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = `/md${pathname === '/' ? '' : pathname}`;
  url.search = '';
  return NextResponse.rewrite(url);
}
export const config = { matcher: [{ source: '/((?!api/|_next/|md/).*)', has: [{ type: 'header', key: 'accept', value: '(.*)text/markdown(.*)' }] }] };
