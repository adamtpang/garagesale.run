// Which of the owner's items an archive request covers. Pure, so it can be tested without storage.
const text = (j) => [j.title, j.query].filter(Boolean).join(' ').toLowerCase();

// keep: words naming items that must stay, such as "box truck". An item stays when its title has every word.
// Each entry must match something. If one matches nothing, the caller refuses: archiving everything because
// of a typo, or because the item is titled differently, is the mistake this is here to stop.
export function planArchive(items, { kind = 'sell', keep = [], keepIds = [] } = {}) {
  const pool = items.filter((j) => j.kind === kind);
  const kept = new Map();
  const unmatched = [];
  for (const k of keep) {
    const words = String(k).toLowerCase().split(/\s+/).filter(Boolean);
    const hits = words.length ? pool.filter((j) => words.every((w) => text(j).includes(w))) : [];
    if (!hits.length) unmatched.push(k);
    hits.forEach((j) => kept.set(j.id, j));
  }
  for (const id of keepIds) {
    const j = pool.find((x) => x.id === id);
    if (j) kept.set(id, j); else unmatched.push(id);
  }
  return { kept: [...kept.values()], archive: pool.filter((j) => !kept.has(j.id)), unmatched };
}
