/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LOBBY_ORIGIN?: string
  readonly VITE_SERVER_ACTIONS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
