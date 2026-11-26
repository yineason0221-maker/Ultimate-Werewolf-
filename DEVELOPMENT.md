# 開發日誌

## 2026-11-25 — v1.0 可遊玩 MVP

### 今天的目標

把資料夾中的《狼人殺角色列表以及注意事項.docx》變成一套可以實際開房遊玩的線上狼人殺：

- 黑底白字、可切換暗色／亮色
- 房主開房、房號＋QR Code 加入、玩家人數不限
- 房主控制角色與流程
- 角色圖鑑（技能＋注意事項）
- 系統法官（語音朗讀＋全場廣播）
- 夜晚角色用手機行動、白天討論聊天室與投票
- 可放到 GitHub（GitHub Pages）

### 完成內容

**資料**

- 解析 `.docx`，把 133 個角色／職位（名稱、技能、注意事項、分類）整理成 `src/data/codex.ts`。
- 把 133 筆角色／職位全部接入 `src/data/roles.ts`；原有角色保留具體規則，其餘使用標示清楚的本遊戲家規技能機制。
- 5 組預設板子（6 / 9 / 12 人），房主可自由加減角色；人數不足自動補平民。

**遊戲引擎（`src/game/engine.ts`）**

- 流程：大廳 → 確認角色 → 夜晚（角色依序行動）→ 天亮公布 → 警長選舉 → 討論 → 投票 → 結果 → 下一夜 → 遊戲結束。
- 夜晚多數決狼刀（同票視為空刀）、守衛不可連守、女巫解藥／毒藥各一次且不可同晚並用、預言家查驗（隱狼顯示好人、查到妖狐即死）、烏鴉標記、邱比特情侶、狼美人魅惑、守墓人查驗、馴熊師咆哮；圖鑑其餘角色使用通用查驗、守護、攻擊、投票效果、禁言、複製、轉化、連結或復活技能。
- 死亡連鎖：戀人殉情、狼美人死亡帶走魅惑對象、獵人／狼王開槍（毒死不能開）、白痴翻牌免死、長老擋一次狼刀。
- 第三方勝利：小丑被放逐、情侶成為最後兩人；若狼人與好人都退場，存活第三方獲勝。
- 投票：警長 1.5 票、烏鴉標記 +1、平票無人被放逐。
- 每位玩家收到的是「過濾後視角」：看不到別人的角色、查驗結果只給預言家、刀口只給女巫、狼人頻道只有狼人看得到。

**連線（`src/net/useRoom.ts`）**

- PeerJS / WebRTC 星狀架構：房主瀏覽器即權威主機，玩家以 5 碼房號連線。
- 加入、離線標記、以 localStorage token 重新整理回座、房號被佔用時自動重試、連線錯誤訊息中文化。
- 所有玩家動作都送到房主端驗證，避免前端自行改狀態。

**介面**

- 大廳：房號、QR Code、複製邀請連結、座位表、角色配置、時間設定、規則開關、開始遊戲。
- 遊戲：進度／倒數、法官廣播（可重播語音）、夜晚行動面板、天亮死亡公布、討論、投票、投票結果長條圖、開槍、遊戲結束角色全公開。
- 側欄：玩家狀態（警長、離線、已投票、死亡）、討論聊天室／狼人頻道／亡者頻道、房主法官控制台（下一步、廣播、再玩一局）。
- 黑底金月視覺，亮色模式完整支援；手機版單欄排列。

### 技術決策

1. **房主權威（host-authoritative）**：狼人殺有大量私密資訊，若把完整狀態放在前端或公開資料庫，玩家可以偷看。由房主瀏覽器持有完整狀態、逐人過濾後廣播，是現階段最安全也最省成本的作法。
2. **PeerJS 而非直接 WebSocket server**：GitHub Pages 只能托管靜態檔案。WebRTC 讓「靜態網站 + 真人即時連線」成立，且不需要自架伺服器。
3. **引擎與 UI 分離**：`engine.ts` 是純函式，可直接在 Bun 裡跑完整對局測試，未來搬到 Supabase Edge Function 也不用重寫規則。
4. **20 人上限拿掉**：需求確認玩家人數不限，改為只檢查名字重複與遊戲是否已開始；實際負載由房主裝置決定。

### 測試與驗證

- `bun run typecheck`：通過。
- `bun run build`：通過（Vite production build）。
- `bun run test`（`scripts/tests.ts`）：
  - 白痴翻牌免死、失去投票權 ✅
  - 小丑被放逐獲勝 ✅
  - 獵人死亡開槍帶走狼人 ✅
  - 白狼王自爆後直接入夜 ✅
  - 騎士決鬥（對狼／對好人）✅
  - 情侶最後存活獲勝 ✅
  - 女巫解藥、毒藥、守衛守護 ✅
  - 隱狼被查驗為好人、妖狐被查驗死亡 ✅
  - 警長選舉 ✅
  - 20 場 10 人隨機完整對局，全部正常結束（good / wolf / lovers 都出現過）✅
- `scripts/sim.ts`：單局全流程模擬，確認夜晚、天亮、投票、勝負會正常推進 ✅
- 瀏覽器實測（Vite dev server）：
  - 首頁、角色圖鑑（133 筆）渲染正常 ✅
  - 建立房間、QR Code 產生、房號顯示 ✅
  - 無痕視窗以房號加入，房主即時看到第 2 位玩家、訪客看到自己的座位 ✅

### 已知限制

- **房主必須保持分頁開啟**：目前沒有獨立伺服器，房主離線房間就結束。
- 尚未在瀏覽器完成 4 人以上完整對局（UI 流程）；引擎層已完成 20 場完整模擬。建議明天用 4 支手機／無痕視窗跑一次完整局，特別檢查夜晚行動、投票與開槍的畫面時序。
- PeerJS 公用 signaling server 偶爾較慢；若連不上會顯示錯誤與「重新連線」。
- 角色圖鑑中 114 個角色目前只有資料，沒有實作規則。
- `src/config.ts` 的 `REPO_URL` 還是範例網址，建立 GitHub repo 後要替換。

### 下一步（優先順序）

1. **Supabase 遷移**（使用者已指定方向）
   - 建 `rooms` / `players` / `games` / `events` 資料表與 RLS。
   - 以 Supabase Auth 匿名登入綁定玩家，私密事件用 `visible_to` 過濾。
   - Realtime Broadcast 取代 PeerJS 廣播；`useRoom` 介面保持不變，新增 `useSupabaseRoom` 切換。
   - 把 `engine.ts` 的驗證邏輯搬到 Edge Function，讓房主不再是單點。
2. 4–16 人真機完整對局 QA、手機直式版面微調。
3. 房間可設定密碼、房主轉移、觀戰者上限。
4. 持續細化 133 角色的家規，特別是需要多階段觸發的複雜能力。
5. 對局紀錄／重播、角色勝率統計（Supabase）。

### 檔案變更摘要

- 新增：`src/` 全套前端與引擎、`scripts/tests.ts`、`scripts/sim.ts`、`public/favicon.svg`、`.github/workflows/deploy.yml`、`README.md`、`DEVELOPMENT.md`。
- 資料來源：`狼人殺角色列表以及注意事項.docx`（已轉成 `src/data/codex.ts`）。
- 建置設定：`package.json`、`tsconfig.json`、`vite.config.ts`、`.gitignore`、`index.html`。

---

## 2026-11-26 — v2.0：改用 Supabase（房主不再是主機）

### 今天的目標

1. 把 PeerJS／WebRTC 的「房主瀏覽器即主機」改成真正的後端：資料表、匿名登入＋RLS、Realtime 同步、Edge Function 驗證。
2. 用 4 位玩家跑完一局完整遊戲。
3. 補齊昨天未完成的事（GitHub 推送說明、`REPO_URL`、4 人流程驗證）。

### 完成內容

**資料庫（`supabase/migrations/20261126000000_init.sql`）**

- `rooms`：房號（5 碼，unique）、建立者。
- `players`：座位 id（沿用引擎的 seat id）、`auth.uid`、reconnect token。
- `games`：權威狀態 `state jsonb` + `revision`（樂觀鎖），**沒有任何 RLS 政策**，前端完全讀不到。
- `game_views`：每位玩家一份過濾後視角，主鍵 `player_id`，加入 Realtime publication。
- RLS：`players` 只能讀自己、`game_views` 只能讀自己的座位、`rooms` 只有成員可讀。

**Edge Function（`supabase/functions/game/`）**

- `index.ts`：CORS、`Authorization` 驗證（`auth.getUser()` 取得真正的 `auth.uid`）、錯誤處理。
- `service.ts`：`create` / `join` / `intent` / `sync` 四個動作，直接重用 `src/game/engine.ts`，不重寫規則。
  - 加入流程：同一個匿名使用者 → 直接回座；帶 reconnect token → 換 session 也能回座；否則新增座位。
  - 每次寫入都是「讀 revision → 計算 → 條件更新」，衝突時重算（最多 6 次）。
  - 寫入成功後為所有座位重算 `viewFor()` 並 upsert `game_views`，順便清除被踢掉的玩家列。
  - 玩家 id 一律由 `auth.uid` 反查，不接受前端傳來的身份。
- `store-supabase.ts`：以 `service_role` 實作資料存取；`store.ts` 只定義介面，測試可換成記憶體版本。

**前端**

- 新增 `src/lib/supabase.ts`（讀 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`）。
- 改寫 `src/net/useRoom.ts`：匿名登入（`signInAnonymously`）、`functions.invoke`、訂閱自己的 `game_views` 列、每 2.5 秒 `sync` 推進計時、重新整理自動回座；`RoomApi` 介面不變，UI 幾乎不用改。
- 移除 `peerjs` 依賴。
- 首頁未設定 Supabase 時顯示三步驟設定提示；文案改為「遊戲由伺服器主持」。
- `src/config.ts`：`REPO_URL` 改由 `VITE_REPO_URL` 提供。
- GitHub Actions 建置時注入 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` / `VITE_REPO_URL`。

### 技術決策

1. **用 `game_views` 做 Realtime，而不是同步 `games.state`**：完整狀態含所有角色與夜間行動，絕對不能讓前端訂閱；每位玩家只訂閱自己那一列，RLS 再擋一層。
2. **樂觀鎖而非資料庫交易**：Edge Function 用 supabase-js，沒有跨語句交易；以 `revision` 條件更新（CAS）即可保證先讀後寫的正確性，衝突時重試。
3. **計時由 `sync` 觸發**：沒有常駐程序，任一在場玩家呼叫 `sync` 時，Function 用伺服器時間判斷是否超過 deadline 並推進；`advance()` 是幂等的（只有真的過期才動）。
4. **規則引擎不重寫**：`src/game/engine.ts` 同時被前端與 Edge Function import，測試與正式環境跑同一份邏輯。

### 測試與驗證

- `bun run typecheck`：通過。
- `bun run build`：通過（328 kB JS / 35 kB CSS）。
- `bun run test`：既有引擎測試全部通過（角色專項 + 20 場隨機完整對局）。
- 新增 `bun run test:e2e`（`scripts/e2e-supabase.ts`）：**4 位玩家完整一局**，直接呼叫部署到 Supabase 的同一份 `handleAction`，只把 Postgres 換成記憶體實作。
  - 驗證：建立房間 → 3 人加入 → 局外人 `sync` 得到 403 → 非房主不能開局 → 4 人板子開局 → 夜晚狼刀／預言家查驗／女巫用藥 → 天亮 → 警長選舉 → 討論（聊天同步）→ 投票 → 結果 → 勝負結束。
  - 每一步都檢查隱私：其他玩家的 `role` 不會出現、非狼人看不到狼人頻道、非女巫看不到刀口、死亡原因只有遊戲結束才公開。
  - 結果：狼人陣營獲勝，129 次 Function 呼叫，流程與隔離全部正確。

### 已知限制

- **沒有在真正的 Supabase 專案上跑過**：這台機器沒有 Docker、沒有 Supabase CLI，也沒有你的專案金鑰 / 帳號。程式與資料表已備妥，照 README 的步驟建立專案並部署後即可使用。
- 4 人驗證是在「Edge Function 邏輯層」完成的（同一份 `service.ts`），瀏覽器 4 視窗的實機檢查仍待你在設定好 Supabase 後執行，步驟已寫在 README。
- 沒有 presence：玩家關閉頁面後 `connected` 不會自動變離線。
- 每個 intent 都會重寫全部玩家的視角列；12 人以上時寫入量較大，之後可改成只寫變更的玩家。
- `src/config.ts` 的 `REPO_URL` 預設值仍是範例，請用 `VITE_REPO_URL` 設定。

### 下一步

1. 依 README 完成 Supabase 專案 → 部署 `game` Function → 4 人手機實機跑一局。
2. 用 Realtime Presence 補上線上／離線狀態。
3. 只推送有變動的玩家視角，降低寫入量。
4. 對局紀錄（`events` 表）與重播。
