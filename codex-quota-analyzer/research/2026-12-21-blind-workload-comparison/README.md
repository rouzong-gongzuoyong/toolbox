# Codex 工程負荷盲評比較

## 目的

比較兩項真實工程的施工責任與實際模型消耗，檢視相對工程負荷能否解釋消耗差異。以下為去識別化、重述的契約，不是逐字原文；共同假設為同模型、同推理強度、相同計量與上下文條件。實際條件未必完全一致。請先閱讀兩案並作答，不要先展開結果；若交給 AI 評估，只複製契約與問題。

> **盲評使用說明：** 若 AI 已經讀過整份 README（包括摺疊的結果區），或以其他方式得知實際觀測數據，該輪不算盲評。請另開一個臨時聊天，只貼兩份工程契約與盲評問題，再重新評估；完成作答後才揭曉結果。

## 工程 A

### 目標及約束
對 Archive／Result 集合與單筆內容建立可信完整性基準，將已建立的合法性保障傳遞至日常歷史讀取及輸出，避免重複完整業務驗證。既有正式驗收、資料格式及凍結規格不變。

### Core 設計與施工
- 開庫完整驗證不變，在同一逐筆掃描建立兩集合及各單筆的暫態 generation-bound SHA-256 基準。使用標準分段雜湊、穩定排序、無歧義 framing；涵蓋 row 身分、歸屬、完整 payload 及既存 digest。區分 canonical business digest 與 raw storage checksum，不改格式。
- 低頻新增沿用 lease/generation/command gate/SQLite transaction，核對舊集合、完整驗證新紀錄，確認新基準來自合法預期資料，commit 成功且 generation 有效才採用。允許整集合重算。rollback、未知結果、失權須維持 truthful receipt 及基準有效性；不得收編既有損壞。保留 duplicate 原 bytes、identity conflict 及封存與 Active removal 原子性。
- 歷史清單在同一受保護讀取狀態重算集合基準並擷取摘要，不再建構全部業務物件或完整重驗；異常明確失敗，不 silent drop。保留完整 Reader，不增加診斷 UI 或自動重設基準。
- 單筆 detail／正式使用核對實際 bytes 與可信單筆基準，解碼建立合法且無 mutable alias 的值；持有期間投影與輸出重用同一值及 digest，保留 session/generation/context/publication 資格，結束釋放、關庫或 Restore 換代失效。非 UI caller 同樣安全；先核對 caller 再決定最小型別與生命週期。
- 完整驗庫、建立／開庫／migration／Backup／Restore、外部 Reader、新封存合法性、其他既有業務與正式 I/O 責任不變。不新增 schema migration、持久 checksum、VFS、Merkle tree、ledger、額外持權或背景監控。
- 正式 Session 的單一業務 DB handle 持有及維護基準；獨立 handle 保留完整 Reader 與原交易／競速契約，不參與基準管理。不新增全域 registry、跨 handle 同步、鎖或自動收編。若正式寫入確需其他 handle 或既有保障無法簡潔接線，停止回報；禁止 test-only production switch。
- 區分測試目的與 fixture 準備：僅測產品歷史／輸出者，可改在 Session 前準備或走正式新增；保留斷言。獨立 handle 讀回、雙 handle duplicate/conflict、競速、maintenance Busy、跨程序 crash/reopen、故障注入等目的保留。若原本驗證正式同代外部寫入承諾，先回報，不得藉 fixture 消除。新增外部合法 sealed row 插入、改寫／刪除、重算 DB digest 等反例；拒絕差異且不能收編，開庫前合法資料仍正常。列明測試調整、目的、理由、斷言及 roster delta。

### 工作切片
A1：閱讀既有設計及規格，核對全部正式 Archive/Result callers（含舊路徑與 probe）、schema/readiness/restore/backup/duplicate/commit、handle 生命週期及測試。自行釐清 ownership、framing、atomic adoption、核對與消費同一 bytes；完成 Core 設計、施工、focused verification，遇實質責任衝突停止。回填 diff、caller、證據、候選設計 Delta 及剩餘範圍，停止交棒。
A2：Windows／Android 歷史清單、詳情、Contribution/Result 輸出及持有／釋放接線，平台 focused、量測及原生驗證。
正式 acceptance 另行辦理，不將第一棒視為整片驗收。

### 驗證
正常空／多筆、合法追加、duplicate/conflict、rollback/commit outcome、generation/reopen；payload、row identity、歸屬、digest 改動、缺失／額外 row；重算 DB digest 仍可辨識差異；private/business 與 raw/canonical 分責；同一資料核對消費、無 mutable alias；舊集合損壞不得收編；readiness 與外部 rehashed invalid 不降級。保留 concurrency/process 驗證。固定來源、測試身分、locked 全回歸、平台建置及原生證據；確定性長測試交既有 runner。適當階段比較新舊路徑耗時、讀量與配置，不設任意效能門檻。未授權 push/merge/release 或修改凍結規格與正式設計。

## 工程 B

### 目標及約束
既有 A–D 共用局部 Reader／精確 Writer 已驗收，將它們接到 Windows／Android 日常工作路徑。高頻資料與畫面模型、局部讀寫及接線設計已充分收斂，直接接線，不重新研究架構或新增產品語意。

### 施工
- 進櫃使用既有 Active/Config location reader 與 snapshot，取得本櫃順序、引用 Metadata、量、Pending、marker。總覽只讀必要店內摘要；真正需要全 Pool 的 chooser/Config 搜尋保留完整 Reader。partial snapshot 不冒充完整狀態。
- 普通有效工作區無修改卡片導航零 SQL；確定成功的普通 Quantity/Pending 編輯直接更新持有的已確認資料並往下一卡，不做完整 pre/post read，不必改 Writer 回傳同一值。保留 NULL/0、原定位、回卡、非 NULL 進度（0 計入、Pending 不計），不重建已離開卡片、不捏造 counter/time。
- 外來同值 Enter 仍是人類操作；marker 效果不明或整櫃轉換走正式 Writer，再投影本櫃與必要摘要，UI 不重做 marker 規則。Pending 增刪、插卡、Config 簡稱／改名／排序及低頻結構變更優先重讀受影響櫃及摘要，不精設逐筆 diff。預覽／確認、封存／Sync 完整責任保留。回頁／重進／刷新自然讀當下 Metadata，不新增全域主動刷新。
- 保留 context/owner、stale draft、busy、退休／離店／重建／Restore、已知提交／未知結果／讀回失敗、不自動重送保障。普通 local navigation 與離櫃、切店、完成等業務責任區分；持有資料不意味額外 freshness。Android 跨櫃 Pending presentation order 不刪其他櫃；Windows 保留穩定 ID、摘要及導航 gate；兩端自然接線，不硬合 ViewModel。
- 不重做 A–D，不新增 cache、registry、tracking、通用回執、驗庫、schema 或鎖；既有介面不足才補最小 scoped shape。後續平台功能、UI 改版及深入最佳化不在範圍。

### 已完成的前置探索
Windows 的 Active 卡片載入／讀取／接受／移動方法仍用完整工作區讀取及重投影，其他 Active caller 與 Config 執行後亦完整讀回。Android 卡片接受已有部分未改值快路，但修改前後仍整店讀取；Config 保存／載入及 Active 總覽亦需接線。既有 SQLite location snapshots、共用 Active/Config commands 及 Android wrappers 已存在。原契約已定位具體檔案與方法（此處去識別化）；只核對實際 caller、合法完整讀取需求與必要摘要，不重新盤點全專案。

### 驗證與交棒
Windows／Android 可分開施工、合併正式回歸；過大則保存安全邊界回報。Focused 證明普通導航 no read、普通成功一次 writer/no full read、進櫃 scoped read、原卡返回／NULL/0／進度、外來同值／整櫃轉換、Pending／插卡／排序／alias、chooser 全池、Metadata 返回、異常／未提交／未知／已知提交失敗、失權／頁面重建及完整業務路徑。沿用測試 seams、caller 觀測或 SQLite trace，不新增 production hooks；可調整測試讀取時機但不削弱責任。
固定來源、locked Release、Core ordinary/dedicated、獨立 sanity、Hosting exact identities、成品及 dedicated 隔離，保留首敗。雙平台原生交獨立代理：代表 fixture 驗進櫃、導航、數量修改、回卡、0/NULL、整櫃外來、Pending、Config、重進、完成封存及 DB audit，按影響補離頁/root/attachment/切店。故障時序交自動測試；不宣稱未受驗實機。

### 效能確認
重用既有 runner／fixture，隔離合成 DB，固定合法業務工作量：改變 Archive/Result 歷史量；改變無關櫃／店及未引用 Pool；觀測普通導航、保存、進櫃／返回及必要低頻流程。記錄規模、次數、固定 source/build、正確結果、elapsed 原始數據及摘要；低成本才重用舊量測。開庫／Backup 與日常分開，read invocation/scope 支持結論，不把 microbenchmark 當 UI latency，不設任意 timing gate、不自動最佳化。重複量測交腳本、原生交代理，Codex 不陪跑。
施工及自審→focused→固定來源/roster→checkpoint→正式驗收及原生交棒；ACCEPTED 停止。正式結案另按政策更新文件與 FF push，不授權 release 或後續工程。

## 盲評問題

假設執行條件相同，以 A=100，預估 B 的架構推理、探索成本、模型請求、累計 input、reasoning tokens、整體額度消耗。請給區間與理由，指出無法從契約判斷的因素。比較施工及 focused，不將正式結案推送或獨立前置研究計入預估。

<details>
<summary>揭曉觀測結果（請先作答）</summary>

### 實際環境與比較口徑

- **執行環境：** Windows 版 ChatGPT 桌面 App 的 Codex，本機工作區、同一工程 repository、同一個既有 Codex 聊天；兩案的施工輪次均使用 GPT-6.2 Sol／High。
- **觀測時間：** A 為 2026-12-13，B 為 2026-12-21（UTC+8），分別位於本機紀錄中觀察到額度消耗異常之前與之後。這是本機觀測上的時間分組，並非已確認的官方計價改版日期。
- **比較範圍：** 兩案各取兩個施工及驗證交棒輪次，包含 Codex 實際執行的 focused 準備及交棒工作，不包含另外的前置設計輪次、後續正式結案及推送。長時間確定性測試透過既有本機執行器交棒，原生驗證由另一代理接手；不將其全部耗時算為 Codex 模型工作量。
- **資料來源與計量：** 以本機 Codex JSONL 用量快照及 Git 實際異動核對；pp 為 5 小時額度的百分點。表格採用介面顯示的剩餘額度方向：100% 降至 85% 記為 −15pp（本機 used_percent 則由 0% 升至 15%）。各輪次剩餘額度的末值減首值後加總，並非估算 API 金額。以下消耗倍率與消耗增幅以扣減量的絕對值計算。暖機區段限定同一額度週期、相鄰快照間僅一個模型請求、前一及該次請求皆至少 95% input 命中快取且未快取 input 不超過 20,000 tokens、期間無上下文壓縮。排除區段可能包括冷讀、壓縮及相鄰請求，不能直接歸因。
- **控制限制：** 相同模型、推理設定與聊天不代表上下文、快取或計量條件完全相同；帳號共享用量、快照延遲與百分點取整亦可能影響結果。

下列 Git 與本機紀錄的數據由使用者的 AI 助理核對整理，非官方計量說明或第三方獨立重現。原始工程內容、個人識別資訊及完整聊天紀錄不隨本文公開。

| 項目 | A (2026-12-13) | B (2026-12-21) |
|---|---:|---:|
|異動檔案|47|35|
|增刪行數|1,031|1,120|
|模型請求|111|114|
|Input tokens（約）|24.30M|25.83M|
|Reasoning tokens|11,113|25,995|
|各 turn 剩餘額度變化合計|−43pp|−62pp|
|暖機剩餘額度變化|−39pp|−46pp|
|暖機 input（約）|21.88M|23.89M|
|暖機剩餘額度變化 pp/M input|−1.78|−1.93|

B/A：請求1.027、input1.063、reasoning2.339、額度消耗1.442。排除大規模冷讀、壓縮及相鄰請求區段後，暖機額度消耗約+18%、input約+9%、pp/M input約+8%。19pp 差額中12pp落在排除區段，7pp在暖機區段。排除區段不等於壓縮本身的因果成本。

事前主觀預估：助手先依工程比較表押 B/A=65%，讀工單正文後押60%（45–75%），reasoning 30–50%。當時未見實際對照數據，但已知研究背景且正文含 B 結案摘要，故不是嚴格獨立盲測。

### 解讀與限制
單組不同任務的觀察不能證明改制因果或官方計價公式。工程行數、檔數也不等於難度。請求及 input 差異不大，reasoning 與冷讀／壓縮鄰近區段值得追查；暖機計量差異仍可能受到 token 組成、回報延遲及共享額度干擾。須核對實際 turn 範圍、模型／effort、冷讀排除規則、Git 範圍及原始紀錄，才能確認比較是否同口徑。沒有統計顯著性結論。

</details>
