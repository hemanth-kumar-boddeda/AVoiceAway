// AVoiceAway service worker. Deliberately tiny and safe: it caches ONLY the offline help page and the app icons.
// It never stores an API response, a page that belongs to a household, a cookie, a memory or a care record: every other request goes straight to the network.
const VERSION = "avoiceaway-sw-1";
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  if (url.origin !== location.origin) return;
  if (PRECACHE.includes(url.pathname)) return void e.respondWith(caches.match(r).then((hit) => hit || fetch(r)));
  // Only when the network is unreachable does a page navigation show the offline help; the page itself is never kept.
  if (r.mode === "navigate") e.respondWith(fetch(r).catch(() => caches.match("/offline.html")));
});
