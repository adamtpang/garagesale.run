'use client';
// Every place the item is listed, with what Garry saw there. A number no one saw is shown as unknown, never as zero.
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ownerFetch } from '../lib/ownerKey';
import { conversion, isUp, platformName, wasUp } from '../lib/platforms';

const LINK = 'inline-flex min-h-11 items-center justify-center rounded-full border border-solid border-border/70 bg-transparent px-5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-60';
const SAY = { live: ['Live', 'success'], paused: ['Paused', 'warn'], sold: ['Sold', 'secondary'], delisted: ['Taken down', 'secondary'], expired: ['Expired', 'warn'], delist_needed: ['Needs to come down', 'warn'] };
const day = (ts) => new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
const when = (ts) => new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// What to say about one counter: the number, or why there is none.
const counter = (r, k) => (typeof r[k] === 'number' ? r[k].toLocaleString('en-US') : r.metrics && r.metrics[k] === 'unsupported' ? 'Not shown there' : 'Unknown');
const Stat = ({ name, children }) => <div className="min-w-0"><dt className="text-xs text-muted-foreground">{name}</dt><dd className="m-0 text-sm font-medium">{children}</dd></div>;

export default function Listings({ job, token, onJob }) {
  const [busy, setBusy] = useState(''); const [err, setErr] = useState({}); const [past, setPast] = useState(null);
  const [now, setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now()); tick(); const t = setInterval(tick, 15000); return () => clearInterval(t); }, []);
  const rows = (job.channel_listings || []).filter(wasUp);
  if (!rows.length) return null;
  async function send(id, path, body = {}) {
    setBusy(id); setErr({});
    try {
      const r = await ownerFetch(`/api/jobs/${job.id}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(token ? { approve_token: token } : {}), ...body }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) onJob(j); else setErr({ [id]: j.error || 'That did not work. Try again.' });
    } catch (e) { setErr({ [id]: 'That did not work. Check your connection.' }); } finally { setBusy(''); }
  }
  async function loadPast() {
    if (past === 'loading') return;
    setPast('loading');
    try { const r = await fetch(`/api/jobs/${job.id}/analytics`, { cache: 'no-store' }); setPast(r.ok ? (await r.json()).listings : 'failed'); } catch (e) { setPast('failed'); }
  }
  const problem = (id) => err[id] && <p role="alert" className="mt-3 text-sm text-red-400">{err[id]}</p>;
  const up = rows.filter(isUp); const asked = Date.parse(job.check_asked_at || '');
  // Asked within the last 10 minutes, and no listing has been looked at since.
  const checking = asked > now - 10 * 60000 && !up.some((r) => Date.parse(r.last_synced_at || '') >= asked);
  const row = (r) => { const rate = conversion(r); const s = SAY[r.status] || [r.status, 'secondary']; const looks = Array.isArray(past) ? ((past.find((p) => p.channel_listing_id === r.id) || {}).snapshots || []) : [];
    return <div key={r.id} data-listing={r.platform} className="min-w-0 rounded-xl border border-border/60 p-4">
      <div className="flex flex-wrap items-center gap-2"><b className="min-w-0 break-words font-semibold">{r.name || platformName(r.platform)}</b><Badge variant={s[1]}>{s[0]}</Badge>{r.listed_price !== null && <span className="text-sm text-muted-foreground">${Number(r.listed_price).toLocaleString('en-US')}</span>}</div>
      <dl className="m-0 mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat name="Views">{counter(r, 'views')}</Stat><Stat name="Saves">{counter(r, 'saves')}</Stat><Stat name="Buyers">{r.inquiries_count || 0}</Stat>
        {rate !== null ? <Stat name="Buyers per view">{`${(rate * 100).toFixed(rate < 0.1 ? 1 : 0)}%`}</Stat> : typeof r.comments_count === 'number' ? <Stat name="Comments">{r.comments_count}</Stat> : null}
      </dl>
      {typeof r.clicks === 'number' && <p className="mt-2 text-sm text-muted-foreground">{r.clicks.toLocaleString('en-US')} clicks</p>}
      <p className="mt-3 text-xs text-muted-foreground" suppressHydrationWarning>{r.last_synced_at ? `Garry last looked ${when(r.last_synced_at)}.` : "Garry hasn't looked at this one yet."}{r.expires_at && isUp(r) ? ` Ends ${day(r.expires_at)}.` : ''}</p>
      {r.sync_error && <p className="mt-2 text-sm text-amber-400">Garry got stuck here: {r.sync_error}</p>}
      {looks.length > 1 && <table className="mt-3 w-full text-left text-sm"><thead><tr className="text-xs text-muted-foreground"><th className="py-1 font-normal">Looked</th><th className="py-1 font-normal">Views</th><th className="py-1 font-normal">Buyers</th><th className="py-1 font-normal">Price</th></tr></thead><tbody>{looks.slice(-8).reverse().map((l) => <tr key={l.captured_at} className="border-t border-border/60"><td className="py-1.5">{when(l.captured_at)}</td><td>{l.views === null ? 'Unknown' : l.views.toLocaleString('en-US')}</td><td>{l.inquiries_count}</td><td>{l.price_at_snapshot === null ? '' : `$${Number(l.price_at_snapshot).toLocaleString('en-US')}`}</td></tr>)}</tbody></table>}
      <div className="mt-3 flex flex-wrap gap-2">
        {r.listing_url && <a className={LINK} href={r.listing_url} target="_blank" rel="noreferrer">See it</a>}
        {isUp(r) && <button type="button" className={LINK} disabled={!!busy} onClick={() => send(r.id, 'listings', { listing: r.id, status: 'delisted' })}>{busy === r.id ? 'Saving...' : 'I took it down'}</button>}
      </div>{problem(r.id)}
    </div>; };
  return <section data-field="listings" className="min-w-0"><h2 className="!m-0 !text-xl !font-semibold !tracking-tight">Where it's listed</h2>
    <p className="mt-1 text-sm text-muted-foreground">Views are only what each site shows you. Facebook groups don't show any.</p>
    <div className="mt-4 grid gap-3">{rows.map(row)}</div>
    <div className="mt-4 flex flex-wrap gap-2">
      {up.length > 0 && <button type="button" className={LINK} disabled={!!busy || checking} onClick={() => send('check', 'check')}>{checking ? 'Garry is checking' : busy === 'check' ? 'Asking...' : 'Ask Garry to check now'}</button>}
      {rows.some((r) => r.last_synced_at) && !Array.isArray(past) && <button type="button" className={LINK} disabled={past === 'loading'} onClick={loadPast}>{past === 'loading' ? 'Loading...' : 'Show earlier checks'}</button>}
    </div>{problem('check')}
    {past === 'failed' && <p role="alert" className="mt-3 text-sm text-red-400">Could not load earlier checks. Try again.</p>}
    {Array.isArray(past) && !past.some((p) => p.snapshots.length > 1) && <p className="mt-3 text-sm text-muted-foreground">Only one check so far, so there is nothing to compare yet.</p>}
  </section>;
}
