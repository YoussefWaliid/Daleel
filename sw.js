const CACHE_NAME = "daleel-pwa-v9";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?v=9",
  "./app.js?v=9",
  "./data.json",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never cache server API proxy routes or live TMDB API calls
  if (
    url.pathname.startsWith("/api/") ||
    url.hostname === "api.themoviedb.org"
  ) {
    return;
  }

  // Cache Google Fonts with CacheFirst
  if (
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then(
          (cached) =>
            cached ||
            fetch(request)
              .then((res) => {
                if (res.ok || res.type === "opaque") {
                  cache.put(request, res.clone());
                }
                return res;
              })
              .catch(() => cached)
        )
      )
    );
    return;
  }

  // Network-first for same-origin navigation, data.json, CSS, and JS so updates arrive immediately
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(request, { ignoreSearch: request.mode === "navigate" || url.pathname.endsWith("/data.json") }).then((cached) => {
            if (cached) return cached;
            if (request.mode === "navigate") {
              return caches.match("./index.html");
            }
            return new Response("Offline", { status: 503, statusText: "Offline" });
          })
        )
    );
  }
});
