import { Card } from '@/components/ui/card';
import { syncListings } from '../../../../lib/channelListings';
import { getJob } from '../../../../lib/store';
import { linkApproves, openLink } from '../../../../lib/tokens';
import { isApproved } from '../../../../lib/newJob';
import ApproveItem from './ApproveItem';
import Approved from './Approved';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Approve your listing · Garage Sale', robots: { index: false }, alternates: {} };

const Note = ({ title, children }) => <Card className="mx-auto max-w-md border-border/60 p-8" data-state="note"><h1 className="!text-3xl !font-semibold !tracking-tight">{title}</h1><p className="mt-3 text-muted-foreground">{children}</p></Card>;
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// One draft, made ready by Garry. Looking at it changes nothing: only the Approve button does.
export default async function Page({ params }) {
  const t = openLink('item', params.token);
  const found = t && !t.expired ? await getJob(t.data.j) : null; const job = found && syncListings(found);
  let body;
  if (t && t.expired) body = <Note title="This link has expired">Ask your Garry for a new one.</Note>;
  else if (!job || !linkApproves(job, params.token)) body = <Note title="This link isn't valid">Check that you opened all of it, or ask your Garry for a new one.</Note>;
  else if (isApproved(job) && job.channels) body = <Approved token={params.token} job={job} />;
  else if (isApproved(job)) body = <Note title="Already approved">There is nothing left to do here.</Note>;
  else if (job.stage !== 'awaiting_approval') body = <Note title="Not ready yet">Garry is still working on this one.</Note>;
  else {
    const L = (job.results && job.results.listing) || {}; const P = (job.results && job.results.price) || {}; const I = (job.results && job.results.identification) || {};
    const images = (Array.isArray(job.images) && job.images.length ? job.images : [job.image_url]).filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));
    body = <ApproveItem token={params.token} id={job.id} images={images} draft={{ title: String(L.title || I.name || ''), description: String(L.description || ''), condition: String(L.condition || I.condition || ''), category: String(L.category || ''), price: num(L.price ?? P.recommended) }} range={{ low: num(P.low), high: num(P.high) }} comps={Array.isArray(job.results && job.results.comps) ? job.results.comps.length : 0} channels={Array.isArray(job.channels) ? job.channels : []} avoid={job.avoid} />;
  }
  return <main className="wrap py-10 md:py-16">{body}</main>;
}
