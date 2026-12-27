// Keeps a copy of the app on the iPad so it opens with no internet.
// Change VERSION whenever any file changes: iPads pick up the new copy the next time the app is reopened.
const VERSION = "maths-2";
const FILES = ["./", "index.html", "style.css", "app.js", "core.js", "store.js", "tests.js", "tests.json", "weights.js", "manifest.webmanifest", "icon-180.png", "icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("maths-") && k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.open(VERSION).then(async (c) => (await c.match(e.request, { ignoreSearch: true })) ?? fetch(e.request)));
});
