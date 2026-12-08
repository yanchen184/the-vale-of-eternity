# 永恆山谷

2–4 人線上卡牌遊戲：狩獵、行動、結算三個階段，10 回合內召喚怪獸拿分。從遊戲王大廳登入，對局在 Cloudflare Durable Object 上跑。

```
game.yanchen.app 大廳 → vale.yanchen.app/the-vale-of-eternity/ → WebSocket /api/ws → GameRoom（驗大廳票證、執行動作、推送狀態）
```

![行動階段（1440×900）](docs/images/desktop-action.png)

| 手機 390×844 | 遊戲結束 |
|---|---|
| ![手機行動階段](docs/images/mobile-action.png) | ![遊戲結束](docs/images/desktop-game-over.png) |

## 影片

正式站兩人連線實錄，播放頁與審片結果：https://html.yanchen.app/vale-videos/

| 影片 | 長度 |
|---|---|
| [驗收 · 第 2 次](https://vale.yanchen.app/the-vale-of-eternity/media/vale-acceptance-take2.mp4) | 1:54 |
| [驗收 · 第 4 次](https://vale.yanchen.app/the-vale-of-eternity/media/vale-acceptance-take4.mp4) | 1:30 |
| [宣傳 · 第 2 次](https://vale.yanchen.app/the-vale-of-eternity/media/vale-promo-take2.mp4) | 1:00 |
| [宣傳 · 第 4 次](https://vale.yanchen.app/the-vale-of-eternity/media/vale-promo-take4.mp4) | 1:00 |

## 本機開發

1. `npm ci`
2. `npm run dev`（前端）
3. 測試：

| 指令 | 內容 |
|---|---|
| `npx vitest run` | 單元測試，含 L1 不變量、L3 規則矩陣 |
| `npm run test:server` | 伺服器規則測試與 L4 自動對戰（200 局） |
| `npx playwright test -c tests/server/playwright.config.ts` | UI 測試，含 1440 與 390 兩種視窗的走訪 |

## 東西放哪

| 位置 | 內容 |
|---|---|
| `worker/` | Worker、Durable Object `GameRoom`、大廳票證驗證 |
| `src/pages/MultiplayerGame.tsx` | 對局畫面 |
| `src/lib/card-scoring.ts` | 卡牌效果結算 |
| `src/data/cards/base-cards.ts` | 基礎牌庫 70 張 |
| `openspec/specs/` | 規格 |
| `docs/ACCEPTANCE.md` | 驗收清單、與牌面的差異、L4 指標區間 |
| `docs/lobby-sso.md` | 大廳登入串接 |
| `tools/vdd/` | 正式站錄影腳本（Playwright，兩個大廳帳號各錄一個視角） |
| `public/media/` | 上面四支影片，隨網站一起部署 |

## 部署

推上 `master` 後，`.github/workflows/deploy.yml` 會跑 `npm run deploy`，部署完用 curl 檢查網站與 `/api/ws`。
