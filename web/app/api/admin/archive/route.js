import { planArchive } from '../../../../lib/archive';
import { dropPending, json, ownerGate, ownerSummaries, setArchived } from '../../../../lib/store';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const PER_CALL = 40;
const brief = (j) => ({ id: j.id, title: j.title || '(untitled)', stage: j.stage, created_at: j.created_at, listing_url: j.listing_url || null });
const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 200) : []);

// Owner key only. Hides the site owner's own items from the app and the API. The jobs and photos are kept, and
// nothing on Facebook changes. Without confirm:true it only reports what it would do.
// Body: { keep?: ["box truck"], keep_ids?: [], kind?: "sell"|"buy", confirm?: true } or { restore: [ids], confirm: true }
export async function POST(req) {
  const stop = ownerGate(req); if (stop) return stop;
  const body = (await req.json().catch(() => null)) || {};
  const restoring = Array.isArray(body.restore);
  const all = await ownerSummaries({ archived: restoring });
  const plan = restoring
    ? { kept: [], archive: all.filter((j) => strings(body.restore).includes(j.id)), unmatched: [] }
    : planArchive(all, { kind: body.kind === 'buy' ? 'buy' : 'sell', keep: strings(body.keep), keepIds: strings(body.keep_ids) });
  if (plan.unmatched.length) return json({ error: `Nothing was archived: no item matches ${plan.unmatched.map((x) => `"${x}"`).join(', ')}.`, reason: 'keep-not-found', items: all.map(brief) }, 409);
  const what = { kept: plan.kept.map(brief), [restoring ? 'restore' : 'archive']: plan.archive.map(brief) };
  if (body.confirm !== true) return json({ dry_run: true, ...what });
  const batch = plan.archive.slice(0, PER_CALL);
  const done = []; const failed = [];
  for (let i = 0; i < batch.length; i += 5) {
    await Promise.all(batch.slice(i, i + 5).map(async (j) => {
      try { ((await setArchived(j, !restoring)) ? done : failed).push(j.id); } catch (e) { failed.push(j.id); }
    }));
  }
  if (!restoring && done.length) await dropPending(done);
  return json({ ok: !failed.length, done: done.length, failed, remaining: plan.archive.length - done.length, kept: what.kept });
}
