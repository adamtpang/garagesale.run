'use client';
// The recommended places, as checkboxes, before the listing is approved. Free ones start checked.
import { Badge } from '@/components/ui/badge';

export const startingChoice = (channels) => (channels || []).filter((c) => c.selected).map((c) => c.id);
const NEXT = {
  listing: 'Posted when you approve below.',
  groups: 'Garry suggests groups. You approve each post.',
  fill: 'Garry fills in the form when you ask, and stops before paying.',
  copy: 'You get a ready-made ad to paste in.',
  suggest: 'A link to list it yourself.',
};
export default function ChannelPicker({ channels, value, onChange }) {
  if (!channels || !channels.length) return null;
  const flip = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return <fieldset className="m-0 min-w-0 border-0 p-0" data-field="channels">
    <legend className="p-0 text-base font-semibold">Best places to sell it</legend>
    <p className="mt-1 text-sm text-muted-foreground">Only Facebook Marketplace is posted when you approve. Everything else asks you again first.</p>
    <div className="mt-3 grid gap-2">{[...channels].sort((a, b) => a.rank - b.rank).map((c) => <label key={c.id} data-channel={c.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border/60 p-3 transition-colors hover:bg-accent/40">
      <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#2f6bff]" checked={value.includes(c.id)} onChange={() => flip(c.id)} />
      <span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><b className="font-semibold">{c.name}</b><Badge variant={c.paid ? 'warn' : 'success'}>{c.paid ? (c.fee && c.fee.usd ? `About $${c.fee.usd}` : 'Paid') : 'Free'}</Badge></span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{c.reason}</span>
        {c.paid && c.fee && c.fee.note && <span className="mt-0.5 block text-xs text-amber-400">{c.fee.note}</span>}
        <span className="mt-0.5 block text-xs text-muted-foreground">{NEXT[c.mode]}</span></span>
    </label>)}</div>
  </fieldset>;
}
