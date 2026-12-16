// Copies the shared parts of web/lib/agentGuide.js into docs/GARRY.md, between its markers, so the two never differ.
//   node web/scripts/sync-garry.mjs
import fs from 'fs';
import { SHARED } from '../lib/agentGuide.js';

export function fill(md) {
  let out = md;
  for (const [name, text] of Object.entries(SHARED)) {
    const a = `<!-- shared:${name} -->`; const b = `<!-- /shared:${name} -->`;
    const i = out.indexOf(a); const j = out.indexOf(b);
    if (i < 0 || j < i) throw new Error(`docs/GARRY.md has no ${a} ... ${b}`);
    out = `${out.slice(0, i + a.length)}\n${text}\n${out.slice(j)}`;
  }
  return out;
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const file = new URL('../../docs/GARRY.md', import.meta.url);
  fs.writeFileSync(file, fill(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')));
  console.log('docs/GARRY.md is up to date');
}
