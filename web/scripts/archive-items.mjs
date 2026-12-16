// Archives every sell item of the site owner's except the ones named. Asks for the owner key without showing it,
// lists what would happen, and goes ahead only after you type yes.
//   node web/scripts/archive-items.mjs --keep "box truck" [--site https://garagesale.run]
//   node web/scripts/archive-items.mjs --keep-ids id1,id2
//   node web/scripts/archive-items.mjs --restore id1,id2
import readline from 'readline';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] || '' : ''; };
const ids = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);
const site = arg('site') || 'https://garagesale.run';
const restore = ids(arg('restore')); const keep = arg('keep'); const keepIds = ids(arg('keep-ids'));
if (!restore.length && !keep && !keepIds.length) { console.error('Say what to keep, for example: --keep "box truck"'); process.exit(1); }

const ask = (q, hidden) => new Promise((done) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  if (hidden) { let shown = false; rl._writeToOutput = (s) => { if (!shown) { process.stdout.write(s); shown = true; } }; }
  rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); done(a.trim()); });
});
const key = await ask('Paste the owner key (it will not show), then press Enter: ', true);
const want = restore.length ? { restore } : { keep: keep ? [keep] : [], keep_ids: keepIds };
const call = async (confirm) => {
  const r = await fetch(`${site}/api/admin/archive`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-owner-key': key }, body: JSON.stringify({ ...want, confirm }),
  });
  return { status: r.status, j: await r.json().catch(() => ({})) };
};
const show = (t, a) => { console.log(`\n${t} (${a.length})`); a.forEach((x) => console.log(`  ${x.id}  ${String(x.stage).padEnd(18)} ${x.title}`)); };

const first = await call(false);
if (first.status !== 200) {
  console.error(`\n${first.j.error || `The site answered ${first.status}.`}`);
  if (first.j.items) show('Items found', first.j.items);
  process.exit(1);
}
if (!restore.length) show('Stays', first.j.kept);
const todo = first.j.archive || first.j.restore || [];
show(restore.length ? 'Will be restored' : 'Will be archived', todo);
// Nothing left to hide, but an earlier run may have stopped before it cleared the bot's queue. This finishes it.
if (!todo.length) {
  const last = restore.length ? { status: 200, j: {} } : await call(true);
  if (last.status === 200) process.exit(0);
  console.error(last.j.error || `The site answered ${last.status}.`);
  process.exit(1);
}
if ((await ask('\nType yes to go ahead: ')) !== 'yes') { console.log('Stopped. Nothing changed.'); process.exit(0); }
for (;;) {
  const { status, j } = await call(true);
  if (status !== 200) { console.error(j.error || `The site answered ${status}.`); process.exit(1); }
  console.log(`Done: ${j.done}. Left: ${j.remaining}.${j.failed.length ? ` Failed: ${j.failed.join(', ')}` : ''}`);
  if (!j.remaining || !j.done) process.exit(j.remaining ? 1 : 0);
}
