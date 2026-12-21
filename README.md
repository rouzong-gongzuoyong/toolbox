# toolbox

A collection of small tools and experiments for working with AI.

這是一個小工具箱，收集使用 AI 時做出來的工具與實驗紀錄。你不需要先看懂程式碼：把感興趣的工具交給你的 AI，請它依文件協助你安裝、設定和使用。

## 使用環境 / Tested environment

這個工具箱目前的工具主要是在 **Windows 的 ChatGPT 桌面版**內使用與驗證，包含一般 Chat 聊天、Codex 工程任務，以及自製 Plugin／App（MCP 工具）。Linear Bridge 本身由 ChatGPT Sites 提供私人 MCP 服務。

Our primary environment is the **ChatGPT desktop app on Windows**, including ordinary Chat, Codex engineering tasks, and a custom Plugin/App exposing MCP tools. The Linear Bridge runs as a private ChatGPT Sites MCP service.

其他客戶端、平台或 MCP Host 尚未全面驗證，功能和部署方式可能不同。 / Other clients, platforms, and MCP hosts have not been comprehensively tested.

## 🧰 Tools / 工具

### [Linear GraphQL Bridge](linear-bridge/)

Use Linear as shared working memory for your AI: search issues, read only the fields you need, and write or edit notes without loading entire documents into a chat.

讓 AI 把 Linear 當成共享工作記憶：精確查閱工單和留言、保存工作進度、局部修改長篇文字，並避免一次讀入過大的資料。

**想試用？把下面這段指令貼給你的 AI：**

> 請閱讀 https://github.com/rouzong-gongzuoyong/toolbox 中的 linear-bridge/README.md，依照文件協助我建立自己的私人 Linear GraphQL Bridge、完成測試並接上我自己的 Linear 工作區。需要我操作或提供設定時再告訴我。不要將金鑰寫進聊天或程式碼，也不要公開網站。

**Try it with your AI:**

> Read linear-bridge/README.md in https://github.com/rouzong-gongzuoyong/toolbox and help me set up my own private Linear GraphQL Bridge, test it, and connect it to my own Linear workspace. Ask me when my participation is necessary. Keep API keys out of chat and source code; do not make the site public.

你需要自己的 Linear 帳號、具適當權限的 API Key，以及可部署私人 MCP Site 的環境。若你的 AI 不具備相關部署能力，它仍可依文件引導你設定。

[Technical README / 詳細部署與工程文件](linear-bridge/README.md)

[Research / D 級 AI 的死亡紀錄（繁體中文）](linear-bridge/research/2026-12-17-d-class-ai-death-log.md) · [English](linear-bridge/research/2026-12-17-d-class-ai-death-log.en.md)

### [Codex Quota Analyzer](codex-quota-analyzer/)

A local, read-only tool that compares Codex token usage and observed quota changes over time, using metadata from your own saved sessions. No model calls or API keys required.

用本機 Codex 紀錄分析 token、快取、推理及額度消耗，比較不同時期或工作類型。原始紀錄不必上傳，分析器不會呼叫模型。

**直接交給 AI：**

> 請閱讀 codex-quota-analyzer/README.zh-Hant.md，依文件在我的電腦執行本機分析器，整理 token 與觀測額度的關係。只使用本機數值資料，不要上傳原始 session、聊天內容或完整分析輸出，也不要把觀測結果當成官方計費公式。

Requires Node.js 22+ and local Codex session metadata. Tested on Windows using metadata from the ChatGPT desktop Codex environment; includes synthetic tests.

[繁體中文使用說明](codex-quota-analyzer/README.zh-Hant.md) · [English](codex-quota-analyzer/README.md) · [額度研究](codex-quota-analyzer/research/2026-12-21-quota-study.md) · [Study in English](codex-quota-analyzer/research/2026-12-21-quota-study.en.md)

---

Linear Bridge 程式碼與技術文件：[MIT](linear-bridge/LICENSE)；研究紀錄：[CC BY 4.0](linear-bridge/research/LICENSE.md)。Codex Quota Analyzer 程式碼及技術文件：[MIT](codex-quota-analyzer/LICENSE)；研究紀錄及聚合數據：[CC BY 4.0](codex-quota-analyzer/research/LICENSE.md)。其他工具依各自授權標示。 / Each tool states its own license.
