// Every place a listing can be up, and what that place shows about it. Safe to use in the browser.
//
// counts: what it means when a counter wasn't seen there. 'hidden' is a place that has the counter, or may have it.
// 'unsupported' is a place that doesn't. 'never' is unsupported too, and a number sent for it is thrown away.
// down: how buyers are stopped once the item sells. mark_sold where the place has a sold mark, delist where the
// post has to go.
const ALL = { views: 'hidden', clicks: 'hidden', saves: 'hidden' };
const NONE = { views: 'unsupported', clicks: 'unsupported', saves: 'unsupported' };
export const PLATFORMS = {
  facebook_marketplace: { name: 'Facebook Marketplace', url: /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\/marketplace\/item\/(\d+)/, counts: ALL, down: 'mark_sold' },
  facebook_group: { name: 'Facebook group', url: /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/[^/\s]+\/(?:(?:posts|permalink)\/)?(\d+)?/, counts: { views: 'never', clicks: 'never', saves: 'never' }, down: 'delist' },
  offerup: { name: 'OfferUp', url: /^https:\/\/(?:www\.)?offerup\.com\/item\/(?:detail\/)?([\w-]+)/, counts: ALL, down: 'mark_sold' },
  nextdoor: { name: 'Nextdoor', url: /^https:\/\/(?:www\.)?nextdoor\.com\/(?:for_sale_and_free|p)\/([\w-]+)/, counts: NONE, down: 'mark_sold' },
  privateauto: { name: 'PrivateAuto', url: /^https:\/\/(?:www\.|app\.)?privateauto\.com\/\S*?([\w-]+)\/?$/, counts: ALL, down: 'mark_sold' },
  ebay: { name: 'eBay', url: /^https:\/\/(?:www\.)?ebay\.com\/itm\/(?:[^/\s]+\/)?(\d+)/, counts: ALL, down: 'mark_sold' },
  craigslist: { name: 'Craigslist', url: /^https:\/\/[a-z0-9-]+\.craigslist\.org\/\S*?(\d+)\.html/, counts: NONE, down: 'delist' },
  diy_solar_forum: { name: 'DIY Solar Forum', url: /^https:\/\/(?:www\.)?diysolarforum\.com\/\S*?(\d+)\/?$/, counts: ALL, down: 'delist' },
  commercial_truck_trader: { name: 'Commercial Truck Trader', url: /^https:\/\/(?:www\.)?commercialtrucktrader\.com\/\S*?(\d+)\/?$/, counts: ALL, down: 'delist' },
  truckpaper: { name: 'TruckPaper', url: /^https:\/\/(?:www\.)?truckpaper\.com\/listing\/\S*?(\d+)/, counts: ALL, down: 'delist' },
};
export const COUNTERS = ['views', 'clicks', 'saves'];
// The address without its tracking tail, and the listing's own id in it. Null when it isn't a listing there.
export function readAddress(platform, url) {
  const p = PLATFORMS[platform]; const clean = String(url || '').trim().replace(/[?#].*$/, '').slice(0, 500);
  const m = p && p.url.exec(clean);
  return m ? { url: clean, id: m[1] || null } : null;
}
export const platformName = (id) => (PLATFORMS[id] ? PLATFORMS[id].name : 'Unknown place');

// Rows that are up or were up, as opposed to ones still being made.
export const BEFORE = ['draft', 'pending_approval'];
export const wasUp = (row) => !BEFORE.includes(row.status);
export const isUp = (row) => ['live', 'paused', 'delist_needed'].includes(row.status);
// Buyers for every 100 views, or null when there is no view count to divide by. An unknown count is never a zero.
export const conversion = (row) => (typeof row.views === 'number' && row.views > 0 ? (row.inquiries_count || 0) / row.views : null);
