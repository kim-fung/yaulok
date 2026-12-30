// Keeps what the game has already downloaded, so that it opens quickly and works with no connection.
const STORE = "yaulok-1";
const HOME = new URL("./", self.location).href;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("yaulok-") && name !== STORE) await caches.delete(name);
  await self.clients.claim();
})()));

/** The first visit downloads things before this is running, so the page says what they were. */
self.addEventListener("message", (event) => {
  const { data } = event;
  if (!Array.isArray(data)) return;
  event.waitUntil((async () => {
    const store = await caches.open(STORE);
    for (const url of new Set([HOME, ...data])) if (url.startsWith(HOME) && !(await store.match(url))) await store.add(url).catch(() => {});
  })());
});

/** Forgets code from older versions, once the page that uses the new one has arrived. */
async function tidy(store, page) {
  const used = await page.text();
  for (const { url } of await store.keys()) if (url.startsWith(`${HOME}assets/`) && !used.includes(url.slice(HOME.length))) await store.delete(url);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(HOME)) return;
  event.respondWith((async () => {
    const store = await caches.open(STORE);
    const fetchFresh = async (key) => {
      const answer = await fetch(request);
      if (answer.status === 200) await store.put(key, answer.clone()).catch(() => {});
      return answer;
    };
    // The page itself is always fetched if possible, so new versions show up straight away
    if (request.mode === "navigate") {
      try {
        const page = await fetchFresh(HOME);
        if (page.ok) event.waitUntil(tidy(store, page.clone()));
        return page;
      } catch {
        return (await store.match(HOME)) ?? Response.error();
      }
    }
    const kept = await store.match(request.url);
    // Built code never changes under the same name. Pictures might, so those are checked for next time
    if (kept && request.url.startsWith(`${HOME}assets/`)) return kept;
    const fresh = fetchFresh(request.url);
    if (!kept) return fresh;
    event.waitUntil(fresh.catch(() => {}));
    return kept;
  })());
});
