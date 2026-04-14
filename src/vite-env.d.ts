/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_NOMINATIM_EMAIL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
