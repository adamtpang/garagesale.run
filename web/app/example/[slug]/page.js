import { notFound } from 'next/navigation';
import { ArrowLeft, Gamepad2, Smartphone } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EXAMPLES, getExample } from '../../../lib/examples';

// A finished listing for one of the landing page samples. Static: no sign-in, no storage, no Facebook.
export const dynamicParams = false;
export const generateStaticParams = () => EXAMPLES.map((e) => ({ slug: e.slug }));
export function generateMetadata({ params }) {
  const e = getExample(params.slug);
  return { title: e ? `Example: ${e.title} · Garage Sale` : 'Garage Sale', robots: { index: false } };
}

export default function Example({ params }) {
  const e = getExample(params.slug);
  if (!e) notFound();
  const Icon = e.icon === 'console' ? Gamepad2 : Smartphone;
  return <main className="wrap py-10 md:py-16">
    <div className="mx-auto max-w-4xl">
      <a href="/" className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back</a>
      <p className="mt-3 rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm" data-field="example-note"><b>Example listing.</b> This shows what Garry writes from your photo. The item is not for sale and the price is a sample.</p>
      <Card className="mt-4 grid grid-cols-1 overflow-hidden border-border/60 md:grid-cols-2" data-field="example">
        <div className={`relative grid grid-cols-1 place-items-center bg-secondary ${e.photo ? '' : 'aspect-square'}`}>
          {e.photo ? <img src={e.photo} alt={e.alt} className="h-auto w-full max-w-full" />
            : <div className="text-center text-muted-foreground"><Icon className="mx-auto h-20 w-20" strokeWidth={1.25} aria-hidden="true" /><p className="mt-4 text-sm">Your photo goes here</p></div>}
          <Badge className="absolute left-4 top-4 bg-black/75 text-white">EXAMPLE</Badge>
        </div>
        <div className="p-6 md:p-8">
          <h1 className="!text-2xl !font-semibold !tracking-tight md:!text-3xl">{e.title}</h1>
          <p className="mt-3 text-3xl font-semibold">${e.price} <span className="text-sm font-normal text-muted-foreground">sample price</span></p>
          <div className="mt-4 flex flex-wrap gap-2"><Badge variant="secondary">{e.condition}</Badge><Badge variant="secondary">{e.category}</Badge></div>
          <h2 className="!mt-6 !text-sm !font-semibold text-muted-foreground">Description</h2>
          <div className="mt-2 grid gap-3">{e.description.map((p) => <p key={p}>{p}</p>)}</div>
          <Button asChild size="lg" variant="brand" className="mt-8 w-full"><a href="/sell">Sell something of yours</a></Button>
        </div>
      </Card>
      <nav aria-label="More examples" className="mt-8 flex flex-wrap items-center gap-2"><span className="mr-1 text-sm text-muted-foreground">More examples</span>
        {EXAMPLES.filter((x) => x.slug !== e.slug).map((x) => <a key={x.slug} href={`/example/${x.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-border/70 px-4 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">{x.chip}</a>)}</nav>
    </div>
  </main>;
}
