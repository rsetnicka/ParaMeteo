import type { GeocodeHit } from './geocode'

export const SHMU_FALLBACK_ID = '31441'

export type ShmuResolveResult = {
  nwpMesto: string
  matchedName: string | null
  degraded: boolean
  message: string | null
}

type Station = { id: string; name: string }

const CACHE_JSON_KEY = 'parameteo-shmu-stations-json'
const CACHE_QUERY_PREFIX = 'parameteo-shmu-resolve:'

let stationsCache: Station[] | null = null

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
}

export async function loadShmuStations(): Promise<Station[]> {
  if (stationsCache) return stationsCache

  const raw = sessionStorage.getItem(CACHE_JSON_KEY)
  if (raw) {
    try {
      const p = JSON.parse(raw) as { stations: Station[] }
      stationsCache = p.stations
      return stationsCache!
    } catch {
      sessionStorage.removeItem(CACHE_JSON_KEY)
    }
  }

  const res = await fetch('/shmu-stations.json')
  if (!res.ok) throw new Error(`Could not load SHMU station list (${res.status}).`)
  const data = (await res.json()) as { stations: Station[] }
  stationsCache = data.stations
  try {
    sessionStorage.setItem(CACHE_JSON_KEY, JSON.stringify(data))
  } catch {
    /* ignore quota */
  }
  return stationsCache!
}

function scoreMatch(queryNorm: string, nameNorm: string): number {
  if (queryNorm === nameNorm) return 1000
  if (nameNorm.startsWith(queryNorm)) return 800 - nameNorm.length * 0.01
  if (nameNorm.includes(queryNorm)) return 600 - nameNorm.length * 0.01
  if (queryNorm.includes(nameNorm) && nameNorm.length >= 4) return 400
  return 0
}

function pickBestStation(
  stations: Station[],
  queryNorm: string,
  extraHints: string[],
): { station: Station | null; score: number } {
  const hints = [queryNorm, ...extraHints.map(normalize)].filter(Boolean)
  let best: { s: Station; score: number } | null = null

  for (const s of stations) {
    const nn = normalize(s.name)
    let sc = 0
    for (const h of hints) {
      sc = Math.max(sc, scoreMatch(h, nn))
    }
    if (sc > 0 && (!best || sc > best.score)) {
      best = { s, score: sc }
    }
  }
  return best ? { station: best.s, score: best.score } : { station: null, score: 0 }
}

export async function resolveShmuStation(
  userQuery: string,
  geo: GeocodeHit | null,
  /** When set, skips fetch (e.g. preloaded in parallel with geocode). Use `null` if load failed. */
  stationsInput?: Station[] | null,
): Promise<ShmuResolveResult> {
  const cacheKey = CACHE_QUERY_PREFIX + normalize(userQuery) + ':' + (geo ? `${geo.lat},${geo.lon}` : '')
  const cached = sessionStorage.getItem(cacheKey)
  if (cached) {
    try {
      return JSON.parse(cached) as ShmuResolveResult
    } catch {
      sessionStorage.removeItem(cacheKey)
    }
  }

  let stations: Station[]
  if (stationsInput !== undefined) {
    if (stationsInput === null) {
      const result: ShmuResolveResult = {
        nwpMesto: SHMU_FALLBACK_ID,
        matchedName: null,
        degraded: true,
        message: 'SHMU station list failed to load. Using fallback station.',
      }
      return result
    }
    stations = stationsInput
  } else {
    try {
      stations = await loadShmuStations()
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e)
      const result: ShmuResolveResult = {
        nwpMesto: SHMU_FALLBACK_ID,
        matchedName: null,
        degraded: true,
        message: `SHMU list unavailable (${err}). Using fallback station.`,
      }
      return result
    }
  }

  const queryNorm = normalize(userQuery)
  const hints: string[] = []
  if (geo?.displayName) {
    hints.push(
      ...geo.displayName
        .split(/[,;]/)
        .map((x) => normalize(x))
        .filter((x) => x.length >= 3),
    )
  }

  const { station: best, score: bestScore } = pickBestStation(
    stations,
    queryNorm,
    hints,
  )

  if (!best || bestScore < 500) {
    const result: ShmuResolveResult = {
      nwpMesto: SHMU_FALLBACK_ID,
      matchedName: null,
      degraded: true,
      message:
        'No matching SHMU station for that search. Using default station (nwp_mesto=' +
        SHMU_FALLBACK_ID +
        '). Try a Slovak town name.',
    }
    sessionStorage.setItem(cacheKey, JSON.stringify(result))
    return result
  }

  const result: ShmuResolveResult = {
    nwpMesto: best.id,
    matchedName: best.name,
    degraded: false,
    message: null,
  }
  sessionStorage.setItem(cacheKey, JSON.stringify(result))
  return result
}
