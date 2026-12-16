'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

export default function ApproveGarry({ token, name, email }) {
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(''); const [err, setErr] = useState('');
  async function approve() {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/approvals/garry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setDone('in'); return; }
      // Approved earlier, perhaps by a first press whose answer got lost. This browser may not be signed in, so say so.
      if (j.code === 'already-approved') { setDone('before'); return; }
      setErr(j.error || 'Could not approve. Try again.');
    } catch (e) { setErr('Could not approve. Check your connection and try again.'); } finally { setBusy(false); }
  }
  if (done === 'before') return <div data-field="approved-before"><h1 className="!text-3xl !font-semibold !tracking-tight">Already approved</h1>
    <p className="mt-3 text-muted-foreground">Your bot has its account. Go back to your chat and tell it you approved. If you aren't signed in here, ask it for a sign-in link.</p></div>;
  if (done) return <div data-field="approved"><h1 className="!text-3xl !font-semibold !tracking-tight">Approved</h1>
    <p className="mt-3 text-muted-foreground">Go back to your chat and tell your bot you approved. It will finish setting up.</p>
    <Button asChild className="mt-8 w-full" size="lg" variant="secondary"><a href="/connect">See your account</a></Button></div>;
  return <>
    <h1 className="!text-3xl !font-semibold !tracking-tight">Approve your bot?</h1>
    <p className="mt-3 text-muted-foreground">A bot asks to sell on Garage Sale for <b className="text-foreground">{name}</b>{email ? <> (<span className="break-all">{email}</span>)</> : null}.</p>
    <ul className="mt-5 list-disc space-y-2 pl-5 text-sm text-muted-foreground"><li>It can add items, find prices and write listings.</li><li>It can't post anything or message a buyer until you approve that item or reply.</li><li>Approving makes a new account and signs you in on this browser.</li></ul>
    <Button type="button" size="lg" variant="brand" className="mt-8 w-full" onClick={approve} disabled={busy} data-action="approve">{busy ? 'Approving...' : 'Approve'}</Button>
    {err && <p role="alert" className="mt-4 text-sm text-red-400">{err}</p>}
    <p className="mt-6 text-xs text-muted-foreground">Only approve if you just asked your own bot to set this up. Otherwise close this page.</p>
  </>;
}
