# ParaMeteo

Single-page dashboard: one search bar and a **2×4 grid** of embedded weather tools for paragliding (Paraglidable, SHMU meteogram, XCMeteo, SHMU EPSGRAM, meteoblue meteogram, Windy, Soaringmeteo).

## Run locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Configuration

- **Nominatim** (OpenStreetMap geocoding): set `VITE_NOMINATIM_EMAIL` in `.env` to a contact address you control. The [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) applies.
- **meteoblue widget** (optional): the official embed uses the same query parameters as [their setup page](https://www.meteoblue.com/en/weather/widget/setupmeteogram) (`geoloc`, units, `forecast_days`, `layout`, etc.). meteoblue sends **`X-Frame-Options: SAMEORIGIN`**, so a **direct** `https://www.meteoblue.com/…` iframe from another origin is blocked. **Local dev** (`npm run dev`) serves a **restricted proxy** at `/meteoblue-widget/en/weather/widget/meteogram/…` that forwards only that path to meteoblue and drops `X-Frame-Options`, so the widget can render in-panel (their HTML loads scripts from absolute URLs on meteoblue CDNs). For **production**, either use **Open widget** / **Full page** in a new tab, or deploy behind a reverse proxy with the same path prefix and `proxy_hide_header X-Frame-Options`, then set `VITE_METEOBLUE_WIDGET_IFRAME_ORIGIN` to your site origin at build time so the iframe targets your proxy. If the configurator gives a **named** path (e.g. `straník_slovakia_3057428`) and a `sig` tied to it, set `VITE_METEOBLUE_WIDGET_SLUG` to that slug instead of relying on coordinate tokens. Optional keys: `VITE_METEOBLUE_USER_KEY`, `VITE_METEOBLUE_EMBED_KEY`, `VITE_METEOBLUE_WIDGET_SIG`.
- **SHMU station list**: `public/shmu-stations.json` is generated from the official meteogram page. Refresh it occasionally:

  ```bash
  npm run fetch-shmu-stations
  ```

## Embedding note

Some sites send `X-Frame-Options` or CSP `frame-ancestors` that **block iframes** when embedded from another origin. **Windy** uses the official embed widget (`embed.windy.com`) in the panel; **Open** goes to the full `windy.com` map (the main site does not allow being framed). **meteoblue** blocks direct cross-origin framing; **dev** and optional **`VITE_METEOBLUE_WIDGET_IFRAME_ORIGIN`** use the in-app `/meteoblue-widget/…` proxy so the widget can appear in-panel. Static builds without that proxy keep **Open widget** and **Full page** in a new tab. Other panels still have **Open** if a frame stays blank.

## Attribution

Geocoding data © OpenStreetMap contributors, ODbL 1.0.

## Tech

Vite + TypeScript. Dev server proxies `/nominatim` → `nominatim.openstreetmap.org` to avoid CORS issues during development; production builds call Nominatim directly from the browser (HTTPS hosts usually work; use your own proxy if needed).
