// Reads a public page for SiteCheck, which runs in the browser and cannot read sites that send no
// CORS headers. GET /fetch?url=<absolute http(s) URL>. Only SiteCheck's own page may call it.
const SITE = 'https://sitecheck.drawnui.net'
const MAX = 15_000_000
const cors = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Expose-Headers': 'X-Final-Url, X-Proxy-Error', 'Vary': 'Origin' }
const fail = (status, text) => new Response(text, { status, headers: { ...cors, 'Content-Type': 'text/plain', 'X-Proxy-Error': '1' } })

function privateHost(h) {
  h = h.replace(/^\[|\]$/g, '').toLowerCase()
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (v4) {
    const [a, b] = [+v4[1], +v4[2]]
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128)
  }
  return h.includes(':') // IPv6 literals: none are needed for public sites
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, HEAD', 'Access-Control-Max-Age': '86400' } })
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'GET only')
    const origin = req.headers.get('Origin'), site = req.headers.get('Sec-Fetch-Site')
    if (!(site === 'same-origin' || origin === SITE)) return fail(403, 'SiteCheck only')
    const { success } = await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') || 'x' })
    if (!success) return fail(429, 'Too many requests')
    let target
    try { target = new URL(new URL(req.url).searchParams.get('url')) } catch { return fail(400, 'Bad url') }
    if (!/^https?:$/.test(target.protocol) || target.username || target.password || privateHost(target.hostname)) return fail(403, 'Public http(s) sites only')
    // Redirects followed here (sites send visitors to www, https or a regional edition), each hop
    // checked like the first one.
    let r
    for (let hop = 0; ; hop++) {
      try {
        r = await fetch(target, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DrawnUI-SiteCheck/1.0; +https://sitecheck.drawnui.net)', 'Accept': req.headers.get('Accept') || '*/*' }, signal: AbortSignal.timeout(20000) })
      } catch { return fail(502, 'Site unreachable') }
      if (r.status < 300 || r.status >= 400 || !r.headers.get('Location')) break
      if (hop === 10) return fail(508, 'Too many redirects')
      target = new URL(r.headers.get('Location'), target)
      if (!/^https?:$/.test(target.protocol) || privateHost(target.hostname)) return fail(403, 'Public http(s) sites only')
    }
    const len = +r.headers.get('Content-Length')
    if (len > MAX) return fail(413, 'Response exceeds 15 MB.')
    const headers = { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Final-Url': target.href }
    return new Response(req.method === 'HEAD' ? null : r.body, { status: r.status, headers })
  }
}
