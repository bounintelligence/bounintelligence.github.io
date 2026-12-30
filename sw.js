// BOUN Intelligence: the saved copy that opens the site without internet (service worker, registered at the end of app.js).
//
// The internet always comes first, the saved copy is only a backup. That is why nothing has to be changed here when the site or
// its data changes:
//   index.html      from the internet. If there is no answer in 4 seconds, or no connection, the last saved page opens instead. It is
//                   marked with <html data-saved>, so that app.js can say that it is a saved copy.
//   app.js?v=...    v is the start of the file's SHA-1. It is only saved if its content matches v, and a page is only saved
//                   together with its own app.js, so an old page never runs with new code or the other way round.
//   veri/, img/     from the internet, and saved when they are used. Without connection the last saved version is given.
//   fonts           the font files never change, so they are only downloaded once.
// To switch it off for everyone, see "On the phone" in how-it-works.md.
'use strict';
const CACHE = 'boun-v1', PAGE = '/', WAIT = 4000;
const HTML = { headers: { 'Content-Type': 'text/html; charset=utf-8' } }, JS = { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } };
// Files that are saved together with the page, because people need them on campus even if they have not opened them before.
const WITH_PAGE = ['/veri/yemek.json', '/img/icon.svg'];

const sha1 = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-1', data))].map(b => b.toString(16).padStart(2, '0')).join('');

// app.js of this version is in the copy, or could be added now
async function haveCode(cache, url, v) {
  if (await cache.match(url)) return true;
  const res = await fetch(url), data = await res.arrayBuffer();
  if (!res.ok || !(await sha1(data)).startsWith(v)) return false;   // right after an update the server can still send the old file
  await cache.put(url, new Response(data, JS));
  return true;
}
async function savePage(res) {
  const html = await res.text(), [, url, v] = html.match(/<script src="(app\.js\?v=([0-9a-f]+))">/) ?? [];
  if (!url || !html.trimEnd().endsWith('</html>')) return;   // not the site's page, or it was cut off
  const cache = await caches.open(CACHE);
  if (!(await haveCode(cache, `/${url}`, v))) return;
  await cache.put(PAGE, new Response(html, HTML));
  for (const req of await cache.keys()) {
    const u = new URL(req.url);
    if (u.pathname === '/app.js' && u.search !== `?v=${v}`) await cache.delete(req);
  }
  await Promise.all(WITH_PAGE.map(async f => { const r = await fetch(f); if (r.ok) await cache.put(f, r); }));
}

// The answer from the internet; if it does not come in time or is a server error, the saved one (if there is one).
async function netFirst(net, saved) {
  if (!saved) return net;
  const res = await Promise.race([net.catch(() => null), new Promise(ok => setTimeout(ok, WAIT, null))]);
  return res && res.status < 500 ? res : saved;
}
async function page(event) {
  const net = fetch(event.request).then(res => {
    if (res.ok) event.waitUntil(savePage(res.clone()).catch(() => {}));
    return res;
  });
  event.waitUntil(net.catch(() => {}));   // a slow answer is still saved for the next visit
  const saved = await caches.match(PAGE, { cacheName: CACHE });
  const res = await netFirst(net, saved);
  return res === saved ? new Response((await saved.text()).replace('<html', '<html data-saved'), HTML) : res;
}
async function file(event, key) {
  const net = fetch(event.request).then(res => {
    if (res.ok) { const copy = res.clone(); event.waitUntil(caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {})); }
    return res;
  });
  event.waitUntil(net.catch(() => {}));
  return netFirst(net, await caches.match(key, { cacheName: CACHE }));
}
async function savedFirst(event) {
  const saved = await caches.match(event.request.url, { cacheName: CACHE });
  return saved ?? file(event, event.request.url);
}

self.addEventListener('install', event => {
  // The first visit is already saved, so the site opens without internet from the second time on.
  event.waitUntil(fetch(PAGE).then(res => res.ok && savePage(res)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') { if (url.pathname === '/' || url.pathname === '/index.html') event.respondWith(page(event)); }
    else if (url.pathname === '/app.js') event.respondWith(caches.match(url.pathname + url.search, { cacheName: CACHE }).then(saved => saved ?? fetch(req)));
    else if (/^\/(veri|img)\//.test(url.pathname)) event.respondWith(file(event, url.pathname));
  } else if (url.hostname === 'fonts.gstatic.com') event.respondWith(savedFirst(event));
  else if (url.hostname === 'fonts.googleapis.com') event.respondWith(file(event, req.url));
});
