const CACHE_NAME = "jepangin-bunpou-v4";
const DATA_CACHE_NAME = "jepangin-bunpou-data-v4";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json"
];

const DATA_ASSETS = [
  "./data/n5.json",
  "./data/n4.json",
  "./data/n3.json",
  "./data/n2.json",
  "./data/n1.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)),
      caches.open(DATA_CACHE_NAME).then((cache) =>
        Promise.allSettled(
          DATA_ASSETS.map((url) =>
            fetch(new Request(url, { cache: "no-store" })).then((res) => {
              if (res && res.ok) {
                return cache.put(url, res);
              }
            })
          )
        )
      )
    ])
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const validCaches = [CACHE_NAME, DATA_CACHE_NAME];
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => !validCaches.includes(key))
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

function isBunpouDataRequest(requestUrl) {
  return requestUrl.pathname.includes("/data/") && requestUrl.pathname.endsWith(".json");
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  // Network-first untuk file materi bunpou agar penambahan/edit JSON otomatis terdeteksi
  if (isBunpouDataRequest(requestUrl)) {
    event.respondWith(
      fetch(new Request(event.request, { cache: "no-store" }))
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === "basic") {
            const clone = networkResponse.clone();
            caches.open(DATA_CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request).then(
            (cachedData) =>
              cachedData ||
              new Response("Data bunpou tidak tersedia saat offline.", {
                status: 503,
                statusText: "Offline"
              })
          )
        )
    );
    return;
  }

  // Cache-first + update latar belakang untuk aset utama aplikasi
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchAndUpdate = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === "basic") {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return networkResponse;
        })
        .catch(() => null);

      if (cachedResponse) {
        event.waitUntil(fetchAndUpdate);
        return cachedResponse;
      }

      return fetchAndUpdate.then(
        (res) =>
          res ||
          (event.request.mode === "navigate"
            ? caches.match("./index.html")
            : new Response("Offline", { status: 503, statusText: "Offline" }))
      );
    })
  );
});