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
  {
    id: 'xcmeteo',
    title: 'XCMeteo',
    hint: 'Location and time are passed in the page URL (same as sharing from XCMeteo).',
  },
  { id: 'shmu-mgram', title: 'SHMU — Meteogram (ALADIN)' },
  { id: 'shmu-aladin', title: 'SHMU — EPSGRAM (A-LAEF)' },
  {
    id: 'windy',
    title: 'Windy',
    hint: 'The embed has no search box — use the bar at the top of this page, then Search. “Meteogram” opens full Windy with the chart for that place.',
    openLabel: 'Meteogram',
  },
  { id: 'soaring', title: 'Soaringmeteo' },
]

const DEFAULT_LAT = 48.509
const DEFAULT_LON = 17.322

/** `1` = single column (default), `2` = two columns. Max-Age ~10y (practical “indefinite”). */
const PANEL_COLUMNS_COOKIE = 'parameteo_panel_columns'
const PANEL_COLUMNS_MAX_AGE_SEC = 10 * 365 * 24 * 60 * 60

function getCookie(name: string): string | null {
  const prefix = `${encodeURIComponent(name)}=`
  for (const part of document.cookie.split(';')) {
    const p = part.trim()
    if (p.startsWith(prefix)) {
      const v = p.slice(prefix.length)
      try {
        return decodeURIComponent(v)
      } catch {
        return v
      }
    }
  }
  return null
}

function setCookie(name: string, value: string, maxAgeSec: number): void {
  const parts = [
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${String(maxAgeSec)}`,
    'SameSite=Lax',
  ]
  if (location.protocol === 'https:') parts.push('Secure')
  document.cookie = parts.join('; ')
}

function readStoredSingleColumn(): boolean {
  const raw = getCookie(PANEL_COLUMNS_COOKIE)
  if (raw === '2') return false
  return true
}

function persistSingleColumn(single: boolean): void {
  setCookie(PANEL_COLUMNS_COOKIE, single ? '1' : '2', PANEL_COLUMNS_MAX_AGE_SEC)
}

/** Keeps `.panel-grid` scroll position across panel URL / iframe updates (iframes load async). */
function preservePanelScrollDuring(fn: () => void): void {
  const grid = document.querySelector<HTMLElement>('.panel-grid')
  if (!grid) {
    fn()
    return
  }
  const y = grid.scrollTop
  fn()
  const restore = (): void => {
    grid.scrollTop = y
  }
  restore()
  queueMicrotask(restore)
  requestAnimationFrame(() => {
    restore()
    requestAnimationFrame(restore)
  })
  window.setTimeout(restore, 0)
  window.setTimeout(restore, 150)
  window.setTimeout(restore, 450)
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string | boolean> = {},
  children: (string | Node)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = String(v)
    else if (k === 'textContent') node.textContent = String(v)
    else if (k === 'disabled' && typeof v === 'boolean') (node as HTMLButtonElement).disabled = v
    else if (k === 'checked' && typeof v === 'boolean') (node as HTMLInputElement).checked = v
    else if (k === 'hidden' && typeof v === 'boolean') (node as HTMLElement).hidden = v
    else node.setAttribute(k, String(v))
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
  const headerInner = el('div', { className: 'app-header-inner' })
  const headerLeft = el('div', { className: 'app-header-left' })
  const headerRight = el('div', { className: 'app-header-right' })

  const colToggle = el('div', { className: 'header-check-row' })
  const colCheckbox = el('input', {
    type: 'checkbox',
    id: 'toggle-single-column',
    className: 'header-check-input',
  }) as HTMLInputElement
  const colLabel = el(
    'label',
    { className: 'header-check-label', for: 'toggle-single-column' },
    ['Single column'],
  )
  colToggle.append(colLabel, colCheckbox)

  const urlToggle = el('div', { className: 'header-check-row' })
  const urlCheckbox = el('input', {
    type: 'checkbox',
    id: 'toggle-panel-urls',
    className: 'header-check-input',
  }) as HTMLInputElement
  const urlLabel = el(
    'label',
    { className: 'header-check-label', for: 'toggle-panel-urls' },
    ['Show panel URLs'],
  )
  urlToggle.append(urlLabel, urlCheckbox)

  headerRight.append(colToggle, urlToggle)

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
  headerLeft.append(form, status)
  headerInner.append(headerLeft, headerRight)
  header.append(headerInner)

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
    const urlsBox = el('div', { className: 'panel-urls' })
    const embedRow = el('div', { className: 'panel-url-line' })
    embedRow.append(
      el('span', { className: 'panel-url-label' }, ['Embed']),
      el('a', {
        className: 'panel-url-link',
        target: '_blank',
        rel: 'noopener noreferrer',
      }) as HTMLAnchorElement,
    )
    const embedLink = embedRow.querySelector<HTMLAnchorElement>('.panel-url-link')!
    const openRow = el('div', { className: 'panel-url-line panel-url-open-row', hidden: true })
    openRow.append(
      el('span', { className: 'panel-url-label' }, ['Open tab']),
      el('a', {
        className: 'panel-url-link',
        target: '_blank',
        rel: 'noopener noreferrer',
      }) as HTMLAnchorElement,
    )
    const openTabLink = openRow.querySelector<HTMLAnchorElement>('.panel-url-link')!
    urlsBox.append(embedRow, openRow)
    embedLink.dataset.role = 'embed-url'
    openTabLink.dataset.role = 'open-tab-url'
    const body = el('div', { className: 'panel-body' })
    const isShmu = p.id === 'shmu-mgram' || p.id === 'shmu-aladin'
    const iframe = el('iframe', {
      className: 'panel-frame',
      title: p.title,
      // SHMU: no sandbox so consent cookies / storage behave like a normal embed (sandboxed
      // cross-origin frames are often treated more strictly by browsers). Delegate storage-access
      // so the frame can use unpartitioned cookie access when the site requests it.
      ...(isShmu
        ? {
            loading: 'eager',
            allow: 'storage-access *',
          }
        : {
            sandbox:
              'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms',
            loading: 'lazy',
            referrerpolicy: 'no-referrer-when-downgrade',
          }),
    }) as HTMLIFrameElement
    body.append(iframe)
    section.append(head)
    if (hint) section.append(hint)
    section.append(urlsBox)
    section.append(body)
    grid.append(section)
  }

  root.append(header, grid)

  const app = document.querySelector<HTMLDivElement>('#app')!
  const singleColumn = readStoredSingleColumn()
  colCheckbox.checked = singleColumn
  app.classList.toggle('panel-layout-1', singleColumn)

  colCheckbox.addEventListener('change', () => {
    const on = colCheckbox.checked
    app.classList.toggle('panel-layout-1', on)
    persistSingleColumn(on)
  })
  urlCheckbox.addEventListener('change', () => {
    app.classList.toggle('show-panel-urls', urlCheckbox.checked)
  })
}

function iframeSrcPointsToSameUrl(iframe: HTMLIFrameElement, url: string): boolean {
  const prev = iframe.getAttribute('src')
  if (!prev || prev === 'about:blank') return false
  try {
    return new URL(prev, window.location.href).href === new URL(url, window.location.href).href
  } catch {
    return prev === url
  }
}

/** Windy / XCMeteo behave as SPAs; blank first so each search reloads the new URL. */
function setIframeSrc(iframe: HTMLIFrameElement, url: string, forceReload: boolean): void {
  if (iframeSrcPointsToSameUrl(iframe, url)) {
    return
  }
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
  urlEmbed: HTMLAnchorElement
  urlOpenRow: HTMLElement
  urlOpenTab: HTMLAnchorElement
} {
  const section = document.querySelector(`[data-panel="${id}"]`)!
  return {
    iframe: section.querySelector<HTMLIFrameElement>('.panel-frame')!,
    open: section.querySelector<HTMLAnchorElement>('.open-link')!,
    urlEmbed: section.querySelector<HTMLAnchorElement>('a.panel-url-link[data-role="embed-url"]')!,
    urlOpenRow: section.querySelector<HTMLElement>('.panel-url-open-row')!,
    urlOpenTab: section.querySelector<HTMLAnchorElement>('a.panel-url-link[data-role="open-tab-url"]')!,
  }
}

function syncPanelUrlLinks(
  urls: Record<PanelId, string>,
  openUrls: Partial<Record<PanelId, string>>,
): void {
  for (const p of panels) {
    const embed = urls[p.id]
    const open = openUrls[p.id] ?? embed
    const { urlEmbed, urlOpenRow, urlOpenTab } = panelEls(p.id)
    urlEmbed.href = embed
    urlEmbed.textContent = embed
    urlEmbed.title = embed
    const split = open !== embed
    urlOpenRow.hidden = !split
    urlOpenTab.href = open
    urlOpenTab.textContent = open
    urlOpenTab.title = open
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
    xcmeteo: buildXcMeteoUrl(lat, lon, { at: new Date(), search: q }),
    windy: buildWindyEmbedUrl(lat, lon, windyZoom),
    'shmu-aladin': buildShmuAladinUrl(shmu.nwpMesto),
    soaring: buildSoaringmeteoUrl(lat, lon, soaringZoom),
  }

  const openUrls: Partial<Record<PanelId, string>> = {
    windy: buildWindyUrl(lat, lon, windyZoom),
  }

  let msg = `Showing: ${geo.displayName}`
  if (shmu.degraded && shmu.message) {
    msg += ` — SHMU: ${shmu.message}`
  } else if (shmu.matchedName) {
    msg += ` — SHMU station: ${shmu.matchedName}`
  }

  preservePanelScrollDuring(() => {
    for (const p of panels) {
      const { iframe, open } = panelEls(p.id)
      const url = urls[p.id]
      setIframeSrc(iframe, url, p.id === 'windy' || p.id === 'xcmeteo')
      open.href = openUrls[p.id] ?? url
    }
    syncPanelUrlLinks(urls, openUrls)
    setStatus(msg, 'success')
  })
}

function applyDefaults(): void {
  const shmuId = '31441'
  const urls: Record<PanelId, string> = {
    paraglidable: buildParaglidableUrl(DEFAULT_LAT, DEFAULT_LON, defaultZoom.mapZoom),
    'shmu-mgram': buildShmuMeteogramUrl(shmuId),
    xcmeteo: buildXcMeteoUrl(DEFAULT_LAT, DEFAULT_LON, { at: new Date(), dayOffset: 1 }),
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
    setIframeSrc(iframe, url, p.id === 'windy' || p.id === 'xcmeteo')
    open.href = openUrls[p.id] ?? url
  }
  syncPanelUrlLinks(urls, openUrls)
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
