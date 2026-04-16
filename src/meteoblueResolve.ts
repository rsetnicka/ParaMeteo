/**
 * Resolves a meteoblue **named** path segment (`…/meteogram/{slug}`) via their public location search API
 * so the widget and full-page meteogram show a place name instead of raw coordinates.
 * @see https://docs.meteoblue.com/en/weather-apis/further-apis/location-search-api
 */

const SEARCH_URL = 'https://www.meteoblue.com/en/server/search/query3'

type MeteoblueSearchResult = {
  name: string
  lat: number
  lon: number
  asl: number
  url: string
}

type MeteoblueSearchResponse = {
  results?: MeteoblueSearchResult[]
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

/** Public demo key — allowed for location search; CORS allows any origin. */
const DEMO_API_KEY = 'DEMOKEY'

/**
 * Returns meteoblue’s `url` slug for the search hit closest to the given coordinates, or `null`
 * if search fails or the best match is too far (bad query vs. map pin).
 */
export async function resolveMeteoblueSlug(
  query: string,
  lat: number,
  lon: number,
): Promise<{ slug: string; asl: number } | null> {
  const q = query.trim()
  if (!q) return null

  try {
    const u = new URL(SEARCH_URL)
    u.searchParams.set('query', q)
    u.searchParams.set('apikey', DEMO_API_KEY)
    const res = await fetch(u.toString())
    if (!res.ok) return null
    const data = (await res.json()) as MeteoblueSearchResponse
    const results = data.results ?? []
    if (!results.length) return null

    const top = results.slice(0, 12)
    let best = top[0]!
    let bestKm = haversineKm(lat, lon, best.lat, best.lon)
    for (const r of top) {
      const km = haversineKm(lat, lon, r.lat, r.lon)
      if (km < bestKm) {
        bestKm = km
        best = r
      }
    }

    if (bestKm > 120) return null

    const slug = best.url?.trim()
    if (!slug) return null

    return { slug, asl: Math.max(0, Math.round(best.asl)) }
  } catch {
    return null
  }
}
