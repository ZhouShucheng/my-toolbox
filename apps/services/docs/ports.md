# 端口分配

| 端口  | 归属                              | 说明                                         |
| ----- | --------------------------------- | -------------------------------------------- |
| 4173  | `apps/web`（PWA 预览）            | `vite preview`                               |
| 4174  | `apps/android/ui`（App 前端预览） | `vite preview`                               |
| 5173  | `apps/web`（PWA 开发）            | `vite dev`                                   |
| 5174  | `apps/android/ui`（App 前端开发） | `vite dev`                                   |
| 8787  | `apps/services/media-resolver`    | 抖音 / 快手 / B 站解析服务，绑定 `127.0.0.1` |
| 8789  | `apps/android/ui`（冒烟 mock）    | 只在 UI 冒烟时临时监听                       |
| 18787 | `apps/android` 内置服务           | App WebView 使用的内部端口                   |

新增服务从 8788 开始往后领，先在本表登记再改代码。
