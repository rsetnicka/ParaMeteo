import './style.css'
import { geocode } from './geocode'
import { favoritePlaces, type FavoritePlace } from './favoritePlaces'
import { resolveMeteoblueSlug } from './meteoblueResolve'
import type { ShmuResolveResult } from './shmuResolve'
import { loadShmuStations, resolveShmuStation } from './shmuResolve'
import {
  buildMeteoblueMeteogramUrl,
  buildMeteoblueWidgetIframeSrc,
  buildParaglidableUrl,
  buildShmuAladinUrl,
  buildShmuMeteogramUrl,
  buildSoaringmeteoUrl,
  buildWindyEmbedUrl,
  buildWindyUrl,
  buildXcMeteoUrl,
  defaultZoom,
  type MeteobluePathOptions,
} from './urls'

/** In-panel iframe only when a same-origin proxy strips `X-Frame-Options` (dev server or your host). */
const METEOBLUE_PANEL_IFRAME =
  import.meta.env.DEV || Boolean(import.meta.env.VITE_METEOBLUE_WIDGET_IFRAME_ORIGIN?.trim())

function meteobluePanelIframeSrc(
  lat: number,
  lon: number,
  aslMeters = 0,
  pathOptions?: MeteobluePathOptions,
): string {
  const u = new URL(buildMeteoblueWidgetIframeSrc(lat, lon, aslMeters, pathOptions))
  const pathAndQuery = `${u.pathname}${u.search}`
  if (import.meta.env.DEV) {
    return `${location.origin}/meteoblue-widget${pathAndQuery}`
  }
  const origin = import.meta.env.VITE_METEOBLUE_WIDGET_IFRAME_ORIGIN?.trim().replace(/\/$/, '')
  if (origin) return `${origin}/meteoblue-widget${pathAndQuery}`
  return u.toString()
}

type PanelId =
  | 'paraglidable'
  | 'shmu-mgram'
  | 'xcmeteo'
  | 'windy'
  | 'shmu-aladin'
  | 'meteoblue'
  | 'soaring'

const panels: { id: PanelId; title: string; hint?: string; openLabel?: string }[] = [
  { id: 'paraglidable', title: 'Paraglidable' },
  {
    id: 'xcmeteo',
    title: 'XCMeteo',
    hint: 'Location and time are passed in the page URL (same as sharing from XCMeteo).',
  },
  {
    id: 'meteoblue',
    title: 'meteoblue — Meteogram',
    openLabel: 'Full page',
    hint: METEOBLUE_PANEL_IFRAME
      ? 'The dev server (or your `VITE_METEOBLUE_WIDGET_IFRAME_ORIGIN` host) proxies the official widget so it can render here. “Full page” opens the full-site meteogram. Optional keys in `.env` — see README.'
      : 'meteoblue blocks in-panel frames off their site (browser security). Use “Open widget” in the panel or “Full page” above. Optional widget keys in `.env` — see README.',
  },
  {
    id: 'windy',
    title: 'Windy',
    hint: 'The embed has no search box — use the bar at the top of this page, then Search. “Meteogram” opens full Windy with the chart for that place.',
    openLabel: 'Meteogram',
  },
  { id: 'soaring', title: 'Soaringmeteo' },
  { id: 'shmu-mgram', title: 'SHMU — Meteogram (ALADIN)' },
  { id: 'shmu-aladin', title: 'SHMU — EPSGRAM (A-LAEF)' },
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

const PANEL_EMBED_URL_POLL_MS = 1000
let panelEmbedUrlPollId: ReturnType<typeof setInterval> | null = null

/**
 * Updates the “Embed” URL line from the iframe’s active document when the browser allows it
 * (same origin as this app, e.g. a local reverse proxy). Cross-origin frames keep the last
 * URL set by {@link syncPanelUrlLinks}; {@link setPanelEmbedUrlPolling} catches same-origin SPA
 * navigations while “Show panel URLs” is on.
 */
function syncEmbedUrlFromIframe(panelId: PanelId): void {
  const { iframe, urlEmbed } = panelEls(panelId)
  if (!iframe || !iframe.contentWindow || !iframe.contentDocument) return
  try {
    const href = iframe.contentWindow.location.href
    if (!href || href === 'about:blank') return
    urlEmbed.href = href
    urlEmbed.textContent = href
    urlEmbed.title = href
  } catch {
    /* Inaccessible document (e.g. opaque sandboxed origin). */
  }
}

function setPanelEmbedUrlPolling(enabled: boolean): void {
  if (enabled) {
    if (panelEmbedUrlPollId !== null) return
    panelEmbedUrlPollId = window.setInterval(() => {
      for (const p of panels) {
        syncEmbedUrlFromIframe(p.id)
      }
    }, PANEL_EMBED_URL_POLL_MS)
  } else if (panelEmbedUrlPollId !== null) {
    clearInterval(panelEmbedUrlPollId)
    panelEmbedUrlPollId = null
  }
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

  const searchRow = el('div', { className: 'header-search-row' })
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
  const favSelect = el('select', {
    id: 'favorite-place-select',
    className: 'favorite-select',
    'aria-label': 'Quick place',
  }) as HTMLSelectElement
  favSelect.append(el('option', { value: '' }, ['Quick place…']))
  for (const pl of favoritePlaces) {
    favSelect.append(el('option', { value: pl.id }, [pl.label]))
  }
  const status = el('p', { className: 'status', id: 'status', 'aria-live': 'polite' })
  form.append(input, submit)
  searchRow.append(form, favSelect)
  headerLeft.append(searchRow, status)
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
    if (p.id === 'meteoblue' && METEOBLUE_PANEL_IFRAME) {
      const stack = el('div', { className: 'panel-meteoblue-stack', title: p.title })
      const iframe = el('iframe', {
        className: 'panel-frame panel-meteoblue-iframe',
        title: p.title,
        frameborder: '0',
        scrolling: 'no',
        allowtransparency: 'true',
        sandbox:
          'allow-same-origin allow-scripts allow-popups allow-popups-to-escape-sandbox',
        loading: 'lazy',
        referrerpolicy: 'no-referrer-when-downgrade',
      }) as HTMLIFrameElement
      iframe.addEventListener('load', () => {
        syncEmbedUrlFromIframe(p.id)
      })
      const attribution = el('div', { className: 'panel-meteoblue-attribution' })
      attribution.append(
        el(
          'a',
          {
            href: 'https://www.meteoblue.com/en/weather/week/index',
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          ['meteoblue'],
        ),
        ' · ',
        el(
          'a',
          {
            className: 'panel-meteoblue-widget-tab',
            href: '#',
            target: '_blank',
            rel: 'noopener noreferrer',
            'data-role': 'meteoblue-widget-link',
          },
          ['Open widget on meteoblue.com'],
        ) as HTMLAnchorElement,
      )
      stack.append(iframe, attribution)
      body.append(stack)
    } else if (p.id === 'meteoblue') {
      // Direct https://www.meteoblue.com/… iframes are blocked by X-Frame-Options on other origins.
      const wrap = el('div', { className: 'panel-frame panel-meteoblue-fallback', title: p.title })
      wrap.append(
        el('p', { className: 'panel-meteoblue-fallback-msg' }, [
          'Browsers refuse to show meteoblue inside a frame here (their site only allows framing on meteoblue.com itself). Run `npm run dev` to use the built-in proxy, or set `VITE_METEOBLUE_WIDGET_IFRAME_ORIGIN` to a host that proxies `/meteoblue-widget/…` and strips `X-Frame-Options` — see README.',
        ]),
        el(
          'a',
          {
            className: 'panel-meteoblue-fallback-btn',
            href: '#',
            target: '_blank',
            rel: 'noopener noreferrer',
            'data-role': 'meteoblue-widget-link',
          },
          ['Open widget'],
        ) as HTMLAnchorElement,
      )
      const foot = el('p', { className: 'panel-meteoblue-fallback-foot' })
      foot.append(
        el(
          'a',
          {
            href: 'https://www.meteoblue.com/en/weather/week/index',
            target: '_blank',
            rel: 'noopener',
          },
          ['meteoblue'],
        ),
      )
      wrap.append(foot)
      body.append(wrap)
    } else {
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
      iframe.addEventListener('load', () => {
        syncEmbedUrlFromIframe(p.id)
      })
      body.append(iframe)
    }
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
    const on = urlCheckbox.checked
    app.classList.toggle('show-panel-urls', on)
    if (on) {
      for (const p of panels) {
        syncEmbedUrlFromIframe(p.id)
      }
      setPanelEmbedUrlPolling(true)
    } else {
      setPanelEmbedUrlPolling(false)
    }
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
  iframe: HTMLIFrameElement | null
  meteoblueWidgetLink: HTMLAnchorElement | null
  open: HTMLAnchorElement
  urlEmbed: HTMLAnchorElement
  urlOpenRow: HTMLElement
  urlOpenTab: HTMLAnchorElement
} {
  const section = document.querySelector(`[data-panel="${id}"]`)!
  return {
    iframe: section.querySelector<HTMLIFrameElement>('iframe'),
    meteoblueWidgetLink: section.querySelector<HTMLAnchorElement>('a[data-role="meteoblue-widget-link"]'),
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

async function applyResolvedView(params: {
  lat: number
  lon: number
  displayName: string
  shmu: ShmuResolveResult
  xcSearch: string
  /** Search text for meteoblue’s named URL slug (coordinates stay from lat/lon). */
  meteoblueQuery: string
}): Promise<void> {
  const { lat, lon, displayName, shmu, xcSearch, meteoblueQuery } = params
  const { mapZoom, windyZoom, soaringZoom } = defaultZoom

  const mb = await resolveMeteoblueSlug(meteoblueQuery, lat, lon)
  const mbPath: MeteobluePathOptions | undefined = mb ? { namedSlug: mb.slug } : undefined
  const mbAsl = mb?.asl ?? 0

  const urls: Record<PanelId, string> = {
    paraglidable: buildParaglidableUrl(lat, lon, mapZoom),
    'shmu-mgram': buildShmuMeteogramUrl(shmu.nwpMesto),
    xcmeteo: buildXcMeteoUrl(lat, lon, { at: new Date(), search: xcSearch }),
    windy: buildWindyEmbedUrl(lat, lon, windyZoom),
    'shmu-aladin': buildShmuAladinUrl(shmu.nwpMesto),
    meteoblue: METEOBLUE_PANEL_IFRAME
      ? meteobluePanelIframeSrc(lat, lon, mbAsl, mbPath)
      : buildMeteoblueWidgetIframeSrc(lat, lon, mbAsl, mbPath),
    soaring: buildSoaringmeteoUrl(lat, lon, soaringZoom),
  }

  const openUrls: Partial<Record<PanelId, string>> = {
    windy: buildWindyUrl(lat, lon, windyZoom),
    meteoblue: buildMeteoblueMeteogramUrl(lat, lon, mbAsl, mbPath),
  }

  let msg = `Showing: ${displayName}`
  if (shmu.degraded && shmu.message) {
    msg += ` — SHMU: ${shmu.message}`
  } else if (shmu.matchedName) {
    msg += ` — SHMU station: ${shmu.matchedName}`
  }

  preservePanelScrollDuring(() => {
    for (const p of panels) {
      const { iframe, open, meteoblueWidgetLink } = panelEls(p.id)
      const url = urls[p.id]
      if (iframe) {
        setIframeSrc(iframe, url, p.id === 'windy' || p.id === 'xcmeteo')
      } else if (meteoblueWidgetLink) {
        meteoblueWidgetLink.href = buildMeteoblueWidgetIframeSrc(lat, lon, mbAsl, mbPath)
      }
      open.href = openUrls[p.id] ?? url
    }
    syncPanelUrlLinks(urls, openUrls)
    setStatus(msg, 'success')
  })
}

async function applyFavoritePlace(place: FavoritePlace): Promise<void> {
  setStatus('Updating panels…', 'info')
  const xcSearch = (place.xcmeteoSearch ?? place.label).trim()
  const syntheticGeo = {
    lat: place.lat,
    lon: place.lon,
    displayName: place.displayName,
  }
  let shmu: ShmuResolveResult
  try {
    const stationsOrFailed = await loadShmuStations().then(
      (s) => s,
      () => null as null,
    )
    const fixed = place.shmuNwpMesto?.trim()
    if (fixed) {
      shmu = {
        nwpMesto: fixed,
        matchedName: place.shmuStationName?.trim() || place.label,
        degraded: false,
        message: null,
      }
    } else {
      const q = xcSearch || place.label
      shmu = await resolveShmuStation(q, syntheticGeo, stationsOrFailed)
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    setStatus(msg, 'error')
    return
  }
  const meteoblueQuery = (place.xcmeteoSearch ?? place.label).trim() || place.displayName
  await applyResolvedView({
    lat: place.lat,
    lon: place.lon,
    displayName: place.displayName,
    shmu,
    xcSearch,
    meteoblueQuery,
  })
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

  await applyResolvedView({
    lat: geo.lat,
    lon: geo.lon,
    displayName: geo.displayName,
    shmu,
    xcSearch: q,
    meteoblueQuery: q,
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
    meteoblue: METEOBLUE_PANEL_IFRAME
      ? meteobluePanelIframeSrc(DEFAULT_LAT, DEFAULT_LON)
      : buildMeteoblueWidgetIframeSrc(DEFAULT_LAT, DEFAULT_LON),
    soaring: buildSoaringmeteoUrl(DEFAULT_LAT, DEFAULT_LON, defaultZoom.soaringZoom),
  }
  const openUrls: Partial<Record<PanelId, string>> = {
    windy: buildWindyUrl(DEFAULT_LAT, DEFAULT_LON, defaultZoom.windyZoom),
    meteoblue: buildMeteoblueMeteogramUrl(DEFAULT_LAT, DEFAULT_LON),
  }
  for (const p of panels) {
    const { iframe, open, meteoblueWidgetLink } = panelEls(p.id)
    const url = urls[p.id]
    if (iframe) {
      setIframeSrc(iframe, url, p.id === 'windy' || p.id === 'xcmeteo')
    } else if (meteoblueWidgetLink) {
      meteoblueWidgetLink.href = buildMeteoblueWidgetIframeSrc(DEFAULT_LAT, DEFAULT_LON)
    }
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
  ;(document.getElementById('favorite-place-select') as HTMLSelectElement).value = ''
  const input = document.getElementById('place-query') as HTMLInputElement
  void applySearch(input.value)
})

document.getElementById('favorite-place-select')!.addEventListener('change', (ev) => {
  const id = (ev.target as HTMLSelectElement).value
  if (!id) return
  const place = favoritePlaces.find((p) => p.id === id)
  if (!place) return
  const input = document.getElementById('place-query') as HTMLInputElement
  input.value = place.label
  void applyFavoritePlace(place)
})
