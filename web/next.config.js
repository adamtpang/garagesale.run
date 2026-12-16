module.exports = {
  reactStrictMode: true,
  // Pages answer Markdown or HTML depending on Accept (see middleware.js), so caches must keep the two apart.
  // The other names are the ones Next.js itself varies on.
  async headers() {
    return [{ source: '/((?!api/|_next/).*)', headers: [{ key: 'Vary', value: 'RSC, Next-Router-State-Tree, Next-Router-Prefetch, Accept' }] },
      // These addresses are private links, so they are never passed on to another site.
      { source: '/(enter|approve)/:path*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] }];
  },
};
