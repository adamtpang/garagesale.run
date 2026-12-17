// Checks on the words of a group post. Safe to use in the browser, so the page can warn about the same things.

// $28,000, $45.50 or $28k.
const PRICE = /\$\s?\d+(?:,\d{3})*(?:\.\d+)?(?:\s?k\b)?/gi;
const prices = (post) => (String(post || '').match(PRICE) || []).map((m) => Number(m.replace(/[^\d.]/g, '')) * (/k$/i.test(m) ? 1000 : 1));
// Every price in the post that isn't the item's own.
export const strayPrices = (post, price) => prices(post).filter((n) => price === null || price === undefined || n !== Number(price));
// Swaps the old price for the new one, and leaves every other word alone.
export function reprice(post, from, to) {
  if (from === null || from === undefined || Number(from) === Number(to)) return post;
  return String(post || '').replace(PRICE, (m) => (prices(m)[0] === Number(from) ? `$${Number(to).toLocaleString('en-US')}` : m));
}

// The first sentence, as a set of plain words.
const opening = (post) => new Set((String(post || '').trim().split(/(?<=[.!?])\s|\n/)[0] || '').slice(0, 200).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean));
// True when two posts open in nearly the same words, which reads as spam to a group and to Facebook.
export function sameOpening(a, b) {
  const x = opening(a); const y = opening(b);
  if (!x.size || !y.size) return false;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) >= 0.7;
}

export function contactIn(post) {
  const s = String(post || '');
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(s)) return 'an email address';
  if (/(?:\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/.test(s)) return 'a phone number';
  if (/\b\d{1,5}\s+(?:[NSEW]\.?\s+)?[A-Z][\w.]*(?:\s+[A-Z][\w.]*)?\s+(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Ct|Court|Way|Cir|Circle)\b/.test(s)) return 'a street address';
  return null;
}

// Claims a buyer would rely on. Each is allowed only when the person said it too.
const CLAIMS = [
  ['a clean title', /\bclean title\b/i],
  ['no accidents', /\b(?:no|never in an?|zero) accidents?\b|\baccident[- ]free\b/i],
  ['working AC', /\b(?:cold|working|ice[- ]cold) a\/?c\b|\ba\/?c (?:works|blows|is cold|runs)\b/i],
  ['how it runs', /\bruns (?:and drives )?(?:great|well|good|perfect\w*|strong|excellent|like new|smooth\w*)\b/i],
  ['that it works', /\b(?:works (?:great|well|perfect\w*|like new)|fully functional|fully working|tested and working|no issues|no problems)\b/i],
  ['perfect condition', /\b(?:flawless|mint|pristine|perfect condition|like new|brand new|never used)\b/i],
  ['one owner', /\b(?:one|single|1)[- ]owner\b/i],
  ['its upkeep', /\b(?:well maintained|well[- ]kept|maintained|fully serviced|low miles|low mileage)\b/i],
];
const DENIED = /\b(?:no|not|isn't|isnt|without|don't know|dont know|unknown|unsure|never had)\b[^.,;\n]{0,20}$/i;
// said: the person's own words. Returns what the post claims that they never said.
export function unbackedClaims(post, said) {
  const own = String(said || '');
  return CLAIMS.filter(([, re]) => {
    if (!String(post || '').split(/(?<=[.!?])\s|\n/).some((s) => re.test(s) && !/\bphotos? shows?\b/i.test(s))) return false;
    const m = re.exec(own);
    return !m || DENIED.test(own.slice(0, m.index));
  }).map(([name]) => name);
}
