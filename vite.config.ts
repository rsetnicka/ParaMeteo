import { defineConfig, type Connect, type Plugin } from 'vite'

const METEOBLUE_PROXY_PREFIX = '/meteoblue-widget'

/**
 * Proxies only `/meteoblue-widget/en/weather/widget/meteogram/…` → meteoblue.com
 * and drops `X-Frame-Options` so the widget can load in an iframe on the dev origin.
 * (meteoblue’s HTML loads scripts from absolute URLs, so same-origin framing works.)
 */
function meteoblueWidgetProxyPlugin(): Plugin {
  const allowedPathPrefix = `${METEOBLUE_PROXY_PREFIX}/en/weather/widget/meteogram/`

  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const raw = req.url ?? ''
    if (!raw.startsWith(METEOBLUE_PROXY_PREFIX)) return next()

    const q = raw.indexOf('?')
    const path = q === -1 ? raw : raw.slice(0, q)
    const search = q === -1 ? '' : raw.slice(q)

    if (!path.startsWith(allowedPathPrefix)) {
      res.statusCode = 404
      res.end('not found')
      return
    }

    const upstreamPath = path.slice(METEOBLUE_PROXY_PREFIX.length)
    const upstream = `https://www.meteoblue.com${upstreamPath}${search}`
    const method = req.method === 'HEAD' ? 'HEAD' : 'GET'
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405
      res.end('method not allowed')
      return
    }

    void (async () => {
      try {
        const r = await fetch(upstream, {
          method,
          headers: {
            'user-agent': 'ParaMeteo-widget-proxy',
            accept: req.headers.accept ?? '*/*',
            'accept-language': req.headers['accept-language'] ?? 'en',
          },
        })
        res.statusCode = r.status
        const ct = r.headers.get('content-type')
        if (ct) res.setHeader('Content-Type', ct)
        const cc = r.headers.get('cache-control')
        if (cc) res.setHeader('Cache-Control', cc)
        if (method === 'HEAD') {
          res.end()
          return
        }
        const buf = Buffer.from(await r.arrayBuffer())
        res.end(buf)
      } catch {
        res.statusCode = 502
        res.end('bad gateway')
      }
    })()
  }

  return {
    name: 'meteoblue-widget-proxy',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

export default defineConfig({
  plugins: [meteoblueWidgetProxyPlugin()],
  server: {
    proxy: {
      '/nominatim': {
        target: 'https://nominatim.openstreetmap.org',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/nominatim/, ''),
      },
    },
  },
})
