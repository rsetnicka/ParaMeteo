# ParaMeteo

Single-page dashboard: one search bar and a **2×3 grid** of embedded weather tools for paragliding (Paraglidable, SHMU meteogram, XCMeteo, Windy, SHMU EPSGRAM, Soaringmeteo).

## Run locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Configuration

- **Nominatim** (OpenStreetMap geocoding): set `VITE_NOMINATIM_EMAIL` in `.env` to a contact address you control. The [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) applies.
- **SHMU station list**: `public/shmu-stations.json` is generated from the official meteogram page. Refresh it occasionally:

  ```bash
  npm run fetch-shmu-stations
  ```

## Embedding note

Some sites send `X-Frame-Options` or CSP `frame-ancestors` that **block iframes** when embedded from another origin. **Windy** uses the official embed widget (`embed.windy.com`) in the panel; **Open** goes to the full `windy.com` map (the main site does not allow being framed). Other panels still have **Open** if a frame stays blank.

## Attribution

Geocoding data © OpenStreetMap contributors, ODbL 1.0.

## Tech

Vite + TypeScript. Dev server proxies `/nominatim` → `nominatim.openstreetmap.org` to avoid CORS issues during development; production builds call Nominatim directly from the browser (HTTPS hosts usually work; use your own proxy if needed).
