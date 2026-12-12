# 端口分配

| 端口 | 归属                           | 说明                                         |
| ---- | ------------------------------ | -------------------------------------------- |
| 4173 | `apps/web`（PWA 预览）         | `vite preview`                               |
| 5173 | `apps/web`（PWA 开发）         | `vite dev`                                   |
| 8787 | `apps/services/media-resolver` | 抖音 / 快手 / B 站解析服务，绑定 `127.0.0.1` |

新增服务从 8788 开始往后领，先在本表登记再改代码。
Flutter Web 本机预览用 `flutter run -d web-server --web-port 5199`。旧 Android 客户端的 4174 / 5174 / 8789 / 18787 已随目录移除，可重新分配。
