// The Approval Slate: which Facebook groups are worth offering for an item, in what order, and with what words.
// Pure, so every rule can be tested. Nothing here approves or posts anything.
import { groupAddress } from './channels.js';
import { ACTIVE_POSTS, groupKey, isActive, plain, standing } from './groupDirectory.js';
import { isApproved } from './newJob.js';
import { contactIn, reprice, sameOpening, strayPrices, unbackedClaims } from './postCheck.js';

export const MAX_GROUPS = 10;
const bad = (error, hint, reason) => ({ error, hint, reason });
const list = (v, n, max) => (Array.isArray(v) ? [...new Set(v.map((x) => plain(x, max)).filter(Boolean))].slice(0, n) : []);

// ---- the item brief: who would buy it, and whether it can be shipped ----
export function readBrief(job, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('brief must be an object.', 'Send ship_class, ship_reason, category, buyer_personas and rings.');
  if (!['local_only', 'shippable', 'unknown'].includes(raw.ship_class)) return bad('ship_class must be local_only, shippable or unknown.', 'local_only when someone has to come and get it. unknown when you are not sure: then ask your person.');
  const people = [];
  for (const p of Array.isArray(raw.buyer_personas) ? raw.buyer_personas.slice(0, 8) : []) {
    const who = plain(p && p.who, 60); const id = plain((p && p.id) || who, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (who && id && !people.some((x) => x.id === id)) people.push({ id, who, cares_about: list(p.cares_about, 8, 40) });
  }
  if (!people.length) return bad('buyer_personas needs at least one kind of buyer.', 'Who would use it: {"id": "contractors", "who": "Contractors", "cares_about": ["payload"]}.');
  const rings = raw.rings && typeof raw.rings === 'object' ? raw.rings : {};
  const skus = (Array.isArray(raw.skus) ? raw.skus.slice(0, 20) : []).map((s) => ({ name: plain(s && s.name, 80), oem: plain(s && s.oem, 40) || null, qty: Number.isInteger(s && s.qty) && s.qty > 0 ? s.qty : null })).filter((s) => s.name);
  // The ZIP comes only from the person's own answer, never from the bot.
  const zip = (job.answers || []).filter((a) => a.field === 'pickup_zip').map((a) => (/\b\d{5}\b/.exec(a.answer) || [])[0]).filter(Boolean).pop() || null;
  const sure = Number(((job.results || {}).identification || {}).confidence);
  return { brief: {
    ship_class: raw.ship_class, ship_reason: plain(raw.ship_reason, 200), category: plain(raw.category, 80), buyer_personas: people, skus, dealer: raw.dealer === true,
    area: plain(job.location, 100) || null, pickup_zip: zip, low_confidence: Number.isFinite(sure) && (sure <= 1 ? sure * 100 : sure) < 60,
    rings: { 1: list(rings[1], 8, 80), 2: list(rings[2], 8, 80), 3: { local_only: 'local', shippable: 'national' }[raw.ship_class] || null },
  } };
}

// ---- does a group cover the pickup area ----
const STATES = { al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california', co: 'colorado', ct: 'connecticut', de: 'delaware', fl: 'florida', ga: 'georgia', hi: 'hawaii', id: 'idaho', il: 'illinois', in: 'indiana', ia: 'iowa', ks: 'kansas', ky: 'kentucky', la: 'louisiana', me: 'maine', md: 'maryland', ma: 'massachusetts', mi: 'michigan', mn: 'minnesota', ms: 'mississippi', mo: 'missouri', mt: 'montana', ne: 'nebraska', nv: 'nevada', nh: 'new hampshire', nj: 'new jersey', nm: 'new mexico', ny: 'new york', nc: 'north carolina', nd: 'north dakota', oh: 'ohio', ok: 'oklahoma', or: 'oregon', pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina', sd: 'south dakota', tn: 'tennessee', tx: 'texas', ut: 'utah', vt: 'vermont', va: 'virginia', wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming' };
const flat = (v) => ` ${String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
// The state after the comma in "Austin, TX" or "Albany, New York", or null.
const stateIn = (place) => { const rest = flat(String(place || '').split(',').slice(1).join(' ')).trim(); return STATES[rest.split(' ')[0]] || Object.values(STATES).find((n) => rest.startsWith(n)) || null; };
// true, false, or null when there is no telling. said: what the bot saw on the group page, for a town the names miss.
export function coversArea(facts, area, said) {
  if (typeof said === 'boolean') return said;
  const [city, rest] = String(area || '').split(','); const region = flat(facts.region);
  if (!flat(city).trim() || (!region.trim() && !flat(facts.name).includes(flat(city)))) return null;
  // Portland, Maine isn't Portland, Oregon.
  const here = stateIn(area); const there = stateIn(facts.region);
  if (here && there && here !== there) return false;
  if (region.includes(flat(city)) || flat(facts.name).includes(flat(city))) return true;
  const state = here || flat(rest).trim();
  if (!state) return null;
  // "Central Texas" covers a Texas city. "Dallas, Texas" doesn't cover Austin.
  let left = region;
  for (const w of [state, Object.keys(STATES).find((k) => STATES[k] === state)]) if (w) left = left.replace(` ${w} `, ' # ');
  return left.includes('#') && !left.replace(/\b(?:north|south|east|west|central|northern|southern|eastern|western|all|of|statewide|state|usa)\b/g, '').replace(/[#\s]/g, '');
}

// ---- is it worth offering ----
// Returns why it is left out, or null when it may be offered. justRead: this bot read the rules for this report.
export function leftOut(facts, brief, { justRead = false, covers = null } = {}, nowMs = Date.now()) {
  const s = standing(facts, nowMs);
  if (s.status === 'blocked' || (s.status === 'check' && !justRead)) return s.why;
  if (brief.dealer && facts.rules.commercial_ok === false) return 'It does not allow dealers.';
  const active = isActive(facts, nowMs);
  if (active === null) return 'No one has counted its recent buyer comments.';
  if (!active) return `It is quiet: fewer than ${ACTIVE_POSTS} sales posts with buyer comments in 14 days.`;
  if (brief.ship_class === 'local_only' && facts.scope !== 'national' && brief.area && covers !== true) return covers === false ? `It doesn't cover ${brief.area}.` : "There is no telling which area it covers.";
  return null;
}
const meetsFormat = (format, draft, price, area) => {
  const asks = [/price/i.test(format) && (price !== null && strayPrices(draft, price).length === 0 && /\$/.test(draft)), /\b(?:city|location|area|town)\b/i.test(format) && flat(draft).includes(flat(String(area || '').split(',')[0]))];
  const asked = [/price/i.test(format), /\b(?:city|location|area|town)\b/i.test(format)];
  return asked.some(Boolean) && asked.every((on, i) => !on || asks[i]);
};
// 0 to 100. Member count is shown to the person, but it is not worth any points: a big quiet group sells nothing.
export function scoreGroup(facts, { brief, ring, persona, draft = '', price = null, covers = null, yours = {} }) {
  const about = flat([facts.name, ...(facts.tags || [])].join(' ')); const loose = flat(brief.category).trim().split(' ').some((w) => w.length > 3 && about.includes(w));
  const posts = (facts.activity || {}).posts_with_buyer_comments_14d || 0;
  const fits = (brief.ship_class === 'local_only' && facts.scope !== 'national' && covers === true) || (brief.ship_class === 'shippable' && facts.scope === 'national');
  return (persona ? 40 : ring === 1 ? 25 : loose ? 10 : 0)
    + Math.min(25, posts * 5)
    + (fits ? 15 : 0)
    + (facts.rules && facts.rules.required_format && meetsFormat(facts.rules.required_format, draft, price, brief.area) ? 10 : 0)
    + Math.min(10, (yours.sales || 0) * 4 + (yours.offers || 0) * 2 + (yours.dms || 0));
}

// The only price a draft may name: the one the person approved, or else the one the research recommends.
export function slatePrice(job) {
  const R = job.results || {}; const n = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return n(job.approved_price) ?? (isApproved(job) ? n((R.listing || {}).price) : null) ?? n((R.price || {}).recommended) ?? n((R.listing || {}).price);
}
// The person's own words about the item. The listing counts once they have approved it.
const saidBy = (job) => { const L = isApproved(job) ? (job.results || {}).listing || {} : {}; return [job.notes, ...(job.answers || []).map((a) => `${a.field === 'pickup_zip' ? '' : a.answer}`), L.title, L.description, L.condition].filter(Boolean).join('.\n'); };

// Builds the slate from the groups a bot proposes. known: facts and this account's history, by group key.
export function readSlate(job, raw, known, nowMs = Date.now()) {
  const brief = job.brief; const price = slatePrice(job); const said = saidBy(job);
  const before = new Map((job.groups || []).map((g) => [g.id, g])); const seen = new Set(); const rows = []; const out = [];
  const kept = (job.groups || []).filter((g) => g.state !== 'proposed');
  for (const g of raw) {
    const a = groupAddress(g.url); const id = `group-${a.slug.toLowerCase()}`; const { yours, shared, ...facts } = known.get(groupKey(a.url));
    if (seen.has(id)) continue;
    seen.add(id);
    const old = before.get(id);
    if (old && old.state !== 'proposed') continue;
    const persona = g.persona ? brief.buyer_personas.find((p) => p.id === String(g.persona)) : null;
    if (g.persona && !persona) return bad(`${facts.name}: there is no buyer called ${plain(g.persona, 40)} in the brief.`, `Use one of: ${brief.buyer_personas.map((p) => p.id).join(', ')}. Or leave persona out.`);
    const covers = coversArea(facts, brief.area, g.covers_pickup);
    const why = leftOut(facts, brief, { justRead: !!g.rules && g.rules.for_sale_allowed === true, covers }, nowMs);
    if (why) { out.push({ name: facts.name, url: facts.url, why }); continue; }
    const ring = persona ? 2 : g.ring === 2 ? 2 : 1;
    const style = facts.rules.post_style || (ring === 2 ? 'native' : 'marketplace_crosspost');
    const L = (job.results || {}).listing || {};
    let draft = String(g.draft || '').trim().slice(0, 5000);
    if (!draft && style === 'marketplace_crosspost') draft = [L.title, price !== null ? `$${price.toLocaleString('en-US')}` : '', brief.area].filter(Boolean).join(', ');
    if (!draft) return bad(`Write a draft for ${facts.name}.`, 'Fit it to the group. Your person can change it before approving.');
    const stray = strayPrices(draft, price);
    if (stray.length) return bad(`The draft for ${facts.name} names $${stray[0].toLocaleString('en-US')}, which isn't the item's price.`, price === null ? 'Post the price result first.' : `The only price allowed is $${price.toLocaleString('en-US')}.`, 'wrong-price');
    const contact = contactIn(draft);
    if (contact) return bad(`The draft for ${facts.name} has ${contact} in it.`, 'Take it out. Buyers write through Facebook.', 'contact-details');
    const claims = unbackedClaims(draft, said);
    if (claims.length) return bad(`The draft for ${facts.name} claims ${claims.join(' and ')}, and your person never said so.`, 'Take it out, or ask your person first. If a photo shows it, say "the photo shows" in that sentence.', 'unbacked-claim');
    if (style === 'native') {
      const twin = [...rows, ...kept].find((r) => r.post_style === 'native' && sameOpening(r.approved_text || r.draft, draft));
      if (twin) return bad(`The drafts for ${twin.name} and ${facts.name} open the same way.`, 'Give each group its own first sentence, led by what its buyers care about.', 'same-opening');
    }
    const warn = standing(facts, nowMs).status === 'check' ? 'Another check this month found that sales posts are not allowed. Read the rules before you approve.' : null;
    rows.push({ id, name: facts.name, url: facts.url, state: 'proposed', score: scoreGroup(facts, { brief, ring, persona, draft, price, covers, yours }), ring, for: persona ? persona.who : null,
      members: facts.member_count ?? null, members_at: facts.member_count_at || null, active_posts: facts.activity.posts_with_buyer_comments_14d, region: facts.region || null, scope: facts.scope || null,
      sales_allowed: 'yes', rules: facts.rules.summary, required_format: facts.rules.required_format, rules_at: facts.rules.checked_at, warn, visibility: facts.visibility, join_questions: list(g.join_questions, 5, 200), joined: (yours || {}).join_status ? yours.join_status === 'joined' : null, admin_review: g.admin_review === true,
      post_style: style, reason: plain(g.reason, 200), draft, price_source: isApproved(job) ? 'approved' : 'recommended' });
  }
  // Best first. For something that has to be picked up, a national group never goes ahead of a local one.
  const far = (r) => (brief.ship_class === 'local_only' && r.scope === 'national' ? 1 : 0);
  rows.sort((a, b) => far(a) - far(b) || b.score - a.score || b.active_posts - a.active_posts);
  return { groups: [...kept, ...rows.slice(0, Math.max(0, MAX_GROUPS - kept.length))], left_out: out };
}

// The person settled on a price. Drafts they haven't approved yet are brought in line with it.
export function settlePrice(job, from) {
  for (const g of job.groups || []) if (g.state === 'proposed') { g.draft = reprice(g.draft, from, slatePrice(job)); g.price_source = 'approved'; }
}
