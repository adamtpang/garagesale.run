// Group posts go out one at a time, with a gap between them. Safe to use in the browser.
export const GROUP_GAP_MINUTES = 30;
const time = (v) => { const n = Date.parse(v || ''); return Number.isFinite(n) ? n : 0; };

// When the next group post may go out, in ms, counted from the last thing that happened with any other group.
// 0 means now. A post that never reported back holds the rest up for one gap, not forever.
// after: until when a group post for another of the person's items holds these up, if one does.
export function nextGroupAt(groups, exceptId, after) {
  let last = 0;
  for (const g of groups || []) {
    if (g.id === exceptId || g.state === 'proposed' || g.state === 'waiting') continue;
    last = Math.max(last, time(g.released_at), time(g.approved_at), time(g.updated_at));
  }
  return Math.max(last ? last + GROUP_GAP_MINUTES * 60000 : 0, time(after));
}
// The approved group whose turn is next: the one approved first.
export const nextWaiting = (groups) => (groups || []).filter((g) => g.state === 'waiting').sort((a, b) => time(a.approved_at) - time(b.approved_at))[0] || null;
