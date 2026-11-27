# Ultimate Werewolf · 終極狼人殺

線上即時狼人殺。伺服器主持、代碼或 QR Code 加入、系統法官旁白與語音、夜晚手機行動、白天聊天室討論與投票。以黑色為主視覺，支援暗色／亮色模式。

> 目前版本：**v2.0（Supabase 後端）**
> 遊戲由 **Supabase Postgres + Realtime + Edge Function** 主持，房主瀏覽器不再是主機。
> 角色圖鑑中的 **133 個角色與職位皆可配置與遊玩**；原有角色採用具體規則，其餘依圖鑑摘要制定並明確標示本遊戲家規。

---

## 功能總覽

| 功能 | 狀態 | 說明 |
| --- | --- | --- |
| 建立房間／房號 | ✅ | 5 碼房號，寫入 Supabase，QR Code 與邀請連結 |
| 加入房間 | ✅ | 輸入代碼或掃 QR Code；重新整理／換裝置可用 reconnect token 回座 |
| 伺服器主持 | ✅ | 規則引擎跑在 Edge Function，房主關閉分頁也不影響房間 |
| 管理員（房主） | ✅ | 房主同時是玩家；離開房間會結束房間並移除所有玩家 |
| 玩家人數 | ✅ | 程式不設房間人數上限；實際可同時遊玩人數仍受 Supabase 方案與 Realtime 連線數限制 |
| 角色圖鑑 | ✅ | 133 個角色皆可搜尋、配置與遊玩；每張卡片顯示採用的技能規則 |
| 使用者名稱 | ✅ | 最多 12 字，自動記憶 |
| 系統法官 | ✅ | 自動旁白與流程推進；廣播所有玩家可見，語音只在房主裝置播放 |
| 夜晚行動 | ✅ | 133 個角色均有自動化行動或被動技能；房主可自訂角色行動順序 |
| 白天流程 | ✅ | 天亮公布、討論聊天室、警長選舉、放逐投票、投票結果 |
| 死亡技能 | ✅ | 獵人與狼王開槍；白痴翻牌免死；狼美人魅惑連坐 |
| 第三方勝利 | ✅ | 小丑被放逐、情侶活到最後；第三方存活至好人與狼人退場 |
| 亡者頻道 | ✅ | 死亡玩家可繼續聊天觀戰 |
| 暗色／亮色模式 | ✅ | 黑底白字為預設，偏好會保存在瀏覽器 |
| 語音朗讀開關 | ✅ | 由房主控制，只在房主裝置播放；其他玩家仍可看見法官廣播 |

### 133 個可玩角色

大廳可依角色名稱或技能搜尋全部圖鑑角色，並設定各角色人數。圖鑑詳細資料會列出行動時機、目標條件、效果與限制；沒有一致公開版本的角色以本遊戲家規自動化，並明確標示，不宣稱各地版本一致。部分原始項目是關係或職位，會以角色牌形式套用家規。

### 勝利條件（本作採用）

- 好人：所有狼人陣營死亡。
- 狼人：狼人仍存活，且所有好人與第三方角色都已被淘汰；人數相等不會獲勝。
- 第三方：好人與狼人都已退場時，存活的第三方獲勝。
- 小丑：被投票放逐。
- 情侶：最後只剩這對情侶存活。

### 預設板子

| 板子 | 內容 |
| --- | --- |
| 6 人新手局 | 狼人 ×2、預言家、女巫、獵人、平民 |
| 9 人經典局 | 狼人 ×3、預言家、女巫、獵人、平民 ×3 |
| 12 人標準局 | 狼人 ×4、預言家、女巫、獵人、守衛、平民 ×4 |
| 12 人進階局 | 狼 ×2、狼王、隱狼、預言家、女巫、獵人、守衛、白痴、平民 ×3 |
| 12 人第三方局 | 狼 ×2、狼王、預言家、女巫、獵人、守衛、白痴、邱比特、小丑、妖狐、平民 |

房主可自由加減任何角色；人數不足時會自動補平民。

---

## 快速開始

需求：Node.js 20.19+（或 Bun 1.1+），以及一個 Supabase 專案（見下一節）。

```bash
bun install
cp .env.example .env      # 填入 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY
bun run dev               # http://127.0.0.1:5173
```

其他指令：

```bash
bun run typecheck   # TypeScript 檢查
bun run build       # 產生 dist/
bun run preview     # 預覽 production build
bun run test        # 引擎規則測試（20 場隨機完整對局 + 角色專項）
bun run test:e2e    # 4 位玩家完整一局（伺服器邏輯層）
```

同一台電腦測試多人：開一個一般視窗建立房間，再開**無痕視窗**（各自有獨立的匿名登入與 localStorage）輸入房號加入。

---

## Supabase 設定（一次做完即可）

### 1. 建立專案

1. 到 <https://supabase.com> 建立專案（Free 方案即可）。
2. 記下 **Project URL** 與 **anon public key**（Settings → API）。

### 2. 建立資料表與 RLS

在 Supabase Dashboard → **SQL Editor**，貼上並執行：

```
supabase/migrations/20261126000000_init.sql
supabase/migrations/20261126140000_table_grants.sql
supabase/migrations/20261127193000_game_meta.sql
```

依時間順序執行所有 migration，會建立所需資料表、啟用 RLS，並新增低用量自動推進所需的遊戲狀態摘要欄位。

也可以改用 CLI：

```bash
supabase link --project-ref <你的-project-ref>
supabase db push
```

如果資料表已建立但建立房間回傳 500，請在 Dashboard → **SQL Editor** 執行
[`supabase/migrations/20261126140000_table_grants.sql`](./supabase/migrations/20261126140000_table_grants.sql)，
再重新部署 `game` Edge Function。此遷移補上 Edge Function 的 `service_role` 資料表權限與前端 Realtime 所需的讀取權限。

### 3. 開啟匿名登入

Dashboard → **Authentication → Sign In / Providers → Anonymous sign-ins** 設為開啟。
本作不需要 Email／密碼，每位玩家會自動取得一個匿名 `auth.uid`。

### 4. 部署 Edge Function

```bash
npm i -g supabase        # 或 scoop install supabase
supabase login
supabase link --project-ref <你的-project-ref>
supabase functions deploy game
```

`game` 會自動取得 `SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`，
不需要自己設定任何密鑰。

> Function 會 `import` 專案裡的 `src/game/engine.ts`、`src/types.ts`；
> CLI 部署時會用 esbuild 一起打包，不需要額外步驟。

### 5. 前端環境變數

複製 `.env.example` 為 `.env`：

```env
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
VITE_REPO_URL=https://github.com/<你的帳號>/ultimate-werewolf   # 選填
```

重新啟動 `bun run dev`。首頁若還顯示「尚未連接 Supabase」，代表這兩個變數沒有读到（請重新啟動 dev server）。

---

## 部署到 GitHub Pages

### 推到 GitHub

先在 GitHub 建立一個空 repository（不要勾選 README），然後：

```bash
cd "C:/Users/88692/Documents/狼人殺開發"

git init
git add .
git commit -m "feat: Supabase 多人連線版"

git branch -M main
git remote add origin https://github.com/<你的帳號>/ultimate-werewolf.git
git push -u origin main
```

### 設定 Pages 與建置變數

1. Repository → **Settings → Pages → Build and deployment → Source** 選 **GitHub Actions**。
2. Repository → **Settings → Secrets and variables → Actions**：
   - **New repository secret**：`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`（值同 `.env`）。
   - 選填 **Variables**：`REPO_URL`（頁尾 GitHub 連結）。
   這兩個值會在 GitHub Actions 建置時注入；`anon key` 本來就是公開資訊，安全性由 RLS 負責。
3. 推上 `main` 後，Actions 會自動建置並發布，網址是：
   `https://<你的帳號>.github.io/ultimate-werewolf/`

`vite.config.ts` 已設定 `base: './'`，可直接在子路徑運作；QR Code 會使用目前網址，因此掃描即可加入。

### 加網域到 Supabase（選填）

如果你的 Supabase 專案開啟了「Site URL 限制」，把 GitHub Pages 網址加到
Authentication → URL Configuration → Redirect URLs。本作只用匿名登入，
沒有 OAuth callback，通常不需要更動。

---

## 技術架構

```
React 19 + TypeScript + Vite（靜態，可放 GitHub Pages）
        │  supabase-js：匿名登入 + functions.invoke + Realtime
        ▼
Supabase Edge Function「game」（權威伺服器）
        │  驗證 JWT → 檢查是否為房間成員 → 驗證 intent
        │  engine.ts：夜晚行動、投票、死亡連鎖、勝負
        ├── games.state（JSONB，只有 service_role 讀得到）
        └── game_views（每位玩家一份「過濾後視角」）
                    │
                    ▼
            Realtime postgres_changes
            （玩家只訂閱自己的那一列，RLS 把關）
```

- **房主瀏覽器不再是主機**：所有狀態在 Postgres，規則是 Edge Function 執行的。
- `src/game/engine.ts`：純函式規則引擎，前端與 Edge Function 共用同一份。
- `supabase/functions/game/service.ts`：`create / join / intent / sync` 四個動作，
  用樂觀鎖（`revision` 比對）處理同時操作。
- 夜晚預設順序參考 [Wolfcha 的夜晚流程指南](https://wolf-cha.com/guides/werewolf-night-phase)（守衛 → 狼人 → 女巫 → 預言家），
  首夜丘比特先行；[Game On Family 的玩法指南](https://gameonfamily.com/blogs/tutorials/werewolf)也列出丘比特首夜行動。
  各地板子順序不同，房主可在房間設定中自行調整。
- `supabase/functions/game/store-supabase.ts`：service_role 資料存取。
- `src/net/useRoom.ts`：匿名登入、呼叫 Function、訂閱 `game_views`，API 與舊版相同。
- `src/data/roles.ts`：133 個可遊玩角色、家規技能與板子預設。
- `src/data/codex.ts`：由 `狼人殺角色列表以及注意事項.docx` 整理出的 133 筆圖鑑資料。

### 安全模型

| 資料 | 誰能讀 |
| --- | --- |
| `games.state`（完整角色、夜間行動） | 只有 Edge Function（service_role） |
| `game_views` | 該玩家本人（RLS：`player_id` 必須是自己的座位） |
| `players` | 只能看到自己那一列 |
| `rooms` | 房間成員 |

- 前端送出的只有 `Intent`（例：`{t:'vote', target:'...'}`），玩家身分一律由
  `auth.uid` 反查座位，不會相信前端傳來的玩家 id。
- 管理員操作（開局、設定、踢人、下一步、廣播）在 Edge Function 再次檢查 `isAdmin`。
- 夜晚聊天只有狼人、死亡聊天只有亡者，過濾發生在伺服器產生視角時。
- 計時：Edge Function 用資料庫／伺服器時間判斷截止，任一玩家呼叫 `sync` 就會推進；
  即使所有人都關掉頁面，下一次有人開啟也會補上進度。

---

## 連線方式與限制

- 需要 Supabase 專案；免費方案足以開 10 人左右的房間。
- 目前沒有線上狀態（presence）：玩家關閉頁面後座位仍顯示在線上，重連後才更新。
- 若整桌同時關閉頁面，流程會暫停在下一次有人開啟時補上。
- 角色圖鑑中 114 個角色目前只有資料，沒有實作規則。

---

## 免費方案用量（已做的節省）

免費額度（每月）：Edge Function 呼叫 50 萬次、資料庫讀寫約 500 萬列、
Realtime 訊息 200 萬則、傳輸量 5 GB。實際一局 8 人玩一整晚大約只用掉其中的一小部分，
程式也刻意用以下方式壓低用量：

| 做法 | 省下的量 |
| --- | --- |
| 只寫「真的有變」的玩家視角（比較時忽略 `serverNow`） | 一次夜間行動只寫 1～2 列，而不是全桌每人一列 |
| `sync` 快速路徑：版本沒變就只回時間戳 | 不讀 `players`、不讀遊戲狀態、不寫任何列（每次只 1 個單欄位讀取） |
| 輪詢分兩段：倒數剩 3 秒才密集同步，否則 20 秒一次心跳 | 每位玩家的 `sync` 呼叫從每分鐘 24 次降到約 3 次 |
| 分頁在背景（`document.hidden`）時完全不輪詢 | 手機切到別的 App 時不產生任何呼叫 |
| 狀態變更一律即時推送（Realtime `game_views`） | 正常情況下不需要輪詢就能同步 |
| 只在踢人或有人離座時才清理 `players` | 不再每次操作都跑一次 delete |

想再更省，可以在遊戲結束後把房間資料清掉：

```sql
-- 刪除 12 小時前的房間（連帶 players / games / game_views 一起消失）
delete from public.rooms where created_at < now() - interval '12 hours';
```

---

## 測試

```bash
bun run test        # 引擎規則：白痴、小丑、獵人、白狼王、騎士、情侶、女巫、守衛、
                    # 隱狼、妖狐、警長 + 20 場隨機完整對局
bun run test:e2e    # 4 位玩家完整一局，直接驅動 Edge Function 的 service.ts
```

`test:e2e` 會驗證：建立／加入房間、局外人 403、非房主不能開局、夜晚行動、
天亮、警長選舉、討論聊天同步、投票、結果、勝負結束，以及每一位玩家的視角
都不會出現其他人的角色、狼人頻道或女巫刀口。

### 上線後的 4 人實機檢查

1. 建立房間，記下房號。
2. 三個無痕視窗（或三支手機）加入。
3. 房主設 4 人板子（狼 1、預言家 1、女巫 1、平民 1）並開始。
4. 每個角色確認：夜晚只看到自己的行動面板；預言家看到查驗結果；女巫看到刀口。
5. 天亮後在討論聊天室發言，確認四人同時收到。
6. 全員投票，確認票數與被放逐者；再玩一局確認角色重新洗牌。

---

## 專案結構

```
.
├── index.html
├── src/
│   ├── App.tsx / main.tsx
│   ├── config.ts
│   ├── hooks.ts
│   ├── styles.css
│   ├── types.ts
│   ├── lib/          supabase.ts（客戶端）
│   ├── components/   Landing, Codex, Lobby, Room, Game, ui
│   ├── data/         roles.ts, codex.ts
│   ├── game/         engine.ts（前端與 Edge Function 共用）
│   └── net/          useRoom.ts
├── supabase/
│   ├── config.toml
│   ├── migrations/   20261126000000_init.sql
│   └── functions/game/  index.ts, service.ts, store.ts, store-supabase.ts
├── scripts/          tests.ts, sim.ts, e2e-supabase.ts
├── public/favicon.svg
└── .github/workflows/deploy.yml
```

## 授權

私人專案，未指定授權。若要公開，建議補上 MIT 或 CC BY-NC 授權與角色資料來源說明。
