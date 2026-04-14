import './style.css'
import { geocode } from './geocode'
import { loadShmuStations, resolveShmuStation } from './shmuResolve'
import {
  buildParaglidableUrl,
  buildShmuAladinUrl,
  buildShmuMeteogramUrl,
  buildSoaringmeteoUrl,
  buildWindyEmbedUrl,
  buildWindyUrl,
  buildXcMeteoUrl,
  defaultZoom,
} from './urls'

type PanelId =
  | 'paraglidable'
  | 'shmu-mgram'
  | 'xcmeteo'
  | 'windy'
  | 'shmu-aladin'
  | 'soaring'

const panels: { id: PanelId; title: string; hint?: string; openLabel?: string }[] = [
  { id: 'paraglidable', title: 'Paraglidable' },
  { id: 'shmu-mgram', title: 'SHMU — Meteogram (ALADIN)' },
  { id: 'xcmeteo', title: 'XCMeteo', hint: 'No public location URL — use search inside the site.' },
  {
    id: 'windy',
    title: 'Windy',
    hint: 'The embed has no search box — use the bar at the top of this page, then Search. “Meteogram” opens full Windy with the chart for that place.',
    openLabel: 'Meteogram',
  },
  { id: 'shmu-aladin', title: 'SHMU — EPSGRAM (A-LAEF)' },
  { id: 'soaring', title: 'Soaringmeteo' },
]

const DEFAULT_LAT = 48.509
const DEFAULT_LON = 17.322

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string> = {},
  children: (string | Node)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = v
    else if (k === 'textContent') node.textContent = v
    else node.setAttribute(k, v)
  }
  for (const c of children) {
    node.append(typeof c === 'string' ? document.createTextNode(c) : c)
  }
  return node
}

function buildShell(): void {
  const root = document.querySelector<HTMLDivElement>('#app')!
  root.innerHTML = ''

  const header = el('header', { className: 'app-header' })
  const form = el('form', { className: 'search-form', id: 'search-form' })
  const input = el('input', {
    type: 'search',
    id: 'place-query',
    name: 'q',
    placeholder: 'Town, mountain, or place (searches all panels)',
    autocomplete: 'off',
    'aria-label': 'Location search',
  }) as HTMLInputElement
  const submit = el('button', { type: 'submit', className: 'search-submit' }, ['Search'])
  const status = el('p', { className: 'status', id: 'status', 'aria-live': 'polite' })
  form.append(input, submit)
  header.append(form, status)

  const grid = el('main', { className: 'panel-grid' })
  for (const p of panels) {
    const section = el('section', {
      className: 'panel',
      'data-panel': p.id,
      'aria-label': p.title,
    })
    const head = el('div', { className: 'panel-head' })
    const title = el('span', { className: 'panel-title' }, [p.title])
    const open = el('a', {
      className: 'open-link',
      target: '_blank',
      rel: 'noopener noreferrer',
      href: '#',
    }) as HTMLAnchorElement
    open.textContent = p.openLabel ?? 'Open'
    head.append(title, open)
    const hint = p.hint
      ? el('p', { className: 'panel-hint' }, [p.hint])
      : null
    const body = el('div', { className: 'panel-body' })
    const iframe = el('iframe', {
      className: 'panel-frame',
      title: p.title,
      sandbox:
        'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms',
      loading: 'lazy',
      referrerpolicy: 'no-referrer-when-downgrade',
    }) as HTMLIFrameElement
    body.append(iframe)
    section.append(head)
    if (hint) section.append(hint)
    section.append(body)
    grid.append(section)
  }

  root.append(header, grid)
}

/** Windy’s embed is a SPA; blank first so each search reloads the new coordinates. */
function setIframeSrc(iframe: HTMLIFrameElement, url: string, forceReload: boolean): void {
  if (!forceReload) {
    iframe.src = url
    return
  }
  iframe.src = 'about:blank'
  requestAnimationFrame(() => {
    iframe.src = url
  })
}

function panelEls(id: PanelId): {
  iframe: HTMLIFrameElement
  open: HTMLAnchorElement
} {
  const section = document.querySelector(`[data-panel="${id}"]`)!
  return {
    iframe: section.querySelector<HTMLIFrameElement>('.panel-frame')!,
    open: section.querySelector<HTMLAnchorElement>('.open-link')!,
  }
}

function setStatus(text: string, kind: 'info' | 'error' | 'success' = 'info'): void {
  const s = document.getElementById('status')!
  s.textContent = text
  s.className = 'status status--' + kind
}

async function applySearch(query: string): Promise<void> {
  const q = query.trim()
  if (!q) {
    setStatus('Type a place name first.', 'error')
    return
  }

  setStatus('Geocoding and updating panels…', 'info')

  let geo: Awaited<ReturnType<typeof geocode>>
  let shmu: Awaited<ReturnType<typeof resolveShmuStation>>
  try {
    const [g, stationsOrFailed] = await Promise.all([
      geocode(q),
      loadShmuStations().then(
        (s) => s,
        () => null as null,
      ),
    ])
    geo = g
    shmu = await resolveShmuStation(q, geo, stationsOrFailed)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    setStatus(msg, 'error')
    return
  }

  const lat = geo.lat
  const lon = geo.lon
  const { mapZoom, windyZoom, soaringZoom } = defaultZoom

  const urls: Record<PanelId, string> = {
    paraglidable: buildParaglidableUrl(lat, lon, mapZoom),
    'shmu-mgram': buildShmuMeteogramUrl(shmu.nwpMesto),
    xcmeteo: buildXcMeteoUrl(),
    windy: buildWindyEmbedUrl(lat, lon, windyZoom),
    'shmu-aladin': buildShmuAladinUrl(shmu.nwpMesto),
    soaring: buildSoaringmeteoUrl(lat, lon, soaringZoom),
  }

  const openUrls: Partial<Record<PanelId, string>> = {
    windy: buildWindyUrl(lat, lon, windyZoom),
  }

  for (const p of panels) {
    const { iframe, open } = panelEls(p.id)
    const url = urls[p.id]
    setIframeSrc(iframe, url, p.id === 'windy')
    open.href = openUrls[p.id] ?? url
  }

  let msg = `Showing: ${geo.displayName}`
  if (shmu.degraded && shmu.message) {
    msg += ` — SHMU: ${shmu.message}`
  } else if (shmu.matchedName) {
    msg += ` — SHMU station: ${shmu.matchedName}`
  }
  setStatus(msg, 'success')
}

function applyDefaults(): void {
  const shmuId = '31441'
  const urls: Record<PanelId, string> = {
    paraglidable: buildParaglidableUrl(DEFAULT_LAT, DEFAULT_LON, defaultZoom.mapZoom),
    'shmu-mgram': buildShmuMeteogramUrl(shmuId),
    xcmeteo: buildXcMeteoUrl(),
    windy: buildWindyEmbedUrl(DEFAULT_LAT, DEFAULT_LON, defaultZoom.windyZoom),
    'shmu-aladin': buildShmuAladinUrl(shmuId),
    soaring: buildSoaringmeteoUrl(DEFAULT_LAT, DEFAULT_LON, defaultZoom.soaringZoom),
  }
  const openUrls: Partial<Record<PanelId, string>> = {
    windy: buildWindyUrl(DEFAULT_LAT, DEFAULT_LON, defaultZoom.windyZoom),
  }
  for (const p of panels) {
    const { iframe, open } = panelEls(p.id)
    const url = urls[p.id]
    setIframeSrc(iframe, url, p.id === 'windy')
    open.href = openUrls[p.id] ?? url
  }
  setStatus(
    'Default view (Soaringmeteo coordinates). Search above to set all panels to your place.',
    'info',
  )
}

buildShell()
applyDefaults()

document.getElementById('search-form')!.addEventListener('submit', (ev) => {
  ev.preventDefault()
  const input = document.getElementById('place-query') as HTMLInputElement
  void applySearch(input.value)
})
