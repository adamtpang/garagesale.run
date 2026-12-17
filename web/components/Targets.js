'use client';
// After the listing is approved: every other place. Groups are ticked one by one, and nothing starts ticked. Every
// other place has a button of its own.
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Avoid, Cost, FeeNote, Record } from './ChannelPicker';
import { ownerFetch } from '../lib/ownerKey';
import { isUp, platformName } from '../lib/platforms';
import { sameOpening, strayPrices } from '../lib/postCheck';
import { nextGroupAt, nextWaiting } from '../lib/pacing';

const BTN = 'inline-flex min-h-11 border-0 items-center justify-center rounded-full bg-brand px-5 text-sm font-medium text-white disabled:opacity-60';
const LINK = 'inline-flex min-h-11 items-center justify-center rounded-full border border-solid border-border/70 bg-transparent px-5 text-sm font-medium text-foreground hover:bg-accent';
const SAY = { waiting: ['Approved, waiting its turn', 'secondary'], approved: ['Approved', 'secondary'], working: ['Garry is on it', 'brand'], posted: ['Posted', 'success'], in_review: ['Waiting for a group admin', 'warn'], draft_ready: ['Draft ready for you', 'success'], failed: ['Not done', 'warn'] };
const FIELD = 'min-h-11 w-full rounded-lg border border-solid border-border/70 bg-background px-3 text-sm text-foreground';
const Card = ({ id, children }) => <div data-target={id} className="min-w-0 rounded-xl border border-border/60 p-4">{children}</div>;

export default function Targets({ job, token, onJob }) {
  const [words, setWords] = useState({}); const [ticked, setTicked] = useState([]); const [soldFrom, setSoldFrom] = useState(''); const [links, setLinks] = useState({}); const [busy, setBusy] = useState(''); const [err, setErr] = useState({});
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
  const next = nextWaiting(groups); const dueAt = nextGroupAt(groups, next ? next.id : undefined, job.groups_after); const soon = dueAt > now;
  const clock = now ? new Date(dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  // id: where on the page the button is, so a problem shows next to it.
  async function send(id, path, body = {}) {
    setBusy(id); setErr({ [id]: '' });
    try {
      const r = await ownerFetch(`/api/jobs/${job.id}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(token ? { approve_token: token } : {}), ...body }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) onJob(j); else setErr({ [j.target || id]: j.error || 'That did not work. Try again.', ...(j.target ? { [id]: 'Nothing was approved. See the note above.' } : {}) });
      return r.ok;
    } catch (e) { setErr({ [id]: 'That did not work. Check your connection.' }); return false; } finally { setBusy(''); }
  }
  const go = (id) => send(id, `targets/${encodeURIComponent(id)}/approve`);
  const problem = (id) => err[id] && <p role="alert" className="mt-3 text-sm text-red-400">{err[id]}</p>;
  const chip = (t) => SAY[t.state] && <Badge variant={SAY[t.state][1]}>{SAY[t.state][0]}</Badge>;

  // A place the person lists it on themselves. The link is what Garry needs to keep an eye on it.
  const addLink = (c) => { const row = (job.channel_listings || []).find((r) => r.target === c.id && isUp(r)); if (row || job.sold) return null;
    return <form className="mt-3 grid gap-2" onSubmit={async (e) => { e.preventDefault(); if (await send(c.id, 'listings', { channel: c.id, url: links[c.id] || '' })) setLinks({ ...links, [c.id]: '' }); }}>
      <label className="grid gap-1.5 text-sm font-medium">Listed it there? Paste the link<input type="url" required className={FIELD} value={links[c.id] || ''} onChange={(e) => setLinks({ ...links, [c.id]: e.target.value })} placeholder="https://" /></label>
      <button type="submit" className={`${LINK} justify-self-start`} disabled={!!busy || !(links[c.id] || '').trim()}>{busy === c.id ? 'Saving...' : `I listed it on ${c.name}`}</button></form>; };
  const place = (c) => <Card key={c.id} id={c.id}>
    <div className="flex flex-wrap items-center gap-2"><b className="font-semibold">{c.name}</b>{chip(c)}<Cost c={c} /></div>
    <p className="mt-1 text-sm text-muted-foreground">{c.reason}</p><FeeNote c={c} /><Record c={c} />
    {c.mode === 'listing' && <button type="button" className={`${BTN} mt-3`} disabled={!!busy} onClick={() => go(c.id)}>{busy === c.id ? 'Approving...' : 'Approve & post to Marketplace'}</button>}
    {c.mode === 'fill' && (c.state === 'proposed' || c.state === 'failed') && <>{c.problem && <p className="mt-2 text-sm text-amber-400">{c.problem}</p>}<button type="button" className={`${BTN} mt-3`} disabled={!!busy} onClick={() => go(c.id)}>{busy === c.id ? 'Asking...' : c.state === 'failed' ? 'Try filling it again' : `Fill draft on ${c.name}`}</button><p className="mt-2 text-xs text-muted-foreground">Garry fills in the form and stops. You review it, pay any fee, and publish.</p></>}
    {c.mode === 'fill' && c.state === 'draft_ready' && <p className="mt-3 text-sm" data-field="stopped-at">Stopped at: <b>{c.stopped_at}</b>. Open Garry's browser to review it, pay if needed, and publish it yourself.</p>}
    {c.mode === 'suggest' && <a className={`${LINK} mt-3`} href={c.url} target="_blank" rel="noreferrer">Open {c.name}</a>}
    {((c.mode === 'suggest') || (c.mode === 'fill' && ['draft_ready', 'posted'].includes(c.state))) && addLink(c)}
    {problem(c.id)}
  </Card>;

  // ---- the slate ----
  const day = (word, at) => (now && at ? ` (${word} ${new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' })})` : '');
  const live = job.stage === 'live' && !!job.listing_url;
  const open = (g) => g.state === 'proposed' || g.state === 'failed';
  const waitsForListing = (g) => g.post_style === 'marketplace_crosspost' && !live;
  const canTick = (g) => open(g) && g.sales_allowed !== 'no' && !waitsForListing(g);
  const post = (g) => words[g.id] ?? g.approved_text ?? g.draft ?? '';
  const chosen = groups.filter((g) => canTick(g) && ticked.includes(g.id));
  const flip = (id) => setTicked(ticked.includes(id) ? ticked.filter((x) => x !== id) : [...ticked, id]);
  const approveTicked = async () => { if (await send('slate', 'targets/approve', { groups: chosen.map((g) => ({ id: g.id, text: post(g) })) })) setTicked([]); };
  const about = (g) => <>
    <p className="mt-1 text-sm text-muted-foreground">{[g.for ? `For: ${g.for}` : null, g.members !== null && g.members !== undefined ? `${Number(g.members).toLocaleString('en-US')} members${day('seen', g.members_at)}` : 'Member count unknown', g.admin_review ? 'an admin checks posts first' : null].filter(Boolean).join(' · ')}</p>
    {Number.isFinite(g.active_posts) && <p className="mt-1 text-sm text-muted-foreground">{g.active_posts} sales posts with buyer comments in 14 days</p>}
    {g.rules && <p className="mt-1 text-sm text-muted-foreground">Rules{day('read', g.rules_at)}: {g.rules}{g.required_format ? ` Format: ${g.required_format}` : ''}</p>}
    {g.warn && <p className="mt-1 text-sm text-amber-400">{g.warn}</p>}
    {open(g) && g.joined !== true && <p className="mt-1 text-sm text-amber-400">{g.joined === false ? "You aren't in this group yet." : 'Check that you are in this group.'} Garry can't join for you.{(g.join_questions || []).length > 0 ? ` It asks: ${g.join_questions.join(' ')}` : ''}</p>}
    {g.problem && <p className="mt-2 text-sm text-amber-400">{g.problem}</p>}
  </>;
  const group = (g) => { const on = ticked.includes(g.id) && canTick(g); const text = post(g); const twin = on && g.post_style !== 'marketplace_crosspost' && chosen.find((o) => o.id !== g.id && o.post_style !== 'marketplace_crosspost' && sameOpening(post(o), text));
    const name = <a className="min-w-0 break-words font-semibold underline underline-offset-4" href={g.url} target="_blank" rel="noreferrer">{g.name}</a>;
    const style = g.post_style && <Badge variant="secondary">{g.post_style === 'marketplace_crosspost' ? 'Shares your listing' : 'Its own post'}</Badge>;
    return <Card key={g.id} id={g.id}>
      <div className="flex items-start gap-3">
        {open(g) && <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#2f6bff]" aria-label={`Post in ${g.name}`} checked={on} disabled={!canTick(g) || !!busy} onChange={() => flip(g.id)} />}
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2">{name}{chip(g)}{style}{g.sales_allowed === 'no' && <Badge variant="secondary">No sales posts</Badge>}</div>
          {about(g)}
          {open(g) && waitsForListing(g) && <p className="mt-1 text-sm text-muted-foreground">You can tick this once your Marketplace listing is live.</p>}
          {open(g) && g.sales_allowed !== 'no' && (on ? <label className="mt-3 grid gap-1.5 text-sm font-medium">Post for this group<Textarea rows={5} maxLength={5000} value={text} onChange={(e) => setWords({ ...words, [g.id]: e.target.value })} /></label> : <p className="mt-3 whitespace-pre-wrap break-words text-sm" data-field="draft">{text}</p>)}
          {on && price !== undefined && strayPrices(text, price).length > 0 && <p className="mt-2 text-sm text-amber-400">You approved it at ${Number(price).toLocaleString('en-US')}, but this post says another price. Check it first.</p>}
          {twin && <p className="mt-2 text-sm text-amber-400">This opens like your post for {twin.name}. Change the first sentence so it doesn't look like spam.</p>}
          {g.state === 'waiting' && (next && next.id === g.id ? soon ? clock && <p className="mt-2 text-sm text-muted-foreground" data-field="its-turn">Next up. It can go out at {clock}.</p> : <button type="button" className={`${BTN} mt-3`} disabled={!!busy} onClick={() => send(g.id, 'targets/next')}>{busy === g.id ? 'Sending...' : 'Post this one now'}</button> : <p className="mt-2 text-sm text-muted-foreground">It goes after the one before it.</p>)}
          {g.state === 'posted' && g.post_url && <a className={`${LINK} mt-3`} href={g.post_url} target="_blank" rel="noreferrer">See the post</a>}
          {problem(g.id)}</div>
      </div>
    </Card>; };
  const left = job.groups_left_out || [];
  const slate = () => <div data-field="slate" className="grid min-w-0 gap-3">
    <div><h3 className="!m-0 !text-base !font-semibold">Facebook groups</h3><p className="mt-1 text-sm text-muted-foreground">Tick the groups you want. Only those get a post, one at a time, at least 30 minutes apart.</p>
      {job.brief && job.brief.low_confidence && <p className="mt-1 text-sm text-amber-400">Garry is guessing what this item is. Read each post before you tick it.</p>}</div>
    {groups.map(group)}
    {groups.some(canTick) && <div><button type="button" className={`${BTN} w-full sm:w-auto`} disabled={!!busy || !chosen.length || chosen.some((g) => !post(g).trim())} onClick={approveTicked}>{busy === 'slate' ? 'Approving...' : !chosen.length ? 'Tick a group to approve it' : `Approve ${chosen.length} group post${chosen.length === 1 ? '' : 's'}`}</button>{problem('slate')}</div>}
    {left.length > 0 && <details><summary className="cursor-pointer text-sm text-muted-foreground">Groups Garry left out ({left.length})</summary><ul className="mt-2 grid gap-1 pl-5 text-sm text-muted-foreground">{left.map((g) => <li key={g.url}>{g.name}: {g.why}</li>)}</ul></details>}
  </div>;

  // ---- sold ----
  const placesOut = [...(live ? [{ id: 'facebook_marketplace', name: 'Facebook Marketplace' }] : []), ...groups.filter((g) => g.post_url), ...channels.filter((c) => c.state === 'draft_ready' || (c.post_url && c.id !== 'facebook_marketplace'))];
  const coming = (job.channel_listings || []).filter((r) => r.status === 'delist_needed');
  const soldAt = job.sold && [...channels, ...groups].find((t) => t.id === job.sold.from);
  if (job.sold) return <section data-field="sold" className="min-w-0"><h2 className="!m-0 !text-xl !font-semibold !tracking-tight">Sold{soldAt ? `, from ${soldAt.name}` : ''}</h2>
    <p className="mt-1 text-sm text-muted-foreground">Nothing more gets posted for it. {coming.length ? `Garry was asked to take down: ${coming.map((r) => r.name || platformName(r.platform)).join(', ')}.` : 'No other listing is still up.'}</p>
    <button type="button" className={`${LINK} mt-3`} disabled={!!busy} onClick={() => send('sold', 'sold', { undo: true })}>{busy === 'sold' ? 'Undoing...' : 'Undo'}</button>{problem('sold')}</section>;
  const sold = placesOut.length > 0 && <Card id="sold"><b className="font-semibold">Sold it?</b>
    <label className="mt-2 grid gap-1.5 text-sm font-medium">Where the buyer found it<select className={FIELD} value={soldFrom} onChange={(e) => setSoldFrom(e.target.value)}><option value="">Choose one</option>{placesOut.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="other">Somewhere else, or not sure</option></select></label>
    <button type="button" className={`${BTN} mt-3`} disabled={!!busy || !soldFrom} onClick={() => send('sold', 'sold', { from: soldFrom })}>{busy === 'sold' ? 'Saving...' : 'Mark as sold'}</button><p className="mt-2 text-xs text-muted-foreground">Garry then takes down every other listing of it.</p>{problem('sold')}</Card>;

  if (!groupsOn && !shown.length && !rest.length && !waitingGroups && !sold) return null;
  return <section data-field="targets" className="min-w-0"><h2 className="!m-0 !text-xl !font-semibold !tracking-tight">More places to sell it</h2>
    <p className="mt-1 text-sm text-muted-foreground">Nothing is posted or sent until you approve that place.</p>
    <div className="mt-4 grid gap-3">
      {waitingGroups && <p className="text-sm text-muted-foreground" data-field="finding-groups">Garry is looking for Facebook groups that fit. They show up here.</p>}
      {groupsOn && slate()}{shown.map(place)}{sold}
      {rest.length > 0 && <details><summary className="cursor-pointer text-sm text-muted-foreground">Places you left out ({rest.length})</summary><div className="mt-3 grid gap-3">{rest.filter((c) => c.id !== 'facebook_groups').map(place)}{rest.some((c) => c.id === 'facebook_groups') && slate()}</div></details>}
      <Avoid places={job.avoid} />
    </div></section>;
}
