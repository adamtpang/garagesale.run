'use client';
// The site owner makes an invite code here. Signed in to an admin account it just works. Otherwise it asks for
// the owner key once. The server decides who may: this page only shows the form.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ownerFetch } from '../../../lib/ownerKey';
import { GARRY_INSTALL_URL } from '../../../lib/garry';

export default function InviteForm() {
  const [note, setNote] = useState(''); const [invite, setInvite] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function make(e) {
    e.preventDefault(); setBusy(true); setErr(''); setInvite('');
    try {
      const r = await ownerFetch('/api/admin/invites', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) setInvite(j.invite); else setErr(j.error || 'Could not make an invite.');
    } catch (x) { setErr('Could not make an invite.'); } finally { setBusy(false); }
  }
  return <main className="wrap py-16 md:py-24"><form onSubmit={make} className="mx-auto max-w-md">
    <h1 className="!text-4xl !font-semibold !tracking-tight">Make an invite</h1>
    <p className="mt-3 text-muted-foreground">For the owner of Garage Sale. A code works once, even when the open beta seats are full. Most people don't need one: their bot can ask for approval instead.</p>
    <label className="mt-8 grid gap-1.5 text-sm font-medium">Who is it for? (a note for you)<Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="First name" /></label>
    <Button type="submit" className="mt-4 w-full" size="lg" disabled={busy}>{busy ? 'Making...' : 'Make an invite code'}</Button>
    {err && <p role="alert" className="mt-4 text-sm text-red-400">{err}</p>}
    {invite && <Card className="mt-6 border-border/60 p-5" data-field="invite"><div className="text-xs font-semibold text-muted-foreground">One-time invite code</div><div className="mt-1 break-all font-mono text-lg">{invite}</div>
      <div className="mt-4 text-xs font-semibold text-muted-foreground">Message to send them</div><p className="mt-1 break-words text-sm">{`Install the Garry bot: ${GARRY_INSTALL_URL} and say hello. If it says the beta is full, give it this code: ${invite}`}</p></Card>}
  </form></main>;
}
