import NavMsgs from '../components/NavMsgs';
import './globals.css';
import './shadcn.css';
import Assistant from '../components/Assistant';
import AccountNav from '../components/AccountNav';
import Script from "next/script";
import { jsonLd, SITE } from '../lib/agent';
import { paymentsOn } from '../lib/billing';
import { PACK_ITEMS, PACK_PRICE } from '../lib/pack';
const LD = jsonLd({ paying: paymentsOn(), pack: { items: PACK_ITEMS, price: PACK_PRICE } }).map((x) => JSON.stringify(x).replace(/</g, '\\u003c'));
export const metadata = {
  metadataBase: new URL(SITE),
  alternates: { canonical: './' },
  title: 'Garage Sale · AI agents that buy and sell on Facebook Marketplace',
  applicationName: 'Garage Sale',
  description: 'Snap a photo to sell, or tell us what you want to buy. Grok Bot agents research real prices, write the listing, and find under-market deals on Facebook Marketplace.',
};
export const viewport = { themeColor: '#000000', width: 'device-width', initialScale: 1, viewportFit: 'cover' };
export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark"><head>
      <link rel="alternate" type="text/plain" href="/llms.txt" title="Summary for language models" />
      <link rel="alternate" type="text/markdown" href="/AGENTS.md" title="Guide for agents" />
      <link rel="service-desc" type="application/vnd.oai.openapi+json;version=3.1" href="/api/openapi.json" title="OpenAPI spec" />
    </head><body className="bg-background font-sans text-foreground antialiased">
        <Script id="posthog-fleet" strategy="afterInteractive">{`(function(){if(window.__posthogFleet||/^\\/(enter|approve)\\//.test(location.pathname))return;window.__posthogFleet=1;var s=document.createElement('script');s.async=true;s.src='https://us-assets.i.posthog.com/static/array.js';s.onload=function(){if(!window.posthog||!window.posthog.init)return;window.posthog.init('phc_FCpCP9mIsb9IcxpX0Qqi6FmJ48sVvscAYIrZmtRHIq4',{api_host:'https://us.i.posthog.com',person_profiles:'identified_only',capture_pageview:'history_change',capture_pageleave:true,autocapture:false,disable_session_recording:true,disable_surveys:true,loaded:function(p){p.register({site:location.hostname})}});};document.head.appendChild(s);})();`}</Script>
      {LD.map((x) => <script key={x} type="application/ld+json" dangerouslySetInnerHTML={{ __html: x }} />)}
      <nav className="nav"><div className="wrap navin gap-2">
        <a href="/" className="brand shrink-0 whitespace-nowrap !gap-2 text-[14px] font-semibold tracking-tight sm:text-[15px]"><span className="logo !h-7 !w-7 !rounded-lg text-sm" aria-hidden="true">G</span>Garage Sale</a>
        <div className="navlinks min-w-0 items-center !gap-0 whitespace-nowrap text-[12px] sm:text-[13px] sm:!gap-1 [&>a]:rounded-full [&>a]:px-[5px] sm:[&>a]:px-3 [&>a]:py-1.5 max-[379px]:[&>a[href='/about']]:!hidden [&>a]:transition-colors hover:[&>a]:bg-accent/60"><a href="/sell">Sell</a><a href="/buy">Buy</a><a href="/dashboard">Dashboard</a><NavMsgs /><a href="/about">About</a><AccountNav /></div>
      </div></nav>
      {children}
      <Assistant />
      <footer className="foot !mt-32 border-t border-border/60"><div className="wrap footin text-[13px] text-muted-foreground">
        <span>Built with Grok Bot · Austin · Oct 2026</span>
        <span className="flex flex-wrap gap-x-4 gap-y-2"><a href="/docs" className="hover:text-foreground">API docs</a><a href="/AGENTS.md" className="hover:text-foreground">AGENTS.md</a><a href="/llms.txt" className="hover:text-foreground">llms.txt</a><a href="/api/openapi.json" className="hover:text-foreground">OpenAPI</a><a href="https://github.com/adamtpang/grokbothackathon" target="_blank" rel="noopener" className="hover:text-foreground">GitHub</a></span>
      </div></footer>
    </body></html>
  );
}
