/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_NOMINATIM_EMAIL?: string
  /** meteoblue widget configurator — only if your embed requires signed URLs */
  readonly VITE_METEOBLUE_USER_KEY?: string
  readonly VITE_METEOBLUE_EMBED_KEY?: string
  readonly VITE_METEOBLUE_WIDGET_SIG?: string
  /**
   * Named widget path from the configurator (e.g. `straník_slovakia_3057428`) when your
   * `sig` is tied to that path instead of coordinate tokens.
   */
  readonly VITE_METEOBLUE_WIDGET_SLUG?: string
  /**
   * Public origin that serves `/meteoblue-widget/…` with `X-Frame-Options` stripped (nginx, etc.).
   * When set, the meteoblue panel iframe uses this origin so the widget can embed in production.
   */
  readonly VITE_METEOBLUE_WIDGET_IFRAME_ORIGIN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
