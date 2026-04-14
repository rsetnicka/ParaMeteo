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
 * Adds `detail=meteogram` + marker so the forecast chart opens for the geocoded point.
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
  u.searchParams.set('metricWind', 'default')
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

/** XCMeteo has no stable public deeplink; map centers via in-app search. */
export function buildXcMeteoUrl(): string {
  return 'http://www.xcmeteo.net/'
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
