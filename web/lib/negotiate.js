// Decides whether a request should get Markdown instead of HTML. Runs in middleware, so it imports nothing.

// Accept -> [{ type, q, at }]. A range without q counts as 1; a q that isn't a number from 0 to 1 counts as 0.
function ranges(accept) {
  return String(accept || '').split(',').map((part, at) => {
    const [type, ...params] = part.split(';').map((x) => x.trim().toLowerCase());
    const raw = params.find((p) => p.startsWith('q='));
    const q = raw === undefined ? 1 : Number(raw.slice(2) || NaN);
    return { type, q: q >= 0 && q <= 1 ? q : 0, at };
  }).filter((r) => r.type);
}

// True only when text/markdown is named and the client likes it at least as much as HTML. Browsers never name
// it. When both are named with the same weight, the one listed first wins.
export function wantsMarkdown(accept) {
  const all = ranges(accept);
  const md = all.find((r) => r.type === 'text/markdown');
  if (!md || md.q === 0) return false;
  const html = all.find((r) => r.type === 'text/html');
  if (html) return md.q > html.q || (md.q === html.q && md.at < html.at);
  const any = all.find((r) => r.type === 'text/*') || all.find((r) => r.type === '*/*');
  return !any || md.q >= any.q;
}

// Pages about one item, one batch or one sign-in, and files. They have no Markdown version, so they are
// served as usual rather than reported missing.
const AS_USUAL = /^\/(job|batch|deal|enter|approve)\/|^\/deals\/?$|\.[a-z0-9]+$/i;
export const servedAsUsual = (pathname) => AS_USUAL.test(pathname);
