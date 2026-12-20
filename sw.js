// Offline support + tez load: pehle cache se foran dikhata hai, aur peeche se naya version la kar cache tazah karta hai.
// Sirf apni files cache hoti hain. Supabase ka data aur admin page kabhi cache nahi hote.
const CACHE = "dukaan-bill-v3";
const FILES = ["./", "index.html", "style.css", "manifest.json", "icon.svg",
  "supabase.js", "supabase-config.js", "config.js", "storage.js", "cloud.js", "print.js", "app.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (/admin\.(html|js)$/.test(url.pathname)) return;            // admin page seedha network se
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(r => {
      if (r && r.ok) cache.put(e.request, r.clone());
      return r;
    }).catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }           // cache se foran, peeche se tazah
    const net = await fresh;
    if (net) return net;
    return (e.request.mode === "navigate" && await cache.match("index.html")) || Response.error();
  })());
});
