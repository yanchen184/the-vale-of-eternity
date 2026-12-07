/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LOBBY_ORIGIN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
