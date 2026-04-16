/** Build third-party URLs from coordinates and SHMU station id. */

export type MapZoom = {
  mapZoom: number
  windyZoom: number
  soaringZoom: number
}

export const defaultZoom: MapZoom = {
  mapZoom: 10,
  windyZoom: 10,
  soaringZoom: 7.4,
}

function windyCoord(n: number): string {
  const s = n.toFixed(6).replace(/\.?0+$/, '')
  return s.includes('.') ? s : `${s}.0`
}

export function buildParaglidableUrl(lat: number, lon: number, zoom: number): string {
  const u = new URL('https://paraglidable.com/')
  u.searchParams.set('lat', lat.toFixed(5))
  u.searchParams.set('lon', lon.toFixed(5))
  u.searchParams.set('zoom', String(zoom))
  return u.toString()
}

/**
 * Full Windy site with meteogram for coordinates (new tab).
 * Path form opens the right-hand forecast / meteogram; query keeps map zoom + picker.
 * @see https://community.windy.com/topic/77/windy-com-url-parameters/1
 */
export function buildWindyUrl(lat: number, lon: number, zoom: number): string {
  const a = windyCoord(lat)
  const b = windyCoord(lon)
  const z = String(Math.min(18, Math.max(3, Math.round(zoom))))
  return `https://www.windy.com/${a}/${b}/meteogram?${a},${b},${z},d:picker`
}

/**
 * Official embed widget — intended for iframes (see https://embed.windy.com/).
 * Adds `detail=meteogram`, `marker=true`, and `detailLat` / `detailLon` so the spot
 * (pin + meteogram) matches the geocoded place; wind speed uses m/s.
 * Full search UI is only on windy.com — use {@link buildWindyUrl} in a new tab for that.
 */
export function buildWindyEmbedUrl(lat: number, lon: number, zoom: number): string {
  const la = lat.toFixed(5)
  const lo = lon.toFixed(5)
  const z = String(Math.min(18, Math.max(3, Math.round(zoom))))
  const u = new URL('https://embed.windy.com/embed2.html')
  u.searchParams.set('lat', la)
  u.searchParams.set('lon', lo)
  u.searchParams.set('zoom', z)
  u.searchParams.set('overlay', 'wind')
  u.searchParams.set('level', 'surface')
  u.searchParams.set('type', 'map')
  u.searchParams.set('location', 'coordinates')
  u.searchParams.set('detail', 'meteogram')
  u.searchParams.set('detailLat', la)
  u.searchParams.set('detailLon', lo)
  u.searchParams.set('marker', 'true')
  u.searchParams.set('menu', '')
  u.searchParams.set('message', '')
  u.searchParams.set('calendar', '')
  u.searchParams.set('pressure', '')
  u.searchParams.set('metricWind', 'm/s')
  u.searchParams.set('metricTemp', 'default')
  u.searchParams.set('radarRange', '-1')
  return u.toString()
}

export function buildSoaringmeteoUrl(
  lat: number,
  lng: number,
  z: number,
): string {
  const u = new URL('https://soaringmeteo.org/v2/')
  u.searchParams.set('lat', lat.toFixed(5))
  u.searchParams.set('lng', lng.toFixed(5))
  u.searchParams.set('z', String(z))
  u.searchParams.set('model', 'wrf')
  u.searchParams.set('zone', 'alps-overview')
  return u.toString()
}

/**
 * XCMeteo stores UI state in the query string as comma-separated `name=value`
 * pairs (see their `state` helper: values are encodeURIComponent with `%3A` → `:`).
 * - `p`: lon×lat as `${lon}x${lat}` (longitude first)
 * - `t`: UTC time `YYYY-MM-DDTHH:mm:ssZ` (no ms), always **12:00** on the UTC calendar day chosen below
 * - `s`: optional place search text (opens / primes the site search)
 * - `dayOffset`: added to the UTC calendar day of `at` (default 0). Use `1` for “tomorrow” on first load.
 */
function xcmeteoTime12Utc(calendarDayUtc: Date): string {
  const t = new Date(
    Date.UTC(
      calendarDayUtc.getUTCFullYear(),
      calendarDayUtc.getUTCMonth(),
      calendarDayUtc.getUTCDate(),
      12,
      0,
      0,
      0,
    ),
  )
  return t.toISOString().slice(0, 19) + 'Z'
}

export function buildXcMeteoUrl(
  lat: number,
  lon: number,
  options?: { at?: Date; dayOffset?: number; search?: string },
): string {
  const base = options?.at ?? new Date()
  const dayOff = options?.dayOffset ?? 0
  const calendarDayUtc = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + dayOff, 0, 0, 0, 0),
  )
  const p = `${lon}x${lat}`
  const t = xcmeteoTime12Utc(calendarDayUtc)
  const enc = (v: string) => encodeURIComponent(v).replace(/%3A/g, ':')
  const parts = [`p=${enc(p)}`, `t=${enc(t)}`]
  const search = options?.search?.trim()
  if (search) parts.push(`s=${enc(search)}`)
  return `http://www.xcmeteo.net/?${parts.join(',')}`
}

export function buildShmuMeteogramUrl(nwpMesto: string): string {
  const u = new URL('https://www.shmu.sk/sk/')
  u.searchParams.set('page', '1')
  u.searchParams.set('id', 'meteo_num_mgram')
  u.searchParams.set('nwp_mesto', nwpMesto)
  return u.toString()
}

export function buildShmuAladinUrl(nwpMesto: string): string {
  const u = new URL('https://www.shmu.sk/sk/')
  u.searchParams.set('page', '2673')
  u.searchParams.set('nwp_mesto', nwpMesto)
  return `${u.toString()}#alaef`
}

/**
 * Meteoblue 5-day meteogram (web page). Path segment is `{lat}{N|S}{lon}{E|W}{asl}` (asl in metres;
 * `0` lets meteoblue infer elevation). Named URLs like `…/straník_slovakia_3057428` also work; coordinates
 * match any geocoded place.
 * @see https://www.meteoblue.com/en/weather/forecast/meteogramweb/
 */
function meteoblueCoordToken(value: number, axis: 'lat' | 'lon'): string {
  const abs = Math.abs(value)
  const s = abs.toFixed(3).replace(/\.?0+$/, '')
  const num = s.includes('.') ? s : `${s}.0`
  if (axis === 'lat') return value >= 0 ? `${num}N` : `${num}S`
  return value >= 0 ? `${num}E` : `${num}W`
}

export type MeteobluePathOptions = {
  /** Path segment from meteoblue location search (`url` field), e.g. `bratislava_slovakia_3060972`. */
  namedSlug?: string
}

function encodeMeteobluePathSegment(segment: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(segment))
  } catch {
    return encodeURIComponent(segment)
  }
}

/** Path segment after `…/meteogram/` — env slug, resolved name, or coordinates. */
function meteoblueWidgetLocationSegment(
  lat: number,
  lon: number,
  aslMeters: number,
  pathOptions?: MeteobluePathOptions,
): string {
  const envSlug = import.meta.env.VITE_METEOBLUE_WIDGET_SLUG?.trim()
  if (envSlug) {
    return encodeMeteobluePathSegment(envSlug)
  }
  const named = pathOptions?.namedSlug?.trim()
  if (named) {
    return encodeMeteobluePathSegment(named)
  }
  const asl = Math.max(0, Math.round(aslMeters))
  return `${meteoblueCoordToken(lat, 'lat')}${meteoblueCoordToken(lon, 'lon')}${String(asl)}`
}

export function buildMeteoblueMeteogramUrl(
  lat: number,
  lon: number,
  aslMeters = 0,
  pathOptions?: MeteobluePathOptions,
): string {
  const named = pathOptions?.namedSlug?.trim()
  if (named) {
    return `https://www.meteoblue.com/en/weather/forecast/meteogramweb/${encodeMeteobluePathSegment(named)}`
  }
  const asl = Math.max(0, Math.round(aslMeters))
  const path = `${meteoblueCoordToken(lat, 'lat')}${meteoblueCoordToken(lon, 'lon')}${String(asl)}`
  return `https://www.meteoblue.com/en/weather/forecast/meteogramweb/${path}`
}

/**
 * Official meteogram **widget** iframe URL (path uses the same `{lat}{N|S}{lon}{E|W}{asl}` token as the full site).
 * Optional `VITE_METEOBLUE_*` keys from the meteoblue widget configurator are appended when set (signed widgets).
 * @see https://www.meteoblue.com/en/weather/widget/setupmeteogram
 */
export function buildMeteoblueWidgetIframeSrc(
  lat: number,
  lon: number,
  aslMeters = 0,
  pathOptions?: MeteobluePathOptions,
): string {
  const pathSeg = meteoblueWidgetLocationSegment(lat, lon, aslMeters, pathOptions)
  const u = new URL(`https://www.meteoblue.com/en/weather/widget/meteogram/${pathSeg}`)
  u.searchParams.set('geoloc', 'fixed')
  u.searchParams.set('temperature_units', 'CELSIUS')
  u.searchParams.set('windspeed_units', 'METER_PER_SECOND')
  u.searchParams.set('precipitation_units', 'MILLIMETER')
  u.searchParams.set('forecast_days', '5')
  u.searchParams.set('layout', 'dark')
  u.searchParams.set('autowidth', 'auto')
  const userKey = import.meta.env.VITE_METEOBLUE_USER_KEY
  const embedKey = import.meta.env.VITE_METEOBLUE_EMBED_KEY
  const sig = import.meta.env.VITE_METEOBLUE_WIDGET_SIG
  if (userKey) u.searchParams.set('user_key', userKey)
  if (embedKey) u.searchParams.set('embed_key', embedKey)
  if (sig) u.searchParams.set('sig', sig)
  return u.toString()
}
