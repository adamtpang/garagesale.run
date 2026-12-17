// Where the Group Directory is kept. Every stored file here can be read by anyone who has its address, so:
//   group-facts/<group>/       shared facts about public groups. Nothing about who reported them.
//   group-history/<hash>/<group>/  one account's history. The hash needs the server's secret, so an account id
//   (which anyone with an item's id can see) doesn't lead to it. Changing that secret starts histories afresh.
import { sessionSecret } from './accounts.js';
import { MAX_PER_ACCOUNT, groupKey, mergeFacts, mergeHistory, readReport, searchGroups, tally } from './groupDirectory.js';
import { findTarget } from './channels.js';
import { GROUP_GAP_MINUTES } from './pacing.js';
import { changeNewest, listNewest, readNewest, saveNewest } from './store.js';
import { derive } from './tokens.js';

const FACTS = 'group-facts/';
export const historyReady = () => !!sessionSecret();
// account: an account id, or null for the site owner.
export const historyFolder = (account, kind = 'group-history') => `${kind}/${derive(kind, account || 'owner', 32)}/`;

export async function findGroups(account, { q, area, limit }) {
  const [facts, histories] = await Promise.all([listNewest(FACTS), listNewest(historyFolder(account))]);
  return searchGroups({ facts, histories, q, area, limit });
}

// Saves a bot's reports. All of them are checked first, so a bad one saves nothing.
// dry: for a test item, which must leave no trace in the directory.
export async function saveReports(account, raw, { dry = false } = {}) {
  const byId = new Map();
  for (const r of raw) { const x = readReport(r); if (x.error) return x; byId.set(x.facts.id, x); }
  const reports = [...byId.values()];
  const folder = historyFolder(account);
  const known = new Set((await listNewest(folder)).map((h) => h.id));
  const fresh = reports.filter((r) => !known.has(r.facts.id)).length;
  if (fresh && known.size + fresh > MAX_PER_ACCOUNT) return { error: `This account already follows ${known.size} groups, and ${MAX_PER_ACCOUNT} is the most.`, hint: 'Update the groups you already know.', reason: 'too-many-groups', status: 409 };
  const groups = await Promise.all(reports.map(async ({ facts, join_status }) => {
    // Shared only when a bot saw that the group is public. Anything else stays with this account.
    const saved = await changeNewest(FACTS, `${facts.id}/`, (old) => (facts.visibility === 'public' || (!facts.visibility && old) ? mergeFacts(old, facts) : null), { dry });
    const shared = !!saved;
    const h = await changeNewest(folder, `${facts.id}/`, (old) => mergeHistory(old, { name: facts.name, url: facts.url, join_status, facts: shared ? null : facts, checked: true }), { dry });
    return { ...(saved || h.facts), shared, yours: tally(h) };
  }));
  return { groups };
}

// Adds what a bot just reported on an item to that account's history. The report itself is already saved, so a
// fault here is left alone rather than making the bot send the report again.
export async function noteOutcome(job, targetId, outcome) {
  const t = findTarget(job, targetId);
  if (job.test || !t || !groupKey(t.url) || !historyReady()) return;
  try {
    const folder = historyFolder(job.owner); const id = groupKey(t.url);
    await changeNewest(folder, `${id}/`, (old) => mergeHistory(old, { name: t.name, url: t.url, ...outcome }));
  } catch (e) { console.error('group history not saved', e && e.message); }
}

// When this account's last group post went out, for any item, so posts for two items keep their distance too.
// Reading it can throw. The caller then refuses, rather than risk two posts close together.
// Returns after, the time to wait for, and number, which goes back to notePace when the post is sent out.
const paceFolder = (account) => `group-pace/${derive('group-pace', account || 'owner', 32)}/`;
export async function heldUntil(job) {
  if (job.test || !historyReady()) return { after: null, number: 0 };
  const { value: last, number } = await readNewest(`${paceFolder(job.owner)}last/`);
  // Groups on this same item are counted from the item itself, so a post that failed can be tried again.
  if (!last || last.job === job.id) return { after: null, number };
  return { after: new Date(Date.parse(last.at) + GROUP_GAP_MINUTES * 60000).toISOString(), number };
}
// With a number, only the first of two items sent out at the same moment gets in. The other throws SaveConflict, and
// on its next try it sees that it has to wait. Without one, a post that already went up is simply noted.
export async function notePace(job, number) {
  if (job.test || !historyReady()) return;
  const last = { job: job.id, at: new Date().toISOString() };
  if (number === undefined) await changeNewest(paceFolder(job.owner), 'last/', () => last); else await saveNewest(paceFolder(job.owner), 'last/', last, number);
}
