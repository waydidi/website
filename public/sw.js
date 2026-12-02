/* PWA is excluded from Waydidi's product scope. This self-unregistering worker
   safely cleans up legacy waydidi-pwa-* caches for returning visitors and
   unregisters itself without intercepting any network requests. */
const CACHE_PREFIX = "waydidi-pwa-";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting ? self.skipWaiting() : Promise.resolve());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX)).map((key) => caches.delete(key)));
    if (self.registration && typeof self.registration.unregister === "function") {
      await self.registration.unregister();
    }
  })());
});
