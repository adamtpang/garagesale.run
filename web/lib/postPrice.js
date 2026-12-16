// True when a post names prices but not the approved one: the draft was written before the person settled it.
// In a file of its own because the browser uses it, and channels.js needs the server.
export function otherPrice(post, approved) {
  const said = (String(post || '').match(/\$\s?\d[\d,]*(?:\.\d+)?/g) || []).map((m) => Number(m.replace(/[^\d.]/g, '')));
  return said.length > 0 && !said.includes(Number(approved));
}
