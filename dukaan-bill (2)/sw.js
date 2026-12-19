// Offline support: pehle internet se lata hai, na ho to cache se chalata hai.
// Sirf apni files cache hoti hain. Supabase ka data kabhi cache nahi hota.
const CACHE = "dukaan-bill-v2";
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
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request))
  );
});
