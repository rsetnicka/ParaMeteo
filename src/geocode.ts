/** OpenStreetMap Nominatim — follow https://operations.osmfoundation.org/policies/nominatim/ */

const NOMINATIM_DEV = '/nominatim'
const NOMINATIM_PROD = 'https://nominatim.openstreetmap.org'

function nominatimBase(): string {
  return import.meta.env.DEV ? NOMINATIM_DEV : NOMINATIM_PROD
}

function contactEmail(): string {
  return import.meta.env.VITE_NOMINATIM_EMAIL ?? 'parameteo-local@invalid'
}

export type GeocodeHit = {
  lat: number
  lon: number
  displayName: string
}

export async function geocode(query: string): Promise<GeocodeHit> {
  const q = query.trim()
  if (!q) throw new Error('Enter a place name.')

  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: '1',
    email: contactEmail(),
  })

  const url = `${nominatimBase()}/search?${params}`
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'Accept-Language': 'en,sk;q=0.9',
    },
  })

  if (!res.ok) {
    throw new Error(`Geocoder returned ${res.status}. Try again later.`)
  }

  const data = (await res.json()) as Array<{
    lat: string
    lon: string
    display_name: string
  }>

  if (!data?.length) {
    throw new Error('No place found for that search.')
  }

  const hit = data[0]
  return {
    lat: parseFloat(hit.lat),
    lon: parseFloat(hit.lon),
    displayName: hit.display_name,
  }
}
