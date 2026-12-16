import { API_DOCS } from '../../lib/apiDocs';
export const metadata = { title: 'Garage Sale API docs', description: "The HTTP API a person's own Garry bot uses to sell their things on Facebook Marketplace: accounts, work, events and errors." };
export default function Docs() {
  return <main className="wrap py-16 md:py-24"><article className="mx-auto max-w-2xl" data-field="api-docs">
    <h1 className="!text-4xl !font-semibold !tracking-tight md:!text-5xl">{API_DOCS.title}</h1>
    <p className="mt-4 text-lg text-muted-foreground">{API_DOCS.intro}</p>
    <ul className="mt-5 grid gap-2">{API_DOCS.links.map(([u, t]) => <li key={u} className="list-none"><a className="underline underline-offset-4" href={u}>{t}</a></li>)}</ul>
    {API_DOCS.sections.map((s) => <section key={s.id} id={s.id} className="mt-12 scroll-mt-24">
      <h2 className="!text-2xl !font-semibold !tracking-tight">{s.title}</h2>
      {(s.text || []).map((t) => <p key={t} className="mt-3 break-words text-muted-foreground">{t}</p>)}
      {s.list && <ul className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground">{s.list.map((l) => <li key={l} className="break-words">{l}</li>)}</ul>}
      {s.code && <pre className="mt-4 overflow-x-auto rounded-xl border border-border/60 bg-card p-4 text-sm"><code>{s.code}</code></pre>}
      {s.endpoints && <dl className="mt-4 grid gap-5">{s.endpoints.map(([e, d]) => <div key={e}><dt className="break-all font-mono text-sm font-semibold">{e}</dt><dd className="m-0 mt-1 text-muted-foreground">{d}</dd></div>)}</dl>}
    </section>)}
  </article></main>;
}
