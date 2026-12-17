// Checks on the words of a group post. Safe to use in the browser, so the page can warn about the same things.

// $28,000, $45.50 or $28k. Also a number that is plainly a price without the sign: "asking 28,000", "28k firm".
const N = '\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:\\s?k\\b)?'; const BARE = `(?<![\\d,.$])(?=\\d{2}|\\d\\s?k)${N}`;
const PRICE = new RegExp(`\\$\\s?${N}|(?<=\\b(?:asking|priced?|usd)(?: price)?(?: is| at| of)?:? )${BARE}|${BARE}(?=\\s?(?:dollars|usd|obo|or best offer|firm)\\b)`, 'gi');
const amount = (m) => Number(m.replace(/[^\d.]/g, '')) * (/k$/i.test(m) ? 1000 : 1);
const prices = (post) => (String(post || '').match(PRICE) || []).map(amount);
// Every price in the post that isn't the item's own.
export const strayPrices = (post, price) => prices(post).filter((n) => price === null || price === undefined || n !== Number(price));
// Swaps the old price for the new one, and leaves every other word alone.
export function reprice(post, from, to) {
  if (from === null || from === undefined || Number(from) === Number(to)) return post;
  return String(post || '').replace(PRICE, (m) => (amount(m) === Number(from) ? `$${Number(to).toLocaleString('en-US')}` : m));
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

const EMAIL = '[^\\s@]+@[^\\s@]+\\.[a-z]{2,}';
const PHONE = '(?<!\\d)(?:\\+?1[ .-]?)?(?:\\(\\d{3}\\)[ .-]?\\d{3}[ .-]?\\d{4}|\\d{3}[ .-]\\d{3}[ .-]?\\d{4}|\\d{6}-\\d{4}|\\d{10})(?!\\d)';
// What a buyer wrote, without their email or phone number. Anyone with an item's id can read it here, and the person
// still sees the whole message where it was sent.
export const hideContact = (s) => String(s || '').replace(new RegExp(EMAIL, 'gi'), '[email hidden]').replace(new RegExp(PHONE, 'g'), '[phone number hidden]');
export function contactIn(post) {
  const s = String(post || '');
  if (new RegExp(EMAIL, 'i').test(s)) return 'an email address';
  if (new RegExp(PHONE).test(s)) return 'a phone number';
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
