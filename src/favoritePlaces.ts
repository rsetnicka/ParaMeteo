import raw from './favorite-places.json' with { type: 'json' }

export type FavoritePlace = {
  id: string
  label: string
  lat: number
  lon: number
  displayName: string
  /** SHMU `nwp_mesto` id from `public/shmu-stations.json` — recommended for stable SHMU panels. */
  shmuNwpMesto?: string
  /** Shown in status when `shmuNwpMesto` is set; defaults to `label`. */
  shmuStationName?: string
  /** Passed to XCMeteo `s=`; defaults to `label`. */
  xcmeteoSearch?: string
}

export const favoritePlaces: FavoritePlace[] = raw.places as FavoritePlace[]
