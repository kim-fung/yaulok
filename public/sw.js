// Keeps what the game has already downloaded, so that it opens quickly and works with no connection.
const STORE = "yaulok-1";
const HOME = new URL("./", self.location).href;
const isCode = (url) => url.startsWith(`${HOME}assets/`);
/** Pictures carry a version in their address, so like code they never change under the same one. */
const isFixed = (url) => isCode(url) || new URL(url).searchParams.has("v");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("yaulok-") && name !== STORE) await caches.delete(name);
  await self.clients.claim();
})()));

/** Fetches something and keeps it, in place of any other version. */
async function fetchFresh(store, request, key = request.url) {
  const answer = await fetch(request);
  if (answer.status !== 200) return answer;
  const copy = answer.clone();
  try {
    await store.delete(key, { ignoreSearch: true });
    await store.put(key, copy);
  } catch {
    // There may be no room left, and the game works without it
  }
  return answer;
}

/** The first visit downloads things before this is running, so the page says what they were. */
self.addEventListener("message", (event) => {
  const { data } = event;
  if (!Array.isArray(data)) return;
  event.waitUntil((async () => {
    const store = await caches.open(STORE);
    for (const url of new Set([HOME, ...data])) if (url.startsWith(HOME) && !(await store.match(url))) await fetchFresh(store, new Request(url)).catch(() => {});
  })());
});

/** Swaps the code of older versions for what the new page uses. The old code stays until all of the new has arrived. */
async function update(store, page) {
  const used = [...(await page.text()).matchAll(/assets\/[\w.-]+/g)].map(([path]) => HOME + path);
  for (const url of used) if (!(await store.match(url)) && !(await fetchFresh(store, new Request(url))).ok) return;
  // Early versions kept pictures with no version in their address
  const isOld = (url) => (isCode(url) ? !used.includes(url) : /\/scans\/(?!loading-)/.test(url) && !isFixed(url));
  for (const { url } of await store.keys()) if (isOld(url)) await store.delete(url);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(HOME)) return;
  if (request.mode === "navigate") {
    // Other addresses, such as a picture opened by itself, are left to the browser
    const { origin, pathname } = new URL(request.url);
    if (![HOME, `${HOME}index.html`].includes(origin + pathname)) return;
    // The page itself is always fetched if possible, so new versions show up straight away
    event.respondWith((async () => {
      const store = await caches.open(STORE);
      try {
        const page = await fetchFresh(store, request, HOME);
        if (page.ok) event.waitUntil(update(store, page.clone()).catch(() => {}));
        return page;
      } catch {
        return (await store.match(HOME)) ?? Response.error();
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const store = await caches.open(STORE);
    const kept = await store.match(request.url);
    if (kept && isFixed(request.url)) return kept;
    const fresh = fetchFresh(store, request);
    if (!kept) return fresh;
    // Anything else is shown straight away, and checked for next time
    event.waitUntil(fresh.catch(() => {}));
    return kept;
  })());
});
