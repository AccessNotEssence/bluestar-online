# BlueStar Online 重構規劃書（PLAN.md）

本文件為 **BlueStar Online**（主體位於 `bluestar-online/client` 與 `bluestar-online/server`）的四階段重構藍圖。每個階段皆為獨立可驗證的交付里程碑，包含預計異動檔案與具體驗收標準。

---

## 現況掃描摘要

- **後端（`bluestar-online/server`）**：Node.js + Express + Socket.io v4。包含 `index.js`、`david_captain.js`、`agents/residentAgents.js`、`sockets/movement.js`、`sockets/guilds.js`、`routes/{auth,feed,agents}.js`、`utils/{tumblrFetcher,mathlibSubmit}.js`。
- **觀測日誌（`bluestar-online/server/data/logs/`）**：已置入 **40 篇 `.md` 檔**（涵蓋 `Log Entry 00` 至 `Log Entry 26`、含 `04-B` / `06-B` / `09-B` / `09-C`、Weyland Industries 系列與 `The Gap of Everything.md`）。檔案內容包含部分跳脫字元（如 `\##`、`\*\*`、`\-`），解析時需做正規化清理。
- **前端（`bluestar-online/client`）**：Vite + Phaser 3（Arcade Physics）+ `socket.io-client` + 原生 DOM 疊層 UI（`#ui-layer`、`#starship-hud`、`#starship-chat-ui`）。目前 `BulletinFeed.js` 與 `SpatialAudio.js` 尚未整合進 `StarshipLounge.js`，且前端 Socket 連線寫死為遠端 Render 網址。

---

## Phase 1：日誌系統整合（Observation Logs & Shared Knowledge Base）

### 目標
讓後端在啟動時自動掃描並載入 `bluestar-online/server/data/logs/` 中的全部 40 篇 `.md` 觀測日誌，保留檔名自然排序與標題結構，建立記憶體索引與關鍵字檢索介面，同時提供 REST API 給前端終端機檢視，並作為後端 AI 角色（哥德爾、馮·諾伊曼、Captain David）的共享知識庫（Context）。

### 預計異動／新增檔案
- **[NEW]** `bluestar-online/server/utils/logRepository.js`
  - 掃描 `server/data/logs/*.md`，依檔名自然排序（保留 `Log Entry 00` ~ `26` 與 `The Gap of Everything.md` 順序）。
  - 解析標題、編號、分類（如 `SYS.BOOT`、`Observation Log`、`Weyland Industries`）、摘要與清理跳脫字元（`\##`, `\*\*`, `\-`, `\[`）後的純文字／Markdown 內容。
  - 提供 `getAllLogsMeta()`、`getLogById(id)`、`searchLogs(query, limit)`、`getRelevantContext(text, limit)` 等查詢方法。
- **[NEW]** `bluestar-online/server/routes/logs.js`
  - `GET /api/logs`：回傳 40 篇日誌的索引清單（id、檔名、標題、分類、字數、摘要）。
  - `GET /api/logs/:id`：回傳指定日誌的完整內容與前後篇連結。
  - `GET /api/logs/search?q=...`：關鍵字檢索，回傳最相關的日誌片段。
- **[MODIFY]** `bluestar-online/server/index.js`
  - 啟動時初始化 `logRepository`，並掛載 `/api/logs` 路由。
- **[MODIFY]** `bluestar-online/client/src/scenes/StarshipLounge.js`（或整合 `BulletinFeed.js` 改版為 `LogArchiveModal.js`）
  - 提供前端可開啟的「觀測日誌終端機（LOGOS ARCHIVE）」，串接 `GET /api/logs` 與 `GET /api/logs/:id` 檢視全部 40 篇日誌。
  - 支援環境變數 `VITE_SERVER_URL`（本地開發預設 `http://localhost:3000`，避免寫死遠端 URL）。

### 驗收標準
1. 後端啟動 log 明確顯示成功載入 **40 篇** `.md` 日誌且無解析錯誤。
2. `GET /api/logs` 回傳 40 筆資料，順序與 `server/data/logs/` 檔名一致，標題與分類正確且無殘留 `\##` 等跳脫字元。
3. `GET /api/logs/:id` 可完整讀取單篇日誌；`GET /api/logs/search?q=Gödel` 能回傳相關篇目與片段。
4. 前端點擊中央全息終端或 HUD 按鈕即可瀏覽 40 篇日誌列表並點開閱讀全文。

---

## Phase 2：AI 角色邏輯修復（Gödel & von Neumann Refactor）

### 目標
徹底修復目前哥德爾（`Agent_Kurt_Godel`）與馮·諾伊曼（`Agent_Von_Neumann`）的執行期崩潰、狀態不同步、對話斷裂與人設混同等問題，並接入 Phase 1 的 40 篇日誌知識庫，使兩位角色具備連貫對話、明確人格差異、引用日誌能力與合理的觸發／冷卻機制。

### 預計異動檔案
- **[MODIFY]** `bluestar-online/server/package.json`
  - 補齊缺少的依賴（或改用 Node 18+ 原生 `fetch` 移除對 `axios` 的硬依賴，確保不因缺套件而崩潰）。
- **[MODIFY]** `bluestar-online/server/agents/residentAgents.js`
  - 移除重複初始化問題，改為單一管理類別（如 `ResidentAgentManager`）統一持有 `residentSwarm` 狀態，不再依賴 `global.residentSwarmRef`。
  - 為哥德爾與馮·諾伊曼建立獨立的 System Prompt、思考風格與專屬 Fallback 台詞（修正馮·諾伊曼對自己喊 "Von Neumann" 的 Bug）。
  - 整合 `logRepository.getRelevantContext()`：根據聊天內容檢索最相關的 1–2 篇本地日誌注入 Prompt，並在回應中自然引用日誌編號或概念（不再每次發言都阻塞抓取外部 Tumblr RSS）。
  - 修復 `talkTo()` 對話鏈：第一位角色發言後立即寫入 `loungeHistory`，第二位角色基於更新後的上下文進行真正有邏輯呼應的回覆。
  - 加入觸發冷卻時間（Cooldown）、防重入鎖（In-flight Lock）與 `@提及`／指名優先回應機制，避免與 `david_captain.js` 形成無限洗版迴圈。
  - 統一廣播事件格式，消除 `agentBroadcast` 與 `chatMessage` 雙重廣播造成的重複氣泡問題。
- **[MODIFY]** `bluestar-online/server/sockets/movement.js`
  - 移除重複呼叫 `initializeResidentAgents`，改由 `index.js` 單點初始化並注入 manager。
  - 過濾 `Captain DavidAgent` 的系統歡迎語，避免觸發無意義的 AI 連鎖洗版。
- **[MODIFY]** `bluestar-online/server/index.js`
  - 確保初始化順序為：`logRepository` → `initSockets` → `ResidentAgentManager` → `david_captain.js`。
- **[MODIFY]** `bluestar-online/server/david_captain.js`
  - 將寫死的 Tumblr 引導語更新為引導檢視船艦內建的 LOGOS ARCHIVE（40 篇日誌），並避免與駐艦 AI 互相洗版。

### 驗收標準
1. 後端啟動無 `Cannot find module 'axios'` 或任何 swarm 初始化錯誤。
2. 玩家在聊天室發言（例如詢問 `Log Entry 26` 或 `Bootstrap Ontology`）時，哥德爾與馮·諾伊曼能在合理延遲內接力回應，且第二位角色的回覆明確承接第一位角色的論點。
3. 無論是否設定 `LLM_API_KEY`，兩位角色皆不會出現自稱錯亂（如馮·諾伊曼喊自己 Von Neumann），且能引用本地 40 篇日誌的實際標題或內容。
4. 聊天室與角色頭頂氣泡皆只顯示一次，不會重複渲染；連續快速發言時冷卻機制生效，不洗版。

---

## Phase 3：普羅米修斯（Prometheus）星艦美學 UI 改版

### 目標
徹底移除現有偏經典復古／高飽和霓虹（如刺眼亮青 `#00f0ff`、亮桃紅 `#ff0055`、亮金黃 `#ffd700`）的配色，全面重構為**雷利·史考特《普羅米修斯》（Prometheus）電影級的冷冽深空星艦美學**：深曜石黑與暗灰金屬底色、無菌冰藍（Sterile Ice Blue）與冷青光暈、極細幾何線條、毛玻璃遙測面板、等寬技術字體、微掃描線質感，以及局部低飽和琥珀警戒色，營造冷峻精密的艦橋終端氛圍；並支援玩家自選星艦制服配色。

### 預計異動／新增檔案
- **[NEW]** `bluestar-online/client/src/styles/prometheus.css`
  - 定義《普羅米修斯》電影級冷冽深空 CSS 色票變數（深曜石黑／暗灰金屬底色、無菌冰藍、冷青光暈、局部低飽和琥珀警戒色、極細 1px 幾何框線、毛玻璃面板、自訂捲軸與微掃描線動畫）。
- **[MODIFY]** `bluestar-online/client/index.html`
  - 引入等寬科幻字體（如 `JetBrains Mono` / `Share Tech Mono` 或系統等寬降級）與 `prometheus.css`，更新頁面標題與底層容器樣式。
- **[MODIFY]** `bluestar-online/client/src/scenes/AuthScene.js`
  - 改版為「WEYLAND-YUTANI / PROMETHEUS BRIDGE ACCESS」星艦艦橋登入終端（含船員代號輸入、連線狀態自檢動畫、冷冽極細幾何框線）。
  - **玩家自選星艦服裝（4 套《普羅米修斯》風格制服配色）**：在登入畫面提供 4 種艦員制服外觀供挑選並即時預覽：
    1. **科學官冰白**（Science Officer — Ice White）
    2. **艦橋指揮官深藍**（Bridge Commander — Deep Slate Blue）
    3. **工程官琥珀**（Engineering Officer — Muted Amber）
    4. **合成人銀灰**（Synthetic Unit — Sterile Silver-Gray）
  - 透過 `localStorage` 記憶選擇，並在進入艦橋後經由 Socket `joinLounge` payload 同步給所有在線玩家。
- **[MODIFY]** `bluestar-online/server/sockets/movement.js`
  - 在 `joinLounge` 與 `entities` 狀態中儲存並廣播每位玩家的 `uniform`（服裝配色代碼），讓其他玩家即時看到各自挑選的制服外觀。
- **[MODIFY]** `bluestar-online/client/src/scenes/StarshipLounge.js`
  - 重繪 Phaser 場景：深空星艦艦橋暗灰金屬地板與極細幾何網格、區域分區標示（中央 LOGOS 全息核心、觀測甲板、AI 邏輯分析區）、角色視覺升級（根據玩家所選 `uniform` 呈現對應制服配色光環與識別徽記、方向指示、冷冽半透明對話氣泡）。
  - **專屬《普羅米修斯》全息暈光頭像／角色外觀**：為 **哥德爾（`Agent_Kurt_Godel`）** 與 **馮·諾伊曼（`Agent_Von_Neumann`）** 設計純程式碼繪製的 SVG／Phaser Canvas 風格化全息線條與發光光暈（展現哥德爾的圓框眼鏡特徵與馮·諾伊曼的經典輪廓，不使用任何外部真實照片），同時呈現在艦橋場景角色與對話終端頭像中。
  - 重構 HUD（右上角遙測儀表：座標、區域名稱、在線船員／AI 狀態、快速開啟日誌終端與 Recall 按鈕）與左下角通訊終端（可收合、分色標記、時間戳記與全息角色頭像）。
- **[NEW / MODIFY]** `bluestar-online/client/src/components/LogArchiveModal.js`（取代或重構 `BulletinFeed.js`）
  - 升級雙欄式星艦終端日誌閱讀器樣式，完整對齊《普羅米修斯》無菌冷青與深曜石黑視覺規範。

### 驗收標準
1. `AuthScene`、艦橋場景、HUD、聊天終端與日誌閱讀器全面呈現電影級《普羅米修斯》冷冽深空科幻美學，無任何殘留的舊版復古高飽和霓虹配色或陽春內嵌樣式。
2. 玩家可在 `AuthScene` 自由挑選 4 套星艦制服配色，進入艦橋後自身角色與其他連線視窗皆能正確顯示對應的服裝配色外觀。
3. 哥德爾與馮·諾伊曼皆具備純程式碼繪製的《普羅米修斯》風格全息暈光頭像，並同步呈現於艦橋場景與通訊終端訊息列。
4. 視窗縮放（Resize）與不同解析度下，HUD、聊天視窗與日誌面板不重疊、不破版。

---

## Phase 4：Gather.town 風格空間互動（Spatial Proximity & Zones）

### 目標
強化 2D 星艦艦橋的空間感與 Gather.town 風格互動體驗：包含流暢的角色移動與碰撞邊界、AI 角色自主巡航、即時距離感應（Proximity）、區域觸發（Zones，如走近中央全息終端按 `E` 開啟日誌、走近哥德爾或馮·諾伊曼啟動近距離對話聚焦）以及空間感應視覺回饋。

### 預計異動檔案
- **[MODIFY]** `bluestar-online/server/sockets/movement.js`
  - 擴充 `move` 事件與空間狀態：支援地圖邊界驗證、區域（Zone）判定、與移動節流（避免每幀無限制廣播）。
  - 新增近距離互動事件（如 `proximityChat` 或在 `chatMessage` 附帶座標與半徑，讓 AI 優先回應靠近自己的玩家）。
- **[MODIFY]** `bluestar-online/server/agents/residentAgents.js`
  - 啟用哥德爾與馮·諾伊曼的 `position` 與 `drives`：實作輕量自主巡航（在各自專屬研究區域內移動並廣播 `entityMoved`），當玩家靠近時主動停下並打招呼或引用相關日誌。
- **[MODIFY]** `bluestar-online/client/src/scenes/StarshipLounge.js`
  - 實作平滑移動插值（其他實體移動不再瞬移跳格）、世界邊界與艦橋障礙物碰撞。
  - 實作距離感應系統（Proximity Ring）：玩家靠近中央 LOGOS 終端或 AI 角色時，顯示互動光環與 `[E] INTERACT` 浮動提示。
  - 實作鍵盤 `E` 互動觸發：在終端區開啟 40 篇日誌閱讀器；在 AI 附近可快速發起定向對話。
  - 整合並修正 `SpatialAudio.js`（修正目前存取 `entity.sprite.x` 的屬性錯誤，改為對應 Phaser Container 的 `entity.x` / `entity.y`）或提供空間音量衰減視覺指示器。
- **[MODIFY]** `bluestar-online/client/src/components/SpatialAudio.js`
  - 修正實體座標讀取介面，使其與 `StarshipLounge.js` 的 `otherEntities` 結構相容。

### 驗收標準
1. 玩家使用 `WASD`／方向鍵／滑鼠點擊移動順暢，且其他玩家與 AI 角色（含哥德爾、馮·諾伊曼、Captain David）的移動呈現平滑插值而非瞬移。
2. 走近中央 LOGOS 全息終端（距離 < 閾值）時自動顯示 `[E] ACCESS LOGOS ARCHIVE` 提示，按下 `E` 即可開啟日誌終端；離開範圍後提示自動消失。
3. 走近哥德爾或馮·諾伊曼時顯示近距離感應光環，發送訊息時會優先由距離最近的 AI 角色回應，並可觀察到 AI 角色在艦橋內自主巡航與停駐互動。
