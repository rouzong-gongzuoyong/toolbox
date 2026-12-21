# Codex 額度分析器

[English](README.md) · [研究紀錄](research/2026-12-21-quota-study.md)

用本機 Codex 已留下的 token 與額度快照，了解工作量、快取、模型請求及觀測額度消耗。**不需要呼叫模型，也不會消耗額外的 Codex 推理額度。** 它不是官方計費計算器。

## 我們的使用環境

Windows ChatGPT 桌面版、Codex 工程聊天、本機 session JSONL、Node.js。通用版已在 Windows 執行合成測試，並以原研究固定的數值資料重新核對。其他平台、CLI 版本、方案或未來日誌格式尚未全面驗證。

## 使用方式

只需要 Node.js 22+，沒有第三方套件或網路依賴。下載此目錄，在終端機執行：

```sh
node --test test/analyzer.test.cjs
node run.cjs --sessions examples --out output-demo
node run.cjs --out output-my-codex
```

若不是工程師，直接把本目錄交給能使用本機終端機的 AI，請它依 README 在本機分析，並要求不要上傳任何 session 或輸出檔案。預設讀取 CODEX_HOME 下的 sessions（若未設定則為 ~/.codex/sessions），也可用 --sessions 指定。輸出目錄必須是尚不存在的目錄，不能放在原始 session 目錄內。

## 如何比較

```sh
node run.cjs --input output-my-codex/extracted.json --out output-comparison --boundary after=2026-01-15T00:00:00+08:00 --compare before,after
```

上面日期只是範例；依你實際關心的日期設定。可追加不同切換時點，分開不確定的時間區間。可用 --session、--model、--effort 篩選，詳見英文技術說明。要對照工程任務類型時，查看本機 turns.csv 並自己建立匿名 turn 標籤；工具不會替你讀取聊天正文分類。

## 分析與限制

- 累計 token 相鄰做差，不把一串歷史累計當成單次工作。
- 快取輸入、未快取輸入、非推理輸出、推理輸出分開計量。
- 排除跨 turn、模型／推理變更、額度視窗／重置變更、飽和、無效計數、過大空檔與已知其他本機 session 交錯。主額度與次額度視窗實際長度依原始欄位，並非固定假設 5HR 或 1 週。
- 以連續有效區間組合觀察樣本，預設主要門檻 ≥3 個百分點。比較兩期可選近似的 token 組成，但不構成嚴格因果對照。
- 任務成本用第一與最後快照觀察值，另列完整請求 token；首筆快照可能已包含第一筆成本。也分開其他本機 auto-review 與一般請求。
- 日誌為已觀察到的本機資料，無法排除其他裝置、模型、共享帳號額度、服務端延遲或取整。不能由此宣布官方計費公式或價格變動。

輸出的 extracted.json、CSV 與分析結果都只應留在本機：即使匿名化，時間及用量也可能辨識你的工作模式。本 repo 僅附合成測試與審查過的研究聚合數據，不包含原始聊天、真實 session 或工作工單。詳細欄位與參數見 [英文 README](README.md)。

程式碼 [MIT](LICENSE)，研究紀錄 [CC BY 4.0](research/LICENSE.md)。
