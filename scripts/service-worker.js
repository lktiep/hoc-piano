const version = '__BUILD_ID__'
const files = '__PRECACHE__'
const scope = self.registration.scope
const prefix = `hoc-piano:${scope}:`
const cacheName = prefix + version
// Pages redirects index.html to the directory URL. Cache the final URL for navigations.
const home = scope
const index = new URL('index.html', scope)
const assetRoot = new URL('assets/', scope).href
const urls = new Set(files.map((file) => file === 'index.html' ? home : new URL(file, scope).href))

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll([...urls].map((url) => new Request(url, { cache: 'reload', redirect: url === home ? 'error' : 'follow' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = (await caches.keys()).filter((key) => key.startsWith(prefix))
    // An open page may still need the preceding build's hashed worker or font.
    const previous = keys.slice(0, keys.indexOf(cacheName))
    await Promise.all(previous.slice(0, -1).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || !url.href.startsWith(scope)) return
  const navigation = request.mode === 'navigate' && (url.pathname === new URL(scope).pathname || url.pathname === index.pathname)
  const key = navigation ? home : url.href
  const isHashedAsset = key.startsWith(assetRoot)
  if (!urls.has(key) && !isHashedAsset) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    const cached = await cache.match(key)
    if (cached) return cached

    if (isHashedAsset) {
      for (const name of (await caches.keys()).reverse()) {
        if (name === cacheName || !name.startsWith(prefix)) continue
        const previous = await caches.match(key, { cacheName: name })
        if (previous) return previous
      }
    }
    return fetch(request)
  })())
})
