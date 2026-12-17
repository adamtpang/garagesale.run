'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import Listings from '@/components/Listings';
import Targets from '@/components/Targets';
import { pollVisible } from '../../../../lib/poll';

// The listing is approved. Any other place still needs its own button, and they are here.
export default function Approved({ job: first, token }) {
  const [job, setJob] = useState(first);
  useEffect(() => pollVisible(async () => {
    try { const r = await fetch(`/api/jobs/${first.id}`, { cache: 'no-store' }); if (r.ok) setJob(await r.json()); } catch (e) {}
  }, 5000), [first.id]);
  const price = job.approved_price ?? (job.results && job.results.listing && job.results.listing.price);
  const says = job.marketplace_held ? 'Nothing is posted yet. Pick where it goes below.' : job.stage === 'live' ? 'It is live on Facebook Marketplace.' : 'Garry will post it on Facebook Marketplace from your account.';
  return <div className="mx-auto grid max-w-2xl gap-8"><Card className="border-border/60 p-8" data-field="approved"><h1 className="!text-3xl !font-semibold !tracking-tight">{price !== undefined && price !== null ? `Approved at $${Number(price).toLocaleString()}` : 'Approved'}</h1>
    <p className="mt-3 text-muted-foreground">{says}</p>
    <Button asChild size="lg" variant="secondary" className="mt-8 w-full"><a href={`/job/${job.id}`}>{job.marketplace_held ? 'See the item' : 'Watch it go live'}</a></Button></Card>
    <Listings job={job} token={token} onJob={setJob} />
    <Targets job={job} token={token} onJob={setJob} /></div>;
}
