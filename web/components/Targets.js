'use client';
// After the listing is approved: every other place, each with its own button. Pressing one covers that place only.
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { ownerFetch } from '../lib/ownerKey';
import { otherPrice } from '../lib/postPrice';
import { nextGroupAt, nextWaiting } from '../lib/pacing';

const BTN = 'inline-flex min-h-11 border-0 items-center justify-center rounded-full bg-brand px-5 text-sm font-medium text-white disabled:opacity-60';
const LINK = 'inline-flex min-h-11 items-center justify-center rounded-full border border-solid border-border/70 bg-transparent px-5 text-sm font-medium text-foreground hover:bg-accent';
const SAY = { waiting: ['Approved, waiting its turn', 'secondary'], approved: ['Approved', 'secondary'], working: ['Garry is on it', 'brand'], posted: ['Posted', 'success'], in_review: ['Waiting for a group admin', 'warn'], draft_ready: ['Draft ready for you', 'success'], failed: ['Not done', 'warn'] };
const Card = ({ id, children }) => <div data-target={id} className="min-w-0 rounded-xl border border-border/60 p-4">{children}</div>;

export default function Targets({ job, token, onJob }) {
  const [words, setWords] = useState({}); const [busy, setBusy] = useState(''); const [err, setErr] = useState({});
  // 0 until the page runs in the browser, so a time is never shown in the server's time zone.
  const [now, setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now()); tick(); const t = setInterval(tick, 15000); return () => clearInterval(t); }, []);
  const channels = [...(job.channels || [])].sort((a, b) => a.rank - b.rank); const groups = job.groups || [];
  const on = (c) => c.selected || c.state !== 'proposed';
  const groupsOn = groups.length > 0 && channels.some((c) => c.id === 'facebook_groups' && on(c));
  const shown = channels.filter((c) => on(c) && ['fill', 'suggest'].includes(c.mode));
  const rest = channels.filter((c) => !on(c) && (c.mode === 'listing' ? job.marketplace_held : c.mode !== 'groups' || groups.length > 0));
  const waitingGroups = !groups.length && channels.some((c) => c.id === 'facebook_groups' && c.selected);
  const L = (job.results && job.results.listing) || {}; const price = job.approved_price ?? L.price;
  const next = nextWaiting(groups); const dueAt = nextGroupAt(groups, next ? next.id : undefined); const soon = dueAt > now;
  const clock = now ? new Date(dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  // id: the place to approve. With release, it sends out the next group already approved instead.
  async function go(id, text, release) {
    setBusy(id); setErr({ ...err, [id]: '' });
    try {
      const r = await ownerFetch(`/api/jobs/${job.id}/targets/${release ? 'next' : `${encodeURIComponent(id)}/approve`}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(token ? { approve_token: token } : {}), ...(text !== undefined ? { text } : {}) }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) onJob(j); else setErr({ ...err, [id]: j.error || 'That did not work. Try again.' });
    } catch (e) { setErr({ ...err, [id]: 'That did not work. Check your connection.' }); } finally { setBusy(''); }
  }
  const problem = (id) => err[id] && <p role="alert" className="mt-3 text-sm text-red-400">{err[id]}</p>;
  const chip = (t) => SAY[t.state] && <Badge variant={SAY[t.state][1]}>{SAY[t.state][0]}</Badge>;

  const place = (c) => <Card key={c.id} id={c.id}>
    <div className="flex flex-wrap items-center gap-2"><b className="font-semibold">{c.name}</b>{chip(c)}{c.paid && <Badge variant="warn">{c.fee && c.fee.usd ? `About $${c.fee.usd}` : 'Paid'}</Badge>}</div>
    <p className="mt-1 text-sm text-muted-foreground">{c.reason}{c.paid && c.fee && c.fee.note ? ` ${c.fee.note}` : ''}</p>
    {c.mode === 'listing' && <button type="button" className={`${BTN} mt-3`} disabled={!!busy} onClick={() => go(c.id)}>{busy === c.id ? 'Approving...' : 'Approve & post to Marketplace'}</button>}
    {c.mode === 'fill' && (c.state === 'proposed' || c.state === 'failed') && <>{c.problem && <p className="mt-2 text-sm text-amber-400">{c.problem}</p>}<button type="button" className={`${BTN} mt-3`} disabled={!!busy} onClick={() => go(c.id)}>{busy === c.id ? 'Asking...' : c.state === 'failed' ? 'Try filling it again' : 'Fill draft'}</button><p className="mt-2 text-xs text-muted-foreground">Garry fills in the form and stops. You review it, pay any fee, and publish.</p></>}
    {c.mode === 'fill' && c.state === 'draft_ready' && <p className="mt-3 text-sm" data-field="stopped-at">Stopped at: <b>{c.stopped_at}</b>. Open Garry's browser to review it, pay if needed, and publish it yourself.</p>}
    {c.mode === 'suggest' && <a className={`${LINK} mt-3`} href={{ ebay: 'https://www.ebay.com/sl/sell', truckpaper: 'https://www.truckpaper.com/listinginput' }[c.id]} target="_blank" rel="noreferrer">Open {c.name}</a>}
    {problem(c.id)}
  </Card>;

  const group = (g) => { const open = g.state === 'proposed' || g.state === 'failed'; const blocked = g.sales_allowed === 'no'; const post = words[g.id] ?? g.approved_text ?? g.draft;
    return <Card key={g.id} id={g.id}>
      <div className="flex flex-wrap items-center gap-2"><a className="min-w-0 break-words font-semibold underline underline-offset-4" href={g.url} target="_blank" rel="noreferrer">{g.name}</a>{chip(g)}{blocked && <Badge variant="secondary">No sales posts</Badge>}</div>
      <p className="mt-1 text-sm text-muted-foreground">{[g.members !== null && g.members !== undefined ? `${Number(g.members).toLocaleString()} members` : 'Member count unknown', g.sales_allowed === 'yes' ? 'sales posts allowed' : g.sales_allowed === 'unknown' ? "couldn't tell if sales posts are allowed" : null, g.admin_review ? 'an admin checks posts first' : null].filter(Boolean).join(' · ')}</p>
      {g.rules && <p className="mt-1 text-sm text-muted-foreground">Rules: {g.rules}</p>}
      {g.joined === false && open && !blocked && <p className="mt-1 text-sm text-amber-400">You aren't in this group yet. Join it yourself first. Garry won't join for you.</p>}
      {g.problem && <p className="mt-2 text-sm text-amber-400">{g.problem}</p>}
      {open && !blocked && <><label className="mt-3 grid gap-1.5 text-sm font-medium">Post for this group<Textarea rows={5} maxLength={5000} value={post} onChange={(e) => setWords({ ...words, [g.id]: e.target.value })} /></label>
        {job.approved_price !== undefined && otherPrice(post, job.approved_price) && <p className="mt-2 text-sm text-amber-400">You approved it at ${Number(price).toLocaleString()}, but this post says another price. Check it first.</p>}
        <button type="button" className={`${BTN} mt-3`} disabled={!!busy || !post.trim()} onClick={() => go(g.id, post)}>{busy === g.id ? 'Approving...' : soon ? 'Approve for this group' : 'Approve & post in this group'}</button></>}
      {g.state === 'waiting' && (next && next.id === g.id ? soon ? clock && <p className="mt-2 text-sm text-muted-foreground" data-field="its-turn">Next up. It can go out at {clock}.</p> : <button type="button" className={`${BTN} mt-3`} disabled={!!busy} onClick={() => go(g.id, undefined, true)}>{busy === g.id ? 'Sending...' : 'Post this one now'}</button> : <p className="mt-2 text-sm text-muted-foreground">It goes after the one before it.</p>)}
      {g.state === 'posted' && g.post_url && <a className={`${LINK} mt-3`} href={g.post_url} target="_blank" rel="noreferrer">See the post</a>}
      {problem(g.id)}
    </Card>; };

  if (!groupsOn && !shown.length && !rest.length && !waitingGroups) return null;
  return <section data-field="targets" className="min-w-0"><h2 className="!m-0 !text-xl !font-semibold !tracking-tight">More places to sell it</h2>
    <p className="mt-1 text-sm text-muted-foreground">Nothing is posted or sent until you press that place's own button.{groupsOn && groups.length > 1 ? ' Group posts go out one at a time, at least 30 minutes apart.' : ''}</p>
    <div className="mt-4 grid gap-3">
      {waitingGroups && <p className="text-sm text-muted-foreground" data-field="finding-groups">Garry is looking for Facebook groups that fit. They show up here.</p>}
      {groupsOn && groups.map(group)}{shown.map(place)}
      {rest.length > 0 && <details><summary className="cursor-pointer text-sm text-muted-foreground">Places you left out ({rest.length})</summary><div className="mt-3 grid gap-3">{rest.filter((c) => c.id !== 'facebook_groups').map(place)}{rest.some((c) => c.id === 'facebook_groups') && groups.map(group)}</div></details>}
    </div></section>;
}
