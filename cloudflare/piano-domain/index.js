// Serve the current production Pages release on the piano custom domain.
export default {
  fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    }
    const url = new URL(request.url)
    url.hostname = 'hoc-piano.pages.dev'
    url.protocol = 'https:'
    url.port = ''
    const headers = new Headers()
    for (const name of ['accept', 'if-none-match', 'if-modified-since', 'range', 'if-range']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name))
    }
    return fetch(url, { method: request.method, headers, redirect: 'manual' })
  },
}
