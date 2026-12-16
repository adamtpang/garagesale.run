import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
const { wantsMarkdown, servedAsUsual } = await import('./negotiate.js');
const { SITE, PAGES, markdownFor, notFoundMarkdown, llmsTxt, jsonLd } = await import('./agent.js');
const { API_DOCS, apiDocsMarkdown } = await import('./apiDocs.js');
const app = path.join(process.cwd(), 'app');

test('Markdown is chosen only when text/markdown is named and wanted at least as much as HTML', () => {
  for (const a of ['text/markdown', 'Text/Markdown', 'text/markdown, text/html;q=0.9, */*;q=0.8', 'text/markdown, text/html', 'text/markdown, */*', 'text/html;q=0.5, text/markdown;q=0.8', 'text/markdown;charset=utf-8']) assert.equal(wantsMarkdown(a), true, a);
  for (const a of ['', null, '*/*', 'text/*', 'text/html', 'text/html, text/markdown', 'text/html, text/markdown;q=0.5', 'text/markdown;q=0', 'text/markdown;q=0, */*', 'text/markdown;q=0.1, */*;q=0.8', 'text/markdown;q=junk', 'text/markdownish', 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8']) assert.equal(wantsMarkdown(a), false, String(a));
});

test('item, batch and sign-in pages, and files, are never answered with a Markdown 404', () => {
  for (const p of ['/job/abc123', '/batch/abc123', '/deal/feed/0', '/enter/abc', '/deals', '/llms.txt', '/sitemap.xml', '/items/chair.jpg']) assert.equal(servedAsUsual(p), true, p);
  for (const p of ['/', '/connect', '/docs', '/no-such-page', '/jobs', '/dealsx']) assert.equal(servedAsUsual(p), false, p);
});

test('every listed page exists in the app and has real Markdown', () => {
  for (const p of PAGES) {
    const dir = p.path.startsWith('/example/') ? 'example/[slug]' : p.path.slice(1);
    assert.ok(fs.existsSync(path.join(app, dir, 'page.js')), `${p.path} has a page`);
    const md = markdownFor(p.path);
    assert.match(md, /^# \S/);
    assert.ok(md.length > 200, `${p.path} says something`);
    if (p.index) assert.match(p.updated, /^\d{4}-\d\d-\d\d$/);
  }
  assert.equal(markdownFor('/no-such-page'), null);
});

test('the 404 text explains itself and links onward', () => {
  const t = notFoundMarkdown();
  assert.match(t, /404/);
  for (const l of ['/llms.txt', '/docs', '/sitemap.xml']) assert.ok(t.includes(`(${SITE}${l})`), l);
});

test('llms.txt follows its format: one title, a summary, then sections that are only link lists', () => {
  const t = llmsTxt();
  assert.equal(t.split('\n').filter((l) => /^# /.test(l)).length, 1);
  assert.match(t, /^# Garage Sale\n\n> .+\n\n/);
  assert.match(t, /\n## When to use Garage Sale\n/);
  assert.equal(/^###/m.test(t), false);
  const own = [...t.matchAll(/\]\(https:\/\/garagesale\.run([^)]*)\)/g)].map((m) => m[1]);
  for (const p of own) assert.ok(PAGES.some((x) => x.path === p), `${p} is a real page`);
});

test('every endpoint in the API docs is a real route that handles that method', () => {
  const listed = API_DOCS.sections.flatMap((s) => s.endpoints || []);
  assert.ok(listed.length >= 10);
  for (const [e] of listed) {
    const [method, p] = e.split(' ');
    const src = fs.readFileSync(path.join(app, p.slice(1).replace('{id}', '[id]'), 'route.js'), 'utf8');
    assert.match(src, new RegExp(`export async function ${method}\\b`), e);
    assert.ok(apiDocsMarkdown().includes(`\`${e}\``));
  }
});

test('structured data states only what is public, and offers the paid pack only once paying is on', () => {
  const of = (ld, t) => ld.find((x) => x['@type'] === t);
  const off = jsonLd();
  assert.equal(of(off, 'WebApplication').offers.length, 1);
  assert.equal(of(off, 'WebApplication').offers[0].price, '0');
  assert.equal(of(jsonLd({ paying: true, pack: { items: 100, price: 10 } }), 'WebApplication').offers[1].price, '10');
  const org = of(off, 'Organization');
  assert.equal(org.url, `${SITE}/`);
  assert.equal(/"(email|telephone|address)"/.test(JSON.stringify(off)), false, 'no private contact details until Adam gives public ones');
});
