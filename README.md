# AI PDM MVP

## 本機 solo／joint 入口

`npm run dev:local` 預設為原生 **solo**（1021）；明示模式只接受 `solo`、`joint`。`npm run dev:local -- joint` 使用 Portal 整合模式（1020），不會由無模式或舊旗標偷偷轉到相鄰 Platform checkout。`npm run dev` 也沿相同入口。

- 啟動：`npm run dev:local -- solo --no-browser`，或 `啟動本系統.bat`（明示 solo）。命令在前景執行，Ctrl+C 沿原生 IPC 收尾。
- 狀態：`npm run dev:local -- solo --status`，或 `本系統狀態.bat`。
- 停止：`npm run dev:local -- solo --stop`，或 `停止本系統.bat`。joint 改用 `joint --status`／`joint --stop`。
- 私有設定唯讀預檢：`npm run dev:local -- solo --check`／`npm run dev:local -- joint --check`；不取得資料服務 lease、不啟動 Next。

兩模式共用私有 `.local-host.local.json`，分別讀取 `origins.standalone`／`origins.integrated` 及各自 session key；`PDM_LOCAL_HOST_BINDING` 可指定絕對路徑。不建立或改寫私有設定、憑證。

stop／status 只對本 checkout、指定模式、由此入口啟動的 owner 生效，以私有隨機 token 的 loopback 通道通知 owner，沿現有 IPC 等待 Next 與 data-service lease 收尾，不查找或強殺 port／未知 PID。`owner-running` 表示 owner 與 child 存活，不代表 HTTP 或登入驗收通過。`not-managed`／`stale-owner` 不表示目標 port 空閒；舊排程或直接 `local:host` runtime 必須由原 owner 收尾。第二個 owner 或無法核實的控制紀錄會拒絕操作；停止逾時保留現況並回報失敗；原生清理失敗也回報失敗，保留 `cleanup-failed` 紀錄供原 owner 診斷。控制紀錄位於 `.tmp/dev-local/dev-local-<solo|joint>.json`；不得手動刪除仍存活 owner 的紀錄。

`--legacy-binding`、`--standalone`、`--integrated` 不再是此公開入口的隱含分支。舊 `local-sandbox-client.mjs` wrapper 已移除；原生 local:host、測試及 migration 清理工具保留，日常入口只走本 App 的 solo／joint。私有設定與共用日常業務資料均不由本次入口更新建立、重置或搬移。

AI PDM 是一套以 SolidWorks 圖面送審、審核、發布與檔案追溯為核心的 PDM MVP。系統目前包含 Next.js Web Admin UI、PostgreSQL 業務資料庫、檔案 repository、Google Drive 整合、AI 助手、備份還原工具，以及 SolidWorks C# Add-in 雛形。

solo 測試人物與 joint handoff 都建立 PDM 自有 Principal session。只有本機模式、loopback origin、資料 target 及正常登入／交換全部驗證成功時，session 採 `jenfu.local-session-policy.v1` 持續語意；short-lived assertion/code、臨時授權期限、登出、人物切換和撤權仍生效。正式與其他非本機 runtime 維持有限 session。

## 目前已完成的主要能力

- Web 審核工作台：送審清單、明細、核准、駁回、狀態篩選。
- 檔案管理：PDF preview、檔案下載、SHA256、檔案大小、類型白名單、hash 重算檢查。
- 日常權限控管：本 App 原生 Principal session、登入權限快照、公司／資源範圍與撤權；solo 使用本 App 測試人物，joint 使用 Platform SSO。
- AI 助手：待審查詢、統計查詢、規則查詢、submission context、工具白名單與破壞性操作防護。
- Google Drive：Pending upload、Released move、本地補償處理、PDF viewer embed。
- Release 流程：`PDM_RELEASE_MODE` guard、local-dev stub、Cloud Function URL 預留、ReleaseFailed 狀態、retry、Released 同名檔案阻擋。
- SolidWorks Add-in：WPF 登入與送審 UI、DPAPI token、屬性擷取、PDF/DWG 背景匯出、Multipart upload。
- 備份還原：本地快照、checksum、restore drill、retention drill、每月還原演練 SOP。
- QC 自動化：`qc:full` 串接 lint、audit、build、integration、API regression、UI E2E 與 file hash verification。
- CI：GitHub Actions workflow 已建立，會在 GitHub runner 執行 `npm run qc:full`。

## 開發環境需求

- Windows PowerShell
- Node.js 24
- npm
- Playwright Chromium browser
- SolidWorks 與 .NET Framework 4.8 僅在測試 Add-in 時需要

PowerShell 可能會攔截 `npm.ps1`，本專案建議使用 `npm.cmd`。

## 快速啟動

在本專案根目錄雙擊 `啟動本系統.bat`，或執行 `npm.cmd run dev:local -- solo --no-browser`。啟動器在目前工作樹以前景方式執行；保持原終端機開啟。開啟 `http://localhost:1021/login`，選擇本 App 已安裝的測試人物（管理員、研發或採購）；登入由 PDM 自行處理，不使用 Platform 1001。原終端機的 Ctrl+C 會正常關閉 App 並釋放本 App lease。

另一個終端機可查詢或停止此 checkout 的同模式 owner：

```powershell
npm.cmd run dev:local -- solo --status
npm.cmd run dev:local -- solo --stop
```

也可雙擊 `本系統狀態.bat`／`停止本系統.bat`。以明示 `joint` 啟動 `1020` 才使用 Platform `1000` 的整合登入；Platform 全系統入口與舊 runtime 的切換由 JENFU/DEV-021 主控處理。本 App 的 stop 僅通知自己的 owner，不代替 Platform 全套清理。

solo／joint 可並行，使用不同 session／cookie，但共用私有 binding 中已綁定的 PostgreSQL 業務資料與 repository。模式不因啟動順序改變；重設、批次覆寫及刪除演練使用任務專屬隔離副本。缺少 Next 時，依目前工作樹的鎖檔安裝依賴再重試。

`owner-running` 只回報 owner／child 存活，沒有宣稱 HTTP readiness。實際 solo 模式先查 `GET /api/auth/mode` 的 `localHostStandalone:true` 與 `ssoHandoffEnabled:false`，再由正常 `/api/auth/local-host` 登入、`/api/auth/me` 及受保護 API 讀取／重讀／登出撤銷驗證確認。使用全新 HTTP cookie jar，保留既有使用者 session；禁止記錄 cookie／token。來源測試與 mode metadata 都不代替這些 live 結果。

`next-env.d.ts` 由 Next.js 產生並由 Git 忽略。`npm run typecheck` 與 `npm run typecheck:workspace` 會先產生型別；從全新工作樹直接執行需要此檔的舊版 QC 腳本時，可先執行 `npm exec -- next typegen`。

## 隔離 SQLite 工程帳號（非日常 solo／joint）

日常 solo 使用 `/api/auth/local-host` 的既有人物；joint 使用 Platform SSO，不執行下列 seed／bootstrap。以下只供已有隔離 SQLite fixture 的舊工程測試：

預設 demo 密碼：

```text
pdm-demo
```

常用帳號由 `scripts/seed.mjs` 建立：

- `engineer@example.com`
- `manager@example.com`
- `admin@example.com`

舊 SQLite 工程 fixture 如需驗證 managed 帳號，可在該隔離 fixture 使用 `PDM_BOOTSTRAP_USERS`；正式環境的 Principal／SSO 與受保護發布契約依 AGENTS.md 及現行 owner 文件，不沿用此 bootstrap：

```text
PDM_AUTH_MODE=managed
PDM_BOOTSTRAP_USERS=[{"id":"user-admin","displayName":"Admin","email":"admin@company.com","password":"change-me","role":"Admin"}]
```

`managed` 模式不會自動建立 demo users，也不接受沒有 password hash 的舊帳號 fallback。

## 常用指令

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd audit --audit-level=moderate
npm.cmd run smoke
npm.cmd run qc:api
npm.cmd run qc:defects-zero
npm.cmd run qc:ui
npm.cmd run qc:full
npm.cmd run qc:industrialization
npm.cmd run qc:file-hashes
```

完整 QC 建議使用：

```powershell
npm.cmd run qc:full
```

工業化整理任務完成前，使用：

```powershell
npm.cmd run qc:industrialization
```

`qc:industrialization` 聚焦 source/data boundary、asset manifest、AI/API cost gate、DB contract、Postgres shadow、Dashboard/CSS/document boundary、Document Manager probe redaction、lint、build、API regression 與 UI E2E。詳細流程見 `.ai-doc/runbooks/industrialization-acceptance-gate.md`。

`qc:full` 會依序執行：

1. lint
2. audit
3. build
4. policy alignment
5. P0/P1 defects zero
6. SolidWorks Add-in source static QC
7. Google Drive integration
8. local Google Drive compensation
9. release failure integration
10. release config guard
11. release folder selection
12. managed auth integration
13. OpenAI provider integration
14. Next.js dev server smoke
15. API regression
16. UI E2E
17. file hash verification

## 資料路徑

日常 solo／joint 的 PostgreSQL、data 與 repository 以私有 `.local-host.local.json` 既有綁定為準；launcher 不改寫綁定、不初始化資料。下列是舊 SQLite 工程工具的預設路徑，不是目前日常來源：

```text
data/ai-pdm.sqlite
data/repository/
data/backups/
```

## 隔離工程環境變數

下列 `.env.example` 範例用於隔離工程 fixture；日常 solo／joint 沿私有 binding，由 native host 設定 PostgreSQL 與模式專屬 session，勿用此 demo 範例覆蓋日常設定：

```text
PDM_DATA_DIR=./data
PDM_REPOSITORY_DIR=./data/repository
PDM_MAX_UPLOAD_FILE_BYTES=52428800
PDM_STORAGE_LARGE_FILE_THRESHOLD_MB=500
PDM_BACKUP_DIR=./data/backups
PDM_BACKUP_EXTRA_PATHS=

PDM_AUTH_MODE=demo
PDM_BOOTSTRAP_USERS=

PDM_RELEASE_MODE=local_stub
RELEASE_FUNCTION_URL=
RELEASE_FUNCTION_TOKEN=

LLM_PROVIDER=local
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4.1-mini
OPENAI_API_BASE_URL=https://api.openai.com/v1
OPENAI_TIMEOUT_MS=30000

GOOGLE_SERVICE_ACCOUNT_KEY_PATH=./secrets/sa-key.json
GOOGLE_DRIVE_PENDING_FOLDER_ID=
GOOGLE_DRIVE_RELEASED_FOLDER_ID=
```

## Release 模式

`PDM_RELEASE_MODE` 控制沒有正式發布管道時的行為：

- `local_stub`：只適合本機開發驗證；未設定 `RELEASE_FUNCTION_URL` 與 Released folder ID 時，approve 會走 local-dev stub。
- `auto`：非 production 可走 local-dev stub；`NODE_ENV=production` 時若未設定發布管道會失敗。
- `strict`：正式安全模式；未設定 `RELEASE_FUNCTION_URL` 或 Released folder ID 時，approve 會回 `ReleaseFailed`。

若已設定 Google Drive Released folder，系統會執行本地 Google Drive move，並在失敗時做補償處理。

## LLM 模式

未設定 API key 時：

```text
LLM_PROVIDER=local
```

系統會使用 deterministic helper 回答 PDM 相關查詢。

要使用 OpenAI：

```text
LLM_PROVIDER=openai
OPENAI_API_KEY=your_key
OPENAI_MODEL=gpt-4.1-mini
OPENAI_API_BASE_URL=https://api.openai.com/v1
```

## SolidWorks Add-in

Add-in 專案位於：

```text
sw-addin/AiPdmAddin.sln
```

實機手動驗證清單：

```text
.ai-doc/runbooks/solidworks-addin-manual-test-checklist.md
```

源碼級自動檢查：

```powershell
npm.cmd run qc:sw-addin-source
npm.cmd run qc:sw-addin-build
```

實機測試報告模板：

```powershell
npm.cmd run sw-addin:report:new
npm.cmd run qc:sw-addin-real-machine-report:report
```

現場測試完成後，回填 `data/sw-addin-test-reports/<reportId>/report.json`，再執行：

```powershell
npm.cmd run qc:sw-addin-real-machine-report
```

CAD 機註冊 Add-in 時，請用系統管理員 PowerShell 執行：

```powershell
.\scripts\register-sw-addin.ps1
```

測試後需要移除註冊時：

```powershell
.\scripts\unregister-sw-addin.ps1
```

注意：CAD 電腦不得保存 Google Service Account key 或任何雲端高權限憑證。Add-in 只應持有個人 token。

## P0/P1 缺陷清零

缺陷登記冊位於：

```text
data/quality/defect-register.json
```

QC 發現缺陷時，將缺陷寫入 `defects` 陣列。正式上線要求所有 `P0` / `P1` 缺陷狀態都必須是 `closed` 或 `verified`。

```powershell
npm.cmd run qc:defects-zero:report
npm.cmd run qc:defects-zero
```

## SQLite 工程備份與還原

以下工具針對其 SQLite／檔案 fixture，不是共用日常 PostgreSQL 的備份或還原入口；不得用它重置或覆蓋日常資料。

```powershell
npm.cmd run backup
npm.cmd run backup:verify
npm.cmd run backup:drill
npm.cmd run backup:retention-drill
npm.cmd run backup:handoff
```

還原演練 SOP：

```text
.ai-doc/runbooks/restore-drill-sop.md
```

`backup:handoff` 會產生 `data/restore-handoffs/<snapshotId>`，內含測試機還原用的 JSON 摘要、README 與 PowerShell 指令。

## 現場驗證交接

```powershell
npm.cmd run field-test:preflight -- --profile all
npm.cmd run field-test:preflight -- --profile cad
npm.cmd run field-test:preflight -- --profile restore
npm.cmd run field-test:handoff
```

`field-test:preflight` 用來在正式現場測試前檢查 CAD 或還原測試機環境。CAD profile 會檢查 .NET Framework 4.8 targeting pack、MSBuild、SolidWorks interop、Add-in 註冊腳本與實機報告；restore profile 會檢查還原腳本、還原交接包與還原演練報告。若 CAD profile 顯示 Administrator warning，代表需改用系統管理員 PowerShell 執行 COM 註冊。

`field-test:handoff` 會產生 `data/field-test-handoffs/<handoffId>`，內含 restore/CAD preflight 指令、報告回填範本與最終 QC checklist。

## CI

GitHub Actions workflow：

```text
.github/workflows/ci.yml
```

CI 使用 Windows runner，安裝依賴與 Playwright Chromium 後執行：

```powershell
npm run qc:full
```

## 正式上線前仍需確認

查看正式上線阻擋項：

```powershell
npm.cmd run qc:production-readiness:report
```

正式上線 gate：

```powershell
npm.cmd run qc:production-readiness
```

- 正式 PDM 管理辦法基準草案已建立，但仍需管理層正式核准。
- 兩位審核基準規則已定義：`approval_required=2` 時兩位不同審核者都要核准。
- Released 同名檔案 MVP 基準策略已定義：禁止發布並回錯誤。
- SolidWorks Add-in 已可產出 Release x64 DLL；正式上線前仍需在真實 CAD 電腦以系統管理員完成 COM 註冊與 SolidWorks UI 實機測試。
- 離線備份與還原演練需要在獨立測試機實測。
- P0/P1 缺陷清零由 `data/quality/defect-register.json` 與 `qc:defects-zero` 追蹤。
- GitHub Actions 需要推送到 GitHub 後由 runner 實際執行。
