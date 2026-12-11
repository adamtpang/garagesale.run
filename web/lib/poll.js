// Runs fn every ms while the tab is visible. A hidden tab makes no requests (each poll can cost paid Blob
// operations on the server), and showing the tab again runs fn at once, so the page is current when seen.
// Returns a function that stops it.
export function pollVisible(fn, ms) {
  let t = null;
  const start = () => { if (t === null) t = setInterval(fn, ms); };
  const stop = () => { if (t !== null) { clearInterval(t); t = null; } };
  const onVis = () => { if (document.hidden) stop(); else { fn(); start(); } };
  if (!document.hidden) start();
  document.addEventListener('visibilitychange', onVis);
  return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
}
