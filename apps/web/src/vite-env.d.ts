/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 构建时指定默认解析服务地址；不配置则用 http://127.0.0.1:8787 */
  readonly VITE_RESOLVER_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
