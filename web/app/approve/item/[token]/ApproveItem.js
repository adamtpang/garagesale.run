'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const Field = ({ label, children }) => <label className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;

export default function ApproveItem({ token, id, images, draft, range, comps }) {
  const [f, setF] = useState({ ...draft, price: draft.price === null ? '' : String(draft.price), spot: '', times: '' });
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(false); const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: k === 'price' ? e.target.value.replace(/[^0-9.]/g, '') : e.target.value });
  const price = Number(f.price); const ready = f.title.trim() && f.price !== '' && Number.isFinite(price);
  async function approve(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/jobs/${id}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ approve_token: token, price, listing: { title: f.title, description: f.description, condition: f.condition, category: f.category }, ...(f.spot || f.times ? { pickup: { spot: f.spot, times: f.times } } : {}) }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setDone(true); window.scrollTo(0, 0); return; }
      setErr(j.error || 'Could not approve. Try again.');
    } catch (x) { setErr('Could not approve. Check your connection and try again.'); } finally { setBusy(false); }
  }
  if (done) return <Card className="mx-auto max-w-md border-border/60 p-8" data-field="approved"><h1 className="!text-3xl !font-semibold !tracking-tight">Approved at ${price}</h1>
    <p className="mt-3 text-muted-foreground">Garry will post it from your Facebook now.</p>
    <Button asChild size="lg" variant="secondary" className="mt-8 w-full"><a href={`/job/${id}`}>Watch it go live</a></Button></Card>;
  return <form onSubmit={approve} className="mx-auto max-w-3xl">
    <h1 className="!text-3xl !font-semibold !tracking-tight md:!text-4xl">Ready to post?</h1>
    <p className="mt-2 text-muted-foreground">Check the draft and change anything you like. Nothing is posted until you press Approve.</p>
    <Card className="mt-6 grid grid-cols-1 gap-6 border-border/60 p-5 md:grid-cols-2 md:p-6" data-field="draft">
      <div className="min-w-0">{images.length > 0 && <img src={images[0]} alt={draft.title || 'Your item'} className="h-auto max-h-[420px] w-full rounded-xl bg-secondary object-contain" />}
        {images.length > 1 && <div className="mt-3 grid grid-cols-4 gap-2">{images.slice(1, 9).map((u) => <img key={u} src={u} alt="" className="aspect-square w-full rounded-lg bg-secondary object-cover" />)}</div>}</div>
      <div className="grid min-w-0 content-start gap-4">
        <Field label="Title"><Input value={f.title} onChange={set('title')} maxLength={150} /></Field>
        <Field label="Price, in dollars"><Input value={f.price} onChange={set('price')} inputMode="decimal" /></Field>
        {range.low !== null && range.high !== null && <p className="-mt-2 text-xs text-muted-foreground" data-field="range">Similar items: ${range.low} to ${range.high}{comps ? `, from ${comps} found` : ''}.</p>}
        <div className="grid grid-cols-2 gap-3"><Field label="Condition"><Input value={f.condition} onChange={set('condition')} maxLength={60} /></Field><Field label="Category"><Input value={f.category} onChange={set('category')} maxLength={80} /></Field></div>
        <Field label="Description"><Textarea value={f.description} onChange={set('description')} rows={7} maxLength={5000} /></Field>
        <Field label="Pickup spot (optional)"><Input value={f.spot} onChange={set('spot')} maxLength={200} placeholder="A public place, not your address" /></Field>
        <Field label="Pickup times (optional)"><Input value={f.times} onChange={set('times')} maxLength={200} placeholder="Weekdays after 6" /></Field>
      </div>
    </Card>
    {err && <p role="alert" className="mt-4 text-sm text-red-400">{err}</p>}
    <Button type="submit" size="lg" variant="brand" className="mt-6 w-full" disabled={busy || !ready} data-action="approve">{busy ? 'Approving...' : 'Approve & post'}</Button>
    <p className="mt-3 text-center text-xs text-muted-foreground">Garry posts it on Facebook Marketplace from your own account.</p>
  </form>;
}
