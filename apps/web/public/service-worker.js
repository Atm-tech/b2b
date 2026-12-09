const CACHE_NAME = "b-connect-shell-v11";
const APP_SHELL = ["/", "/manifest.webmanifest", "/apple-touch-icon.png", "/business-connect-icon-192.png", "/business-connect-icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  // Guide HTML and role-protected API responses must not enter the app-shell cache.
  if (/^\/guides?(?:\/|$)/.test(url.pathname)) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put("/", copy)).catch(() => {}));
          }
          return response;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  if (["script", "style", "image", "font"].includes(event.request.destination)) {
    const fresh = fetch(event.request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {}));
      }
      return response;
    });
    // Keep background refreshes alive and handle network failures on cache hits.
    event.waitUntil(fresh.then(() => {}, () => {}));
    event.respondWith(
      caches.match(event.request).then((cached) => {
        return cached || fresh;
      })
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const existing = windows[0];
    const url=event.notification.data?.url || "/";
    if(existing){if(new URL(url,self.location.origin).searchParams.has('stockRequests'))existing.postMessage({type:'bconnect-stock-requests'});return existing.focus();}
    return clients.openWindow(url);
  }));
});

self.addEventListener("push", (event) => {
  const payload = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(payload.title || "B CONNECT", {
    body: payload.body || "You have a new update.",
    icon: "/business-connect-icon-192.png",
    badge: "/business-connect-icon-192.png",
    tag: payload.tag || "b-connect-update",
    data: { url: payload.url || "/" }
  }));
});
