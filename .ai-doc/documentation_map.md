> [ai-doc/](../ai-doc/documentation_map.md) 是本站唯一開發文件入口（single project documentation center）。
> 依編號查[原任務與證據](../ai-doc/dev_task.md)。本檔保留原錨點及既有檢查所需的版本紀錄。下文的「現行」、派工、讀取順序與發布狀態只適用於原記錄當時，後續不再更新本檔。保留及解除條件見[相容路徑](../ai-doc/specs/README.md#相容路徑)。

- [DEV-137 任務](dev_task.md#dev-137) · [圖面預覽、辨識與進版同案變更](specs/DEV-137-drawing-workspace-simplification.md)

- [DEV-136 任務](dev_task.md#acceptance-dev-136) · [圖料、審核與檔案同權驗收](specs/DEV-136-product-data-acceptance.md) · [共同驗收規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#risk-based-acceptance)

- 跨系統 AI 本人同權接入（DEV-134／JENFU DEV-023）：[任務入口](dev_task.md#dev-134-platform-ai-native-connection) · [契約／交接](specs/DEV-134-platform-ai-native-connection.md)。

- JENFU/DEV-021 本 App 原生 solo／joint、BAT 與 owner stop／status：[README](../README.md)。預設 solo；舊控制器僅保留工程／遷移相依，主控另驗現行 daily runtime 切換。

- 登入期間重用權限與工作階段撤銷：[任務入口](dev_task.md#pdm-session-revocation) · [開發契約](specs/DEV-121-target-authorization-boundary.md#pdm-session-revocation)。
- [DEV-121 發布續行證據](specs/DEV-121-login-session-permissions-and-background-jobs.md#split-owner-recovery) · [分次建置與終止契約](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md#dev121-split-owner)。
- [DEV-121 七站連線配額與複驗入口](specs/DEV-121-login-session-permissions-and-background-jobs.md#seven-site-pool) · [正式設定讀回及本機 8→6 對照](qa/DEV-121-seven-site-pool-2026-12-14.json)。
- [DEV-121 一次登入，一份權限](specs/DEV-121-login-session-permissions-and-background-jobs.md) 涵蓋登入後零回查、Windows 工作綁定與登出驗收。
- [DEV-121 工作台、權限快照與 Windows 服務驗收](specs/DEV-121-login-session-permissions-and-background-jobs.md#workbench-and-worker-health) · [6 小時耐久與三站 v2 聯測結果](specs/DEV-121-login-session-permissions-and-background-jobs.md#workbench-health-results) · [組立回歸分版結果及未驗範圍](specs/DEV-121-login-session-permissions-and-background-jobs.md#assembly-regression)。
- [DEV-121 共用 SSO 的 PDM 端到端驗收](specs/DEV-121-login-session-permissions-and-background-jobs.md#shared-target-sso)。
- 單一角色與能力矩陣及共用待審：[任務入口](dev_task.md#role-matrix-shared-review) · [開發契約](specs/DEV-121-target-authorization-boundary.md#role-matrix-shared-review)
- DEV-135 三工作台流程精簡與批次送審　[任務入口](dev_task.md#dev-135-pdm-lifecycle) · [開發與驗收](specs/DEV-135-pdm-lifecycle-simplification.md) · [管理辦法頁面與內容](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-05) · [退役拆除與保全](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-06)
- 組立包上傳與 CAD 用料候選（DEV-129） [任務入口](dev_task.md#dev-129-assembly-package-cad-bom-draft) · [開發契約](specs/DEV-129-assembly-package-cad-bom-draft.md)
- DEV-129-09～12 組立包上傳可靠性：[雲端傳輸與工作復原](specs/DEV-129-assembly-package-cad-bom-draft.md#assembly-upload-recovery) · [操作與診斷](specs/DEV-129-assembly-package-cad-bom-draft.md#dev-129-11) · [驗收與原案復核](specs/DEV-129-assembly-package-cad-bom-draft.md#assembly-upload-acceptance) · [任務現況](dev_task.md#dev-129-assembly-package-cad-bom-draft)
- DEV-129 圖檔結構與用料 BOM 草稿：[雙檢視開發契約、RD 交接與驗收案例](specs/SPEC-PDM-ASSEMBLY-BOM-WORKSPACE-001.md#assembly-dual-view) · [BOM 母件建議與採用](specs/SPEC-PDM-ASSEMBLY-BOM-WORKSPACE-001.md#bom-mother-selection)。
- DEV-129-01～08 獨立 BOM 子任務：[任務拆分、相依與驗收對照](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#5-開發順序) · [任務現況](dev_task.md#dev-129-assembly-package-cad-bom-draft)。
- DEV-134 三工作台共用編輯、儲存及返回：[開發文件](specs/DEV-134-shared-workbench-edit-save-return.md) · [共用行為契約](specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md) · [任務現況](dev_task.md#dev-134-shared-workbench-edit-save-return)。
- PNG 簡易預覽、選配 PDF 辨識與正式版檔案門檻（DEV-130） [任務入口](dev_task.md#dev-130-png-preview-optional-pdf-formal-file-gate) · [開發契約](specs/DEV-130-png-preview-optional-pdf-formal-file-gate.md)
- 建圖面與建料件的共用領號流程（DEV-133） [任務入口](dev_task.md#dev-133-contextual-drawing-part-numbering) · [開發契約](specs/DEV-133-contextual-drawing-part-numbering.md)
- 研發提前領料號與正式圖料同批發布（DEV-132） [任務入口](dev_task.md#dev-132-rd-part-number-batch-formal-release) · [開發契約](specs/DEV-132-rd-part-number-batch-formal-release.md) · [定案 UI](specs/DEV-132-rd-part-number-batch-formal-release.md#approved-ui-baseline)
- 公司共用 Windows 解析機與故障引導（DEV-131） [任務入口](dev_task.md#dev-131-shared-windows-cad-parser) · [開發契約](specs/DEV-131-shared-windows-cad-parser.md)


## DEV-126 地端 SSO 與前端權限投影（Local Principal Sandbox 實作中）

2026-11-22 [清單返回與本機文字復原](specs/DEV-126-app-scoped-frontend-permission-projection.md#daily-fluency-text-recovery)：沿用 shell cache／800 ms 自動儲存；新增同身分／record／版本保護的有界草稿，正式業務仍由伺服器確認。此增量不改原本 SSO、角色與發布驗收狀態。

歷史工程模式（2026-11-06；不作現行日常指示）：[§14 PDM 獨立本機測試超級管理員](specs/DEV-126-app-scoped-frontend-permission-projection.md#local-test-super-admin)：PR #573 merged，當時地端 1020 的舊入口曾啟動或重用專用隔離 PostgreSQL 18 與 TestAdmin web runtime；現行僅保留直接 PowerShell `-TestAdmin -SandboxRoot` 隔離工程入口，日常 `dev:local` 則預設原生 solo／1021；登入提供全部 PDM page／action 與純 PDM policy 授權，獨立於 SSO。最新地端啟用與資料邊界見 §14 及 DEV-126 任務入口。

[現行任務](dev_task.md#dev-126-frontend-permission-projection) → [§13 Principal-v2 quick login／CRUD／reset](specs/DEV-126-app-scoped-frontend-permission-projection.md#local-principal-quick-login)。Local sandbox source／owner tests、TypeScript已通過；main 回報 task-owned PostgreSQL 已套 local-only 043／093並將 authority 綁至`local-dev`，auth／permission／料號／圖號 API回200，Chrome圖號空集合、正常建檔與搜尋讀回成功。此為本機隔離證據，不代表發布；`external_specialist` expiry／sponsor／review、allow／deny、global logout、reset、PR／CI／release仍待完成，原真實 Principal 撤權未由 synthetic 案例取代。測試限制與收據歸屬見[現行任務](dev_task.md#dev-126-frontend-permission-projection)。

## DEV-122／124 結案與 DEV-125 唯一後續入口（2026-10-28）

個人裝置契約及發布證據從 [DEV-125 Windows SolidWorks 解析服務與 OpenSWX 退役](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md) → [Windows worker ADR](decisions/ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-worker-derivative-boundary.md) → [Native preview SPEC](specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md) → [QA／驗收 JSON](qa/DEV-125-production-release-and-openswx-retirement-2026-10-27.json) → [任務入口](dev_task.md#dev-125-windows-service)。公司共用主機的目標契約見 [DEV-131](specs/DEV-131-shared-windows-cad-parser.md)。

[DEV-122](specs/DEV-122-ai-pdm-internal-function-issues.md#dev122-closure-handoff-20261027) 為 `CLOSED_PARTIAL_HANDOFF`；[DEV-124](specs/DEV-124-openswx-worker-independent-repair.md) 為 `CLOSED_CANCELLED_REPLACED / RETIREMENT_COMPLETED_BY_DEV-125`。DEV-125 為 `CLOSED_BY_SCOPE_DECISION / RELEASED_PDF_PREVIEW_PASS / 125-C EXIT COMPLETE`。`.1405` 安裝／Google 連結已由使用者完成；A0001 PDF corrective 已發布，外部 Chrome 預覽記錄 PASS。#535 official interop 保留，#533 已撤回未合併；089 immutable、090 已套用；OrgMaster 無裝置 writer／安裝管理責任。

R30 基線來源為 `638403b4099bc86245278394d0f01219be235605`；#545 PR CI `40624288002`、main CI `40625310026`、R30 owner `40626190128`、provider `40627703440` 全成功。PDF corrective 的 #554 source 為 `6e06ea12a2a4552b5b563f942f87249270b0c4ce`，owner run `40667257139`，正式 revision `ai-pdm-prod-d9de8e77f4a0`；R30 installer `.1405` 與 PDF corrective 均保留 immutable 證據。最新結案處置與未執行邊界見 [DEV-125 §11.15](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md#1115-dev-125-結案處置2026-10-28)／QA JSON。

現行 installer：`.1405` 已由 R30 正式發布；#544 修正服務停止／移除／覆寫等待與禁止跳過，#545 移除 DB-free producer 的 eager pg 相依；PR #554 的外部 Chrome PDF 修正已發布。原 `.1400` 首敗與確切 Win32 原因 UNKNOWN 保留。依最新結案決定，AI 不再執行實機／三角色／原生 CAD／redaction 驗收，未執行項明確標為 `NOT_EXECUTED_NOT_PASS`。

R25 首敗保留於 §11.7；#539 已修正 exact admission、非管理員 probe、view＋download、首次 SSO 與工作租約 key。171 個 focused、7 個 worker runtime、11 組隔離 PG 通過，R26 的 23 條正式未授權請求全部由 device guard 拒絕。實機自助連結／三角色／Windows lifecycle／三格式／正式正向 UI 依結案範圍決策確定不執行，不以發布或負向 smoke 改判 PASS。

§11.9 的 preview claim／heartbeat／complete typed 403／503 已由 #540／R27 發布；40 個 route 案、required CI 與正式發布通過，授權決策／schema／worker／installer 邏輯不變。Windows 安裝與使用者裝置連結已完成；正式角色撤權、原生工作及 redaction 依 §11.15 結案範圍決策確定不執行。§11.10 的 TEXT 時間比較修正已 R28 發布，不改 schema 或授權邊界；`.1393` 歷史重新連結紀錄保留。

以下 DEV-122／124 入口保留移交前證據用途，不是平行待辦。既有 [Windows ADR](decisions/ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-worker-derivative-boundary.md)與[SPEC](specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md)只維護原生處理邊界與可重用契約，不複製 DEV-125 裝置／安裝規格。

## DEV-122 D122-05 — 已移交的 A0001-M01 預覽缺口（2026-10-27）

當時正式 3D 回覆 `PREVIEW_FAILED / preview_worker_unavailable`，PDF 回覆 `PREVIEW_UNSUPPORTED / unsupported_preview_source`，serving source `ad74f179…` 已含 lease v2 與 PDF viewer／liveness 修正。失敗與原診斷邊界保留於 [DEV-122 證據段落](specs/DEV-122-ai-pdm-internal-function-issues.md#d122-05-production-preview-gap-20261027)及[結構化紀錄](qa/DEV-122-A0001-preview-production-gap-2026-10-27.json)。這不是 DEV-122 尚缺一個前端預覽元件：DEV-122 已結案移交；PR #499 已把現行開發路徑收斂至 DEV-125 的 Windows worker。R15 fixed readback 已於 run `40498277520` 完成，證明 A0001 的 `.SLDPRT`與 `.pdf` current binding 都是 `MISSING`，asset／job／derivative 皆為 0，worker heartbeat 也不新鮮；它是根因診斷，不是預覽 PASS。OpenSWX provider 退出其後已完成；現行剩餘為 Windows runtime／正式資料綁定、A0001 實際 3D／PDF 預覽與管理員辨識驗收。

## DEV-122 Part 附件正常入口 — 2026-10-23 邊界同步

正常料號附件頁及 collection POST、item DELETE（soft delete）、item restore POST 的現行精確邊界見 [SPEC matrix](specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md#phase-1-route--api-boundary-matrix)、[ADR amendment](decisions/ADR-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch-boundary.md)、[QA amendment](qa/qa-pdm-production-slice-numbering-draft-validation-plan-2026-07-09.md#dev-122-part-附件正常入口2026-10-23) 及 [DEV-122 當前契約](specs/DEV-122-ai-pdm-internal-function-issues.md#part-附件正常入口2026-10-23修正待正式驗收)。較舊 no-file／numbering-only 敘述對這些精確入口已被取代；其餘 default-deny、owner 授權及受保護發布保留。PR #455 修正已合併，正式部署及正常附件操作驗收仍須取得各自證據；本入口不宣告整體 7／29 PASS。

## DEV-121#rd-capabilities — 2026-10-22 applied migration 證據隔離

PR #444 exact main的正式續跑在prepare因完整owner proof遞迴進入無關OpenSWX歷史而停止；corrective以migration-only source／receipt／runner／ledger／recovery reader取代該依賴，existing worker binding只被動帶過，workerless continuation亦可成立。planner僅選documentation＋database＋release-control；fresh 17／17、214／214、27／27與DB boundary PASS。OpenSWX自身修復改由DEV-124獨立追蹤，不阻擋RD，也不被RD結果改判PASS。[歷史恢復點](specs/DEV-122-ai-pdm-internal-function-issues.md#rd-圖號工作台歷史恢復點2026-10-20-起)／[任務](dev_task.md#dev-121rd-capabilities--2026-10-22-applied-migration-證據隔離本地-affected-slice-pass待受保護交付)。

## DEV-124 — 已取消修復，拆除移交 DEV-125

取消狀態與歷史失敗見[封存契約](specs/DEV-124-openswx-worker-independent-repair.md)；active DB dispatch／consumer UNKNOWN 是 run `40434430269` 在 OpenSWX query 前因 `RD_PERMISSION_STATE_CATALOG_MISMATCH` 終止時的歷史限制。其後 DEV-125 R14／R15 證明 DB pending／active=0 與 dispatch disabled；PR #525／#526 與 provider readback 已完成 Job／Scheduler／service accounts／token／roles 及 active source 退出，不重新啟動 124-A／B／C。歷史 receipts／migration 與 shared prebuild controls 保留，不是可執行的 OpenSWX 路徑。

## DEV-121#rd-capabilities — 2026-10-21 retained migration-fence source model（本地完整 gate PASS，待受保護交付）

C91 full35於SQL前因runner錯把current release source當retained fence source而拒絕；官方唯讀ledger readback證明仍為33且085未套用。corrective保留fence歷史provenance，僅由持有recovery authority的caller執行exact source join；current migration capsule／bundle、hash、service、MANUAL0、tag及writer守門不變。planner FULL、focused 76／76、continuous 430／430與required QC 483／483及尾端gates均PASS；protected merge、新exact-main runner/full35及專用測試RD actor驗收待完成。[歷史恢復點](specs/DEV-122-ai-pdm-internal-function-issues.md#rd-圖號工作台歷史恢復點2026-10-20-起)／[任務](dev_task.md#dev-121rd-capabilities--2026-10-21-retained-migration-fence-source-model本地完整-gate-pass待受保護交付)。

## DEV-121#rd-capabilities — 2026-10-20 large private-object media window（本地驗證中，C83 不重送）

C83 exact-main source lock、76,625,920-byte worker archive與 v5 input已完成immutable provider readback；artifact-reuse因共用GCS media單次60秒deadline短於實測約130～150秒而在publication前兩次 `OUTCOME_UNKNOWN`，provider無新增output、workflow未dispatch、service／traffic未變。corrective code `bc4d9358a11ec894d0a0b79449327683112281bd` 改在共用read-only transport依metadata size產生bounded window；exact-source affected runner 27 groups與continuous QC 483／483等full gates均PASS。C83過期input不重送；protected PR／required CI／merge後才以fresh exact-main C84續接。正式085、catalog v7與專用測試RD actor驗收仍pending。[歷史恢復點](specs/DEV-122-ai-pdm-internal-function-issues.md#rd-圖號工作台歷史恢復點2026-10-20-起)／[任務](dev_task.md#dev-121rd-capabilities--2026-10-20-large-private-object-media-window本地驗證中c83-不重送)。

## DEV-123#role-permission-editor — 正式管理生命週期通過／整體驗收部分完成（2026-10-27）

- [SPEC](specs/DEV-123-role-permission-editor-contract.md)：七角色、五作業／20動作、原子套用與OrgMaster相容邊界。
- [ADR](decisions/ADR-PDM-ROLE-POLICY-001-versioned-app-owned-authority.md)：單一資料事實來源、必要保護及精簡決策。
- [QA](qa/qa-dev-123-role-permission-editor-validation-plan-2026-10-12.md)：52目的／17AC／CG覆蓋與唯一驗證結果入口。
- AI-PDM [PR #487](https://github.com/jedchang0308-jenfu/AI-PDM/pull/487)與release [40231963098](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/40231963098)：main `ad74f179…`、required CI及正式owner workflow成功；`ai-pdm-prod-3092d00b3653`承接100%流量，terminal `PASS / RELEASED`，086–088沿既有forward evidence且本次未重送DDL。
- OrgMaster相容reader release [40234669430](https://github.com/jedchang0308-jenfu/OrgMaster/actions/runs/40234669430)：`orgmaster-prod-a3b9e9e107ca`承接100%流量，candidate／canonical的Platform SSO、governance session、managed identity與未登入／撤銷正反例PASS；人員指派、scope、期間、代理與特權任用責任仍屬OrgMaster。
- fresh公司Google登入後，正式AI-PDM讀回七角色、五作業／同格動作、角色工作台、歷史詳情及停用custom角色；active版唯讀、PDM管理資格仍由OrgMaster指派，desktop與390×844均無page-level overflow且console error=0。R23／R24另完成同管理者雙分頁CAS、unknown provider readback及custom角色跨AI-PDM／OrgMaster生命週期。
- 判定為`Production Released / Formal Administration Lifecycle PASS / Current-source Regression PASS / Whole Acceptance Partial`；52 QA／17 AC／CG未被正式旅程全部覆蓋。R25 已依使用者指定實際操作 20 個 business caller：9/20 PASS、11/20 `BLOCKED_NOT_RUN`／`NOT_RUN`；完整收據見 [R25 structured evidence](qa/DEV-123-formal-business-callers-2026-10-27.json)。不同管理者CAS、七角色逐一任用及in-flight業務寫入／長任務撤權競爭列為 `Owner Cancelled / Not Required`，不重開；臨時custom角色最終inactive、OrgMaster兩項臨時指派revoked。沒有新增localhost、IAM、Secret、migration或PDM業務資料。
- R21 current-source regression：DEV-123 contracts 62 files／595 tests、OrgMaster exact-source bilateral 1＋1、DB boundary、typecheck、DEV-117 continuous 497/497、continuous QC（isolated build artifact／primary／cleanup=true）及 abort 6/6 均 PASS；首次 bilateral 缺少來源路徑的前置失敗保留，修正 exact source 後通過。結果只確認 current source 未回歸，不縮減 52／17／CG 分母或 OrgMaster 人員指派邊界。
- R22 gap follow-up：隔離工作樹重播 contracts `9/20/66`、Node `8/8`、Vitest `62 files／595 tests`；focused role-policy 首次 `48/49` 只因缺 `ORGMASTER_DEV058_ROOT` fail-closed，綁定隔離 OrgMaster contract source 後 `49/49`；bilateral `1＋1`、DB boundary、typecheck PASS。DEV-117 continuous 本輪因 C: 10 GiB 預留會低於 Governor 保護底線而未重跑，沿用無漂移的 R21 497/497／QC／abort evidence，不冒稱新結果。正式 CAS／unknown／撤權競爭、20-action 全caller、七角色逐一任用及正式窄版仍未充分驗證，原分母不變。
- R23／R24 formal administration：正式390×844、同管理者CAS與unknown outcome PASS；建立20-action custom角色，OrgMaster第23版發布兩項臨時任用、第24版撤銷，角色恢復後已撤指派不復活，最後角色再停用。provider readback為AI-PDM applications 200、OrgMaster versions 201；final services `ai-pdm-prod-3092d00b3653`／`orgmaster-prod-ea3dfa78a218`各100% traffic。詳見[QA R23／R24](qa/qa-dev-123-role-permission-editor-validation-plan-2026-10-12.md#2026-10-26-r23正式管理操作casunknown-與動態角色往返)及[結構化證據](qa/DEV-123-formal-administration-lifecycle-2026-10-26.json)。
- R25 formal business callers：以正式 `DEV014 Free Google（JFS9014）` 在 `ai-pdm-prod-3092d00b3653` 逐項重播既有20個 `pdm.*` action，9/20 PASS；11/20 因正式資料／第二身分／slice 前置不成立或現行 deny 保持 `BLOCKED_NOT_RUN`／`NOT_RUN`。`A0062` 與 `TP-2026-0002` 為 disposable Draft 驗收資料，未發布、未刪除；詳見 [QA R25](qa/qa-dev-123-role-permission-editor-validation-plan-2026-10-12.md#2026-10-27-r2520-個正式-business-caller-逐一旅程使用者指定範圍) 與 [structured evidence](qa/DEV-123-formal-business-callers-2026-10-27.json)。

來源修正（已合併且required PR CI通過）：[PR #480](https://github.com/jedchang0308-jenfu/AI-PDM/pull/480)收斂PG manifest／CSV、外部安全預覽、匯出建立、共享模型Principal caller與過期schema capsule的fresh continuation；舊capsule已過期，不重播migration。來源驗證、required CI連結與未驗目的統一記QA §6。

PR #479 current slice接上既有model-basis／manufacturing baseline mutation的Principal company fence、必要action AND及同交易audit；不新增approval workflow。R19證據與兩次fixture首敗見QA末段；來源commit `bdb5155effb38fd36f67e548b5f272eca1fbe5d3`的required CI [40210711554](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/40210711554)兩項均SUCCESS。

## DEV-121#rd-capabilities — 2026-10-16 historical replay profile binding（待聚焦回歸）

PR #312 required CI PASS並合併為官方main `b42458b3cd05924be566ea05e536454f6751c883`；R60 source freeze及12-row metadata no-op/read完成，worker越過reader-scope修正後，於舊600秒profile仍被current-only 1200秒validator／固定SHA拒絕。新最小修正改用既有historical validator，僅允許完整固定的1200或600秒profile；exact bytes仍由下游descriptor SHA及origin相容檢查綁定，其他歷史、來源與provider fence不變。R60 association／owner dispatch／build／migration／service／traffic／正式資料皆未變更，舊input不重送。[QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#r28-historical-replay-profile-binding--2026-10-16)。

## DEV-121#rd-capabilities — 2026-10-15 nested history predecessor reader admission（聚焦回歸 PASS，待受保護發布）

R58 以 PR #311 merged main完成新 source freeze及 source-bound metadata zero-change readback；worker reuse已越過舊 profile錯誤，但 nested replay僅授權 current archive reader，真正讀 predecessor tree的historical issuer reader因獨立scope而以 `OPENSWX_HISTORICAL_SOURCE_SCOPE_INVALID` 拒絕。新最小修正只在 predecessor lock及來源admission完成後，把同一exact revision交給實際reader；outer immutable archive授權與原path／depth／clock／hash／cycle／profile／provider fence全數保留。獨立許可集合fixture與完整worker回歸1/1、99/99 PASS。PR #312 required CI兩次在非產品 local-workload contract的Windows PowerShell外層45秒timeout穩定拒絕，停止原狀重試後將外層上限改120秒，三個child各10秒及原隔離斷言不變；R58 input不重送，後續仍走新source-bound受保護attempt。[契約](specs/DEV-121-target-authorization-boundary.md#native-history-basis-v1)／[QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#r27-nested-history-predecessor-reader-admission--2026-10-15)。

## DEV-121#rd-capabilities — 2026-10-15 historical checkpoint profile handoff（完整本地 QC PASS，待受保護發布）

R57 已完成 source freeze、metadata provider readback及 native basis前置證據，worker reuse在 association 前誤用目前1200秒 profile驗證歷史600秒 v4 checkpoint而拒絕。最小修正保留 descriptor bytes/hash與 nested history basis先驗，僅在 exact historical reader安裝後讀取該來源 profile；僅既有 owner deadline 相容差異可通過，其餘漂移與 malformed profile拒絕。最終本地 Owner QC 408/408及所有 exit checks PASS；正式 PR／CI、受保護發布、migration085／切流與兩帳號 RD UI驗收仍 pending。[契約](specs/DEV-121-target-authorization-boundary.md#native-history-basis-v1)／[QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#r26-historical-checkpoint-profile-handoff--2026-10-15)。

## DEV-121#rd-capabilities — 2026-10-14 nested checkpoint historical-source admission（完整本地 QC PASS，待受保護發布）

R25 在新 Q5R3 basis 成功後，bridge 於 association 前因 `OPENSWX_HISTORICAL_SOURCE_SCOPE_INVALID` 拒絕；successor current reader錯把 checkpoint source `d0f597e9cbfebef627e5db2cad02f5f9c0f0946c` 當成自身可讀來源。修正於 hash-pinned v4 descriptor canonical／sourceRevision驗證後才建立 exact historical reader；current checkout freeze仍走 current reader，隔離重驗沿用外層原始 wall／monotonic期限且不建立新十分鐘。最終獨立靜態QC再發現 historical `readArchive` 閉包仍會把舊 revision 當成 current checkout；wrapper現明確以 successor reader驗 current freeze，再讀 exact scoped immutable archive，且禁止走舊 reader current-checkout archive。Production-shaped fixture讓舊 closure拋錯並證明未呼叫；current reader直接歷史 executable拒絕、descriptor mismatch在reader前拒絕、外層逾時立即拒絕均保留。archive commit fixture也改為確實翻轉byte。final-byte targeted 2/2、完整兩檔260/260（366,148.5862ms）、Owner QC401/401、role3/3、abort6/6、syntax、typecheck、DB boundary與isolated build PASS，local authority／zero provider mutation／cleanup=0。required CI、全新Production attempt、085／切流與兩 fixture RD UI仍pending。[契約](specs/DEV-121-target-authorization-boundary.md#native-history-basis-v1)／[QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#r25-nested-checkpoint-historical-source-admission--2026-10-14)。

## DEV-121#rd-capabilities — 2026-10-14 nested v4 checkpoint basis carry-forward（完整本地 QC PASS，待受保護發布）

R24 新 source 承接 completed v4 DAILY checkpoint 時先因舊 basis issuer 被拒絕，且未發布 association 或觸發 build／migration／traffic。獨立 QC 再證實初版 producer-only GREEN 的輸出無法在下一 evidence root resolve；新 synthetic RED 已覆蓋 source A v4 checkpoint → source B carry → 新 descriptor → 第三個獨立 root resolve。最小修正以乾淨獨立 native observation 完整重驗舊 basis，只將已驗證 opaque capability 接回目前圖形；接回前 join closure 與現有 ancestors／URI hash，checkpoint child 再核 issuer／closure。新 source 不冒充舊 issuer，不改 basis bytes，不放寬 depth／clock／source／hash／cycle、current provider或fresh drain。

最終 focused 3/3、continuous 334/334、Owner QC 401/401、role catalog v7 3/3、abort 6/6、typecheck、DB boundary及 isolated build 全部 PASS；獨立 Luna final-byte QC 判定 P0/P1/P2=0、可合併。required CI、Production受保護發布／085／RD切流及兩 fixture RD驗收仍待完成；Dani／Peter登入與reload維持 HUMAN_REPORTED_PASS。Production原始證據私存，不重送R24失敗input、不手動patch Job。[契約](specs/DEV-121-target-authorization-boundary.md#native-history-basis-v1)／[QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#nested-v4-checkpoint-basis-carry-forward--2026-10-14)。

## DEV-121#rd-capabilities — 2026-10-14 owner repair classification fast-path（完整本地 QC PASS，待受保護發布）

R23 使用已合併 main d0f597e9 的 source-bound 發布，在 prepare 先完成 ordinary DAILY 的完整 native history 驗證，隨後 `readRepairStageBasis` 為判斷「是否為 paused repair」又開新 observation 並呼叫完整 `resolve`，第二次重播同一歷史後於約十分鐘以 `DEV121_OWNER_RELEASE_PROOF_OBSERVATION_EXPIRED` 拒絕。build／migration／candidate／traffic／finalize 均未執行；085 仍 NOT_APPLIED，服務恢復原 AUTOMATIC max1、舊 revision 100%。原失敗與恢復詳細證據私存，不重送 R23。

最小修正先以既有 hash-pinned descriptor reader 核對 own bucket/prefix、frozen source profile、protected workflow 與 execution mode，只回傳 descriptor identity/schema/purpose 及 repair 判斷；ordinary descriptor 不再為 repair 探測重跑完整歷史。paused repair 仍於獨立 observation 執行原完整 `resolve`，並要求 descriptor ref 與分類結果 byte-equivalent，保留 source／depth／clock／hash／cycle、current provider、migration、IAM／Secret、traffic 與 recovery 守門。synthetic fixture 以真 v4 DAILY descriptor 證明一次 descriptor read 即分類 non-repair，v2 repair 分類為 repair；focused 226/226、final-file 36/36、continuous 334/334、native QC aggregate 401/401、role catalog 3/3、abort 6/6、DB boundary 22 檔、typecheck 與 isolated build 均 PASS（artifact／primary／cleanup=true）。獨立 Luna final diff QC P0=0／P1=0；其 P2 seam 覆蓋建議已補並納入 226/226。required CI、Production 新 attempt、085／RD切流與兩 fixture RD UI 驗收仍待實際證據。Dani／Peter登入及 Ctrl+R 同身分維持 HUMAN_REPORTED_PASS，不能替代 RD 驗收。[契約](specs/DEV-121-target-authorization-boundary.md#owner-repair-classification-fast-path)／[QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#r23-prepare-duplicate-history-replay-and-owner-repair-classification--2026-10-14)。

## DEV-121#rd-capabilities — 2026-10-13 native bootstrap source-reader handoff（聚焦 PASS，完整檢查中，RD未部署）

R21 已取得原生 history basis 與 worker reuse PASS，沿用有效 immutable worker、未建立新映像；pause 入口在任何 worker 變更前以 `OPENSWX_HISTORY_SOURCE_REQUIRED` 拒絕。CLI lazy reader僅轉送authorizeOrigin，獨立QC亦查到owner／prerequisite原生入口的plain callback漏接。三個入口現在共用首次exact frozen Git source admission後的完整原生reader。真Git synthetic fixture逐一使用三CLI實際adapter，旧bootstrap／owner callback RED（assertCurrentFrozen缺失）→最終GREEN1/1涵蓋三入口與tree／treeId、原始LF archive、historical reader、歷史路徑、首source錯綁／dirty拒絕與獨立bytes。bootstrap-only版continuous333/333 PASS；QC為新相鄰P1修正主動取消-1，不能當final檢查。三入口final完整continuous／QC／required CI及新source native pause/bootstrap待實際結果。source／depth／clock／hash／cycle與provider守門不放寬、不重送R21 failed pause；085 NOT_APPLIED、RD正式切流及兩fixture UI未完成，Dani／Peter登入與reload維持HUMAN_REPORTED_PASS。Production詳證私存。[既有契約](specs/DEV-121-target-authorization-boundary.md#native-bootstrap-source-reader-handoff)／[既有QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#native-bootstrap-source-reader-handoff--2026-10-13)。

## DEV-121#rd-capabilities — 2026-10-13 native history basis v1（實作與完整回歸通過，發布檢查中，尚未部署）

原生 FAILED DAILY 真正第九來源邊界拒絕保留。人類已明確同意歷史證據重新定基及檢查通過後續接既有 protected AI_PDM 部署／切流；沿用 DEV-121#rd-capabilities，不新增資源、帳號或正式清理範圍。候選已實作同一 opaque root 完整 native 舊歷史重演、私有能力、typed closure及明確 v3 reuse／v4 descriptor／v2 DAILY承接；原 depth／clock／source／hash／cycle及當前 Job／IAM／Secret／inventory／fresh drain／085／traffic保護不變。獨立靜態 QC 未發現剩餘 P0/P1；最新 continuous r15 PASS333/FAIL0，proof r14 PASS167/FAIL0（私有監看失敗，原生終態摘要已讀回，exit code/RSS未知）。此前 focused r11 PASS5/FAIL0及r13 OOM失敗分開保留；已修正測試時鐘的逐次 mock stack保留，沒有提高heap或跳過測試。closure4096限於qualification摘要，ordinary metadata conflict保持；pause exact兩refs／current build／canonical receipt root拒絕群已覆蓋。六項 owner checks其餘由既有QC執行，required CI／新來源freeze／native basis／085／RD正式切流及頁面驗收尚未完成。Production raw refs與證據私存；不重送expired R20、不因attempt重建相同image。[契約](specs/DEV-121-target-authorization-boundary.md#native-history-basis-v1)／[既有QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。

## DEV-121#rd-capabilities — 2026-10-13 native bootstrap memo / restore-only handoff（required CI PASS，歷史深度拒絕，RD未發布）

沿用 DEV-121#rd-capabilities：PR287 final head及exact merged main required CI已PASS，原nativeQC失敗保留。新native source-freeze／infra reuse／metadata no-op/read通過，但完整來源歷史在association發布前真實拒絕depth；只讀重建為1個synthetic prospective edge加7個實際sealed association，之後第9 serving-source edge拒絕，非已證實envelope重算。原上限、root、hash／cycle／期限不改，no association／dependent descriptor／owner／085／RD切流；服務仍舊版100%、worker NORMAL、Scheduler PAUSED。既有PAUSED variant不符合sealed READY join且不替代full35 migration。新原生history-basis renewal僅具體提案DECISION_REQUIRED／NOT_ADOPTED，未實作、不授予新資源或資料操作。[結果與提案](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。下列pending文字保留為當時紀錄。
本輪唯讀分層稽核已完成：首次登入10個核心 Git blobs 在受測／已發布來源及現行main相同；已封存083與33-entry replay、最新Job成功執行已對應，並非本輪migration或fresh ledger查詢。兩fixture先前正常入口／reload／logout與Dani／Peter入口／reload依後續人類回報標記HUMAN_REPORTED_PASS；fresh Production provisioning、Google延遲完成及新RD編輯／送審／核准拒絕不能由其代替。新browser connector一次實測仍拒絕、no Root tab／session mutation；停止同狀態重試。兩個Root dependency junction已精確清理、canonical dependencies保留。本輪只更新既有三份文件、no new test/runtime/cloud mutation。[本輪稽核](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md#first-login-layers-and-sealed-migration-correlation--2026-10-13)。

沿用 AI_PDM RD／085 protected corrective cycle，base official main1ed5a7ca23f313a76d1f3852e75ea13a23a4fd32，branch codex/dev121-bootstrap-receipt-resume；起始 clean，保留既有修改。上一輪 protected native pause 已封存 SELFTEST→NORMAL 恢復，但未建立 drain request/latch 即期限拒絕；服務維持舊版100%，沒有 owner dispatch／085／RD切流。原生入口缺少既有 pinned receipt memo，同一證據反覆讀回；synthetic old-source true RED：同一 receipt 最多96次（預期1）及 restore-only 在 partial join 被拒絕。

最小變更只接入既有 opaque-context immutable JSON adapter，outer deadline與 mutable provider reads不變；沿既有 partial input 欄位承接完整 sealed restore，要求旧writer期限已過、兩個finite物件同時不存在、exact source/archive/checkpoint/actor/before/after與 fresh live ETag/generation。半套finite、缺restore pair、錯綁、expired events及漂移拒絕；不製造DB admission或partial execution。聚焦7/7 PASS（含19 refusal variants及unexpired writer）；新 pause仍需一次fresh normal drain、0重複restore PATCH，後續bootstrap/full consumer與replay通過。型別PASS，完整continuous/nativeQC與必要CI待結果；不得將本地測試當Production驗收。Dani/Peter登入及reload HUMAN_REPORTED_PASS、兩fixture新RD UI NOT_RUN分開保留。Production raw證據私存、不改sibling、不延長舊deadline、不重送未知run、不擴大歷史清理。[既有QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。

原 PR 必需 CI：continuous328/328 PASS，nativeQC390/394、4 stale synthetic fixture拒絕，原失敗保留；僅test重封真正改動節點/祖先pins及pairedSHA、保留untouched byte-bound CRLF/binary，cycle恢復精確原bytes，clock/authority原domain拒絕及無副作用保留。聚焦4/4及完整bootstrap69/69 PASS、own Git child/temp cleanup PASS；新exact-head CI與獨立QC待结果，085／RD切流／fixture UI未完成。

## DEV-121#rd-capabilities — 2026-10-13 completed checkpoint Job mode handoff（本地驗證中，未發布）

沿用 AI_PDM 原 RD／085 protected corrective cycle，base official main799cb3，branch codex/dev121-checkpoint-job-mode。原生 source／metadata no-op／infra reuse 已通過，但 worker 在 association 發布前因 current selftest／expected normal 模板不符拒絕；上一個 completed DAILY_REFRESH 封存 selftest。synthetic true RED 已重現，舊fixture直接手動PATCHnormal造成盲點。最小修正由完整checkpoint推導exact mode、新v2 current-template proof、歷史v1 sealed replay相容；native pause以source/checkpoint/association/prior/actor/etag/gen durable request恢復normal，封存後fresh drain，後續PATCH綁本輪pause讀回，partial restore沿原生證據承接。聚焦正向／lost response／重播／拒絕／partial與v1回放已有PASS，獨立來源QC P0/P1=0；完整回歸發現合成舊attempt三秒期限早於預定fault，僅test加入每案hold／expireAfter，聚焦program-only／partial／v1三案PASS，app型別PASS；最終完整回歸及必要CI待完成。085／RD正式切流／兩fixture RD驗收仍未完成；Dani/Peter login/reload HUMAN_REPORTED_PASS分開保留。Production bodies私存，不改sibling、不重送未知操作、不擴大清理。[既有QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。
## DEV-121#rd-capabilities — 2026-10-12 completed checkpoint source-depth correction（本地完整檢查 PASS，待受保護發布）

## DEV-121#rd-capabilities — 2026-10-13 synthetic worker clock correction（本地完整檢查 PASS，待必要 CI／發布）

PR285 required CI 384/385，首個失敗是合成 completed checkpoint 測試中 host wall clock 倒退1ms，非十分鐘到期；先前 main partial producer 亦獨立觸發相同保護。僅 worker graph test 以每 test context 的 advancing monotonic-derived Date.now 及同源 transport clock 排除主機校時，Production clock／期限／context closure／撤銷與權限不改。該檔不驗獨立 wall regression／expiry；既有 owner-proof／owner-release strict guard 維持原樣，聚焦graph/history8/8、獨立strict clock4/4 PASS，獨立6-luna只讀P0/P1=0；新bytescontinuous319/319、nativeQC385/385、catalog3/3、abort6/6、DB boundary22檔、app型別／隔離build PASS（artifact/primary/cleanup=true）。沿用既有DEV／PR，R18僅私下未綁定準備，085、RD部署／切流及fixture驗收仍待真正證據。原CI失敗與本地歷史PASS分開保留；Production證據私存。[既有QA與限制](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。


沿用 AI-PDM own RD／085 protected corrective cycle；base protected main bd5fe90，branch codex/dev121-checkpoint-source-depth，保留其他工作樹修改。新 worker reuse 在歷史圖深度守門拒絕，未發布 association；不重送過期 input、不執行 migration 或 traffic。私下唯讀 checkpoint boundary 重建同一深度拒絕於 serving-basis descent，未取得原提交的完整 edge trace；修正後同一完整歷史圖唯讀 replay PASS，無 mutation/publication，不能當新 release authority。

synthetic genuine failed→completed→partial→completed chain 在原程式 true RED。單點修正將 full checkpoint descriptor envelope 計為 false，仍加入同 root ancestry/hash；實際 association 仍 true，精確 descriptor/source/archive/profile/plan、source-lock、manifest、全部歷史 execution、provider inventory 與 clock/expiry 守門不變。第八個真 association 完整 producer／sealed consumer／fresh drain／bootstrap PASS；第九個在 authority publication 前拒絕。wrong source/archive/lock、descriptor cycle/hash 與未知 execution 拒絕保留；聚焦 5/5 PASS。最終 continuous319/319、nativeQC385/385、catalog3/3、abort6/6、DB boundary22檔、app型別與隔離build PASS（artifact／primary／cleanup=true）；獨立6-luna QC P0=0/P1=0，完整 historical reader支援不等於original producer trace。先前 exact-main CI 觀察到 1ms wall regression 的拒絕獨立保留，不放寬時鐘規則。

085 NOT_APPLIED／RD100% NOT_DEPLOYED、兩fixture新RD UI NOT_RUN；Dani／Peter 登入及reload維持 HUMAN_REPORTED_PASS。browser實際policy不同步、Google延遲正式情境及指定parent引用／刪除尚未證；不繞過工具policy、不清child／cascade。Production詳細inputs／logs／readbacks只私下保存。[既有QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。

## DEV-121#rd-capabilities — 2026-10-12 native worker owner receipt memo（本地完整檢查 PASS，待受保護發布）

沿用 AI-PDM own RD／085 授權與既有 DEV；base protected main f2bada2，branch codex/dev121-native-owner-receipt-memo，保留其他工作樹修改。實際 owner prepare 在 evidence observation expiry 拒絕；build/migration/candidate/traffic 均未執行。原服務已依既有 fence 的精確 scaling baseline 恢復，Production 操作與原失敗證據私下保存，不重送原 capsule、不將失敗改判 PASS。

既有 immutable receipt adapter 僅在上游 artifact producer 使用，native worker owner scoped operations 尚未接續。synthetic native prepare RED 重現同一 active opaque observation 相同 pinned receipt GET 兩次；最小修正將現有 adapter 接到 worker owner transport，公開 pausedAndDrained 也沿用 scope。35/35 聚焦、165/165 portable owner proof PASS。新 operation/provider readback、hash/JSON/source join、cycle/depth/clock/expiry及 live provider guard 保留；不宣稱跨整個 owner stage 快取，paused-app-repair stage basis 仍自行 fresh 觀察。最終 continuous317/317、nativeQC383/383、catalog3/3、abort6/6、DB boundary22檔、app型別與隔離build PASS（artifact/primary/cleanup=true）；portable165/165 PASS。authentic replay原206/207唯一舊期望失敗保留，修正後該聚焦case1/1 PASS，未宣稱整套207重跑；提前serving guard拒絕且完整Scheduler snapshot／publication／build／run／Secret不變。独立6-luna來源QC P0/P1=0。受保護來源發布、085、RD100%與兩fixture UI仍待實際證據。

[既有 finite continuation QA](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。

## DEV-121#rd-capabilities — 2026-10-12 immutable receipt/blob reuse（本地 PASS，待受保護發布）

沿用 AI-PDM own protected RD／085 corrective cycle 與既有 DEV；base protected main c239bf6，branch codex/dev121-worker-receipt-memo，保留其他 checkout 修改。native collector 逾時前已發布 association、尚未完成 daily descriptor；只讀完整 sealed replay 通過，但不能把原逾時改判 PASS。封存結果與 Production 證據私下保存；不延長舊 input 或重送 Job。

僅在單次 opaque observation 內重用經 URI／SHA／bucket／prefix 驗證的 receipt bytes；各 caller 仍完整驗 graph joins、ancestry、hash conflict、depth與期限，返回獨立 bytes／JSON／metadata。不同 adapter 有各自私有 memo namespace；新 root 必須重新讀回。不快取 mutable named reads、provider API、Secret／IAM或 source archive generation／CRC。Git blob 只在固定 commit／path scope 通過後重用並返回副本；HEAD／dirty／canonical archive checks仍即時執行。retry current-check 排除與 first publication 相同的內部 admittedFailed，避免 runtime callee 被序列化。synthetic true RED證實同一 pinned policy 重讀；focused PASS保留 publication前拒絕與 sealed consumer。最終owner-proof165/165、continuous317/317、nativeQC381/381、catalog3/3、abort6/6、DB boundary22檔、型別／isolated build PASS；獨立6-luna來源QC P0/P1=0。原P09半秒拒絕保留、cause UNKNOWN；原clock predicate不變，只附無payload的數值診斷。085、RD切流、fixture agent UI驗收尚未完成；兩名指定正式使用者登入／reload維持HUMAN_REPORTED_PASS。

## DEV-121#rd-capabilities — 2026-10-12 partial pause 完整 producer 深度補修（本地 PASS，待受保護發布）

完整 producer 回歸證實 one-edge 補修仍在新 association 發布後撞到深度上限，PR282 因 P1 暫停合併；先前 standalone 313/377 PASS 僅為歷史支援。partial input 與 descriptor 是同一 source binding 的 metadata envelopes，均保留同 root／ancestry／hash但不額外計深度，真正 association／serving capsule true與上限8不变。failed-mode producer 以 exact future association URI／wire hash及true edge，在發布association前驗resource proof，避免下游重播才拒絕。完整synthetic RED已重現原拒絕與第二階段先發布才拒絕；focused3/3 GREEN驗證合法3outer pre/post-publication＋sealed consumer、非法4outer拒絕且無authority publication、metadata第9與cycle拒絕，provider lifecycle mutation=0。新bytes完整回歸314/314、native QC378/378、catalog3/3、abort6/6、DB boundary22檔、app型別與隔離build PASS，artifact/primary/cleanup=true；獨立6-luna來源審查P0/P1=0（其Git status存取受限，parent已核對7個範圍内修改）；085、RD正式切流及fixture頁面驗收尚未完成。沿用DEV-121#rd-capabilities與原授權，不重送舊Job、不延長過期input、不改其他帳號或清理範圍。

# AI_PDM 文件地圖

規則入口（2026-10-18）：[AGENTS.md](../AGENTS.md) 保留專案資料／發布邊界與按需文件路由；一般修復不新增治理文件或重跑無關驗證。這次僅規範精簡，不改 release executor、required CI 或任何業務驗收狀態。

## DEV-121#rd-capabilities — 2026-10-12 finite operation / partial pause 承接補修（本地 PASS，待受保護發布）

沿用既有 AI-PDM RD／085 與 own protected Production corrective cycle，base official main 7ea17f2，branch codex/dev121-finite-operation-reconcile。已證實 collector 未使用持久化 operation，僅以 client-clock window 篩 provider execution，synthetic old-source RED 重現。最小 shared join 核對原 request／native operation／精確 UID、creator、template 與 successful execution；新 native POST metadata 封存入 latch，普通 owner 不擴張 operation-read IAM，legacy/name-only 仍 strict window。另以 failed-v1-only partialFailedDailyPauseInputRef 驗證過期 partial 的原 sealed graph／request／operation，僅承接已知歷史 inventory，不補造 finite／paused PASS、不延長舊期限、不重送工作。保留 opaque depth／cycle／hash、double PAUSED normal/IAM/Secret/inventory、fresh normal drain／original isolation／完整 bootstrap。

最新聚焦10/10 PASS（finite16＋partial18拒絕variants、真實descriptor-ancestor cycle、pending→terminal進度、sealed replay／zero old run、fresh drain1、新selftest0）；獨立6-luna xhigh source QC P0=0／P1=0。新增固定+1ms時鐘RED證實pause收據兩次取樣反序，改為同一觀察時間並保留原clock guards。最終actual continuous312/312、native QC376/376、catalog3/3、abort6/6、DB boundary22檔、app型別／隔離建置PASS；artifact／primary／cleanup=true。[本地證據與限制](qa/DEV-121-finite-operation-continuation-local-2026-10-12.md)。085 NOT_APPLIED、RD未DEPLOYED、兩fixture新RD驗收NOT_RUN；兩位指定正式使用者登入／reload為HUMAN_REPORTED_PASS。AUTH_REQUIRED與Google延遲、browser tool/UI不同步及歷史parent處置各自保留未知，不推定共同根因、不擴大清理。以下舊狀態為歷史。


## DEV-121#rd-capabilities — 2026-10-12 completed worker checkpoint 承接補修（本地 PASS，待受保護發布）

沿用原 AI-PDM RD／085 與 own protected Production corrective cycle；base official main 1f4f567，branch codex/dev121-completed-worker-checkpoint。首個新拒絕是舊 FAILED DAILY 精確 execution 集合未承接後續已封存成功 bootstrap 的 normal drain。已完成的 checkpoint 保留原來源、期限與 timestamps；不重送相同失敗 input，不把它當目前停寫或 DB admission。公開 source 只新增 failed-only 的 immutable completedFailedDailyCheckpointRef，原三-ref continuation 不變；完整 native full join／source／recipe／actor／credentials／模板／hash／時間／opaque depth／cycle guards 驗證後，才推導唯一已知 drain 集合。新 source 仍需 fresh normal drain、original isolation proof、目前 normal Job／PAUSED Scheduler／IAM／Secret metadata 的雙讀回；未知 execution、篡改或不完整 checkpoint 在 publication／lifecycle write 前拒絕。

Synthetic old-source true RED 已重現（setup 缺既有 dependency 的一次失敗不計 RED）；新增 focused 3/3 PASS，涵蓋第二／第三 source cumulative handoff、fresh drain、零新 selftest、sealed historical replay、10項拒絕與 input 邊界。完整 native QC 368/368、catalog 3/3、abort 6/6、DB boundary 22檔、app型別與隔離建置 PASS（artifact／primary／cleanup=true）；獨立 6-luna xhigh source QC P0=0／P1=0，核對最終三檔 SHA 相同。native報告為 LOCAL_CONTRACT／releaseAuthority=false；報告後僅更新治理文件，程式與測試 bytes 不變。[本地證據與限制](qa/DEV-121-completed-worker-checkpoint-local-2026-10-12.md)。Production 085 NOT_APPLIED／RD NOT_DEPLOYED、兩 fixture 新 RD 能力 NOT_RUN；Dani／Peter 登入及 reload／同身分為 HUMAN_REPORTED_PASS，分開保留。Google 延遲正式情境未證，指定歷史 parent 未刪；不擴大資料清理或其他專案修改。以下是歷史紀錄。

## DEV-121#rd-capabilities — 2026-10-12 MANUAL0 provider 判讀補修（驗證中，未發布）

沿用 AI-PDM 原 RD／085 protected release 授權與既有 DEV；branch codex/dev121-manual-fence-readback、base main 093133b。原生 worker descriptor／runtime／routine-authority 前置已完成，保留原始來源、期限與工具映像。首個新失敗點是維護請求複製 AUTOMATIC max 到 MANUAL0，但 Cloud Run settled 回應省略 max；非 scaling invariant 一致。已一次恢復保存的 AUTOMATIC baseline，舊版100%，085未執行，不冒造 fence 或重送 failed submission。最小 source 只讓 MANUAL0 請求攜 manual count，完整 baseline／drain／source／service／traffic／recovery guards保留。[本輪證據與界線](qa/DEV-121-manual-fence-readback-local-2026-10-12.md)。本地true RED、focused19/19、continuous304/304、nativeQC365/365、catalog3/3、abort6/6、DB boundary22檔、app型別與isolated build PASS（artifact/primary/cleanup=true）；獨立Luna source QC P0=0/P1=0，native報告LOCAL_CONTRACT／releaseAuthority=false。新官方來源CI／發布仍待完成；085 NOT_APPLIED、兩fixture RD能力 NOT_RUN。兩位指定正式使用者的登入／Ctrl+R／身分一致已取得 HUMAN_REPORTED_PASS，私下保存原回報，不替代 agent或RD驗收。Google延遲正式情境與指定parent刪除仍未證。以下紀錄保留為歷史。

## DEV-121#rd-capabilities — 2026-10-12 sealed archive 接續補修（本地驗證，未發布）

沿用既有 DEV-121 與人類 AI-PDM own protected Production 授權，不新增主 DEV／專案／帳戶／資源操作。PR276 已正常合併至官方 main，PR 與 main required CI PASS；原事故通知訂閱已恢復 ACTIVE，OrgMaster v7 已 RELEASED／100%。最新 native source freeze、metadata read/no-op、worker artifact association、source-bound app-infra reuse 已 PASS，保留既有工具映像；ordinary pause 尚未完成，沒有新的 bootstrap full、fence、085、candidate 或切流。

已證實的新失敗點是 sealed historical source archive 的單次 media stream timeout；完整只讀 native pause 診斷在 lifecycle write 前拒絕，serving observer 與 observer→graph 獨立 PASS。這不證明先前所有 generic failure 都同一根因。最小補修僅固定 numeric generation 的 media GET：單次60秒、明確 timeout／指定 transport reset 最多完整重讀一次，partial bytes丟棄/cancel；metadata仍單次，原 context／absolute deadline、depth、256MiB、size／CRC／SHA guard不變。HTTP拒絕、內容不符、未知錯誤與整體過期不得重試；domain message原樣並加同值code。

Synthetic true RED 0/1、新增13/13及含其的archive/context44/44 PASS；完整owner-proof165/165、另一份continuous302/302 PASS，分母重疊不相加。獨立6-luna極高唯讀source QC P0=0/P1=0，不是provider實測。本輪原生QC363/363、catalog3/3、abort6/6、DB boundary22檔、app型別與isolated build PASS（artifact／primary／cleanup=true）；原middleware／Edge警告保持。正常commit／required CI／protected merge與新official-source發布仍待完成。兩檔不在既有18-path controller／migration-runner closure或finite-worker recipe，舊工具artifact仍需新source-bound native association及provider readback，不能直接借舊receipt。契約：[FAILED DAILY](specs/DEV-121-target-authorization-boundary.md#failed-daily-continuation)；驗證入口：[ordinary worker checkpoint](qa/DEV-121-rd-v7-worker-continuation-local-2026-10-11.md)。

085 NOT_APPLIED／RD v7 NOT_DEPLOYED。兩fixture舊登入／Ctrl+R／登出只有HUMAN_REPORTED_PASS；新RD編輯／送審／核准拒絕仍NOT_RUN。Dani本人DEFERRED_UNVERIFIED，Google正式延遲情境未證；browser action的automatic review拒絕不等於已查證使用者設定封鎖。指定歷史parent未刪，不清child／cascade／擴權。Production清理與發布inputs／payload／logs／readbacks只存私下；以下舊狀態是歷史，不能當current。

## DEV-121#rd-capabilities — 2026-10-11 v7 維護 producer 續接

OrgMaster相容來源PR #128已合併至58f6980；own protected owner38118941429在候選驗證失敗，failure handler完成、activate未執行、正式舊版100%維持。第一個實際失敗是候選smoke使用既有憑證v9向Platform建立session，收到401／auth_token_invalid；尚未證明是哪一項token或撤銷規則導致。人類已明確授權OrgMaster既有憑證重新驗證及版本續接；原生流程完成own相鄰v9→v10、GitHub同步、Platform身分reload及局部logout，暫時runtime與port已關閉。候選smoke numeric rotation在apply前因既有事故Pub/Sub訂閱不存在、plan要求create而被保護擋下；獨立APP_INFRA_B診斷通過75地址、僅原訂閱create，其餘read/no-op，實際恢復仍等待明確資源範圍確認。未重送失敗capsule或重建有效inputs。AI-PDM PR #261已整合official main c690d30／0f0246c／0d0235d的DEV-122更新；fixed B35 fixture只用34-entry alias，普通RD package保持35。新停寫／recovery修正聚焦29/29 PASS，085尚未套用、RD尚未部署及正式驗收。

施工契約：[DEV-121 target boundary／RD v7 producer](specs/DEV-121-target-authorization-boundary.md)。來源入口：`scripts/dev121-principal-fence-operator.mjs`、`scripts/lib/dev121-principal-fence-operator.mjs`；synthetic驗證：`scripts/lib/dev121-principal-fence-operator.test.mjs`。Production receipts只存own private release bucket／ignored output，不把Production baseline、cleanup證據或密碼帶入public Git。Dani本人延期驗證、RD兩fixture新能力及Google延遲完成實測仍未證；Browser saved permission拒絕及歷史FK阻擋保持，未繞過或擴大刪除。


## DEV-122 內部自用現行入口（2026-10-19）

- 現行契約：[DEV-122 internal self-use contract](specs/DEV-122-ai-pdm-internal-function-issues.md)
- 機器可讀驗收分母：[DEV-122 self-use acceptance](specs/DEV-122-self-use-acceptance.v1.json)
- 完整舊契約：[DEV-122 contract history](specs/DEV-122-ai-pdm-internal-function-issues.history-through-2026-10-19.md)
- 舊 `dev_task` 續點：[DEV-122 dev-task history](dev_task.DEV-122-history-through-2026-10-19.md)
- 舊 documentation map 續點：[DEV-122 documentation-map history](documentation_map.DEV-122-history-through-2026-10-19.md)

現行施工與選測以四項能力／11 個優先核心案例管理；原始 7 issues／29 groups 仍是總驗收分母。supplier 與完整原生 CAD 保留原狀且本次不恢復施工；全流程窄 viewport、逐案完整證據包與無關 gate 不再是額外要求。

## DEV-121 RD 圖／料號能力（2026-10-10，LOCAL_CANDIDATE）

[任務](dev_task.md#dev-121-rd-capabilities) → [唯一施工契約](specs/DEV-121-target-authorization-boundary.md#rd-capabilities) → [本機證據](qa/DEV-121-rd-capabilities-v7-local-2026-10-10.md)。v6有效RD grant缺drawing view已重現；v7只增RD drawing page，編輯與送審保留、核准仍deny。085／exact35 source pin／maintenance fence維持fail closed，program-only34/33不放寬。OrgMaster目前仍只讀，新v7相容及owner发布需原始人類明確授權；維護窗口proof尚未取得。Local focused/native PASS不代表正式發布或本人驗證。保留原first-login與cleanup歷史。
## DEV-121 generic 歷史 profile 清理（2026-10-10，執行中）

[現行任務](dev_task.md#dev-121-unlinked-profile-cleanup) → [current contract](specs/DEV-121-target-authorization-boundary.md#unlinked-profile-cleanup) → migrator-only `084_dev121_unlinked_legacy_profile_cleanup.sql` → synthetic PostgreSQL／owner producer／runner／source-proof 回歸。公開內容僅可重用程式與合成驗證；Production 單筆目標、處置、native snapshot 與 provider evidence 私存。 本地證據入口：[local validation](qa/qa-dev-121-generic-unlinked-profile-cleanup-2026-10-10.md)。受保護 owner capsule／exact generation/hash/source 控制執行，不新增角色、IAM 或資源，不改 065／083，引用或資料漂移拒絕；本機 PASS 不等於正式資料刪除或本人登入成功。

## DEV-121 有效授權首次登入自動開通（2026-10-08，執行中）

[現行任務](dev_task.md#dev-121-authorized-first-login) → [current contract](specs/DEV-121-target-authorization-boundary.md#authorized-first-login) → [本機 checkpoint](qa/DEV-121-authorized-first-login-local-checkpoint-2026-10-08.json) → [publication 微秒補驗](qa/DEV-121-first-login-publication-precision-2026-10-08.json) → [分層驗證現況](qa/DEV-121-first-login-layered-status-2026-10-10.json) → migration `083_dev121_authorized_first_login_account.sql`／focused unit 與 task-owned PostgreSQL QC。OrgMaster published v4 grant 是唯一開通授權；AI-PDM 在 active typed Principal、authEpoch／撤銷與有效 grant 通過後，於同一 serializable transaction 原子建立本地 profile／Principal link／receipt／cutover 並註冊 session，不複製角色。無 grant、失效、inactive／離職、身分衝突與依賴失敗拒絕開通；重試／並行只留一筆，歷史 Email 相似不作關聯。最新 r5 補充為獨立快照：unit 7 files／62 tests、PostgreSQL 9 組、21-file DB boundary PASS；不與既有 15／15 atomicity 分母相加。B33 migration PASS、applied 0／replayed 33（aggregate ledger，非逐列匯出）及 100% canonical readback 只證明發布。舊 Google fixture 既有 Platform session 經 PDM 正常入口／reload PASS；fresh Google challenge 未驗。第二 fixture 在 Platform R4 後以既有 session 載入／reload、同一 Employee PASS（非 fresh challenge），PDM link 已開啟，但 saved-deny 阻擋 PDM entry/reload 驗證；本人登入仍 UNVERIFIED。原首次登入範圍內 Platform／OrgMaster 僅唯讀；另行明確授權的 Platform Google popup timeout 小修限 Platform/DEV-015#Google-popup，不擴張 OrgMaster。

## DEV-121 最高管理能力批次：正式結案（2026-10-06）

[本批唯一結果](dev_task.md#dev-121-system-admin-follow-up) → [owner正式closure](qa/DEV-121-admin-capabilities-v6-production-closure-2026-10-06.json) → [現行契約](specs/DEV-121-target-authorization-boundary.md#system-admin-capability-batch)。PR216／requiredCI／R4 owner release及fresh正常UI／API通過，system_admin66explicitallow；Org22e81 role workspace200、跨公司403。安全negative沿exact source／current PG／原正式層級，未重標fresh；只讀頁不等於新能力編輯器。私人JENFU封存57raw及独立QA5/5／QC無P1/P2，精確hash在owner closure。

原local checkpoints、R3頁blocked及原400/500/503保留HISTORY_ONLY，不再是pending施工指令；DEV-122、其他owner义务與未驗business判定不變。

<details><summary>HISTORY_ONLY：本批早期進度</summary>


## DEV-121 最高管理角色能力修正（2026-10-05，執行中）

現行 2026-10-06 workflow admission 續點：[local checkpoint](qa/DEV-121-workflow-entry-local-checkpoint-2026-10-06.json)。R3 API 正式 PASS、actual workflow UI FAIL 保留；exact readonly page caller 已本機修正與 QC，new CI／release／UI 待驗。DEV-122 不變。

[本批子任務](dev_task.md#dev-121-system-admin-follow-up) → [唯一 current 契約](specs/DEV-121-target-authorization-boundary.md#system-admin-capability-batch) → [QA 分母](dev_task.md#dev-121-system-admin-qa) → [本機／原生整合checkpoint](qa/DEV-121-admin-capabilities-v6-local-checkpoint-2026-10-05.json)。v6 明確完整 system_admin 能力、typed nav/API、Jed exact published grant 及 PostgreSQL role-capability 400／HTTP source session 缺口修復同批收束（正常 v4 直接讀已發布契約；v2/v3 cache 僅歷史回歸）；OrgMaster 保持身分／指派／scope owner，AI-PDM 判斷能力及資源。其他八角色、公司隔離、撤權、expiry 與禁止自審不因全能力取消。

沿既有 JENFU/DEV-015、ORGMASTER/DEV-057、AIPDM/DEV-121，不新增主任務。修正後驗收尚未完成；v5、已套用 migration／R81 歷史證據與 DEV-122 獨立 current 進度保留。下方 R81 只作前批證據，不能替代本批來源、正式版本或 PASS。


</details>

## R81 Principal-only 已交付基線（HISTORY_ONLY；原結論保留）


**本輪授權出口已完成。** [DEV-121 現行交付](dev_task.md#dev-121-current-contract) → [正式授權結案及層級限制](qa/DEV-121-principal-authorization-production-closure-2026-10-05.json) → [current契約](specs/DEV-121-target-authorization-boundary.md)。文件 PR／QC收尾不需要再發布未變的 runtime；DEV-122 業務仍 NOT_PASS。

文件角色：CURRENT_INDEX。本輪只讀 [DEV-121 現行任務](dev_task.md#dev-121-current-contract) → [Principal-only 身分／授權整合契約](specs/DEV-121-target-authorization-boundary.md) → 該交付所需證據。一般 canonical lifecycle、首次發行與附件／工作流功能問題集中 [DEV-122](specs/DEV-122-ai-pdm-internal-function-issues.md)，本輪延後。CURRENT_CONTRACT 定義架構，任務／既有盤點維護進度，不從下方其他 DEV 或歷史日期推定本輪指令。

三個native任務沿用 JENFU/DEV-015、ORGMASTER/DEV-057、AIPDM/DEV-121；正常授權只有Principal路徑，人類允許真實AAL1，未核實／原停用者保持停用，回復不能恢復UID授權。完整限制、owner及驗收以各自current契約為準。AI-PDM DEV-121 的 Principal consumer 正常入口安全及正式 owner release／L4／recovery 可獨立結案，DEV-122 不阻擋；`JENFU/DEV-015` 彙整 joint，任一 owner PASS 不推定 joint PASS。2026-10-04 share-boundary source batch：internal share management 使用既有 `submission.share`，public metadata/package 以 Principal＋`submission.view` 授權，token 僅 resource selector；supplier reply 暫因無已發布 capability／recipient contract 回 503，route 保留且標 `DEFERRED_DEV122_POLICY_NOT_RETIRED`。此批「尚待 focused tests／CI／PG」為 HISTORY_ONLY 原時點；後續真實 PostgreSQL 八階段的授權／delivery／audit 已通過，正式 consumer 及分層結果依上方結案證據。share-specific Production positive bytes 與 metadata 業務缺陷仍 NOT_RUN／DEV-122 NOT_PASS。

整理前文件原文在 [HISTORY_ONLY文件地圖](documentation_map-history-2026-10-03.md)，包含舊進度及取代關係；不預設載入、不執行舊雙軌／bridge／逐人／TOTP步骤。以下保留其他任務原索引，未因本次CA重新判定其完成度。

以下 R78／R79 與當時 probe 候選為 HISTORY_ONLY；source／image／100%traffic與正式授權结果只依上方結案證據。078 已納 R81，077 一般業務仍未套用並留 DEV-122；不按歷史失敗紀錄重試。

<a id="dev121-r79-evidence"></a>

本輪 auth-only 候選的本機／真實 PostgreSQL 結果及未驗界線在[候選原始QA](qa/DEV-121-authorization-delivery-candidate-2026-10-03.json)，不是正式 PASS。原時點 R78 為 Production 基線；R79 verify stage 的 Platform POST（2026-10-04T02:38:30.564665Z）回 401，02:38:38.744832Z 決策碼為 auth_token_invalid，後已 PRE_ACTIVATION_ABORTED 並保留 R78，見[歷史R79續點](dev_task.md#dev-121-current-contract)。兩份跨站原件未隨本庫交付，內容未核實。原紀錄位置為 `../../Jenfu-Platform/output/dev-012/inputs/dev121-r79-owner-run-watch.json`、`../../Jenfu-Platform/output/dev-012/inputs/dev121-r79-smoke-auth-diagnostic.json`。v5 auth_time 早於／等於 global logout 僅是因果推論，current DB revokedBefore 未直接讀回。R79 後 producer explicit 5→6 本機測試 19/19 PASS，尚非 official CI／Production 驗收；clean official source 與 fresh owner release 是後續驗證。原QA capture／FAIL 不回寫；一般功能與 077 不移出 DEV-122。

## 1. Authoritative Entry Points

DEV-109 evidence correction (2026-09-01)：historical aggregate=`output/qa/dev-109-unified/2026-08-31T20-00-15-154Z/aggregate.json`；provider=`provider/postgres.json`為task-owned PostgreSQL S0／S1 actual 054 apply＋rerun，repository為task-owned SQLite actual create／save／review／release readback；T01～T08 transaction runner僅提供source-contract evidence。A0044 CAPA已重開且契約由SPEC §34／QA §12修正；本機CAPA-L01～L08=8/8、歷史54/54 `missing=[]`（receipt=`output/qa/dev-109-capa/2026-09-01T02-31-21-606Z/capa.json`），另含disposable PostgreSQL `CAPA-PG-01` exact SLDASM promotion／replay no-op。使用者授權續接後，正式 Cloud Run migration runner 已完成 CAPA-P01 read-only schema／SLDASM inventory；production receipt=`output/qa/dev-109-capa-production/2026-09-01T0315Z/p01-readonly.json`：正式 schema 僅至`052`、`053/054`缺少，A0044-P01為`Draft/single_part`且無active primary exact `.SLDASM`，exact target=`0`；P02僅NO_OP eligible，P03/P04尚未執行。Local PASS不得延伸解讀為production corrected、activation或external-storage runtime PASS。

| Need | Read |
|---|---|
| DEV-125／Windows 解析服務、電腦清單與 OpenSWX 拆除 | [唯一開發契約](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md#1115-dev-125-結案處置2026-10-28) → [ADR](decisions/ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-worker-derivative-boundary.md) → [Native preview SPEC](specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md) → [QA JSON](qa/DEV-125-production-release-and-openswx-retirement-2026-10-27.json) → [任務入口](dev_task.md#dev-125-windows-service)。`CLOSED_BY_SCOPE_DECISION`；R30／`.1405` 與 PDF corrective 已發布，外部 Chrome 預覽 PASS；其餘正式驗證確定不執行且不列 PASS。 |
| DEV-122／舊階段結案與成果 | [結案入口](dev_task.md#dev-122-current) → [處置與證據](specs/DEV-122-ai-pdm-internal-function-issues.md#dev122-closure-handoff-20261027) → [機器可讀分母](specs/DEV-122-self-use-acceptance.v1.json)。CLOSED_PARTIAL_HANDOFF；本機成果保留，原七項結果未整體驗收，剩餘移交 125，供應商維持停用延期。 |
| DEV-124／取消 OpenSWX 修復 | [取消紀錄與歷史證據](specs/DEV-124-openswx-worker-independent-repair.md)。`CLOSED_CANCELLED_REPLACED / RETIREMENT_COMPLETED_BY_DEV-125`；修復功能未驗收且不恢復，DB／provider／active source 退出已由 125 完成。 |
| DEV-120／Platform DEV-013 P_BOTH target session expiry修正 | [任務板](dev_task.md) → [DEV-120 QC receipt](qc/qc-dev-120-dev013-target-session-expiry-2026-09-21.md)；程式 `src/lib/jenfu-sso-handoff.ts`、回歸測試 `src/lib/jenfu-sso-handoff.test.ts`。根因為callback誤把短效`handoff.expiresAt`用作target session上限；current修正固定`min(now + 8h, sourceSessionExpiresAt)`，assertion expiry仍只驗callback freshness。Local=`test:dev-013` 4／4、`test:dev-013:l3` 17／17、typecheck、DB boundary、isolated build PASS；Production已安全回切`employee-shijie / ai-pdm`至`legacy_authority:5`，新revision deploy／re-switch／完整L4／global logout=`NOT_RUN`。 |
| DEV-119／DEV-013 `013-S4-L3-AIPDM-ENV` shared-staging owner release | [任務板](dev_task.md) → [DEV-013 AI-PDM owner capsule](specs/DEV-013-ai-pdm-sso-consumer.md)；[local readiness receipt](qc/qc-dev-119-dev013-staging-release-readiness-2026-09-17.md)；profile `config/release/dev013-ai-pdm-managed-staging.json`；owner-native adapter／CLI／focused tests `scripts/lib/dev013-ai-pdm-managed-staging.mjs`、`scripts/dev013-ai-pdm-managed-staging.mjs`、`scripts/dev013-ai-pdm-managed-staging.test.mjs`；app-owned Infra A `infra/google-cloud/dev-013-l3-ai-pdm`。Status=`READY_FOR_NONPROD_APPLY`；manifest=`jenfu.dev013.l3-managed-staging.v2`／SHA `eefcfbd8…`，target固定`jenfu-platform-nonprod / asia-east1 / ai-pdm-stg / jenfu_stg`。Infra A只建立repository／evidence bucket／exact IAM並有8-address exact-after plan gate；existing service不納Terraform。Fresh owner-native read-only plan先把現有`latest=100%`固定至ready revision並啟用deletion protection，update mask只可為`traffic`或`traffic,deletionProtection`，template／labels／siblings=0；hard join完成後才可進入Secret numeric-pinning candidate與traffic-only activation並產生bootstrap receipt v2。final owner receipt v2另要求source／digest／etag／SA uniqueId／origin／callback／三組numeric refs／mode=on／100% traffic與rollback-floor exact join。所有雲端mutation／DB migration／L3 browser=`NOT_RUN`。 |
| DEV-118 平台登入入口與 Google／工號契約 | [任務板](dev_task.md) → [PDM SPEC](specs/SPEC-PDM-PRODUCTION-GOOGLE-SIGN-IN-READINESS-001-provider-capability-and-entrypoint-gate.md)；[118-A QC](qc/qc-dev-118-local-implementation-2026-09-17.md)；[118-B 交接審查與歷史](qc/qc-dev-118-platform-handoff-readonly-2026-09-17.md)；[Production L4 checkpoint](qc/qc-dev-118-production-l4-2026-09-22.md)；[DEV-014 Production runbook](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/runbooks/DEV-014-production-protected-release.md)。118-C current owner run `35669545522`已把main `6e21bb4c2f39d4b4777320d202a2037bde609b00`發布至`ai-pdm-prod-f5ee2af2d7ec`並承接100% traffic。`PDM-W-G`、`PDM-W-E`、global invalidation及target-only local logout continuity具current evidence；完成仍以production canonical LOGIN六案與PDM C01／C02四格為準。 |
| DEV-117 AI_PDM 獨立正式部署 adapter | `.ai-doc/dev_task.md`；SPEC §26；QA §15；registry `.ai-doc/qa/dev-117-current-case-registry.json`；V3 profile `config/release/dev117-ai-pdm-independent-production-v3.json`；workflow `.github/workflows/deploy-ai-pdm-independent-production.yml`；Platform對稱authority `../../Jenfu-Platform/ai-doc/specs/DEV-011-independent-platform-production-deployment-contract.md`。Status: `Architecture Finalized / RD Tech Lead PASS / V3 Owner Implementation Complete / S1B-20 PASS / DEV-012 S1C 8 of 8 PASS / S2 Paused for Operator Re-auth / Production Migration Replay PASS / Candidate、Entrypoint、Traffic NOT_RUN / Production Release Gated`。正式release需fresh clean main source lock、Billing／quota／capacity、Identity／entry baseline、Secret／notification、foundation／APP_INFRA、neutral candidate、DEV-116 R02及`run.app` canonical evidence。 |
| DEV-116 Production Level 4 smoke tenant隔離與可稽核證據關卡 | `.ai-doc/dev_task.md` (`DEV-116 / DEV-PDM-PRODUCTION-SMOKE-TENANT-ISOLATION-001`)；focused SPEC `.ai-doc/specs/SPEC-PDM-PRODUCTION-SMOKE-TENANT-001-level4-isolation-and-evidence.md`；fixed QA `.ai-doc/qa/qa-dev-116-production-smoke-tenant-isolation-validation-plan-2026-09-04.md`；machine registry `.ai-doc/qa/dev-116-current-case-registry.json`；R01 report `.ai-doc/reports/pm/pm-dev-116-r01-production-release-preflight-2026-09-04.md`。Status: `Local 31/31 PASS / Legacy 063 Apply + Rerun + Readback Complete / Legacy Ledger 54 Highest 063 / Neutral candidate and R01-R03 NOT_RUN / Deployment lane owned by DEV-117`。DEV-116只擁有`company-smoke` authenticated Level 4與Jenfu zero-leak evidence；candidate／promotion／rollback／live receipt由DEV-117擁有。Legacy `jenfu-ai-pdm-prod` service仍承接100% traffic，且不得替代neutral target；`jenfu-platform-prod billingEnabled=false`。 |
| DEV-032 production release closure | `.ai-doc/dev_task.md` (`DEV-032`)；QC `.ai-doc/qc/qc-dev-032-production-release-closure-2026-09-03.md`；manifest `output/qa/dev-032-production-release/final-release-manifest.json`；candidate run evidence `output/qa/dev-032-production-release/run-33729286511/`；promotion evidence `output/qa/dev-032-production-release/run-33730726544/`。Status: `Production Released / Gate A-E PASS / Closed`；canonical URL=`https://jenfu-ai-pdm-prod.web.app`，source=`bb30682c`，revision=`ai-pdm-prod-gh-bb30682c-33729286511`，traffic=100%，canonical smoke=14/14。 |
| DEV-115 QA gate convergence／DEV-079與DEV-080 current closure | `.ai-doc/dev_task.md` (`DEV-115/079/080`)；registries `.ai-doc/qa/dev-079-current-case-registry.json`、`.ai-doc/qa/dev-080-current-case-registry.json`；QA amendments `.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`、`.ai-doc/qa/qa-dev-080-system-status-visibility-validation-plan-2026-08-19.md`；QC `.ai-doc/qc/qc-dev-115-qa-gate-convergence-2026-09-03.md`。Status: `DEV-115 Complete / DEV-079 Current Matrix 42 of 42 PASS / DEV-080 Current Matrix 12 of 12 PASS and Merged into DEV-087/112 / Production Release Owned by DEV-032`。Final manifests=`output/qa/dev-115-qa-gate-convergence/DEV115-DEV-079-2026-09-03T04-49-20-491Z/aggregate-manifest.json`與`DEV115-DEV-080-2026-09-03T04-50-38-215Z/aggregate-manifest.json`；primary invariant與task-owned cleanup均PASS。 |
| DEV-106 退役Relation/BOM殘留清除與recovery防回流 | `.ai-doc/dev_task.md` (`DEV-106`)；SPEC `.ai-doc/specs/SPEC-PDM-RETIREMENT-RESIDUE-CLEANUP-001-forward-only-recovery-guard.md`；QA `.ai-doc/qa/qa-dev-106-retired-residue-cleanup-validation-plan-2026-08-30.md`；local receipt `.ai-doc/qc/qc-dev-106-local-release-readiness-2026-08-30.md`；PostgreSQL `db/postgres/052_retired_workbench_residue_cleanup.sql`；focused QC `scripts/qc-dev-106-retired-residue-cleanup.mjs`與`scripts/qc-dev-106-postgres-retirement.mjs`。Status: `Local RD + Pre-release QA/QC Complete / 13 of 13 Local Gates PASS / Production Release Owned by DEV-032`。只清除空Relation work schema與Part work JSON的退役BOM key，保留正式drawing-part links、canonical identities與歷史evidence；recovery mapper不得再重播042。 |
| DEV-104 BOM 工作台 V2（歷史計畫） | `.ai-doc/dev_task.md` (`DEV-104 / DEV-PDM-BOM-WORKBENCH-V2-001`)及原SPEC只供追溯。Status: `Historical Planning Only / Superseded by DEV-095 BOM Hard Retirement / Do Not Implement or Restore`。原48-case分母與RD Implementation Ready狀態已撤回，不是current acceptance authority。 |
| DEV-103 工作臺關聯矩陣編輯入口與冗餘提示收斂 | `.ai-doc/dev_task.md` (`DEV-103`)；`src/components/canonical-pdm-workbench.tsx`；`scripts/qc-dev-090-contract.mjs`。Status: `Local RD Implemented / Focused Contract QC 25/25 / Typecheck + Isolated Build + Browser PASS / Production Release Gated`。只改 presentation/action placement：移除關聯矩陣常駐 helper，將既有「編輯關聯」置於關聯矩陣標題列的「＋建立編號」左側；矩陣 editing、儲存／取消、API、schema、資料與權限不變。截圖所示「有新版本可用」獨立 modal 不存在於現行 source，沒有建立替代元件。 |
| DEV-102 圖號報表獨立頁面拆除 | `.ai-doc/dev_task.md` (`DEV-102`)；`scripts/qc-pdm-numbering-report-retirement.mjs`。Status: `Local RD Implemented / Focused Retirement QC 13/13 / Typecheck + Isolated Build PASS / Browser PASS / Production Release Gated`。`/numbering/reports` route、sidebar/dashboard/handoff 現行入口與 report status-scope registry 已拆除；不保留舊網址轉址。月報／匯出 API、資料表與 `numbering.reports` API 權限保留，歷史 report-center UI spec/QC 不再視為現行 UI 契約。 |
| DEV-101 審核工作臺共用圖號／料號完整工作區 | `.ai-doc/dev_task.md` (`DEV-101`)；SPEC `.ai-doc/specs/SPEC-PDM-APPROVAL-CANONICAL-REVIEW-WORKSPACE-001-snapshot-package-and-shared-renderers.md`；ADR `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md` DEV-101 amendment；QA `.ai-doc/qa/qa-dev-101-approval-canonical-review-workspace-validation-plan-2026-08-26.md`；CAPA `.ai-doc/qc/qc-dev-101-approval-inbox-discoverability-capa-2026-08-27.md`與`.ai-doc/qc/qc-dev-079-dev-101-recognition-owner-review-parity-capa-2026-08-27.md`；RD receipt `.ai-doc/qc/qc-dev-101-rd-implementation-completion-receipt-2026-08-27.md`；independent closure `.ai-doc/qc/qc-dev-101-independent-qa-qc-closure-2026-08-27.md`；current manifest `output/qa/dev-101-independent-aggregate/DEV101-INDEPENDENT-AGGREGATE-2026-08-27T15-19-16-555Z/manifest.json`。Status: `Local RD Implemented / Independent QA-QC Complete / Fixed QA 48 of 48 PASS / Production Release Gated`。actor-scoped inbox、normal submit→list→page→return、v1／v2分離、exact full recognition projection／inner hash、shared owner-review projector／panel、owner fail-closed與latest-session isolation已完成；current-source四runner aggregate為48/48。existing v1不backfill／改hash；reviewer只讀immutable package。Primary/staging/production與actual runtime activation仍受release gate。 |
| DEV-087 三工作臺狀態資料重建、漏接功能回復、Drawing最多三個研發分支與人類語意極簡整頓 | `.ai-doc/dev_task.md` (`DEV-087`)；SPEC `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` §15／§15.3／§15.9／§15.15；ADR `.ai-doc/decisions/ADR-PDM-STATUS-DATA-REBUILD-001-single-current-state-authority.md` §11～§12；主QA `.ai-doc/qa/qa-dev-087-status-data-rebuild-validation-plan-2026-08-21.md` §25～§28；UI-only子契約 `.ai-doc/qa/qa-dev-087-ui-only-lifecycle-operation-validation-plan-2026-08-22.md` §0.1A／§6／§27～§30；current QC `.ai-doc/qc/qc-dev-087-post-fff-source-revalidation-2026-08-31.md`；historical QC `.ai-doc/qc/qc-dev-087-trusted-solo-local-completion-2026-08-28.md`、`.ai-doc/qc/qc-dev-087-new-architecture-zero-loss-local-2026-08-23.md`；historical anti-cheat child `DEV-097`；CAPA `DEV-092`、`DEV-094`、`DEV-100`。Status: `Local RD/QA-QC Complete / Human Confirmed / 94 of 94 Product Cases + 3 of 3 Quality Gates PASS (2026-08-31 post-FFF source revalidation) / Production Release Gated`。current evidence=`output/qa/dev-087-aggregate/DEV087-aggregate-2026-08-30T15-29-47-476Z/manifest.json`，source fingerprint=`7c54dc2aac2852b313400c003cecf1d2b7304718b4bc5847829a72ab5924c12f`；21/21 commands、94/94 cases、3/3 gates、`completionCandidate=true`。Provider 6/6＋12 mutation receipts、security zero-write 8/8、UI family-viewport 32/32皆PASS，DEV-100 18/18與isolated typecheck/build PASS；2026-08-30T14-15-03-301Z因BOM既有工作檔案在執行中變更而fail-closed，保留為歷史邊界，不替代本次重驗證。server只依`predecessor_revision_id`判定FFF：首版只顯示中性`relatedParts`且zero FFF，進版才顯示判定範圍、分離`affectedParts`並要求三軸人工明確判定。actual AT維持選配；DEV-097為`Skipped / Historical Supporting`且不阻擋completion。schema／migration／production backfill=`none`；production migration、deploy、release未執行，`part_root`搜尋結果自己的明細與動作仍為本期明確排除。 |
| DEV-097 DEV-087 QA完成分母與反假PASS封口 | `.ai-doc/dev_task.md` (`DEV-097`)；DEV-087 SPEC historical §15.12～§15.14；主QA historical §27H；UI-only QA historical §29H。Status: `Skipped / Historical Supporting / Superseded by Trusted-Solo QA Decision`。既有registry/schema、case-ID migration、oracle、mutants、integrity runner、raw G4、receipt template與fail-closed aggregate均保留，不刪除產品或測試artifact；但QA-087-219..228、Independent QC／AT receipt與anti-cheat結果不再計入DEV-087 current denominator或release re-entry。若未來要恢復多人稽核，必須由使用者另行明確決策。 |
| DEV-098 圖面版次與研發分支統一生命週期 | `.ai-doc/dev_task.md` (`DEV-098`)；SPEC `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-BRANCH-LIFECYCLE-001-unified-revision-and-branch-flow.md` §15；ADR `.ai-doc/decisions/ADR-PDM-DRAWING-REVISION-BRANCH-LIFECYCLE-001-bounded-manual-minor-and-stale-freeze.md`；QA `.ai-doc/qa/qa-dev-098-drawing-revision-branch-lifecycle-validation-plan-2026-08-25.md`；QC `.ai-doc/qc/qc-dev-098-local-completion-2026-08-28.md`；關聯authority為`DEV-050`、`DEV-087`、`DEV-053`與`DEV-079`。Status: `Local RD/QA-QC Complete / Fixed QA 31 of 31 PASS / Production Release Gated`。使用者確認`1C-bounded／2A／3A`；contract、repository、normal-path browser、disposable PostgreSQL、affected DEV-087 regression與engineering gates已由current aggregate全部PASS，evidence=`output/qa/dev-098/DEV098-aggregate-2026-08-28T07-21-30-116Z/manifest.json`，`completionCandidate=true`。單人可信任RD→QA→QC不要求獨立人員或防作弊收據；schema／migration=`none`，未執行production migration、deploy、traffic或release。 |
| DEV-092 遷移圖號工作檔案快照完整性修復 | `.ai-doc/dev_task.md` (`DEV-092`)；authority amendment在DEV-087 SPEC §0.3／§3.1.1／§8／§10.2／§12；QA在DEV-087主QA §23（`QA-087-179..186`）；QC record在`.ai-doc/qc/qc-dev-087-new-architecture-zero-loss-local-2026-08-23.md`。Status: `RD Implemented / QA-087-179..186 PASS / Browser PASS / Disposable PostgreSQL PASS / Production Data Repair & Release Gated`。A0006-M01 work-file snapshot、converter、idempotent forward repair、PostgreSQL composite receipt、runtime invariant與recognition exact-context gate均已完成並由DEV-094 fresh aggregate重驗；禁止UI fallback、改寫舊recognition context或未授權production mutation。ADR判定`No New ADR`。 |
| DEV-100 遷移圖號工作檔案合法替換後快照一致性 CAPA | `.ai-doc/dev_task.md` (`DEV-100`)；DEV-087 SPEC §0.5／§15.7.2；DEV-087主QA §28（`QA-100-001..018`）；QC `.ai-doc/qc/qc-dev-100-drawing-work-file-replacement-capa-2026-08-26.md`。Status: `Local RD Implemented / CAPA Effective / Local QA-QC Complete / Local Fix Verified / A0044 Data Repair Human-Gated / Production Release Gated`。active/tombstone classifier、post-write gate、409 stale-state freeze與same-role exact filename提示已完成；fresh aggregate `output/qa/dev-100/DEV100-2026-08-26T11-50-35-191Z/manifest.json`為18/18、13/13 commands，SQLite／disposable PostgreSQL、headed browser、雙mutant與build均PASS。舊DEV-087 parent曾因DEV-097 anti-cheat分母未完成而fail closed，該父判定已降為Historical；DEV-100產品／資料CAPA仍是DEV-087新94＋3契約的必要回歸依賴。保留單一Drawing入口與一個primary 3D，不實作assembly parser／自動BOM；A0044 apply前仍須人類選A0043或A0044，目前apply count 0。ADR=`No New ADR`。 |
| DEV-111 料號核准後 canonical state 與關聯矩陣導航完整性 CAPA | `.ai-doc/dev_task.md` (`DEV-111`)；主SPEC `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` 的 `DEV-111 CAPA amendment`；QA `.ai-doc/qa/qa-dev-111-canonical-state-transition-capa-validation-plan-2026-09-01.md`；QC `.ai-doc/qc/qc-dev-111-canonical-state-transition-capa-2026-09-01.md`；primary apply=`output/qa/dev-111-primary-repair/PRIMARY-APPLY-2026-09-01T07-29-00/manifest.json`；production release evidence=`output/qa/dev-111-production-release/`。Status: `CAPA Closed / Local + Primary SQLite + Production Code/Schema Effectiveness Verified / Production Released`。地端唯一repairable A0044-P01已backup/fingerprint/dry-run/apply/replay；正式Cloud SQL pre/post inventory的Part/Drawing gap、non-navigable link與repair plan皆為0，故live data repair=NO-OP。PR #28 merge commit=`221b25c1`、revision=`ai-pdm-prod-gh-221b25c1-33457759159`、candidate/canonical smoke=14/14、production-bound rollback rehearsal formal=1/work=0且持久指紋不變。正式`/approvals`仍由production slice關閉；authenticated approval E2E保留為未來slice activation gate，不得標示PASS。ADR=`No New ADR`。 |
| DEV-112 圖號／料號工作台三種顯示模式 | `.ai-doc/dev_task.md` (`DEV-112 / DEV-PDM-WORKBENCH-THREE-VIEW-MODES-001`)；preview SPEC `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md` §0T／§0S；topbar SPEC `.ai-doc/specs/SPEC-UX-PDM-WORKBENCH-TOPBAR-001-unified-toolbar-muscle-memory.md` §0E／§0D；QA `.ai-doc/qa/qa-dev-065-workbench-preview-gallery-validation-plan-2026-08-11.md` §0T／§0S（`TVM-001..024`）及DEV-066 QA §0；parent=`DEV-065`，related=`DEV-066/087/105`。Status: `Local RD Implemented / RD Tech Lead Corrections Closed / Human Confirmed / QA-QC Complete 24/24 / P1 / Medium / Production Release Gated`。固定 `/numbering/drawings` 與 `/parts` 的結果顯示為 `文字清單／3D 清單／預覽圖`三種互斥模式；頁首只保留名稱與建立動作，篩選只管理資料範圍，顯示方式位於結果區上緣。3D清單沿用表格並在編號儲存格呈現84×63／窄版約62×47縮圖，不新增欄或3D開關；URL=`layout=list|list_3d|preview`，只有URL key missing可讀stored preference，invalid raw必回list。文字清單不下載圖片或poll；Current Phase不做viewport lazy，image-bearing mode首次media request受current cursor page ready rows（limit<=100）約束；gallery／inline共用wrapper處理non-image／decode failure。`qc:dev-112:contract` C01..C16=16/16、task-owned Chromium TVM-001..024=24/24、P0/P1=0，Drawing／Part三模式×四viewport截圖24張；security no-cookie=401、跨公司／tampered=404、受保護bytes與raw authority leak=0。Aggregate evidence=`output/qa/dev-112-three-view-modes/DEV112-aggregate-2026-09-01T04-22-28-720Z/aggregate-manifest.json`，contract/browser candidate fingerprint match、DEV-065 contract、`typecheck:app`與`build:isolated`均PASS，primary logical invariants與task-owned cleanup通過。Spec Impact=`Intentional replacement + compatible reuse`；schema／API route／permission／data mutation=`none`。未連線或寫入production，production release仍受獨立gate。 |
| DEV-094 SQLite 圖料主檔遷移完整性與 runtime 隔離 CAPA | `.ai-doc/dev_task.md` (`DEV-094`)；SPEC `.ai-doc/specs/SPEC-PDM-SQLITE-MIGRATION-INTEGRITY-CAPA-001-root-recovery-and-runtime-isolation.md`；QA `.ai-doc/qa/qa-dev-094-sqlite-migration-integrity-capa-validation-plan-2026-08-24.md`；QC `.ai-doc/qc/qc-dev-094-sqlite-migration-integrity-capa-2026-08-24.md`。Status: `Local RD Implemented / QA-QC PASS / CAPA Effective / P0 Closed / Production Release Gated`。主SQLite已exact recovery為roots/parts=3/3、FK=0、staging=0且第二次NO_OP；initializer跨process lock、atomic migration、isolated build data root、detail local anomaly與browser pre-seed source gate均完成。fresh DEV-087 aggregate 16/16 PASS。ADR=`No new ADR required`。 |
| DEV-095 BOM 模組硬刪除 | `.ai-doc/dev_task.md` (`DEV-095`)；ADR `.ai-doc/decisions/ADR-PDM-BOM-RETIREMENT-001-hard-delete-and-rebuild-boundary.md`；QA `.ai-doc/qa/qa-dev-095-bom-retirement-validation-plan-2026-08-24.md`；QC `.ai-doc/qc/qc-dev-095-bom-retirement-2026-08-24.md`；SQLite runner `scripts/migrate-dev-095-bom-retirement.mjs`。Status: `Closed / Local Hard Retirement Complete / Focused QC PASS / Typecheck PASS / Isolated Build PASS / Production Retirement Out of Scope`。現行產品不提供BOM、Where-used、結構分類或舊BOM審核契約；原正式 Cloud SQL deletion／047 migration 方案保留為歷史追溯，不是本 DEV current scope。 |
| DEV-099 結構型態延後分類與 BOM readiness 解耦（歷史） | `.ai-doc/dev_task.md` (`DEV-099`)及原SPEC／ADR／QA只供追溯。Status: `Historical / Superseded by DEV-095 BOM Hard Retirement / Do Not Restore`。BOM readiness、Part結構分類UI與專用驗證已移除。 |
| DEV-096 組立件情境式共用 BOM 重建（歷史） | `.ai-doc/dev_task.md` (`DEV-096`)及原SPEC／ADR／QA/QC只供追溯。Status: `Historical / Superseded by DEV-095 BOM Hard Retirement / Do Not Restore`。產品、schema/migration、flag與專用驗證已移除。 |
| DEV-086 三工作台量產／研發最新版雙列投影 | `.ai-doc/dev_task.md` (`DEV-086`, CAPA Corrective Implementation Verified / Local QA-QC PASS)；`.ai-doc/specs/SPEC-PDM-WORKBENCH-PRODUCTION-RD-LANES-001-dual-latest-projection.md`；`.ai-doc/decisions/ADR-PDM-WORKBENCH-PRODUCTION-RD-LANES-001-dual-lane-authority.md`；`.ai-doc/qa/qa-dev-086-production-rd-lanes-validation-plan-2026-08-20.md`；CAPA `.ai-doc/qc/qc-dev-086-dual-lane-completion-capa-2026-08-21.md`。Status: `Historical Runtime Baseline / Superseded by DEV-087 and DEV-090 / Production Release Gated`。目前runtime baseline與2026-08-21 evidence保留作歷史追溯；Drawing雙列／單一RD aggregate由DEV-087多open-branch latest取代，Relation formal/work兩列由DEV-090 inline matrix取代，Part仍由DEV-087 formal/work契約負責。不得把歷史evidence誤報為現行runtime。 |
| DEV-088 替代料號附件人工沿用與安靜選擇 | `.ai-doc/dev_task.md` (`DEV-088`)；authority SPEC `.ai-doc/specs/SPEC-PDM-PART-ATTACHMENT-REUSE-002-replacement-selection-snapshot.md`、ADR `.ai-doc/decisions/ADR-PDM-PART-ATTACHMENT-REUSE-002-file-asset-snapshot.md`、QA `.ai-doc/qa/qa-dev-088-replacement-part-attachment-selection-2026-08-22.md`、QC `.ai-doc/qc/qc-dev-088-local-implementation-2026-08-22.md`；歷史DEV-084三文件僅供追溯。Status: `Local RD Implemented / Focused QA-QC PASS / P1 / Production Migration & Release Gated`。來源formal Part active direct附件預設全選，可取消／新增，Drawing類檔案排除；一次性target `file_assets` snapshot共用immutable storage bytes，不移動source、不後續同步。最小兩表schema與041、source stale、dedupe、idempotency、atomic promotion、batch insert及安靜UI已完成；`qc:dev-088` 7/7 PASS，cleanup補強後HTTP 15/15、browser 37/37。原DEV-084五表、權限改寫與whole-part lease永久不作現行authority；Cloud SQL 041 apply、deploy、release與physical GC仍受gate管控。 |
| DEV-089 Canonical 圖料工作臺抽屜關聯矩陣 | `.ai-doc/dev_task.md` (`DEV-089`)；authority沿用`.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` §6.3、§9.1、§12；focused evidence由`qc:dev-087:repository`、`qc:dev-087:contract`、`qc:dev-087:browser`產生。Status: `Historical / Superseded by DEV-090 / Production Release Gated`。Relation list/drawer owner、formal/work projection與Relation current work語意只作歷史基線；matrix軸、cell語意、root/company validation與single projection證據由DEV-090保留。 |
| DEV-090 圖料工作台退役與抽屜關聯矩陣直接編輯 | `.ai-doc/dev_task.md` (`DEV-090`)；SPEC `.ai-doc/specs/SPEC-PDM-INLINE-RELATION-MATRIX-001-direct-formal-edit.md`；ADR `.ai-doc/decisions/ADR-PDM-RELATION-EDITING-001-direct-formal-authority.md`；QA `.ai-doc/qa/qa-dev-090-inline-relation-matrix-validation-plan-2026-08-23.md`。Status: `RD Implementation Complete / Human Confirmed / Local RD Implemented / Local QA-QC Complete / Production Release Gated`。Drawing／Part drawer以同一root-level matrix取代直接關聯並可原位編輯；一個`儲存`可原子提交最多2,500格，以strong ETag＋idempotency＋transaction立即更新`drawing_part_links`，不autosave、不建立Relation work、不送審。`RelationFormalAuthorityRepository`（含SQLite sync adapter）是唯一formal writer，全部編號／正式化／替代料號／主圖恢復／direct edit flow共用root-first lock；舊Relation route/service/repository已移除。SQLite current projection cleanup、PostgreSQL 043 fail-closed migration與provider-aware rehearsal runner已完成；正式PostgreSQL parity、zero-loss reconciliation與release仍須另行授權。 |
| DEV-093 Canonical 統一建立編號 | `.ai-doc/dev_task.md` (`DEV-093`)；SPEC `.ai-doc/specs/SPEC-PDM-CANONICAL-NUMBER-CREATION-001-unified-contextual-create.md`；QA `.ai-doc/qa/qa-dev-093-canonical-number-creation-validation-plan-2026-08-24.md`。Status: `Local RD Implemented / Corrective QA-QC Passed / Production Release Gated`。本次只精簡existing-root：UI只保留root、料號／圖號／兩者、必要M／R與追加原因、單行「將建立」及一個primary；不顯示五項料件profile或「沿用設定」列，canonical request也不傳。server在transaction內繼承root Part的`itemKind/structureType/isUniversal/seriesCode/customSpecification`，unclassified雙層fail closed；Part提交另以root-scoped lock依正式Part與recovery reservation重算最低可用號，`numbering_sequences`不再是唯一權威，SQL／constraint錯誤不進UI；new-root完整命名流程維持不變。QA-093-001..111、兩輪fresh Chromium stale-counter fault injection、desktop／320px、DB/API/UI reconciliation、legacy caller=0與isolated build均PASS；證據`output/qa/dev-093/DEV093-2026-08-25T01-32-17-561Z/`。不新增schema，不恢復draft workspace、candidate reservation、legacy publication、fallback或dual-write；正式migration／deploy／release均未執行。required structure／first-Part inheritance／unclassified block將由未實作的DEV-099有意取代；歷史111-case不變。 |
| DEV-085 三工作台 Excel 式複選篩選器 | `.ai-doc/dev_task.md` (`DEV-085`, historical／superseded)`；`.ai-doc/specs/SPEC-PDM-WORKBENCH-MULTISELECT-FILTER-001-excel-style-filter-contract.md`；`.ai-doc/qa/qa-dev-085-workbench-multiselect-filter-validation-plan-2026-08-20.md`；parent `DEV-066`；current consumers `DEV-087`、`DEV-090`。Status: `Historical / Superseded by DEV-087 and DEV-090 / Shared Mechanics Retained / No Separate Release Target`。原三工作台 Excel 式複選的 explicit `all / none / some`、repeated URL、cursor reset、RWD／keyboard mechanics已保留並由 current canonical workbench 承接；舊 domain adapter、狀態 query、版本列與 Relation semantic 已退役，不得復活 legacy source。selection／query／contract／browser evidence保留於 `output/qa/dev-085-workbench-multiselect-filter/` 作歷史追溯；舊分母與 independent QC不再是 current completion gate。無新增 schema、permission、mutation或lifecycle；production release仍受 current DEV-087／DEV-090 gate控制。 |
| DEV-079 2026-08-20 density/layout amendment | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`。Owner workspace 移除預覽計數／重複圖號／預覽 footer 檔名／受控檔案輔助 metadata 與多餘留白，2D／3D tab 顯示檔名；`npm.cmd run qc:dev-079:layout-browser` 三 viewport PASS。Evidence：`output/qa/dev-079-layout/20260820020110-browser/`。不改 domain／permission／lifecycle／submit authority，DEV-079 仍為 `Independent QC Pending / Production Release Gated`。 |
| DEV-079 2026-08-20 recognition density amendment（歷史切片） | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`。移除 badge、輔助工具標籤、重複說明／統計／分類標題及候選輔助文字；該輪逐欄操作已由下一項 silent auto-recognition amendment 取代。Evidence：`output/qa/dev-079-recognition-layout/20260820013849-browser/`。 |
| DEV-079 2026-08-20 silent auto-recognition amendment | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md`、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`。取消正常流程`開始辨識`；candidate upload成功後server自動ensure去重，進頁自動補建舊檔缺漏並輪詢。候選欄位直接定位、無座標顯示來源提示、逐欄按鈕改為單一批次儲存及已修改訊號。Focused contract、layout／recognition browser、typecheck、lint、DEV-068 contract與三viewport browser PASS。Evidence：`output/qa/dev-079-layout/20260820161642-browser/`、`output/qa/dev-079-recognition-layout/20260820161949-browser/`。DEV-079仍為`Independent QC Pending / Production Release Gated`。 |
| DEV-079 2026-08-27 unresolved part-owner correction | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md` §32、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md` QA-079-29。A0044-M01 non-terminal unique-owner self-heal、SQLite／PostgreSQL雙併發與主要環境readback均保留為historical supporting evidence；report=`output/qa/dev-079-owner-resolution/DEV079-OWNER-2026-08-27T08-40-52-011Z/report.json`。A0002已證明accepted legacy不在self-heal範圍，且editor→review immutable parity未被覆蓋，因此原`Production Recurrence Gate Wired`宣告撤回。Status：`Supporting Evidence Only / Superseded by Owner-Review Parity CAPA / Production Release Gated`。 |
| DEV-079／DEV-101 2026-08-27 智慧辨識料號歸屬與審核快照一致性 CAPA | CAPA `.ai-doc/qc/qc-dev-079-dev-101-recognition-owner-review-parity-capa-2026-08-27.md`；tasks `.ai-doc/dev_task.md` (`DEV-079`、`DEV-101`)；recognition SPEC `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md` §32；review SPEC `.ai-doc/specs/SPEC-PDM-APPROVAL-CANONICAL-REVIEW-WORKSPACE-001-snapshot-package-and-shared-renderers.md`；closure `.ai-doc/qc/qc-dev-101-independent-qa-qc-closure-2026-08-27.md`。Status：`Corrective Actions Implemented Locally / Local Effectiveness Verified / Primary SQLite Reconciled / Production Effectiveness Pending / Release Gated`。DEV-079單一resolver、accepted-state command＋SQLite／PostgreSQL DB invariant、受控reconciliation與GET zero-write已通過隔離驗證；DEV-101 immutable projection與固定48案為48/48 PASS。Primary SQLite依授權套用guard與21筆exactly-one repair，零差異重跑為0且最終40筆全valid；A0002既有v1 request不backfill、不改hash。Staging／production schema／data apply、writer activation、deploy／traffic／release仍需人類與release gate。 |
| Current task, blockers, next executable work | `.ai-doc/dev_task.md` |
| PDM 核心物料身份治理：何時升 Drawing/BOM Rev、何時換 Part Number | `.ai-doc/decisions/ADR-PDM-MATERIAL-IDENTITY-REVISION-001-part-number-vs-controlled-definition-revision.md`; limited amendment `.ai-doc/decisions/ADR-PDM-BOM-STRUCTURE-SHARING-001-variant-part-applicability.md`; `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`; `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md`。Part Number 是無版次的物料身份；Drawing 與 BOM 各自獨立版控。同身份只升受影響定義 Rev；建立新 Part Number時必須具有明確BOM適用綁定與確定投影。結構相同的變體可共用一份BOM，結構不同時須建立或fork獨立BOM；Released history不得靜默改寫。未來跨模組 DEV 必須遵守。 |
| DEV-062 料號／圖料單頁工作台與共用 Workbench Core | `.ai-doc/dev_task.md` (`DEV-062`); core authority `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md`; architecture `.ai-doc/decisions/ADR-PDM-WORKBENCH-CORE-001-shared-mechanics-and-domain-adapters.md`; domain amendments `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`, `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`; validation `.ai-doc/qa/qa-dev-062-unified-part-relation-workbench-validation-plan-2026-08-10.md`; QC `.ai-doc/qc/qc-dev-062-unified-part-relation-workbench-report-2026-08-10.md`. Status: `Local RD Implemented / Fixed-3000 QA-QC Passed / Release Gated`。Isolated run `DEV062-20260810-121012-local-isolated`通過aggregate 15/15、contract 40/40、browser 33/33；使用者截圖重開QC後，fixed runtime run `DEV062-FIX-20260810124507-fixed3000`再通過10/10，證明兩路由hard reload後舊頁籤DOM=0、formal/candidate同頁、legacy URL正規化、visible／console／server error為0。Fixed local launcher預設啟用DEV-062且health check會阻擋Legacy狀態；production/deploy/release仍未執行。 |
| 料號／製造成本模組退役 | `.ai-doc/decisions/ADR-PDM-PART-COST-RETIREMENT-001.md`; retired historical spec `.ai-doc/specs/SPEC-PDM-PART-COST-001-root-linked-drawing-part-cost.md`; local migration `db/postgres/032_remove_part_cost.sql`; QC `npm.cmd run qc:pdm-part-cost-retirement`。現行產品不再提供料號成本 UI/API/repository/schema；檔案儲存、雲端預算與 AI API cost governance 不在退役範圍。正式 Cloud SQL apply 仍受 production migration gate 管制。 |
| DEV-064 圖號單一資料層與共用明細入口 | `.ai-doc/dev_task.md` (`DEV-064`); authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md`; decision `.ai-doc/decisions/ADR-PDM-UNIFIED-DRAWING-AGGREGATE-001-canonical-drawing-and-revision.md`; validation `.ai-doc/qa/qa-dev-064-unified-drawing-aggregate-validation-plan-2026-08-11.md`; QC `.ai-doc/qc/qc-dev-064-unified-drawing-aggregate-report-2026-08-11.md`與DEV-052 QC report的2026-08-15 focused amendment。Status: `Local RD Implemented / Focused Verification Passed / Existing Independent QC Baseline Retained / Production Migration & Release Gated`。此 DEV intentional-replace DEV-052/053 的 candidate→formal 雙物件權威：canonical Drawing/Revision/File 保持 stable identity，workspace 與既有 candidate/formal tables 僅作流程容器／相容投影；workbench只由`drawings`產生stable row，待處理與研發可用共用圖號明細入口；server/DB共同驗證狀態與受控不可變性。2026-08-15 user-visible authority由DEV-064 spec與`projectNumberLifecycleUserView`共同約束：所有preformal／nonterminal舊保留號只顯示「首版準備」，來源state／approval／recovery仍為DEV-052 server/admin evidence；正式／發布／terminal保持真實狀態。focused evidence為DEV-064 8/8、DEV-052 data protection 6/6、UI 17/17與current unified drawer Chromium 7/7；production另受reservation-ID級零遺漏gate約束，unmapped/duplicate/renumbered全為0，cutover freeze期間source-hash-changed為0；未執行production migration/deploy/release。 |
| DEV-105 SolidWorks 3D 預覽首次載入同步、silent gap 與 worker capability CAPA | `.ai-doc/dev_task.md` (`DEV-105`); authority `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md` §0B／§0A；gallery amendment `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md` §0R；QA `.ai-doc/qa/qa-dev-105-3d-preview-recovery-validation-plan-2026-08-30.md` §7；CAPA `.ai-doc/qc/qc-dev-105-3d-preview-capa-2026-08-30.md` §7；related `DEV-056/065/087`。Status: `RD Implemented / QA-QC Complete / Effectiveness Reclosed / QA-105-019..030 12 of 12 PASS / Primary Backfill Human-Gated / Production Release Gated`。2026-08-31已修正first-load list convergence、no-source sourceType、binding＋job-intent transaction、pending-only visible polling、strict map/state與卡片內精簡loader/reduced-motion；aggregate=`output/qa/dev-105-3d-preview/DEV105-aggregate-2026-08-31T02-21-16-600Z/aggregate-manifest.json`，指定回歸與primary/cleanup invariant均保留。無新schema/ADR、SSE/WebSocket、primary apply或production deploy/release。 |
| DEV-065 圖號／料號工作台預覽圖模式（新架構恢復） | `.ai-doc/dev_task.md` (`DEV-065`); authority `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md`（Phase 1 Drawing §0、Phase 2 Part implementation/result §0.16，best-available amendment §0.16.19）; ADR `.ai-doc/decisions/ADR-PDM-PART-PREVIEW-AUTHORITY-001-part-setting-and-shared-projection.md`; QA `.ai-doc/qa/qa-dev-065-workbench-preview-gallery-validation-plan-2026-08-11.md`（Phase 1 result §0.6、Phase 2 execution §0.7）; QC `.ai-doc/qc/qc-dev-065-part-preview-local-execution-2026-08-24.md`; parent `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md`與file authority `.ai-doc/specs/SPEC-PDM-FILE-OWNERSHIP-001-contextual-drawing-part-files-and-3d-reuse.md`。Status: `Phase 1 Drawing + Phase 2 Part Local RD Implemented / SQLite + Browser QA Passed / PostgreSQL Shadow Blocked / Capability Default Off / Production Release Gated`。Part預覽代表Part本身：auto只取direct unique primary manufacturing Drawing，production ready優先，否則取latest open active RD ready；custom使用persistent `part_preview_settings`＋reserved Part-owned `part_preview_image`，custom invalid不silent fallback。Schema 046/DB guards、direct `sharp@0.35.3`／`server-only@0.0.1`、idempotent service/storage、active-delete 409、neutral `previewByRowKey`、same-snapshot bounded query與shared resolver/media/panel/gallery均已實作，沒有新增branch preference或第二套元件。Local evidence為contract 28/28、SQLite 30/30、Chromium 112 checks；A0005-P01四viewport顯示`研發預覽 · A0005-M01 · 0.1`。DEV-087/088 focused regressions與isolated build 126/126先前PASS；PostgreSQL runner因無safe shadow為BLOCKED，不得宣稱full provider QA、activation或release。Relation已由DEV-090退役；production migration/deploy/release另走gate。 |
| DEV-066 三工作台頂部欄一致化與肌肉記憶 | `.ai-doc/dev_task.md` (`DEV-066`); historical authority `.ai-doc/specs/SPEC-UX-PDM-WORKBENCH-TOPBAR-001-unified-toolbar-muscle-memory.md`; supersession guard `scripts/qc-dev-066-workbench-topbar.mjs`; successors `DEV-087`／`DEV-090`／`DEV-112`。Status: `Historical / Superseded by DEV-087/DEV-090/DEV-112 / Shared Mechanics Retained / No Separate Release Target`。舊三工作台 source 已退役；現行 canonical filter／pagination／history由DEV-087承接、Relation matrix由DEV-090承接、Drawing／Part三模式由DEV-112承接。歷史TB與screenshots僅作追溯，不得當作現行分母；successor contract／browser／aggregate才是current evidence。 |
| DEV-067 PDM 統一實體明細投影、審核全景與送審鎖定 | `.ai-doc/dev_task.md` (`DEV-067`); implementation authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` (`DEV-067 RD Implementation Contract`); architecture `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`; QA `.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`; data authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md`; relation/core/review/lock amendments `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`, `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md`, `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`, `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`. Status: `Local RD Implemented / Focused Contract + Query + PostgreSQL Concurrency + Authenticated Browser Matrix Passed / Production Release Gated`。三工作台使用同一composer與domain-owned projections；Drawing/Part一般surface依任務刪減，Relation full aggregate／Relation owner與review clauses已由DEV-090標為歷史取代；assigned reviewer仍僅在exact request/company scope內取得Drawing／Part scope。Feature flag default off；query budget、canonical lock order、isolated build、static contract/preflight與三入口／審核 owner route browser matrix已通過；browser evidence為18/18 cases、4 viewport、flag on/off、focus/keyboard/returnTo與console/network/5xx sweep。schema、production、deploy與release仍受 gate 管制。 |
| DEV-072 PDM 四工作台明細動作可發現性與鎖定提示 | `.ai-doc/dev_task.md` (`DEV-072`); authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`（2026-08-14 amendment）; scoped next-step exception `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`; Drawing lifecycle compatibility `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`; QA `.ai-doc/qa/qa-dev-072-pdm-action-discoverability-ai-real-operation-validation-plan-2026-08-14.md`; QC `.ai-doc/qc/qc-dev-072-pdm-action-discoverability-2026-08-14.md`. Status: `Local RD/QA/QC Complete / Human Confirmed / Production Release Gated`。Drawing／Part／Relation／Approval owner detail共用`pdm-entity-detail.v2` server action truth；applicable action固定可見，locked reason由hover／focus／touch取得，inapplicable與terminal mutation省略。Final AI Chromium run `DEV072-20260814T050039Z-113d57e2`為21/21、13 screenshots、0 unexpected error；403/409旁路資料不變，五種正向mutation exactly once，aggregate與isolated build通過；manifest含實際HEAD與scoped dirty/content SHA-256。 |
| DEV-073 狀態、責任與審核工作項一致性 CAPA | `.ai-doc/dev_task.md` (`DEV-073`); authority `.ai-doc/specs/SPEC-PDM-STATUS-ACTIONABILITY-CAPA-001-state-workitem-consistency.md`; QA `.ai-doc/qa/qa-dev-073-status-actionability-capa-validation-plan-2026-08-14.md`; QC `.ai-doc/qc/qc-dev-073-status-actionability-capa-2026-08-14.md`; evidence `output/qa/dev-073-status-actionability/`; related authorities `SPEC-PDM-STATUS-UX-004`、`SPEC-PDM-ENTITY-DETAIL-DRAWER-001`、`SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001`、`SPEC-PDM-APPROVAL-PLATFORM-001`. Status: `Local RD/QA/QC Complete / Human Confirmed / Production Release Gated`。A0005-M01與0.2／0.3／0.5已safe repair為effective `rd_controlled`，physical package／review evidence未變；三viewport顯示研發可用與建立新版次／歷史／返回，active inbox正確排除歷史；orphan review fail closed為負責人待確認並提供PDM管理者恢復提示。正式／staging資料、schema、permission與decision authority不在本輪。 |
| DEV-074 料號／圖號全生命週期 AI UI 真實操作驗證 | `.ai-doc/dev_task.md` (`DEV-074`); QA authority `.ai-doc/qa/qa-dev-074-pdm-complete-lifecycle-ui-real-operation-validation-plan-2026-08-15.md`; QC `.ai-doc/qc/qc-dev-074-pdm-complete-lifecycle-ui-real-operation-report-2026-08-15.md`; evidence `output/qa/dev-074-pdm-complete-lifecycle-ui/`; parent authorities `DEV-052/053/060/061/062/064/067/068/070/071/072/073`。Status: `Executed / QC Passed 58/58 / Historical Pre-DEV-087 Baseline / Local Isolated Only`。2026-08-15～16以真實rendered UI執行7個家族、58條in-scope journey，Blocked=0、open P0/P1=0；`B09`、`D15`、`E02`、`F08`與工程內容差異為當期Out of Scope。此結果只證明DEV-087前舊模型，不得替代DEV-087新增的67條UI-only lifecycle與11個triad gates。 |
| DEV-076 還原資料候選關聯自動投影與移轉對帳 | `.ai-doc/dev_task.md` (`DEV-076`); authority amendment `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md` § DEV-076; validation amendment `.ai-doc/qa/qa-dev-062-unified-part-relation-workbench-validation-plan-2026-08-10.md` § DEV-076；QC `.ai-doc/qc/qc-dev-076-candidate-relation-reconciliation-2026-08-17.md`；evidence `output/qa/dev-076-candidate-relation-reconciliation/DEV076-20260817-182941-staging-readonly/`；parents `DEV-062/064`。Status: `RD/QA/QC Complete / Authenticated Staging Read-only Passed / Production Release Gated`。Commit `89e8023a...` 已部署 staging revision `ai-pdm-stg-dev07689e802`；A0002/A0003/A0004 tree、matrix、API 與 zero-write hash對帳PASS，使用者不需手動轉換。Exact-commit local Chromium覆蓋1440/1024/390，live staging覆蓋authenticated data/UI/API/console；未執行production write/deploy/release。 |
| DEV-077 正式編號草稿作廢與 production lifecycle 收斂 | `.ai-doc/dev_task.md` (`DEV-077`, `RD Implementation Contract`); amended decision `.ai-doc/decisions/ADR-PDM-LIFECYCLE-ACTIONS-001-ui-vocabulary-and-backend-lifecycle.md`; amended authorities `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`, `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`, `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`; QA `.ai-doc/qa/qa-dev-077-official-numbering-obsolete-production-lifecycle-validation-plan-2026-08-18.md`; browser evidence `output/qa/dev-077-browser/dev-077-desktop.png`、`output/qa/dev-077-browser/dev-077-tablet.png`、`output/qa/dev-077-browser/dev-077-mobile.png`; parents `DEV-040`、`DEV-PDM-NUMBERING-004`、`DEV-PDM-LIFECYCLE-ACTIONS-001`。Status: `RD Implementation Ready / Human Confirmed / RD Implemented / Local-Staging Implementation Complete / Production Release Gated`。`HD-077-01..03` 已採用；server policy、A/B/C env gate、SQLite／PostgreSQL transaction contract、Idempotency-Key、snapshot、stable errors、no-migration判定已收斂；focused contract 12/12、gate 5/5、isolated API 14/14、PostgreSQL concurrency 17/17、authenticated browser 27/27、既有 API 23/23、numbering concurrency 32/32、approval platform 123/123、production-slice 34/34、typecheck／isolated build已完成。Production deployment／traffic／write smoke／rollback仍由 QA／DEV-032 release gate 管控。 |
| DEV-078 固定責任稱謂與六狀態 UI 投影 | `.ai-doc/dev_task.md` (`DEV-078`, Phase 2 RD Implementation Contract); amended authority `.ai-doc/specs/SPEC-PDM-STATUS-UX-004-human-status-projection.md` §18～§19; compatible CAPA amendment `.ai-doc/specs/SPEC-PDM-STATUS-ACTIONABILITY-CAPA-001-state-workitem-consistency.md` §7～§9; amended ADR `.ai-doc/decisions/ADR-PDM-STATUS-UX-004-task-driven-human-status-projection.md`; QA `.ai-doc/qa/qa-dev-078-responsibility-status-vocabulary-validation-plan-2026-08-18.md` §11; parents `DEV-055`、`DEV-073`; lifecycle dependencies `DEV-052`、`DEV-053`。Status: `Phase 1 + Phase 2 Local RD Implemented / Human Confirmed / Full Aggregate QC Passed / Production Release Gated`。Phase 2 visible vocabulary固定為六項；inventory為17 required source＋12 required tests＋`package.json`，共30 direct files，另有4 validation-only source、9 consumer files／13 badge points／5 filter points。shared presentation projector、query／history scope與aggregate prevention gates均已實作並通過；DEV-078 projection 42/42、contract 53/53、browser、parent regressions、typecheck與isolated build均PASS，evidence見SPEC §19.7與QA §11.3.1；不改schema、permission或write flow。 |
| DEV-079 圖號唯讀抽屜與全頁編輯工作區分流 | `.ai-doc/dev_task.md` (`DEV-079`, CAPA-corrected); primary authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`；QA `.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`；closure `.ai-doc/qc/qc-dev-115-qa-gate-convergence-2026-09-03.md`。Status: `Local RD/QA-QC Complete / Current Matrix 42 of 42 PASS / Closed`。Canonical routes、drawer zero-write、accepted-state invariant與controlled reconciliation evidence保留；不再列獨立actor/failure matrix待辦。 |
| DEV-080 全系統第一層狀態可見性與例外分層 | `.ai-doc/dev_task.md` (`DEV-080`); authority `.ai-doc/specs/SPEC-PDM-STATUS-UX-005-first-layer-status-visibility-policy.md`; QA `.ai-doc/qa/qa-dev-080-system-status-visibility-validation-plan-2026-08-19.md`; closure `.ai-doc/qc/qc-dev-115-qa-gate-convergence-2026-09-03.md`。Status: `Local QA-QC Complete 12 of 12 / Merged into DEV-087 and DEV-112 / Closed`。現行presentation authority由successors承接；歷史projection/browser evidence只供追溯，不再形成獨立派工或release owner。 |
| DEV-081 主管與系統管理員跨負責人編輯 | `.ai-doc/dev_task.md` (`DEV-081`); authority `.ai-doc/specs/SPEC-PDM-SUPERVISOR-EDIT-SCOPE-001-manager-admin-nonowner-edit.md`; QA `.ai-doc/qa/qa-dev-081-supervisor-nonowner-edit-scope-validation-plan-2026-08-19.md`; parents `DEV-052`、`DEV-060`、`DEV-062`、`DEV-067`、`DEV-079`; related `DEV-068`。Status: `Local RD Implemented / Human Confirmed / Focused QA Passed / Disposable Mutation QC Passed / Production Release Gated`。`R&D Manager`、`Admin`與`Engineer`可跨負責人編輯同公司Drawing／Part／Relation／BOM，並依action permission取消、撤回未決案、審核與發行；保留company、lifecycle／已決案鎖定、owner identity與audit actor，migration `040`補齊`rd_manager`發行權。Focused contract、typecheck、lint、isolated build、affected regressions、三角色 browser／API mutation matrix與Part三 viewport已PASS；最新 evidence=`output/qa/dev-081-mutation/DEV081-MUT-20260902T174802Z-b73b92b3/manifest.json`，disposable runtime cleanup、browser errors與failed responses均通過。正式環境 migration／deploy／release及未納入runner的完整 cancel／withdraw／review／release／OCR仍受獨立 gate。 |
| DEV-082 PDF OCR 跨來源版次整合與證據定位 | `.ai-doc/dev_task.md` (`DEV-082`, child of `DEV-068`); Current Phase authority `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md` §0.13; QA `.ai-doc/qa/qa-dev-068-drawing-recognition-validation-plan-2026-08-12.md` §9; QC `.ai-doc/qc/qc-dev-082-browser-pdf-ocr-2026-08-20.md`; related `DEV-035`、`DEV-079`。Status: `RD Implemented / Local QA-QC Complete / OCR-082-001..044 PASS / Production Release Gated`。§0.13以完整文字優先、自適應倍率及同一已載入PDF page proxy高解析crop取代固定3×二次放大預覽canvas；082-I 已實作 target/crop、direct high-res render、single yellow ring、LRU/recovery diagnostics，082-J runner 已補 039..044 斷言。isolated A0002 successor fixture 的 Chromium 1440／1024／390 已證明 `OCR-082-039..044` 全部 PASS、完整 `不鏽鋼SUS304`、coverage `1`、backing scale `2.5`、單一黃色鏡框與無外框螢光筆；最新 contract、repository、synthetic OCR、cross-DEV regression與gate共證44/44 PASS。不新增schema、OCR主機、API key、server OCR compute或第三方流量。 |
| DEV-083 料號／圖料唯讀抽屜與完整 URL 編輯工作區 | `.ai-doc/dev_task.md` (`DEV-083`, RD Implemented); authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` (`2026-08-20 DEV-083 RD Implementation Contract`); amended ADR `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`; compatible core `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md` §0B; QA `.ai-doc/qa/qa-dev-083-part-relation-readonly-drawer-fullpage-workspace-validation-plan-2026-08-20.md`; QC `.ai-doc/qc/qc-dev-072-pdm-action-discoverability-2026-08-14.md`; parents `DEV-062/067/079`; related `DEV-070/072/081`。Status: `RD Implemented / Focused Contract+API+Authenticated Browser PASS / Disposable Mutation PASS / Typecheck + Affected Lint + Isolated Build PASS / Latest completed aggregate 29/30 PASS with one accepted-superseded parent baseline / DEV-067 parent browser 18/18 PASS / DEV-072 accepted-superseded QC disposition recorded / QA-083-01～24 PASS / QA-083-24 Closed / Production Release Gated`。canonical routes、page frame、candidate／Part／Relation／review owner與drawer zero-write已落實；`qc:dev-083:contract`、`:api`、最新22-check authenticated browser與`qc:dev-083:mutation`已PASS。最新mutation=`output/qa/dev-083-mutation/DEV083-MUT-20260820T115907Z-a9063105/manifest.json`（31/31 result rows PASS，cleanup=removed），以disposable SQLite＋Chromium證實candidate lifecycle/recovery、Part variant、Part／Drawing／Relation Engineer owner/non-owner與Manager／Admin同公司正向、Manufacturing fail-closed、cross-company denial、Relation五種操作與reviewer `needs_info`／reject／approve、scope denial、snapshot drift與retry formalization的exactly-once/readback/audit；QA-083-11/12/13/17/18/19已閉合。另修正cancel payload邊界、Part editor server actionBar gate、審核 retry JSON content type與Part／Drawing same-company resource guard。證據：browser=`output/qa/dev-083-part-relation-fullpage-workspaces/DEV083-20260820T115715Z-6b9c5ec8/manifest.json`；completed aggregate=`output/qa/dev-083-aggregate/DEV083-aggregate-20260820T115712Z-15206e0d/manifest.json`（30 child／29 PASS／1 DEV-072 parent baseline FAIL，`accepted-superseded`）；DEV-072 bounded runner=`output/qa/dev-072-pdm-action-discoverability/DEV072-20260820T120228Z-4a4dff7c/run-manifest.json`保留cleanup與obsolete marker觀測；DEV-067 parent latest=`output/playwright/dev-067-unified-entity-detail/DEV067-20260820T120043Z-e58ce7cb/manifest.json`（18/18、browserErrors=0、failedResponses=0）。Part／Relation candidate、formal、legacy、unified與approval drawer全部zero-write；DEV-072舊action runner保留FK／cleanup與obsolete marker failure，現行DEV-079 contract 22/22、layout 3/3、recognition layout 3/3作replacement evidence，不誤報舊runner PASS；candidate唯一`/numbering/workspaces/[workspaceId]`，formal Part=`/parts/[partId]/workspace`，formal Relation=`/numbering/relations/[rootId]/workspace`，exact reviewer共用`/approvals/[requestId]`。只共用page mechanics與candidate editor，domain editor分離；Drawing不重構。無schema／permission／lifecycle／new write API／new flag；`qc-next-app-runner` readiness probe每次2秒可取消、DEV-072 legacy marker wait限縮5秒但保留舊expected；禁止GenericWorkbench、跨domain command runner、平行candidate URL與drawer/page雙寫。QA-083-24已由QC disposition關閉。 |
| DEV-068 圖面／CAD 全項辨識與人工確認入庫 | `.ai-doc/dev_task.md` (`DEV-068`, parent); child `DEV-082`; authority `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md`; QA `.ai-doc/qa/qa-dev-068-drawing-recognition-validation-plan-2026-08-12.md`; historical QC `.ai-doc/qc/qc-dev-082-browser-pdf-ocr-2026-08-20.md`與既有 DEV-068 baseline。Status: `Local RD/QA/QC Complete / OCR-082-001..044 PASS / Production Release Gated`。既有candidate、人工核對、impact、atomic formalization、A0005及PDF OCR抽取基線保留；DEV-035、DEV-068、DEV-079 affected regression、typecheck、affected lint、isolated build與DEV-082 gate均通過。production representative accuracy、正式檔案存取、migration、deploy與release仍受獨立 gate 管制。 |
| DEV-035 SolidWorks 原生屬性讀取與辨識診斷可視化 | `.ai-doc/dev_task.md` (`DEV-035 / DEV-CAD-001`); implementation authority `.ai-doc/specs/SPEC-PDM-SOLIDWORKS-METADATA-READER-001-native-property-extraction.md`（§0 Reopen Amendment與§0.4 Draft Population Amendment為現行authority）; QA `.ai-doc/qa/qa-dev-035-solidworks-native-metadata-reader-validation-plan-2026-08-19.md`; QC `.ai-doc/qc/qc-dev-035-a0002-real-repeatability-2026-08-28.md`; fixture expectation `.ai-doc/qa/fixtures/dev-035-a0002-property-expectations.md`; current evidence `output/qa/dev-035-a0002-repeatability/DEV035-A0002-REPEATABILITY-2026-08-28T06-49-41-924Z/manifest.json`; parent `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md`; worker/credential authorities `ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001`、`SPEC-PDM-GCP-SECRET-MANAGER-001`; relations `DEV-056`、`DEV-058`、`DEV-079`。Status: `Local RD/QA-QC Complete / Current Real A0002 Closure 21/21 PASS / Production Release Gated`。Canonical workspace正常「重新辨識」連續兩次以真實Document Manager reader讀取相同495749-byte／SHA-256來源，均為14 observations、八欄exact且兩份現行projection hash一致；DPAPI、real probe、exact-version heartbeat、completion gate、browser、FK、primary invariant與cleanup皆PASS。未儲存狀態、Add-in、CAD回寫、OCR、2D preview與production release仍排除。 |
| DEV-069 AI-PDM 預上線 GCP 降本與低成本 Staging | `.ai-doc/dev_task.md` (`DEV-069`, merged source); implementation authority `.ai-doc/specs/SPEC-PDM-GCP-COST-OPTIMIZATION-001-prelaunch-runtime-topology.md`; decision `.ai-doc/decisions/ADR-PDM-GCP-COST-OPTIMIZATION-001-prelaunch-firebase-hosting-zonal-micro.md`。Status: `Local RD/QC Closed / First-version Live Release Obligation Completed through DEV-032 / Closed`。本地topology與targeted QC保留；未來成本或staging架構調整須依新需求另立DEV，DEV-069不再是active release owner。 |
| DEV-070 審核清單共用 PDM 工作台骨架與精確返回 | `.ai-doc/dev_task.md` (`DEV-070`); implementation authority `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md` (`DEV-070 RD Implementation Contract`); shared mechanics `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md`; spatial/UI amendment `.ai-doc/specs/SPEC-UX-PDM-WORKBENCH-TOPBAR-001-unified-toolbar-muscle-memory.md`; QA `.ai-doc/qa/qa-pdm-approval-platform-validation-plan-2026-07-08.md` (`APW-001..028`); related detail authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` (`DEV-067`)。Status: `Local RD Implemented / Focused Contract + Query + Browser QC Passed / Full APW Matrix Pending / Production Release Gated`。已完成 shared PDM workbench mechanics、六來源 scoped/keyset list、signed bidirectional cursor、exact summary、owner/fallback/unavailable navigation、company predicate、sidebar consolidation與 focused contract/query/navigation/core/regression/typecheck/build/browser evidence；PostgreSQL runtime parity與完整 `APW-001..028` 仍受 gate 管制。無schema/migration、新dependency或env；未stage/commit/merge/PR/deploy/release。 |
| DEV-063 編號、圖號、料號與圖料根號使用者詞彙統一 | `.ai-doc/dev_task.md` (`DEV-063`); current SPEC amendment `.ai-doc/specs/SPEC-PDM-STATUS-UX-003-state-axis-vocabulary-and-header-help.md`; related authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`, `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`; ADR `.ai-doc/decisions/ADR-PDM-NUMBERING-IDENTITY-VOCABULARY-001-stored-label-rewrite.md`; QA `.ai-doc/qa/qa-dev-063-numbering-vocabulary-rewrite-validation-plan-2026-08-11.md`. Status: `RD Implementation Ready / Human Confirmed / RD Not Started / Production Release Gated`。使用者已確認 `1C / 2C / 3B / 4A / 5C`；本 phase 不要求稽核證據保存，5C 直接納入人類可讀文字改寫與不可變資料顯示投影，raw audit／snapshot 不覆寫，不改 machine code、ID、hash、enum、權限、API shape 或 authority。2026-08-12 追加：user-facing `主根號` 改為 `圖料根號`，`同主根號料號` 改為 `同根料號`；底層 `reserved`／`candidate`／`official`、舊 query 與資料 authority 保留。 |
| DEV-061 圖號／料號檔案歸屬、送審必備檔與 3D 內容共用 | `.ai-doc/decisions/ADR-PDM-FILE-OWNERSHIP-001-contextual-files-and-3d-content-reuse.md`; `.ai-doc/specs/SPEC-PDM-FILE-OWNERSHIP-001-contextual-drawing-part-files-and-3d-reuse.md`; `.ai-doc/qa/qa-dev-061-pdm-file-ownership-and-3d-reuse-validation-plan-2026-08-10.md`; `.ai-doc/qa/qa-dev-061-ai-real-operation-validation-plan-2026-08-10.md`; `.ai-doc/qa/DEV-061-real-operation-evidence-2026-08-10.md`; `.ai-doc/dev_task.md` (`DEV-061`)。Status: `Local RD Implemented / Focused QA-QC Passed / Production Release Gated`。圖號只放受控版次檔，料號保留精簡且不收合的文件清單；每次首版／進版 hard-require 本次上傳 `.SLDDRW` + `.SLDPRT/.SLDASM`，相同 3D bytes 在 company/owner scope 內自動共用 canonical asset。既有無引用圖號一般／參考附件只可依 dry-run、protected reference scan 與 release gate 清理。 |
| Task-driven human status projection, six-state UI vocabulary, viewer actionability and R&D/production availability scope | `.ai-doc/specs/SPEC-PDM-STATUS-UX-004-human-status-projection.md` (`DEV-078` Phase 2 authority §19); `.ai-doc/decisions/ADR-PDM-STATUS-UX-004-task-driven-human-status-projection.md`; `.ai-doc/qa/qa-pdm-human-status-projection-validation-plan-2026-08-06.md`; `.ai-doc/qa/qa-dev-078-responsibility-status-vocabulary-validation-plan-2026-08-18.md` §11; `.ai-doc/qc/qc-dev-055-human-status-projection-2026-08-06.md`; `.ai-doc/dev_task.md` (`DEV-055`, `DEV-078`). DEV-055 status: `Local RD Implemented / QA-QC Passed / Production Release Gated`；DEV-078 Phase 1＋Phase 2：`Local RD Implemented / Human Confirmed / Full Aggregate QC Passed / Production Release Gated`。現行第一層可見語彙與exact file inventory以§19為authority；Phase 2 browser／aggregate evidence見SPEC §19.7與QA §11.3.1。 |
| System-wide first-layer status visibility and exception hierarchy | `.ai-doc/specs/SPEC-PDM-STATUS-UX-005-first-layer-status-visibility-policy.md`; `.ai-doc/qa/qa-dev-080-system-status-visibility-validation-plan-2026-08-19.md`; `.ai-doc/decisions/ADR-PDM-STATUS-UX-004-task-driven-human-status-projection.md` (`DEV-080 amendment`); `.ai-doc/dev_task.md` (`DEV-080`)。此authority只治理presentation visibility，不合併13條資料軸、不改六狀態primary、actionability、permission或lifecycle。`缺製造圖`等阻擋留第一層，`關聯完整`等正常完成訊號預設降層；hover必須同時有focus/click/touch/Escape替代。 |
| Phase 1 native SolidWorks preview auto-orchestration follow-up | `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md`（2026-08-19 Phase 1E authority）; `.ai-doc/decisions/ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-worker-derivative-boundary.md`; `.ai-doc/qa/qa-pdm-sw-native-preview-worker-validation-plan-2026-07-06.md`（Phase 1E matrix）; `.ai-doc/dev_task.md` (`DEV-056`)。Status: `RD Implementation Complete / Local E2E Verified / P0 / Local Only / Production Release Gated`。舊A0002 `drawing_pdf/queued`／2D `not_configured`僅保留為reopen baseline；現行A0002已由dedicated 2D worker以`native_thumbnail_png` claim並產生current-hash `image/png`，heartbeat `solidworks_2d_preview_png` ready，三viewport browser gate通過，且PNG以image renderer置中填滿預覽舞台。Evidence：`output/qa/dev-056-2d-preview/20260819132108/`、`output/qa/dev-056-2d-preview/20260819135345-browser/`。Phase 2 PDF、interactive 3D、broader `.SLDASM`與production rollout仍排除。 |
| Google Secret Manager authority and SolidWorks 2D worker credential integration | `.ai-doc/specs/SPEC-PDM-GCP-SECRET-MANAGER-001-solidworks-worker-credential.md`; `.ai-doc/qa/qa-pdm-gcp-secret-manager-solidworks-worker-validation-plan-2026-08-07.md`; `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`; `.ai-doc/dev_task.md` (`DEV-058`). Status: `RD Implementation Ready / Human Confirmed / RD Not Started / Production Release Gated`. This intentionally replaces the old Supabase Vault provider direction while retaining generic settings lifecycle/redaction rules. Current executable boundary is local provider/schema/lifecycle/broker/readiness/QC only; live GCP resource/IAM/deploy/release is excluded. |
| Simplified drawing detail workcard, shared `DrawingWorkspaceDrawer`, state-driven CTA hierarchy and discoverable secondary actions | `.ai-doc/dev_task.md` (`DEV-057`); authoritative UI contract `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`; QA/evidence `.ai-doc/qa/qa-pdm-entity-detail-drawer-validation-plan-2026-07-09.md`, `output/qa/pdm-entity-detail-drawer-ai/20260808021459-single-workspace-recheck/`; related authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`, `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`, `.ai-doc/specs/SPEC-PDM-STATUS-UX-004-human-status-projection.md`. Status: `Local RD Implemented / QA-QC Passed by DEV-059 / Commit Pending / Production Release Gated`. A0005 正式圖號抽屜保留為唯一現行視覺基準；候選與審核 placement依2026-08-19決策由DEV-079／DEV-087 current contract承接，DEV-057原始placement evidence僅作歷史追溯；API、資料與審核命令契約仍保留。 |
| Candidate bundle submit confirmation modal local-close, reload/history/bfcache/runtime recovery and AI real-operation validation | `.ai-doc/specs/SPEC-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001.md`; `.ai-doc/qa/qa-pdm-candidate-bundle-submit-modal-runtime-recovery-validation-plan-2026-08-09.md`; `.ai-doc/qa/DEV-059-real-operation-evidence-2026-08-09.md`; `.ai-doc/dev_task.md` (`DEV-059`, child development point of `DEV-057`). Status: `Local RD Implemented / Focused AI QA-QC Passed / Disposable Mutation Passed / Commit Pending / Production Release Gated`; parent `DEV-057`已恢復本機QA/QC完成。Current evidence covers same-route dynamic root-cause reproduction, local UI lifecycle/recovery, focused regression, AI real browser、isolated flow/integration與disposable mutation/cleanup；`productionConnected=false`、`productionWrites=false`、`cleanupStatus=removed`。cloud/production/deploy/release remain unauthorized。 |
| Revision release gate, minor/major lifecycle policy and server-created suggested revision snapshot | `.ai-doc/specs/SPEC-PDM-REVISION-POLICY-002-release-gate-and-suggestion-engine.md`; `.ai-doc/qa/qa-pdm-revision-policy-release-gate-validation-plan-2026-07-17.md`; `.ai-doc/dev_task.md` (`DEV-050`) |
| Reservation-to-first-drawing revision timing UX, rowVersion display, publication-gated first drawing CTA, implementation and QA/QC evidence | `.ai-doc/specs/SPEC-PDM-REVISION-TIMING-UX-001-reservation-first-drawing-revision-entry.md`; `.ai-doc/qa/qa-pdm-revision-timing-ux-validation-plan-2026-07-18.md`; `output/playwright/dev051-reservation-revision-timing-ux/`; `.ai-doc/dev_task.md` (`DEV-051`) |
| Efficiency-first reservation, candidate first-drawing, bundle review and approval auto-finalization with additive adoption of existing production reservations | `.ai-doc/specs/SPEC-PDM-NUMBER-LIFECYCLE-SIMPLIFICATION-001-efficiency-first-bundle-flow.md`; `.ai-doc/decisions/ADR-PDM-NUMBER-LIFECYCLE-SIMPLIFICATION-001-additive-adoption-and-auto-finalization.md`; `.ai-doc/qa/qa-pdm-number-lifecycle-simplification-validation-plan-2026-08-03.md`; `.ai-doc/qc/qc-dev-052-number-lifecycle-simplification-2026-08-04.md`; `.ai-doc/dev_task.md` (`DEV-052`). Status: `Phase 1A-1D Independent Local QC Passed / Production Release Gated`。2026-08-15 human decision新增唯一使用者路徑：所有preformal／nonterminal舊保留號在開發階段即只投影到「首版準備」，不得顯示legacy adoption、舊審核、補登、復原、整併或對帳過程；來源state／approval／reason／owner保留為server/admin evidence，正式／發布／terminal仍依真實狀態。production另受全量reservation-ID gate約束：每筆恰好映射一次，unmapped/duplicate/renumbered/source-hash-changed全為0才可activation。V2仍在production mutation allowlist之外，未執行production migration/deploy/release。 |
| Human-confirmed single drawing workbench that removes the `圖號總表／保留號` page split while preserving separate candidate/master/revision/approval authority and all existing formal drawing-management capabilities | `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`; `.ai-doc/decisions/ADR-PDM-UNIFIED-DRAWING-WORKBENCH-001-read-projection-and-source-context.md`; `.ai-doc/qa/qa-pdm-unified-drawing-workbench-validation-plan-2026-08-04.md`; `.ai-doc/qc/qc-dev-053-unified-drawing-workbench-2026-08-04.md`; `.ai-doc/dev_task.md` (`DEV-053`). Status: `Phase 1H Independent Local QC Passed / Commit Pending / Production Release Gated`。Phase 1F 92/92證據保留為歷史基線；Phase 1H AI QA與獨立QC各59/59，真實Chromium、TypeScript、30檔scoped lint、isolated build、Supabase mirror 76/76及approval-platform 126/126通過。Fresh flow沒有legacy submission／永久task／notification，terminal後transient graph清除而正式package/files/三料scope保留；DEV-054持續為受保護並行任務。 |
| Current DEV-053 Phase 1G one-drawing/multi-part batch revision scope, atomic release and legacy-data compatibility | `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`; `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`; `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md`; `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`; `.ai-doc/dev_task.md` (`DEV-053 Phase 1G`). Status: `Multi-Part Local RD / AI QC Passed / Commit Pending / Production Migration & Release Gated`. A0005-M01 defaults P01/P02/P03 selected, permits a non-empty subset, creates one submission/shared attachment package, freezes `submission_part_scopes`, and releases all scoped parts atomically. Existing submissions/reservations are not backfilled; PostgreSQL/Supabase 025 exists only as a local additive artifact. Confirmed-impact multi-part remains fail closed pending per-old-part replacement mapping. DEV-054 remains protected. |
| Current DEV-053 Phase 1H single lifecycle and approval-authority convergence | `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md` (`0.10`); `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`; `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-003-drawing-revision-lifecycle-only-retention.md`; `.ai-doc/qa/qa-pdm-unified-drawing-workbench-validation-plan-2026-08-04.md` (`9G`); `.ai-doc/qc/qc-dev-053-unified-drawing-workbench-2026-08-04.md` (`18`); `.ai-doc/dev_task.md` (`DEV-053 Phase 1H`). Status: `Local Development Closed / AI QA + Independent QC Passed / Production Activation Owned by DEV-032`. Target `2-1-1-0` is implemented and independent run `DEV053-PHASE1H-20260806-134417` passed 59/59 with production connection/write false and cleanup removed。Live adoption/migration、flag activation、deploy與release仍未授權，只由DEV-032承接；DEV-050 policy與DEV-054 protected scope不變。 |
| Five-year Google Cloud ERP platform, IAM, Cloud SQL Taiwan, storage and ontology authority | `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`; `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`; `.ai-doc/qa/qa-pdm-erp-google-cloudsql-platform-validation-plan-2026-07-13.md` |
| RD supervisor multi-level review and closed `HD-6` / `HD-7` / `HD-8-1..4` decisions | `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-document-review-2026-07-13.md` |
| DEV-046 Phase 2B local Firebase BFF implementation and QC evidence | `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-implementation-2026-07-13.md`; `.ai-doc/qc/qc-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-report-2026-07-13.md` |
| DEV-046 Phase 2B Cloud SQL admin bootstrap and live migration evidence | `output/dev-046-live-migration/execution-summary.json`; `output/dev-046-live-migration/execution-summary.md` |
| DEV-046 staging Firebase Hosting entrypoint, targeted Cloud Run plan/apply and runtime smoke | `output/dev-046-firebase-hosting/deployment-summary.json`; `output/dev-046-firebase-hosting/plan-summary.json`; `output/dev-046-firebase-hosting/runtime-smoke.json` |
| DEV-046 application artifact provenance and local dirty-candidate evidence | `output/dev-046-artifact-provenance/report.json`; `output/dev-046-artifact-provenance/local-candidate-smoke.json` |
| DEV-032 production release gate pre-build, source-boundary, commit-plan and production-target preflight evidence | `.ai-doc/reports/pm/pm-dev-032-production-release-gate-preflight-2026-07-15.md`; `.ai-doc/reports/pm/pm-dev-032-source-boundary-classification-2026-07-15.md`; `.ai-doc/reports/pm/pm-dev-032-release-source-manifest-2026-07-15.md`; `output/dev-032-release-source/manifest.json`; `output/dev-032-release-source/commit-plan.json`; `output/dev-032-production-target-preflight/report.json` |
| DEV-032 production activation seed / access policy / restore gate package | `config/platform/clean-production-seed.template.json`; `config/platform/production-activation-checklist.template.json`; `config/platform/production-activation-evidence.json`; `.ai-doc/runbooks/runbook-dev-032-production-canary-restore-reconciliation-2026-07-15.md`; `.ai-doc/runbooks/runbook-dev-032-production-activation-2026-07-15.md`; `.ai-doc/reports/pm/pm-dev-032-production-gate-package-2026-07-15.md`; `output/dev-032-production-live-readback/report.json`; `output/dev-032-production-slice-activation/github-f70c8982-release-evidence.json`; `output/dev-032-production-activation-readiness/historical-activation-closure-hotfix-1936e93d.json`; `output/dev-032-production-activation-readiness/report.json`; `scripts/capture-dev-032-production-live-readback.mjs`; `scripts/generate-dev-032-production-activation-readiness.mjs`; `scripts/qc-dev-032-release-gate-package.mjs`; `scripts/qc-dev-032-production-activation-checklist.mjs`; `scripts/qc-dev-032-production-activation-readiness.mjs` |
| DEV-032 Gate A-E canonical production execution sequence | `.ai-doc/dev_task.md` (`DEV-032`); A=config/plan review, B=resource apply, C=clean seed/restore/reconciliation, D=immutable zero-traffic deploy/Level 4, E=Product Owner GO/explicit traffic promotion/canonical smoke |
| DEV-046 initial staging Admin principal bootstrap proposal, readback, access rollback and disposable PostgreSQL evidence | `output/dev-046-staging-principal-bootstrap/manifest.json`; `output/dev-046-staging-principal-bootstrap/report.md`; `output/dev-046-staging-principal-bootstrap/shadow-report.json` |
| DEV-046 employee-number login alias local implementation and QC evidence | `.ai-doc/reports/rd/rd-dev-046-employee-login-alias-local-slice-2026-07-13.md`; `.ai-doc/qc/qc-dev-046-employee-login-alias-local-slice-2026-07-13.md` |
| DEV-046 employee privacy notice and acknowledgement local implementation/QC | `.ai-doc/specs/SPEC-PDM-EMPLOYEE-PRIVACY-NOTICE-001-pilot-notice-and-acknowledgement.md`; `.ai-doc/reports/rd/rd-dev-046-privacy-notice-acknowledgement-local-slice-2026-07-13.md`; `.ai-doc/qc/qc-dev-046-privacy-notice-acknowledgement-local-slice-2026-07-13.md` |
| Internal-pilot account lifecycle and security console | `.ai-doc/specs/SPEC-PDM-ACCOUNT-LIFECYCLE-001-admin-account-security-console.md`; `.ai-doc/qa/qa-pdm-account-lifecycle-validation-plan-2026-07-12.md`; `.ai-doc/qc/qc-pdm-account-lifecycle-report-2026-07-13.md` |
| ERP-ready AI_PDM Phase 1-3 boundary, identity decisions and evidence | `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-001-integration-ready-boundary.md`; `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-002-shared-identity-governance.md`; `.ai-doc/specs/SPEC-PDM-ERP-MODULE-FOUNDATION-001-platform-contract.md`; `.ai-doc/reports/rd/rd-pdm-erp-module-foundation-phase1-3-report-2026-07-12.md`; `.ai-doc/qc/qc-pdm-erp-module-foundation-report-2026-07-12.md` |
| Pre-deploy local development completion audit | `.ai-doc/reports/pm/pm-predeploy-development-completion-audit-2026-07-10.md` |
| Completed DEV / gate evidence index | `.ai-doc/archived/completed-dev-index-2026-06.md`; `.ai-doc/archived/completed-dev-index-2026-07.md` |
| Archive policy and snapshots | `.ai-doc/archived/README.md` |
| Requirements and design specs | `.ai-doc/specs/` |
| Architecture decisions | `.ai-doc/decisions/` |
| QA plans | `.ai-doc/qa/` |
| RD implementation reports | `.ai-doc/reports/rd/` |
| QC and evidence reports | `.ai-doc/reports/qc/`, `.ai-doc/qc/` |
| PM handoff / release / governance reports | `.ai-doc/reports/pm/` |
| Runbooks | `.ai-doc/runbooks/` |

Historical snapshots:

- `.ai-doc/archived/dev_task_before_archive_sweep_2026-07-09.md`
- `.ai-doc/archived/dev_task_before_pm_governance_restructure_2026-06-30.md`
- `.ai-doc/archived/documentation_map_before_pm_governance_restructure_2026-06-30.md`
- `.ai-doc/archived/dev_task_legacy_before_pm_cleanup_2026-06-16.md`
- `.ai-doc/archived/report-path-index.md`

## 2. Current Dispatch Status / Non-Executable Work

Current dispatch rule:

- No local product DEV is automatically executable from this section. The authoritative PM dispatch entry is `.ai-doc/dev_task.md` Section `目前派工任務清單`.
- `DEV-PDM-ERP-MODULE-FOUNDATION-001` / `DEV-044` Phase 1-3 is complete locally with QC evidence. Phase 4 ERP shell and all production IAM/migration/release work remain unexecuted; no phase may modify ProJED.
- `DEV-PDM-ACCOUNT-LIFECYCLE-001` / `DEV-045` Phase 1 and Phase 2 local slice are complete locally with QC evidence. It adds the consolidated 「帳號與權限」 settings area, Admin account list/detail, lifecycle, identity status, global session revoke, provider-managed recovery handoff, self-service session/device visibility, one-time password reset compatibility and role time-window enforcement without starting live Firebase Auth / Identity Platform/MFA/provider/release work.
- First-version production release is complete. Production authority is Firebase Hosting → Cloud Run → Cloud SQL PostgreSQL; the first-version file workflow remains fail-closed and Supabase remains retired. `DEV-032 Gate A-E` closed with current candidate-bound evidence on 2026-09-03. Future source, migration, scope or authority changes require a new release capsule; DEV-046 Phase 3B+ remains future scope.
- 2026-08-11 DEV-032 production evidence reconciliation is retained as historical release evidence: target preflight/live readback, Cloud Run, Cloud SQL, backup/PITR/deletion protection, private restore, principal, migration/reconciliation and production-slice checks passed for its exact artifact. Its prior authenticated Level 4 remains historical and cannot satisfy a newer candidate. The active A9 is now `A9-production-go-no-go`; named-user Wave 0 and waiver fields are retired. Evidence lives in `config/platform/production-activation-evidence.json`, `output/dev-032-production-live-readback/report.json`, `output/dev-032-production-slice-activation/github-f70c8982-release-evidence.json` and `output/dev-032-production-activation-readiness/report.json`.
- 2026-08-26 DEV-032 current PDM candidate boundary: historical Gate C and separate-target restore cover 18 migrations only. The current proposal contains 47 ordered migrations with manifest SHA-256 `27c4d4e6cb85a95b8b63d0fceb9b1b505177fd1880b6f61dc1097e93651ee81f`; masked formal-data transport and disposable PostgreSQL formal-ledger rehearsal pass. Authenticated read-only Cloud SQL discovery now proves the production source is private/RUNNABLE with automated backup, PITR and deletion protection enabled; successful automated backup `1787680800000` completed at `2026-08-25T20:35:02.233Z`, within 48 hours. The historical restore target `ai-pdm-prod-restore-20260716a` now returns 404 and no longer exists, so `output/dev-032-cloudsql-backup-readiness/report.json` remains fail-closed only for a new separate restore target and exact-manifest native backup restore/apply/rerun/reconciliation evidence. The 18-version history must not satisfy this candidate. No production mutation, deploy or activation was performed.
- 2026-08-11 branch predeploy verification: `qc:full` passed 42/42 steps and `qc:industrialization` passed 41/41 steps, including isolated dev and standalone production API/UI/file-integrity execution; target preflight passed 16/16, activation readiness passed 18/18, and the dependency audit reported zero vulnerabilities. These are historical exact-artifact results. Current readiness remains blocked by any missing current-release Level 4, zero-open-P0/P1, rollback, Product Owner GO or exact promotion evidence; named-user Wave 0 is no longer requested.
- 2026-07-15 follow-up staging deploy: AI_PDM no longer starts its own TOTP enrollment for Google Workspace users. The user also deferred Google Workspace admin-side 2-Step Verification for the initial 3-person internal pilot, so staging now allows verified Firebase `google.com` sign-in plus configured Workspace domain (`jenfu.com.tw`) as an explicit AAL1 pilot exception via `PDM_ALLOW_GOOGLE_WORKSPACE_AAL1_PRIVILEGED=true`; `PDM_TRUST_GOOGLE_WORKSPACE_MFA=false` because Workspace 2SV is not yet enforced. Deployed Cloud Run revision `ai-pdm-stg-00007-cam`, image `sha256:c677ab0822328944c304afc17877963f611f010c972400fed838ce5153d1818c`, 100% traffic; rollback target is `ai-pdm-stg-00005-4xp`.
- 2026-07-15 privacy acknowledgement staging hotfix: fixed the Google sign-in -> employee privacy acknowledgement handoff that lost the session across Firebase Hosting/Cloud Run rewrite and left `/privacy/acknowledgement` at "確認工作階段已失效". Root cause: Firebase Hosting only forwards the reserved `__session` cookie to Cloud Run, while the app previously relied on `pdm_session`. The fix writes both `__session` and `pdm_session`, reads `__session` first for Firebase Hosting, uses `NextResponse.cookies.set()` and a 200 body-code `privacy_ack_required` login handoff while protected BFF APIs still fail closed with the privacy 428 gate until acknowledgement. Evidence: privacy QC 20/20, Phase 2B QC 15/15, employee alias QC 21/21, TypeScript, isolated build, local container smoke, candidate and official staging `/login` + `/api/auth/mode` + unauth privacy API gate, and browser smoke with no TOTP enrollment or material runtime failure. Human Google-account acknowledgement retest subsequently passed; production remains untouched.
- 2026-07-15 dashboard PostgreSQL compatibility staging hotfix: after human login succeeded through `https://jenfu-ai-pdm-stg-361825.web.app`, dashboard startup showed 500s on `/api/submissions`, `/api/lifecycle/controlled-history`, `/api/notifications` and `/api/approvals/inbox`. Cloud Run stderr showed Postgres parameter type inference `42P08` in `listSubmissions` plus a notification aggregate `GROUP BY` incompatibility. Current staging Cloud Run revision is `ai-pdm-stg-00015-tim`, image `sha256:9a6ba6dd1d2c6e2266ee477e4014c4378d36e95107990f30c3bf2dd29b34138b`, 100% traffic. Evidence: TypeScript, isolated build, DEV-046 privacy QC 20/20, Phase 2B QC 15/15, employee alias QC 21/21, candidate and official staging `/login` + `/api/auth/mode` + unauth privacy API gate. Authenticated dashboard API retest is the remaining field confirmation for this specific hotfix; rollback target is `ai-pdm-stg-00013-vev`.
- Employee privacy notice and UI contract: `.ai-doc/specs/SPEC-PDM-EMPLOYEE-PRIVACY-NOTICE-001-pilot-notice-and-acknowledgement.md`; machine-readable contract: `config/platform/employee-privacy-notice.template.json`. Pilot v1.0 is company-approved and becomes effective on staging opening; minimum official-number/non-reuse records are permanent, while closed/cancelled drafts and operation audit are retained for three years. Immutable version/hash, activation acknowledgement, permanent employee access, protected BFF recheck and read-only Admin evidence are locally implemented and QC-accepted. Actual staging effective timestamp, Cloud SQL migration and provider-backed Google/non-Google evidence remain live gates.
- The package entries below are current implementation context, protected evidence, or read-order guidance. They must not override `dev_task.md` status symbols, stop conditions, release gate wording, or external-evidence blockers.
- Documentation-only governance work remains allowed when scoped to `.ai-doc/dev_task.md`, `.ai-doc/documentation_map.md`, `.ai-doc/archived/`, or the current PM audit report.
- `DEV-PDM-NUMBER-STATE-FLOW-001` / `DEV-048` is `Phase 1E P0 QC Passed / Local Product Integration Complete / Local Only`. Phase 1A-1D local QC passed, and Phase 1E P0 repaired the post-048 create-numbering managed naming, drawing-need guidance and warning-only duplicate-check gap inside DEV-048, not a new DEV. Do not change v3 numbering, `000` universal number behavior, or M/R purpose-code design in this phase. G8/G9 live provider/staging/release remain unexecuted. `HD-048-01..03` are closed by human decisions `1C / 2C / 3C`. Read the package before changing numbering, draft, approval/publication, status, sidebar, transfer or handoff behavior.
- `DEV-PDM-REVISION-POLICY-002` / `DEV-050` is Phase 1A/1B implemented locally with focused QC passed. It intentionally amends lifecycle semantics so minor revisions can remain controlled RD/design-change/history records but cannot become production-effective `Released`; Phase 1A creates server-derived suggestion responses and stores them in submission snapshots, Phase 1B blocks minor `Released` in final approval, retry-release and release workflow paths, and Phase 1C emergency-use lanes are deferred. Read this package before changing revision suggestion, approval, retry-release, release workflow, current/latest computation, conditional-use/trial use or production handoff behavior.
- `DEV-PDM-REVISION-TIMING-UX-001` / `DEV-051` is locally implemented with QA/QC passed. It removes raw reserve-row `v{rowVersion}`, labels audit metadata as `系統紀錄版本`, adds a server-derived first-drawing suggestion preview, and keeps the `建立首版圖面` CTA disabled until publication promotes the candidate drawing to formal master data. The preview uses the route's read-only GET interface so it remains available inside the official-numbering production slice without widening mutation allowlists; formal `/numbering/revisions` handoff remains disabled while that slice is enforced. Outside the slice, after promotion the CTA opens `/numbering/revisions` with `rd_workspace` context; the workbench recomputes the central `DEV-050` suggestion and preserves manual edits. No reservation revision field, schema migration or emergency-use lane was added. Read this package and its browser evidence before changing reserve-number row labels, revision-preparation copy, CTA authority gating, or revision workbench prefill/handoff.

Implemented / protected context:

- `DEV-PDM-ACCOUNT-LIFECYCLE-001` / `DEV-045`: Phase 1 local implementation and QC passed on 2026-07-13; Phase 2 provider-managed recovery handoff/session visibility local slice passed on 2026-07-14. `/settings/accounts` is the consolidated Admin-facing 「帳號與權限」 area with tabs for 帳號管理、邀請新帳號、角色與權限、異動紀錄. Account management covers list/detail, suspend/reactivate/offboard/return-to-work, identity enable/disable, global session revoke and Admin-issued one-time password reset through `/account-recovery`. `/account/security` covers current account security, session/device visibility and revoking other sessions; provider recovery handoff uses a generic response and does not create AI_PDM-owned reset tokens. Local bootstrap evidence now has `jedchang0308@jenfu.com.tw` as the only active Admin; demo users are offboarded, the database backup exists and integrity is `ok`. The requested `1655` was not stored because it violates the 10-character minimum; a 24-hour one-time recovery request was created and its raw token is intentionally absent from documentation. This is local managed-auth state, not production Firebase reprovisioning. Production deploy, live migration, provider pointer, live Firebase Auth / Identity Platform/MFA, merge, PR, rollback and production smoke remain unauthorized.

- `DEV-PDM-ERP-MODULE-FOUNDATION-001` / `DEV-044`: Phase 1-3 local implementation and QC passed on 2026-07-12. Server-derived actor/company command boundaries protect selected numbering/draft mutations; command receipts and transactional outbox are additive across SQLite/PostgreSQL/Supabase with RLS/default-deny; provider-neutral principal/organization mappings preserve PDM IDs and carry platform IDs in evidence; guarded collision tooling passed against a copied local database with 5 users, 2 companies and zero collisions. The original Supabase Auth target is superseded by `DEV-046`; current target governance is Firebase Auth / Identity Platform plus `Person/Identity/Organization/Membership/RoleAssignment`, Admin/Approver MFA and central suspension/session revocation. This is not a provider cutover or production release. ProJED was not modified.

- `DEV-PDM-APPROVAL-PLATFORM-001`: Phase 1A-1B local implementation, Phase 1C-A reviewer entrypoint consolidation, Phase 1C-B legacy reviewer page convergence and Phase 1C-C drawing object pending-review projection complete; transitional adapters, friendly-route delegation and guarded migration dry-run/apply tooling present; release/live migration not authorized. 2026-07-08 architecture decisions: launch timing is not urgent, stability is preferred, and full-system approval platformization should be done before launch. ADR 002 selected additive `approval_platform_*` v2 tables. Local implementation added platform schema, repository/service, `/api/approvals/*`, `/approvals`, legacy adapters including drawing revision impact reviews, friendly decision routes delegating through the platform facade, focused QC, guarded migration dry-run/apply self-test, build and browser evidence. Phase 1C-A makes `審核工作台` the single primary reviewer approval sidebar entry, adds a reviewer-role/company-scoped pending badge, and exposes status/domain/action filters with URL query deep links; Phase 1C-B redirects `/numbering/approvals`, `/bom/reviews` and `/numbering/change-reviews` into equivalent workbench filter states with compatibility messages; Phase 1C-C projects pending drawing revision impact reviews onto the affected drawing number, drawing detail and attachment revision/history rows as compact read-only cues with reviewer deep links. 2026-07-09 system drawer, numbering and lifecycle QC governance was aligned so `/numbering/approvals` and `/bom/reviews` are verified as legacy redirects into canonical `/approvals`, not as stale independent reviewer pages. Production deploy/cutover, Supabase live migration, direct data repair/deletion, merge, PR, rollback and release artifacts are not authorized. Read `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`, `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-001-shared-core-domain-handlers.md`, `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-002-v2-platform-tables.md` and `.ai-doc/qa/qa-pdm-approval-platform-validation-plan-2026-07-08.md`.

- `DEV-PDM-UNIFIED-ENTITY-DETAIL-REVIEW-001` / `DEV-067`: `Local RD Implemented / Focused Contract + Query + PostgreSQL Concurrency + Authenticated Browser Matrix Passed / Production Release Gated`。已落地 `UnifiedPdmEntityDetailDrawer`、Drawing/Part/Relation/Review projections、server policy/read facade、request-scoped receipt、review media scope、active-review mutation guards、ownerHref與safe returnTo；`/approvals` enabled path只提供 inbox並導向 owner route。Evidence包含SQLite查詢預算、disposable PostgreSQL row-lock interleavings、isolated build 125/125、affected lint/diff check，以及真實 Chromium 4 viewport × 3 owner entrypoint、review owner route、shared preview、a11y/overflow、focus restore、keyboard、close/Escape/returnTo與flag on/off。schema、production/staging、merge/PR/deploy/release仍gated；詳見 `.ai-doc/dev_task.md` (`DEV-067`)、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`、`.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`及 browser manifest。

- `DEV-PDM-DETAIL-ACTION-DISCOVERABILITY-001` / `DEV-072`: `Local RD/QA/QC Complete / Human Confirmed / Production Release Gated`。DEV-067單一composer已升級為`pdm-entity-detail.v2` server action truth，固定capability/action resolver、stable IDs/group/order、nullable唯一primary、typed execution、focusable low-tone locked control、hover/focus/touch reason與fixed action slot均已落地；不適用、跨domain、terminal mutation在payload/DOM省略。Final AI Chromium run 21/21，403/409 direct bypass資料不變，submit/withdraw/needs-info/reject/approve各exactly once，四viewport、cleanup、DEV-067 regressions、typecheck及isolated build均PASS。無schema/migration、新permission/API/flag/dependency；production release仍gated。

- `DEV-PDM-NUMBERING-004`: Implemented / local verification passed for Phase 1-3; release not authorized. Object-context root/drawing/part entrances now support adding `M02/R01`, adding `P02`, requesting obsolete for root/drawing/part, root obsolete impact preview plus aggregate approval package, and `/numbering/request` `既有主根號追加` fallback. APP feedback follow-up also adds draft-only `刪除草稿`, cancellable add drawing/part dialogs, `新增相關資料` wording instead of `接續操作`, and root-owned part naming with no editable 料號/圖號 level 品名 in add flows. Verified with `tsc`, lint, build, focused QC 44/44, isolated API smoke 10/10 and browser screenshots. Production deploy, Supabase live cutover, provider pointer change, direct data repair/deletion, merge, PR, rollback and release artifacts remain not authorized. Read `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`, `.ai-doc/qa/qa-pdm-numbering-004-contextual-entrypoints-validation-plan-2026-07-08.md` and `.ai-doc/qc/qc-pdm-numbering-004-contextual-entrypoints-report-2026-07-08.md`.

- `DEV-PDM-ENTITY-DETAIL-DRAWER-001`: Historical Phase 1C shared shell/content record. It is superseded for current cross-domain composition by `DEV-067`; current status and evidence are maintained in the DEV-067 row above. Parent release remains gated; production deploy, merge, PR, rollback and release artifacts remain unauthorized.
- `DEV-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001` / `DEV-059`: `Local RD Implemented / Focused AI QA-QC Passed / Commit Pending / Production Release Gated`. The focused contract treats the field screenshot as first-class evidence, records that `A0006-M01` readiness data/files are present, and now records dynamic same-route root cause plus AI browser recovery. Isolated flow/integration covers submit/withdraw/fault behavior; shared candidate mutation was not run. Read `.ai-doc/specs/SPEC-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001.md`, `.ai-doc/qa/qa-pdm-candidate-bundle-submit-modal-runtime-recovery-validation-plan-2026-08-09.md`, `.ai-doc/qa/DEV-059-real-operation-evidence-2026-08-09.md` and `.ai-doc/dev_task.md` (`DEV-059`).

- `DEV-PDM-ACCESS-CONTROL-001`: 已完成並通過本地驗證。2026-07-07 授權的鉦富先上線切片已落地：`/settings/workflow` 顯示唯讀「鉦富 Jenfu PDM」工作區且沒有公司選擇器；已建立製造、採購、外部專員角色；角色指派可設定適用範圍、指定範圍、內部負責人與 90 天複核日；外部專員預設只能查詢、看圖、留言與提供建議；畫面提供權限預覽與「異動紀錄」分頁；審核矩陣第一欄為唯讀「規則摘要」，用「情境 / 處理」使用者語言呈現，且畫面將情境與處理分行顯示，由觸發動作、條件、是否需要審核、標示方式與審核角色自動產生，不再讓管理員自由輸入規則名稱或手動設定使用/發行阻擋。一般審核規則由系統推導為工作中使用只標示風險、正式發行一律進 gate；硬性限制仍可禁止工作中使用。2026-07-10 `DEV-PDM-ACCOUNT-INVITATION-001` 補上無 Google 帳號邀請與首次密碼設定，`DEV-PDM-GOOGLE-IDENTITY-001` 再完成 `auth_identities`、Google 邀請式綁定與 provider-neutral lookup。本地完成不等於 live provider 已開放；完整帳號生命週期、完整路由旁路權限切換、未來久方工作區、Google Cloud credential、正式環境部署/遷移與 live Supabase migration 仍需後續 gate。讀 `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`。
- `DEV-PDM-NEXT-STEP-UX-001`: Implemented / verification passed locally for Phase 1 on 2026-07-04 after user `執行開發` authorization. Shared next-step state, status/error fallback, lifecycle next-step visibility, dashboard action failures, drawing revision blockers, DVT missing-item guidance, submission-detail error states, handoff missing-package guidance, empty/no-result states and master-attachment error/empty states now answer `那我現在要幹嘛` more directly. Verified with `tsc`, lint, status vocabulary QC, numbering search UI QC, DVT UI QC, report center UI QC, master attachments QC, drawing submission UI operation QC and local dev health. Build was blocked by the intentional local-dev guard because AI_PDM was listening on port 3000; no bypass was used. Read `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`.
- `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002`: Implemented / verification passed locally for Phase 1, with Phase 1 contract and QA plan prepared and Phase 2+ RD Contract Ready. Local worktree changes cover `Cancelled` / release-recovery schema fields, same-revision blocker classification, Pending cancel support, release workflow wrapping, approve-flow integration, canonical workbench page/API, retry-release API, return-for-correction API, module CTA routing, submission-detail recovery UI, resolved ReleaseFailed dashboard/todo de-noising and async transaction boundaries. Verified evidence includes focused recovery QC, disposable mutation lifecycle QC, DB transaction provider QC, `tsc`, lint, build, D-0014 workbench API smoke, D-0014 release-incomplete browser smoke and D-0014 submission-detail browser smoke. The mutation gate used temporary local fixture records and did not mutate existing D-0014 or other user data. Phase 2+ preserves RD handoff contracts for master-data completion/writeback through owner APIs, drawing attachment upload, collaboration, dashboard/todo de-noising, and production cutover/historical repair gates. Production deploy, production migration, direct DB cleanup, historical repair and data deletion remain unapproved.
- `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-003`: Implemented / verification passed locally on 2026-07-02 after user RD authorization. UI-level release-incomplete self-recovery now includes human-readable diagnosis, drawing-owned attachment organizer, released-filename preflight, explicit selected-attachment correction submission, formal-record lock state, submission-detail recovery link, focused QC and a UI-only operation validation gate covering route identity, retired upload, blocker wording, correction flow, permissions, detail states and RWD. Production deploy, production migration, direct DB cleanup, historical repair, data deletion, released-file overwrite, collaboration/dashboard later phases and Google Drive production movement remain unapproved.
- `DEV-PDM-STATUS-UX-001`: Implemented / verification passed locally on 2026-07-03. Phase 1 adds a central UI status dictionary, Chinese-only normal UI status display, status filter/badge/error mapping, development phase display mapping, shared status badge/header/help components and the required `?` help popover on user-visible status table columns. Verified with `npm run qc:pdm-status-ui-vocabulary` 44/44, `npx tsc --noEmit --pretty false`, `npm run lint`, `npm run build`, browser UI evidence on `/settings`, browser UI evidence on `/numbering/drawings` for `已發布 / 正式階段`, and `npm run dev:local:check`. Remaining Phase 2 hardening, DB enum/schema rename, production deploy, production migration, audit payload migration and historical data repair require explicit approval.
- `DEV-PDM-STATUS-UX-002`: Implemented / verification passed locally for Phase 1 on 2026-07-07 after user `執行開發` authorization. Status help is now task-specific across task/import/settings/report/DVT/restore contexts, approval wording uses `待補資料`, mixed master-data columns are labeled `狀態 / 階段 / 提醒`, and focused QC covers context mismatch risks. Verified with `tsc`, lint, status vocabulary QC 81/81, browser status-context checks 73/73, DVT fixture browser check 11/11, 390px task popover sanity 4/4 and local dev health. Phase 2 scanner hardening/checklist, DB/API/schema changes, production deploy, historical repair and audit raw-payload migration remain unapproved.
- `DEV-PDM-PROJECT-STATUS-BOUNDARY-001` / `DEV-054`: Local RD/QA/QC passed / Production Release Gated on 2026-08-05. Active EVT/DVT/PVT and semantic-equivalent PLM phase-gate schema/API/UI/approval blocking are removed; quality stage is limited to research/technical-transfer presentation and change control is a separate dimension. Registered regressions, semantic absence gate, isolated router/build and browser R12 all pass. Historical audit/migrations remain immutable; no live migration, production data rewrite or deploy was executed. Read `.ai-doc/specs/SPEC-PDM-PROJECT-STATUS-BOUNDARY-001-remove-project-phase-authority.md`, `.ai-doc/decisions/ADR-PDM-PROJECT-STATUS-BOUNDARY-001-external-project-authority.md`, `.ai-doc/qa/qa-pdm-project-status-removal-validation-plan-2026-08-04.md` and `.ai-doc/qc/qc-dev-054-project-status-removal-2026-08-04.md`.
- `DEV-PDM-NUMBERING-002`: Implemented / verification passed locally for Phase 1-4 on 2026-07-07 after user RD authorization and explicit formal-cutover authorization. New normal records use compact v2 identities `00001`, `00001-P01`, `00001-M01`, `00001-R01`; root remains a reusable design-object root; normal drawing purpose is `M/R`; local/runtime master rows were converted from `0007/0014`, `P-0007-001/P-0014-001`, `D-0007-MA1/D-0014-MA1` to `00007/00014`, `00007-P01/00014-P01`, `00007-M01/00014-M01`; `numbering-rule-v1` is retired and `numbering-rule-v2` is active. Cutover backup is `data/backups/pdm-numbering-v2-cutover-20260707-052403/ai-pdm.sqlite`; cutover reports are under `output/qc-pdm-numbering-v2-cutover/` and `output/qc-pdm-numbering-v2-cutover-check/`. Historical evidence strings in audit/export/file/package evidence are intentionally retained. Verified with `tsc`, lint, build, formal cutover QC, v2 compact QC, numbering core/API/data/concurrency/draft lifecycle/UI regressions, change-control, master attachments, master workbench and Supabase runtime migration QC. External production/Supabase live cutover, direct data repair/deletion, project/order/equipment numbering and extra visible category codes remain unapproved.
- `DEV-PDM-NUMBERING-SEQUENCE-CAPA-001`: Implemented / verification passed locally for Phase 1-3 on 2026-07-07. Allocating numbering QC scripts are guarded from protected `data/ai-pdm.sqlite`, sequence/master/audit drift is detectable by an integrity gate, SQLite `createNumberingRecord` is covered by the async transaction boundary, and the authorized local repair retained drawing-module visible formal roots while purging local test sequence pollution. Duplicate submit prevention now blocks same-form re-entry in UI and returns an existing same company/user/payload create result within a 60-second server replay window before allocating a new root. After user critical review, V2 root allocation is gap-aware: use the lowest root absent from controlled `part_roots`; existing master rows remain occupied even if Draft/Obsolete; purged test roots absent from master rows are reusable. Repair backup is `data/backups/pdm-numbering-sequence-repair-20260707-160332/ai-pdm.sqlite`; current runtime occupied roots are `00007`, `00014`, `00056`, `00057`, `00058`, `00059`; computed lowest available root is `00001`; runtime integrity is `clean=true`. Verified with isolation QC 46/46, integrity QC 3/3, transaction QC 4/4, duplicate-submit guard 10/10, gap reuse QC 8/8, `tsc`, lint and numbering core 241/241. Phase 4 production/Supabase remains unapproved.
- `DEV-PDM-DRAWING-REVISION-SUBMISSION-001`: Implemented / verification passed locally on 2026-07-03 after user RD authorization, with 2026-07-05 APP feedback, Phase 2 multi-file package implementation, Phase 3 out-of-order revision/latest-history implementation and Phase 4 first-class revision attachment package model applied. `/numbering/revisions` now includes the `新版圖面` step, selected/uploaded drawing-owned attachments for the intended revision, target-revision-only primary attachment selection, collapsed read-only previous/other-revision reference attachments, a dedicated controlled drawing-revision submission API, Pending submission creation, FFF assessment linkage through `drawing_revision_fff_assessments.submission_id`, selected-attachment revision validation, multi-file `版次檔案包` intake, extension-based role correction, warning-only package completeness, reviewer warning parity, next-revision suggestion with intentional override guidance, release lifecycle latest/history recomputation and duplicate same-revision formal blocking. Phase 4 adds stable `packageId`, package file membership, Released-core immutability, supplement request/approval by current reviewer/supervisor or Admin, approved supplement `補件` tagging in the main attachment list and migration dry-run reporting. Verified implementation evidence now exists for Phase 1-4. **DEV-061 amendment:** warning-only 2D/3D completeness、collapsed previous/reference picker、generic drawing attachment write 與新 supplement write 只保留歷史證據；新 write 必須本次上傳 `.SLDDRW` + `.SLDPRT/.SLDASM`，並改走 package/canonical asset authority。Production deploy, production migration/cutover, direct data repair, historical cleanup, CAD/OCR dependency, forced part/BOM revision, strict chronological approval and dedicated mobile-phone UI remain excluded. Phones use the desktop/default surface.
- 歷史 3000／SQLite 工程 launcher 的 CAPA PA 與 `qc:local-dev-entrypoint` 證據保留；其 `dev:local:check`／`dev:local:restart`、`tmp/local-dev/` 與舊 `.next` guard 不作現行日常指令。日常入口、1021 solo／1020 joint、BAT、前景生命週期與 native owner stop／status 見 [README](../README.md)。
- `DEV-PDM-SUBMISSION-CONFLICT-001`: Implemented / verification passed locally on 2026-07-02. Duplicate drawing + revision submission is classified as `submission_conflict`, blocked at readiness/submit/reviewer guard, shown with human Chinese recovery, audited through structured blocked-attempt payloads, and raw DB uniqueness errors are shielded from UI. Production deploy, production migration, direct DB cleanup and historical duplicate repair remain unapproved.
- `DEV-PDM-DRAWING-PART-WORKBENCH-001`: Implemented / verification passed locally on 2026-07-01 after user RD authorization. Drawing module stays drawing-focused; 圖料/圖號 shortcuts route to a controlled drawing submission workbench; inline edits write through owner APIs and audit; ambiguous root/drawing/part relationships block submission; submission uses canonical immutable snapshot/hash; idempotency and failed-attempt audit are enforced; duplicate attachment filenames are blocked with Chinese domain errors; generic `/upload` and generic `POST /api/submissions` formal creation are retired. Production deploy, production migration, direct DB cleanup, data deletion and existing-data repair remain unapproved.
- Non-production executable-work audit: completed locally on 2026-06-30. Production/cutover remains excluded. No local or unclassified open task remains; only external-evidence blockers remain visible under `.ai-doc/dev_task.md` Section 3.
- `DEV-PDM-DRAWING-SUBMISSION-001`: Implemented / verification passed locally. User decision on 2026-06-30: drawing module completes master data; drawing-source `送審` is review-only and does not collect PDM master fields. Production deploy remains unapproved/out of scope.
- `DEV-PDM-UI-POLISH-001`: Implemented / verification passed on 2026-06-30. Upload UI simplification, multi-file SolidWorks-primary metadata, conflict warnings, SolidWorks preview fallback, compact drawing governance actions, and `DEV-PDM-UI-POLISH-001A` drawing revision workbench are complete. Continue only for user APP validation feedback or separately scoped enhancements.
- `DEV-PDM-UI-POLISH-001A`: Implemented / verification passed. Drawing revision workbench focused slice completed on 2026-06-30; continue only for user APP validation feedback or separately scoped enhancements.
- `DEV-PDM-SETTINGS-CENTER-001`: Generic settings lifecycle implemented / verification passed locally on 2026-08-07. `/settings` has an overview/work queue, five management-area routes, server-only SolidWorks secret lifecycle APIs, additive metadata tables, redacted UI and `local_test_double` evidence. Its original Supabase Vault provider choice is superseded by `DEV-058`; only the settings information architecture, lifecycle, Admin activation, redaction and audit contracts remain current.
- `DEV-PDM-SHARED-3D-MA-BASELINE-001`: Implemented / verification passed locally on 2026-07-06 after user authorization. Part/root-owned shared 3D model versions, MA package model-basis API, MA release workflow gate, reviewed `2D-only / no 3D impact` exception, required-MA resolver, manufacturing baseline draft/release, immutable released baseline snapshot, part-detail UI slice, part-level 3D/intermediate attachment categories and additive SQLite/Postgres schema are implemented. Verified with `tsc`, lint, `qc:pdm-shared-3d-ma-baseline` 20/20, drawing revision package regression, change-control regression, DB/Supabase boundary gates and browser smoke screenshot `output/playwright/shared-3d-ma-baseline/parts-shared-3d-baseline-desktop.png`. **DEV-061 amendment:** `two_d_only` 僅為歷史相容資料，新 write 禁止；每版仍須重新上傳 3D，再由系統依 company/owner/hash/size 自動共用 canonical asset。Production deploy/migration, direct data repair/deletion, CAD/OCR extraction, forced part/BOM/FFF rule changes and production cutover remain separately gated.
- `DEV-PDM-SW-NATIVE-PREVIEW-WORKER-001`: Implemented / verification passed locally for Phase 1 on 2026-07-06 after user authorization, then amended on 2026-08-07 with real Windows Shell worker evidence, a SolidWorks Document Manager SLDDRW PNG worker path, automatic worker credential resolution and readiness reporting. PDM now has preview job and file-derivative metadata, fake local PNG worker, token-gated worker claim/complete contract, Windows Shell thumbnail worker, Document Manager sheet-preview exporter/worker, blank/low-information PNG quality gate, nested attachment preview APIs, derivative streaming under source attachment permission routes, no-store attachment list refresh and derivative-aware 3D/2D preview cards. Full `.SLDDRW` success now depends on `DEV-058` Google Secret Manager exact-version broker integration and real Windows evidence; local test-double or historical Supabase metadata cannot report ready. Full `.SLDASM` evidence, `.SLDDRW -> PDF`, interactive 3D, production rollout, historical backfill and direct data repair remain separately gated.
- `DEV-PDM-DRAWING-PART-RELATION-VIEW-001`: Implemented / verification passed locally on 2026-07-07 after user authorization for Phase 1-3. `/numbering/search` now defaults to root-grouped 圖料關係樹, includes matrix review, and exposes controlled relationship maintenance through `/api/numbering/relations` with permission, company/root, locked-status and audit gates. Verified with `tsc`, lint, build, `qc:pdm-numbering-search-ui` 30/30, `qc:pdm-master-workbench-layout` 205/205 and `qc:pdm-drawing-part-relation-view` 56/56. Screenshots are under `output/playwright/pdm-drawing-part-relation-view/`. Production deploy, Supabase live cutover, direct data repair/deletion, schema migration, generic bulk relationship API and release artifacts remain separately gated.
- Local PM document governance work: allowed when scoped to `.ai-doc/dev_task.md`, `.ai-doc/documentation_map.md`, and `.ai-doc/archived/`.

Not executable without explicit approval:

- `DEV-PDM-ACCOUNT-LIFECYCLE-001` / `DEV-045` continuation only: Phase 1, Phase 2 local recovery/session-visibility slice and the Phase 3 employee-login-alias local slice are complete locally. Phase 2 remains only an additive registry/UX layer bound to `DEV-046` BFF session v2, not a second session authority. Live Firebase Auth / Identity Platform provider MFA/central offboarding through `DEV-046`, Cloud SQL migration/provider-backed alias evidence, production deploy/smoke, hard delete/merge and ProJED integration remain not executable without explicit human/release gate. AI_PDM-owned password/reset/MFA authority is rejected for production.

- `DEV-PDM-ERP-MODULE-FOUNDATION-001` / `DEV-044` release continuation only: Phase 1-3 provider-neutral foundation is complete locally. The original Supabase Auth provider target is superseded by `DEV-046`; production cutover now proceeds only through `DEV-032`, with former `DEV-030/031` concerns retained as its database/data-continuity sub-gates. Phase 4 ERP shell/integration remains contract-only; ProJED requires a separate repository-owned DEV and is explicitly untouched.
- `DEV-PDM-ERP-GOOGLE-CLOUDSQL-001` / `DEV-046`: architecture authority is coherent and closed decisions remain recorded. The USD 210 forecast is below the USD 240 stop. Project, billing, protected state/secrets, Firebase identity, Cloud SQL/Run, ALB, budget, admin bootstrap, migration/idempotence, Firebase Hosting default-domain entrypoint, runtime smoke, live principal bootstrap and staging artifact/readback evidence exist. DNS/public managed TLS remains deferred. Phase 2B staging activation is complete; production deploy, GCS file authority and ProJED change do not exist. Executable without extra release approval: staging-only maintenance/hotfix and release-package preparation. Not executable without explicit high-risk release gate: Phase 3A production canary, production seed/migration/restore, allowlist rollout and production smoke.
- `DEV-PDM-PRODUCTION-SLICE-001`: Phase 1 local product slice implemented and verified; release gate required for production execution. DEV-040原始`/numbering/part-drafts`工作台決策已由DEV-048取代；canonical草稿UI是`/parts?tab=drafts` owner workspace，建立入口位於圖料／圖號／料號owner surfaces。`/numbering/part-drafts`與`/numbering/request`沒有可操作頁面，只由middleware保留相容轉址。Production-slice capability、method-level API default-deny、roadmap `未開放`、owner-workspace inert formal actions、candidate safety及正式號不可重用邊界維持有效。Production target readiness, deploy, provider pointer switch, rollback and production smoke remain in `DEV-032` release gate. Read `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`, `.ai-doc/decisions/ADR-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch-boundary.md`, `.ai-doc/qa/qa-pdm-production-slice-numbering-draft-validation-plan-2026-07-09.md` and `.ai-doc/qc/qc-pdm-production-slice-numbering-draft-report-2026-07-10.md`.
- `DEV-PDM-APPROVAL-PLATFORM-001`: Phase 1A-1B local implementation, Phase 1C-A reviewer entrypoint consolidation, Phase 1C-B legacy reviewer page convergence and Phase 1C-C drawing object pending-review projection complete; transitional adapters, friendly-route delegation and guarded migration dry-run/apply tooling present; release/live migration not authorized. Stop if work needs fragmented formal approval inboxes at launch, multiple primary reviewer approval sidebar entries, badge counts that ignore reviewer-role/company scope, one monolithic all-domain apply module, direct formal lifecycle mutation without platform audit, root obsolete without aggregate intent/impact preview, cost/supplement adapters as final launch-readiness state, production/Supabase live migration, provider pointer switch, direct data repair/deletion, merge, PR, rollback or release artifacts.
- `DEV-PDM-NUMBERING-004` Phase 4 release/live work: Phase 1-3 are implemented locally. Do not perform production deploy, Supabase live migration/cutover, provider pointer change, direct data repair/deletion, merge, PR, rollback or release artifacts without explicit release authorization.
- `DEV-PDM-ACCESS-CONTROL-001` 剩餘階段：本地上線切片、邀請、Google identity 與 `DEV-045` Phase 1 帳號生命週期已完成；複核日仍只提醒，不自動停權；角色硬性到期只撤銷該角色效力，不冒充帳號停權。自助密碼、email provider 與 session visibility 由 `DEV-045` Phase 2；Firebase Auth / Identity Platform/MFA 由 Phase 3 與 `DEV-046`。完整路由旁路權限切換、未來久方工作區、外部專員帳號級自動停權與平台級多公司管理台仍需各自續接。
- `DEV-PDM-ACCOUNT-INVITATION-001` / `DEV-042`: 本地完成 / release 未授權。Admin 可在 `/settings/account-invitations` 建立、查看、撤銷一次性邀請；受邀者在 `/invite/accept` 自行設定密碼。資料庫只存 token hash，清單不洩漏 token，接受/撤銷/到期/重複與非 Admin 路徑 fail closed，audit、provider-neutral identities 與 JENFU membership 已接上；managed login 不顯示 demo 帳密。邀請交付目前使用預填郵件或複製連結，不宣稱自動寄信。證據：`qc:pdm-account-invitations` 25/25、`qc:postgres-shadow` 26/26、`qc:supabase-runtime-migrations` 33/33、desktop/mobile screenshots。讀 `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`、`.ai-doc/qa/qa-pdm-account-invitation-validation-plan-2026-07-10.md`、`.ai-doc/qc/qc-pdm-account-invitation-report-2026-07-10.md`。
- `DEV-PDM-GOOGLE-IDENTITY-001` / `DEV-043`: 本地完成 / live provider 與 release 未執行。Google 初次綁定只能從有效 Admin 邀請進入，verified email 必須符合邀請；一般登入只依已綁定 Google `sub`，不做 email/domain 自動授權。OAuth 使用 server-side code flow、state、nonce、PKCE，token/secret 不落 DB/audit；`suspended` 等非 active 帳號會拒絕新登入與既有 session。未設定 credential 時 UI 保留停用按鈕與未開放提示。證據：`qc:pdm-google-identity` 19/19、`qc:pdm-account-invitations` 25/25、`qc:managed-auth` 21/21、migration QC、typecheck、lint、isolated build 與 desktop/mobile screenshots。讀 `.ai-doc/qa/qa-pdm-google-identity-validation-plan-2026-07-10.md`、`.ai-doc/qc/qc-pdm-google-identity-report-2026-07-10.md`。
- `DEV-PDM-SUBMISSION-GATE-001` / `DEV-005`: Phase 1 local implementation passed on 2026-07-10. It owns the research/technical-transfer mode split, rule resolver, direct single-item technical-transfer fail-closed guard, parent package/readiness/sign-off/release policy and Parent Phase 2/4 contracts. Its Phase 1 completion remains valid; future transfer-package product delivery is no longer hidden beneath this completed DEV.
- `DEV-PDM-TRANSFER-PACKAGE-INTAKE-001` / `DEV-041`: child technical-transfer delivery created by user decision `3A`. Phase 3A-0 is locally implemented and QA-passed on 2026-07-13; Phase 3A-1 through 3C are `RD Contract Ready / Not Requested This Turn`. The implemented slice adds explicit idempotent Draft creation, stable package identity, shared create/detail workbench, scope/header maintenance, adapter summaries, blocker guidance, audit events and terminal cancellation. Q3-Q8 remain authoritative for later phases: linked delta packages, atomic multi-top approval, deterministic rules without AI authority, manager-approved formal `no_change` and canonical defer follow-up. Read the child SPEC/QA/QC, parent SPEC/ADR, BOM, approval, access-control, numbering-task and file-storage authorities before later-phase implementation.
- `DEV-PDM-BOM-MODULE-ENTRY-001` / `DEV-060`: `Local RD/QA/QC Passed / Commit Pending / Production Release Gated`；三路徑建立入口、組合件來源步驟、canonical Part Number owner、獨立 BOM Rev與review/release/export/read整合已完成。
  User confirmed Scheme B `1A`, material identity rule `2`, and source scope `3B` on 2026-08-10. `/bom/new` 首屏分流已偵測組合件、全新空白 BOM、已有 BOM 草稿；進行中 Draft 不再列為新建候選，空白 BOM 可直接建立，XLS 保留次要入口，組合件仍可進入 CAD/XLS/空白來源步驟。Additive schema/migration、canonical create APIs、permission、idempotency/readback、`draftId` handoff、review/release/export/read整合與isolated QA/QC均已完成；focused QC 50/50、migration baseline 21/21、TypeScript與affected lint通過。未執行live migration、production mutation、production allowlist change或release。
- `DEV-PDM-BOM-VISUAL-EDITOR-002` / `DEV-071`: `Local RD Implemented / AI Real-browser QC Passed / Production Release Gated`。52px／10-slot toolbar、右側 inspector、右下 Map/Outliner＋zoom、XMind 對應 shortcuts、canonical inline picker、Insert Parent/Floating/Group menu、node hover＋、context menu、三區 drop、leaf direct-delete＋Undo、branch confirmation、More lifecycle actions、semantic history，以及可保存／重開的「未納入 BOM」Floating Topic 已實作。最新 `npm run qc:dev-071-browser` 為 56/56、17 screenshots、console error 0、unexpected HTTP 0；獨立 flag-off browser 為 10/10，證明 FF-002 legacy surface、FF-003 blocked handoff、FF-004 409 fail-closed 與 floating graph unchanged。Contract 18/18、API 16/16、migration 21/21、PostgreSQL shadow 27/27 仍保留為 supporting evidence；完整規格與操作界線見 `.ai-doc/qa/qa-dev-071-ai-full-operation-validation-plan-2026-08-13.md`。正式 BOM 仍是嚴格樹；flag 預設關閉，未執行 production rollout。
- `DEV-PDM-NUMBERING-003`: Implemented / verification passed locally for Phase 1-3. New normal v3 creation uses `A0001-Z9999` alphanumeric roots and `A0001-P01`, `A0001-M01`, `A0001-R01`; root letters are capacity bands only; existing v1/v2 identities remain readable; v3 allocation reserves legacy numeric root ordinals and audit/control root evidence; `M` is category only and `R` cannot be manufacturing basis. Local/runtime master identities were converted from v2 numeric roots to v3 through scripted dry-run, backup, apply and independent check; historical audit/file/release evidence strings were retained. `I/O/Q` exclusion, production/Supabase migration, direct data repair/deletion outside the scripted local cutover boundary and release artifacts remain not authorized. Read `.ai-doc/specs/SPEC-PDM-NUMBERING-003-alphanumeric-root-identity.md`, `.ai-doc/decisions/ADR-PDM-NUMBERING-003-alphanumeric-root-identity.md` and `.ai-doc/qa/qa-pdm-numbering-003-alphanumeric-root-validation-plan-2026-07-07.md`.
- `DEV-PDM-NUMBERING-SEQUENCE-CAPA-001` Phase 4 and any further data repair: Phase 1-3 local CAPA controls and the authorized local repair are implemented and verified. Production/Supabase rollout, visible formal-number renumbering, reset/reuse/backfill/voiding/deletion beyond the captured repair audit, merge, deploy, rollback and production smoke remain not executable without explicit human authorization. Runtime evidence is retained under `output/qc-pdm-numbering-sequence-integrity/` and `output/pdm-numbering-sequence-repair-runtime/`.
- `DEV-PDM-NEXT-STEP-UX-001` Phase 2+: regression scanner/checklist hardening and production release are not authorized. DB/API/permission/state-machine changes, production deploy, direct data repair, historical cleanup, admin/debug raw payload full localization and full platform navigation redesign are excluded unless separately approved.
- `DEV-PDM-RELEASE-MASTER-STATUS-SYNC-001`: Prepared / RD Implementation Ready for Phase 1 documentation only. It captures the D-0014-MA1 mismatch where submission release state is `Released` while drawing/part/root master statuses remain `Draft`. Phase 1 requires release-time master lifecycle sync in the same DB transaction as submission `Released`, audit and visible inconsistency guard. Phase 2 historical scanner/Admin repair and Phase 3 production cutover are documented but not authorized. No historical D-0014 repair, production migration, direct DB mutation or data deletion is authorized.
- `DEV-PDM-FILE-STORAGE-001`: Historical adapter implementation / local QC passed. Provider pointer, hash/manifest, migration guard, fail-closed Supabase Storage adapter and Drive backup helper evidence remain protected, but the unexecuted production target is superseded by `DEV-046`: GCS is the binary authority and Shared Drive is approved delivery/collaboration only. No provider switch, file migration, live bucket/Drive action or production release is authorized. Read the historical SPEC/ADR/QA/QC plus the current `DEV-046` package.
- `DEV-CLOUDSQL-DB-001-DATA-PARITY`: prepared but blocked; requires parity tier, Cloud SQL target, data scope, cleanup owner, and credential boundary. The former Supabase policy is historical input only.
- `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002-P2P`: Phase 2+ RD Contract Ready only and rechecked under the latest `dev-pm` All-Phase Gate. Phase 2 requires Phase 1 implemented/verified and explicit authorization; Phase 3 requires Phase 2 implemented/verified and explicit authorization; Phase 4 requires production release-gate approval. Continuation commands must not start Phase 2+ unless `.ai-doc/dev_task.md` is explicitly updated.
- `DEV-CLOUDSQL-DB-001-PROD-GATE`: deferred; production/cutover remains unapproved and deferred.
- First-version launch evidence split: `DEV-IND-007` is complete for disposable local PostgreSQL compatibility. `DEV-FIELD-001` and its fixed observation were cancelled by `HD-9-1` on 2026-07-14. On 2026-08-29 the remaining named-user Wave 0 acceptance and waiver path were permanently retired. `DEV-032` retains exact-artifact provenance, applicable migration/restore reconciliation, zero-traffic candidate, authenticated Level 4, zero open P0/P1, rollback readiness, Product Owner GO, explicit traffic promotion and canonical post-promotion smoke. Production access allowlist changes remain separate security administration. `DEV-CAD-001`, `DEV-SW-001`, and `DEV-BACKUP-001` remain deferred full-PDM scopes.
- `DEV-STORAGE-COST-001`: product rollout backlog / parked scope; requires real storage inventory, target, cost, retention policy, and production timing approval.
- Any production deployment, Cloud SQL/GCS production cutover, schema migration, direct DB mutation, data deletion, provider pointer switch, or cost-incurring external action.

## 3. Active Package Read Order

### DEV-PDM-ERP-GOOGLE-CLOUDSQL-001

Status: `DEV-046` architecture recorded; `HD-8-1..4 Closed`; Phase 1A-1E, Phase 2A, Phase 2B local Firebase BFF, staging runtime/Cloud SQL migration, Firebase Hosting default-domain entrypoint, runtime smoke, live principal bootstrap, staging auth activation and current staging hotfix evidence complete. Public staging DNS/TLS remains deferred. Current executable work is limited to staging hotfix/maintenance or `DEV-032` release-gate preparation; Phase 3A production release requires explicit high-risk release instruction and `HD-8-4 / 1A` restore/reconciliation. Phase 3A numbering/draft release remains independent from Phase 3B direct-GCS file cutover and deferred full-PDM file/offline restore.

Read:

1. `.ai-doc/dev_task.md` (`DEV-046`)
2. `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`
3. `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`
4. `.ai-doc/qa/qa-pdm-erp-google-cloudsql-platform-validation-plan-2026-07-13.md`
5. `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-document-review-2026-07-13.md`
6. `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-implementation-2026-07-13.md`
7. `.ai-doc/qc/qc-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-report-2026-07-13.md`
8. DEV-044 platform contract and shared-identity ADR
9. DEV-045 account lifecycle SPEC
10. Historical Supabase runtime/file-storage package, compatibility evidence only

Confirmed decisions:

- Current authority: Cloud SQL PostgreSQL in `asia-east1` is staging/production operational relational authority; Supabase is not a production target.
- `2A`: Firebase Auth with Identity Platform is the sole shared ERP IAM.
- `3A`: GCS is authoritative for PDM binaries; Shared Drive is approved delivery/collaboration only.
- RD review `1A`: Firebase terminates at the Next.js BFF; browsers do not connect directly to Cloud SQL or provider table APIs.
- Earlier RD review `2B` proposed operational PITR continuity, weekly independent logical backup, hourly control-ledger reconciliation and GCS restore drills. `HD-8-4 / 1A` supersedes the first-version execution scope: retain automated Cloud SQL backup/PITR plus one pre-canary separate-target restore/numbering reconciliation; defer independent long-retention/offline/GCS/full-PDM recovery work.
- RD review `3A`: Admin/Approver TOTP, eight-hour BFF session, two hardware-key break-glass administrators and Firebase-managed action email; the fourth review later fixes the invitation variant to email-link followed by password linking.
- Third review `1A`: Phase 3A launches App Hosting/Firebase/BFF/Cloud SQL official-numbering/drafts with file workflows closed; Phase 3B later owns GCS file migration and cannot block 3A.
- Third review `2C`: existing PDM/already-implemented platform tables stay locked in `public`; new post-DEV-046 platform/ontology/integration tables use bounded schemas; `DEV-047` owns post-production-stability legacy migration without a fixed observation-period gate.
- Third review `3A`: first ontology MVP is Drawing -> Part -> BOM only; Project/Equipment waits for a ProJED-owned source contract.
- Fourth review HCS default `1B`: Phase 3A.0 deploys only to a named 3-5-user production canary. Its Phase 3A.1 `DEV-FIELD-001` expansion blocker was later superseded by `HD-9-1`: the fixed-duration validation is cancelled, while explicit allowlist/release control remains.
- Fourth review HCS default `2A`: database outage stops official numbering; no paper/Excel/offline issuance or later backfill exists in the first version.
- Fourth review HCS default `3A`: non-Google invitation uses Firebase-managed email-link, canonical invitation/email validation and freshly authenticated password linking; password reset is recovery-only.
- Fifth RD review confirmed credential reprovisioning, Wave 0 -> Wave 1 -> Wave 2 rollout and Google Taiwan primary DB/file placement. Its production stable-ID preservation wording is superseded by the tenth review: clean production creates new production PDM IDs and keeps source actor/history separate. Its wording that Firebase Authentication's US identity processing was already accepted is superseded by the sixth review.
- At the sixth RD supervisor review stage, Taiwan primary DB/file placement was confirmed but Firebase US identity processing was not yet accepted (`HD-6-1`); same-region HA/PITR was separated from regional DR (`HD-6-2`); and day-one regional HA cost remained open (`HD-6-3`). The seventh decision record below supersedes those open statuses.
- Seventh decision closure `1A/2A/3A`: accept Firebase US identity processing with required privacy controls; keep cloud recovery copies Taiwan-only and accept no committed full-region RPO/RTO/no regional-DR claim; require Cloud SQL regional HA from the first canary. Actual privacy notice/inventory, billing owner/budget/alerts, provider resources and release evidence remain unexecuted.
- Eighth RD multi-level review reopened three non-inferable choices: `HD-7-1` because the repository pins `next@16.2.6` while current App Hosting official support lists through Next.js 15.2; `HD-7-2` because the production migrate/seed/archive/exclude row classes were undefined; `HD-7-3` because RPO/RTO lacked a support calendar and incident clock. The active SPEC now includes the Architecture Memory Capsule, five Phase 1 handoff slices, failure/recovery contracts, Deferred Scope Audit and All-Phase Coverage Matrix. Production source auto-rollout is prohibited regardless of the eventual runtime.
- Ninth decision closure `1A/2B/3B`: use App Hosting after an exact Next.js 15.2.x downgrade/pin; create clean production with only initial Admin/minimum configuration/numbering seed/non-reuse reservations and retain local source read-only; measure RPO continuously and RTO during Monday-Friday 08:00-17:00 `Asia/Taipei` excluding company holidays with immediate 24x7 security/data-loss escalation. The user further fixed Cloud SQL as all formal-data authority, direct GCS as all formal-file authority and portable HTTP/BFF as all business-logic boundary, explicitly rejecting Firestore, Firebase Storage, Firebase Functions, Callable and Firestore triggers.
- Tenth RD independent review reopened `HD-8-1` because App Hosting/Next.js 15.2 compatibility does not prove five-year security/LTS maintainability, `HD-8-2` because "immediate 24x7" is not measurable, and `HD-8-3` because non-Google production admission has no wave. It also corrected clean production to new production PDM IDs with source actor/history archive-only, Firebase-managed action email without mandatory custom SMTP, Phase 1 GCS interfaces/fakes with live adapter deferred to 3B, automatic IAM DB auth/no static password, thin Route Handler/middleware/Server Action adapters and a concrete outbox worker retry/DLQ contract.
- Eleventh decision closure `1A/2A/3B`: close `HD-8-1` with `asia-east1` Cloud Run + Next.js 16 Active LTS container behind external ALB/managed TLS/custom domain and restricted immutable-asset CDN; close `HD-8-2` with internal primary+backup all-hours on-call, critical security/data-loss acknowledgement/containment within 60 minutes and no 24x7 restoration claim; close `HD-8-3` with Google/non-Google staging coverage, Google Workspace-only Wave 0 and at least one controlled non-Google user in Wave 1. The user also deferred full PDM/GCS/offline backup-and-restore work and opened `HD-8-4` only for minimum Cloud SQL restore-evidence timing.
- Twelfth decision closure `1A`: close `HD-8-4` by retaining automated Cloud SQL backup/PITR plus one pre-canary separate-target restore and numbering-ledger/sequence/non-reuse-reservation reconciliation. Full PDM/GCS/offline and independent long-retention recovery work remains deferred under `DEV-037`; the minimum DB drill is release evidence, not a product restore feature.

Execution boundary:

- Phase 0 architecture baseline and `HD-8-1..4` decisions are complete.
- Phase 1A-1E were implemented and locally QC-accepted in `ec68981`. Phase 2A then added reviewed fail-closed Terraform, provider lock and no-credential preflight. Phase 2B runtime infrastructure, admin bootstrap, Cloud SQL migration, Firebase Hosting staging gateway and runtime smoke completed under explicit approvals. Public DNS/TLS is deferred; principal mapping and an exact reviewed source-to-image digest with no accepted-route drift remain required before staging acceptance.
- Continuity staging and production require billing/credential/target ownership, least privilege, runtime support/upgrade runway and immutable manual rollout, no Firebase data/storage/function authority, clean seed/read-only archive/non-reuse manifest, continuous-RPO/business-hours-RTO and primary+backup 60-minute critical acknowledgement evidence, full location inventory, VPC/private Cloud SQL/IAM DB auth, connection/migration/cost/IAM evidence and the `HD-8-4 / 1A` pre-canary separate-target restore/numbering reconciliation. Phase 3A.0 keeps direct-GCS PDM writes dormant and restricts access to a Google Workspace new-production-ID canary allowlist; Phase 3A.1 Wave 1 includes at least one controlled non-Google account and supplies field acceptance. Phase 3B requires GCS adapter/integration and its own file migration release gate.
- ProJED is not modified; any future adoption requires a separate ProJED-owned DEV.

Stop local Phase 1 only if work deviates from closed HD-6/HD-7/HD-8, runtime migration regressions are undispositioned, Route Handler/middleware/Server Action owns domain rules, Firebase data/storage/function authority appears, static DB password is introduced, or work needs external cost/live credential/data/production/ProJED/release artifacts. Separately stop production canary if the `HD-8-4 / 1A` restore/reconciliation is missing or failed, non-seed source rows/source actor mappings enter production, the source archive is mutated/deleted, production can auto-roll out, or merge/PR/deploy/rollback/release is requested without its gate.

### DEV-PDM-ERP-BOUNDED-SCHEMA-MIGRATION-001

Status: `DEV-047` Phase A0 deterministic local inventory tooling is complete and QC-passed; authoritative Phase A remains blocked until DEV-046 Phase 3A production slice has a representative PostgreSQL target/snapshot, read-only operator and evidence owner. Do not run DEV-047 authoritative inventory from staging-only or local evidence, because it would produce a speculative schema migration plan. Phase B-D are evidence-sequenced, post-production-slice only and not a first-launch blocker.

Read:

1. `.ai-doc/dev_task.md` (`DEV-047`)
2. `.ai-doc/specs/SPEC-PDM-ERP-BOUNDED-SCHEMA-MIGRATION-001.md`
3. `.ai-doc/qa/qa-pdm-erp-bounded-schema-migration-validation-plan-2026-07-13.md`
4. `.ai-doc/reports/rd/rd-dev-047-phase-a0-local-inventory-tooling-2026-07-13.md`
5. `.ai-doc/qc/qc-dev-047-phase-a0-local-inventory-tooling-2026-07-13.md`
6. DEV-046 ADR/SPEC/QA transition contract and provider-neutral PostgreSQL/Supabase compatibility evidence

Execution boundary:

- Local Phase A0 may inventory repository artifacts without credentials or a database. It cannot classify live authority or propose a migration batch.
- Authoritative Phase A starts only after a stable Phase 3A pilot, representative target/snapshot identity, read-only operator and evidence owner are recorded.
- No big-bang legacy table move, duplicate PDM authority schema or launch-time compatibility rewrite is permitted.
- Any live schema move/table lock/downtime remains migration/release gated.

### DEV-PDM-ACCOUNT-LIFECYCLE-001

Status: Phase 1 + Phase 2 local slice `本機完成 / QC Passed`; Phase 3A employee-login-alias local slice `Implemented / QC Accepted`; Phase 3B provider/staging/production `Release Gate Required`.

Read:

1. `.ai-doc/dev_task.md` (`DEV-045`)
2. `.ai-doc/specs/SPEC-PDM-ACCOUNT-LIFECYCLE-001-admin-account-security-console.md`
3. `.ai-doc/qa/qa-pdm-account-lifecycle-validation-plan-2026-07-12.md`
4. `.ai-doc/qc/qc-pdm-account-lifecycle-report-2026-07-13.md`
5. `.ai-doc/qc/qc-dev-045-phase2-session-recovery-2026-07-14.md`
6. `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
7. `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-002-shared-identity-governance.md`
8. DEV-042/043 invitation and identity QA/QC reports
9. DEV-044 RD/QC reports and platform command/outbox contract

Execution boundary:

- Phase 1 and Phase 2 local implementation are complete and should not be reimplemented from scratch.
- Before release, rerun build evidence in a clean condition because the 2026-07-13 build attempt was blocked by the local 3000 dev-server guard.
- Phase 2 live provider execution still requires human confirmation for provider recovery destination, authorized domain/quota, privacy retention and session metadata retention.
- Phase 3 provider/session core belongs to `DEV-046`; DEV-045 may only continue account-console, self-service and Admin lifecycle UX after the shared-IAM contract is stable.
- Production Wave 0 is limited to named Google Workspace users; controlled non-Google Wave 1 requires explicit `DEV-032` allowlist/release evidence.
- Cloud break-glass identities are cloud governance accounts, not PDM business users, and must not receive PDM application sessions.
- No phase may modify ProJED under this AI_PDM task.

Stop if work needs account hard delete/merge, historical actor rewrite, live provider/credential, direct data repair, production migration/deploy, release artifacts or ProJED changes.

### DEV-PDM-ERP-MODULE-FOUNDATION-001

Status: Phase 1-3 complete locally / QC passed; Phase 4 and production IAM/release work remain pending. This package makes AI_PDM integration-ready as a future ERP PDM module while preserving the current official-numbering/draft launch boundary. It does not promote the current ProJED architecture to ERP authority and does not permit any ProJED change.

Read:

1. `.ai-doc/dev_task.md` (`DEV-044`)
2. `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-001-integration-ready-boundary.md`
3. `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-002-shared-identity-governance.md`
4. `.ai-doc/specs/SPEC-PDM-ERP-MODULE-FOUNDATION-001-platform-contract.md`
5. `.ai-doc/qa/qa-pdm-erp-module-foundation-validation-plan-2026-07-12.md`
6. `.ai-doc/reports/rd/rd-pdm-erp-module-foundation-phase1-3-report-2026-07-12.md`
7. `.ai-doc/qc/qc-pdm-erp-module-foundation-report-2026-07-12.md`
8. Current identity authority: `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
9. Current runtime target authority: `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`
10. Current first-launch authority: `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`

Human decisions:

- AI_PDM is a future ERP PDM module.
- ProJED may be a future project-management module, but it is not changed by this package.
- Unified ERP experience does not require one process or immediate repository merge.
- PDM controlled data remains server/database authoritative.
- The current official-numbering/draft production slice remains the first launch scope.

Execution boundary:

- Phase 1-3 local development and QC are complete.
- Phase 3 provider-neutral decisions do not authorize Firebase Auth / Identity Platform, MFA or session-revocation production rollout; current provider execution is owned by `DEV-046`.
- Phase 4 cannot modify ProJED; any ProJED consumption requires a separate ProJED-owned task.
- Production, migration, domain routing, rollback and smoke remain release-gated.

Stop if:

- RD needs to change login provider or current user-facing auth in Phase 1.
- RD needs to rewrite stable PDM user/company/object IDs or audit history.
- RD needs browser-authoritative state, browser service-role access or direct cross-module table writes.
- RD needs any ProJED change.
- RD needs live schema/data migration, production, merge, PR, deploy, rollback or release artifacts.

### DEV-PDM-NUMBER-STATE-FLOW-001

Status: `Phase 1E P0 QC Passed / Local Product Integration Complete / Local Only`. Local Phase 1A through Phase 1D independent QC are complete, and the 2026-07-14 post-048 request-equivalence repair restored part of the old numbering request rules inside the new draft flow. The 2026-07-15 Phase 1E P0 repair restored create-numbering naming guidance, management-method confirmed-name templates, drawing-need defaulting and warning-only duplicate-check behavior. Live provider, staging and release credit have not been granted.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-048`
2. `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`
3. `.ai-doc/decisions/ADR-PDM-NUMBER-STATE-FLOW-001-publish-boundary-and-candidate-reservation.md`
4. `.ai-doc/qa/qa-pdm-number-state-flow-validation-plan-2026-07-13.md`
5. `.ai-doc/reports/rd/rd-dev-048-phase1a-number-state-flow-report-2026-07-13.md`
6. `.ai-doc/qc/qc-pdm-number-state-flow-phase1a-report-2026-07-13.md`
7. `.ai-doc/reports/rd/rd-dev-048-phase1b-number-state-flow-ui-report-2026-07-13.md`
8. `.ai-doc/reports/rd/rd-dev-048-phase1c-number-state-flow-publication-report-2026-07-13.md`
9. `.ai-doc/qc/qc-pdm-number-state-flow-phase1c-report-2026-07-13.md`
10. `.ai-doc/reports/rd/rd-dev-048-phase1d-number-state-flow-transfer-report-2026-07-13.md`
11. `.ai-doc/qc/qc-pdm-number-state-flow-phase1d-report-2026-07-13.md`
12. `.ai-doc/reports/rd/rd-dev-048-request-equivalence-repair-2026-07-14.md`
13. `.ai-doc/reports/rd/rd-dev-048-phase1e-name-builder-repair-2026-07-15.md`
14. DEV-046 platform ADR: `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`
15. DEV-046 platform SPEC: `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`
16. Platform command foundation: `.ai-doc/specs/SPEC-PDM-ERP-MODULE-FOUNDATION-001-platform-contract.md`
17. Existing contextual-entry authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
18. Existing status authority: `.ai-doc/specs/SPEC-PDM-STATUS-UX-002-status-context-disambiguation.md`
19. Existing transfer authority: `.ai-doc/specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md`
20. Existing release/master sync authority: `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
21. Amended historical draft/recycle ADR: `.ai-doc/decisions/ADR-PDM-CHANGE-CONTROL-001-reserved-draft-number-policy.md`
22. Amended production-slice SPEC: `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`

Human decisions:

- `＋建立圖料號` belongs at the top-right of the drawing-part module; drawing and part modules retain their task-specific create CTAs and contextual drawer shortcuts.
- Technical-transfer batch submission belongs under `發行 / 交接 > 技術移轉` and must operate through a case-scoped transfer package, not generic upload or direct single-item transfer submission.
- Permanent number control begins at formal publication. Unpublished draft candidates may be recycled when explicitly cancelled, unreferenced and not review-locked; the first version has no mandatory seven-day cooling period.
- 2026-07-15 Phase 1E decisions: keep current v3 numbering (`A0001-P01`, `A0001-M01/R01` style), keep current M/R purpose-code design, do not implement `000` universal number behavior now, use management-method name templates to generate a manually editable `確定品名`, keep name segments optional/non-blocking, and convert similar-name duplicate checks from blocker to warning.
- 2026-07-15 Phase 1E P0 evidence: `qc:pdm-number-state-flow-request-equivalence` 10/10, `qc:pdm-number-state-flow-phase1b` 14/14, `qc:pdm-numbering-contextual-entrypoints` 46/46, `qc:pdm-number-state-flow-contract` 19/19, `qc:pdm-number-state-flow-runtime` 7/7, `qc:pdm-number-state-flow-http` 21/21, TypeScript, lint, `dev:local:check`, and authenticated local browser smoke at 1440/390 with screenshots under `output/playwright/number-state-phase1e/`. A same-day QC reopen found existing local SQLite drift (`append_reason` missing) causing create-draft 500; RD fixed startup additive SQLite repair for `append_reason` / `universal_reason`. The later management-method name-builder browser QC passed create 201, candidate acquire 200 and cancel/recycle 200, generated `腳架測試121150_JF_100L_白鐵_A`, verified `確定品名`, historical 品名/料號系列欄位分工, no visible error, no console error, no horizontal overflow, no official master pollution and recycled candidates. Follow-up UI-noise QC removed visible `須製程管制`, kept `包含圖號草稿` as the only drawing toggle, confirmed common/shared does not imply drawing by default, and removed common-sense shared explanations. Latest field correction treats `系列代號（選填）` as a single self-made non-shared part metadata field that persists to draft/part data and does not auto-write into `確定品名`. The authenticated browser smoke used a local session cookie for the active local Admin only to verify the UI/API surface; it is not login-flow evidence.
- `HD-048-01 / 1C`: DEV-048 owner surfaces replace the four visible sidebar entries `料號草稿 / 領號申請 / 上傳送審 / 製造交接`. `/parts?tab=drafts` is the canonical draft workspace; old URLs retain redirect/guidance and context only, never a second mutation flow. The 2026-07-17 integration correction removed an erroneous amendment that had reversed this decision.
- `HD-048-02 / 2C`: Drawing and drawing/required-file transfer publication requires finalized controlled-file evidence. Root-only and eligible part-only publication may use a versioned server-side `not_required` result. Production file-required publication remains locked until the direct GCS verifier is ready.
- `HD-048-03 / 3C`: One natural person may submit, approve and publish only when independently granted every required permission. Each step retains a separate command, confirmation, receipt and audit action; approval never auto-publishes and no role/Admin identity implies another permission.

Intentional replacement:

- The latest product rule replaces the older semantics that submission itself makes a candidate permanently non-reusable.
- It also replaces the production-slice assumption that every root/drawing/part record created through the formal form is immediately an official permanent number.
- The replacement is now recorded in `ADR-PDM-NUMBER-STATE-FLOW-001` and amendment banners on the affected change-control and production-slice ADR/SPEC files. Historical implementation/QC evidence remains protected.

Architecture authority:

- New work uses stable `numbering_draft_workspaces` plus typed root/part/drawing/relation draft items. Draft may remain unnumbered.
- Candidate exclusivity is owned by `number_candidate_reservations`; recycled code receives a new reservation ID, while events remain append-only.
- New candidate data does not enter `part_roots / part_numbers / drawing_numbers` until the explicit publication transaction succeeds.
- Approval and transfer review only freeze/lock an immutable snapshot. They do not publish. `/approvals` remains the single reviewer inbox.
- Publication atomically creates the complete official master bundle, promotes reservations, writes audit/receipt/outbox and emits `pdm.numbering.official_number_published.v1` for DEV-046 signed-ledger/recovery handling.
- Production clean seed excludes candidates/local drafts; only published/obsolete official numbers and recovery non-reuse reservations are eligible.

Execution boundary:

- Phase 1A local product code, tests and migration artifacts are implemented and independent local QC passed on 2026-07-13; no UI/sidebar, approval/publication, transfer integration, live provider, credential, production or release artifact was changed.
- Independent QC passed aggregate 47/47 plus PostgreSQL/Supabase mirror checks; this does not grant live provider, staging or release evidence.
- Phase 1B-1D future contracts are in SPEC Section 30; phase-specific QA/QC handoff and evidence are in QA Section 12. `HD-048-01..03` are closed in SPEC Section 1.7 and dev_task.
- Phase 1B, Phase 1C and Phase 1D independent QC passed on 2026-07-13. DEV-048 Phase 1E P0 passed on 2026-07-15, so the local product integration boundary is complete again. Existing-drawing new part variants / one-drawing-many-parts remain a later relation-contract slice. Provider/staging/release work requires explicit DEV-046 / DEV-032 dispatch.
- Live historical repair, Cloud SQL/Firebase/GCS execution, migration/cutover, merge, PR, deploy, smoke, rollback and release require their own high-risk/release gate.

### DEV-PDM-PRODUCTION-SLICE-001

Status: Phase 1 local product slice implemented and verified; release gate required for production execution. This package defines the narrow internal launch slice: Web official numbering plus the DEV-048 `/parts?tab=drafts` owner workspace. `/numbering/part-drafts` and `/numbering/request` are redirect-only compatibility routes. Future roadmap UI remains visible where applicable, but unopened actions must be marked `未開放` and method-level server-side feature gates must fail closed. It does not claim full PDM production readiness.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`
3. `.ai-doc/decisions/ADR-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch-boundary.md`
4. `.ai-doc/qa/qa-pdm-production-slice-numbering-draft-validation-plan-2026-07-09.md`
5. `.ai-doc/qc/qc-pdm-production-slice-numbering-draft-report-2026-07-10.md`
6. Related numbering implementation authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
7. Related sequence integrity authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-SEQUENCE-CAPA-001-qc-isolation-and-sequence-integrity.md`
8. Related access-control authority: `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
9. Related Supabase runtime authority: `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`

Human decisions:

- First open surface is Web only.
- Real user-created numbers are official controlled records.
- Launch a narrow `正式領號 / 草稿 production slice`, not full PDM production.
- Keep roadmap UI visible, but mark unopened controls and block APIs server-side.
- Use a smoke company / tenant as the first default for routine production smoke; a dedicated smoke sequence namespace is only a future fallback design.
- First users are 3-5 internal users: Admin, RD Manager and 2-3 engineers.
- Historical RD supervisor follow-up `1B`: draft management is part of the first slice; DEV-048 later moved that capability to `/parts?tab=drafts` and retired the standalone page.
- RD supervisor follow-up `2C`: provisional part-number drafts may be deleted/recycled before controlled boundary; official root/drawing/part numbers may not be recycled.
- RD supervisor follow-up `3A`: release-gate smoke defaults to smoke company / tenant; any leakage into normal Jenfu surfaces blocks production write smoke.

Execution boundary:

- Phase 0 documentation is complete.
- Phase 1 local product slice is implemented and verified.
- Phase 1 implementation follows the SPEC route/API matrix, draft operation matrix, direct-route blocked-state behavior, existing draft lifecycle action closures and narrow admin setup boundary.
- Phase 2+ production target readiness, deployment, provider pointer switch, rollback, production smoke and release report require release-type command plus high-risk confirmation.
- Direct data repair/deletion, live Supabase migration and direct Data API application access are outside this execution boundary.

Stop if:

- RD proposes UI-only disabled controls without server-side API denial.
- Smoke company / tenant isolation cannot be proven.
- RD cannot reuse or faithfully wrap the existing part-number draft controlled-boundary predicate for delete/recycle.
- Work expands into formal submission, release, CAD parsing, SolidWorks Add-in, BOM/manufacturing baseline or full PDM production readiness.
- Any step needs production/Supabase live changes, direct data repair/deletion, merge, PR, rollback or release artifacts.

### DEV-PDM-ENTITY-DETAIL-DRAWER-001

Status: Historical parent record; Relation owner/work/review clauses are superseded by `DEV-090`. Phase 1A shared shell/core sections implemented locally; `DEV-067` cross-domain projection amendment is `Local RD Implemented / Local QA-QC Passed`; `DEV-083` is `RD Implemented / Focused Contract+API+Authenticated Browser PASS / Disposable Mutation PASS / Typecheck + Affected Lint + Isolated Build PASS / Latest completed aggregate 29/30 PASS with one accepted-superseded parent baseline / DEV-067 parent browser 18/18 PASS / DEV-072 accepted-superseded QC disposition recorded / QA-083-01～24 PASS / QA-083-24 Closed`; production release not authorized. The three task entry pages remain separate only for Drawing／Part tasks; current Relation owner surface is the Drawing／Part drawer matrix. Legacy Relation evidence and paths below are historical and must not be used as current route or mutation contract. Latest evidence includes the 22-check browser `output/qa/dev-083-part-relation-fullpage-workspaces/DEV083-20260820T115715Z-6b9c5ec8/manifest.json`, disposable mutation `output/qa/dev-083-mutation/DEV083-MUT-20260820T115907Z-a9063105/manifest.json`（31/31 result rows passed、cleanup=removed）, DEV-067 parent browser `output/playwright/dev-067-unified-entity-detail/DEV067-20260820T120043Z-e58ce7cb/manifest.json`（18/18、browserErrors=0、failedResponses=0）, and latest completed aggregate `output/qa/dev-083-aggregate/DEV083-aggregate-20260820T115712Z-15206e0d/manifest.json`（30 child／29 PASS／1 DEV-072 parent baseline FAIL）. DEV-072 bounded runner `output/qa/dev-072-pdm-action-discoverability/DEV072-20260820T120228Z-4a4dff7c/run-manifest.json`保留cleanup與obsolete marker observation；`qc-next-app-runner` readiness probe每次2秒可取消、legacy marker wait限縮5秒但保留舊expected。QA-083-11/12/13/17/18/19 are evidenced, with QA-083-19 now closed by Engineer owner/non-owner and Manager／Admin three-domain authority readback. DEV-079 contract 22/22、layout 3/3與recognition layout 3/3 are the current replacement evidence, not a rewritten PASS for the legacy runner. `.ai-doc/qc/qc-dev-072-pdm-action-discoverability-2026-08-14.md` records the accepted-superseded disposition and QA-083-24 closure. DEV-079 contract and `typecheck:app` have been rerun PASS. No expected or product data was changed.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`
3. `.ai-doc/qa/qa-pdm-entity-detail-drawer-validation-plan-2026-07-09.md`
4. Drawer behavior authority: `.ai-doc/specs/SPEC-PDM-DETAIL-DRAWER-001-system-detail-drawer-standard.md`
5. Master workbench authority: `.ai-doc/specs/SPEC-PDM-MASTER-WORKBENCH-001-drawing-part-master-layout.md`
6. Relation-view authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
7. Contextual action authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
8. Current code anchors: `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/parts/page.tsx`, `src/components/numbering-contextual-entrypoints.tsx`
9. DEV-067 architecture: `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`
10. DEV-067 executable QA: `.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`
11. DEV-083 RD Implementation Contract: `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` § `2026-08-20 DEV-083 RD Implementation Contract`
12. DEV-083 ADR amendment: `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md` § `2026-08-20 DEV-083 Amendment`
13. DEV-083 compatible core contract: `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md` §0B
14. DEV-083 QA: `.ai-doc/qa/qa-dev-083-part-relation-readonly-drawer-fullpage-workspace-validation-plan-2026-08-20.md`

Human decisions:

- Same object ID should not have different visible truth by source module.
- The rule applies to drawing numbers and part numbers.
- Root/drawing/part clicks must open matching entity details.
- Keep the three entry pages because their tasks differ.
- Source context can change focus/highlight and server-authorized projection depth, but never object identity, underlying truth or permission. Omitted/summary projections are an explicit task policy, not another object version.
- Drawing owner does not expose Part detail; Part owner does not receive Drawing files/revision detail; Relation exposes the full aggregate; assigned active review exposes the exact reviewed aggregate.
- DEV-083: Part／Relation drawers follow the same browse-only task mode as Drawing; editing moves to canonical full-page URLs while the three list entry pages remain separate.
- DEV-083: one candidate aggregate has one `/numbering/workspaces/[workspaceId]`; formal Part and Relation use separate stable-ID owner routes. Share only the page mechanics and candidate editor body; keep Part attributes, Relation tree/matrix and Drawing preview/OCR domain-owned.
- DEV-083: do not refactor the current Drawing workspace in this phase and do not introduce `GenericWorkbench<T>`, schema-driven editors or a cross-domain action runner.
- DEV-083: Part／Relation approval drawer is also zero-write; `/approvals/[requestId]` becomes the existing-authority, three-domain exact reviewer workspace so the shared drawer does not retain a command runner.
- DEV-083: exact return preserves allowlisted list query/filter/sort/layout/history/cursor/page/detail/selection/focus; route identity or intent never expands permission.

Authorization boundary:

- Phase 0 documentation is complete.
- Phase 1A target-aware local implementation is complete and verified locally.
- Phase 1B shared shell extraction was authorized and implemented locally on 2026-08-07; release remains gated.
- DEV-067 composer/projection/server-policy implementation is `Local RD Implemented / Local QA-QC Passed`; browser manifest and focused DB/build evidence are complete, with production deploy, merge, PR and release still unauthorized.
- DEV-083 documentation and local implementation are complete within the exact 28-source／19-script boundary, dirty-hunk protection, function/type delta, baseline and named runners. Focused contract/API/browser, disposable mutation, typecheck, lint and isolated build are evidenced; QA-083-11/12/13/17/18/19 are closed by mutation evidence including Engineer owner/non-owner and Manager／Admin three-domain authority readback; DEV-067 parent browser is now 18/18 PASS, while DEV-072 remains an explicitly retained `accepted-superseded` legacy runner disposition awaiting independent-QC acceptance and QA-083-24 closure. Commit／merge／PR／deploy／release remain unauthorized.
- Production deploy, Supabase live cutover, merge, PR, rollback, production smoke and release artifacts require explicit release authorization.

Stop if:

- RD requires a global reviewer permission bypass, cross-domain data owner or snapshot-backed visible object detail.
- RD cannot preserve Drawing preview/attachment/readiness or Part attributes/permitted documents inside their domain-owned projections.
- API returns `full` projection payloads to contexts that should receive `summary/none`, even if the UI hides them.
- Required Relation/review full projections cannot be hydrated in one bounded consistency boundary, or multi-target review has no canonical aggregate/decision scope.
- The implementation would merge the three entry pages instead of unifying object detail.
- DEV-083 would produce multiple candidate URLs, duplicate drawer/full-page command paths, retain any approval drawer decision, add domain conditionals／command href inside the shared page frame, require client-side cursor/data joins, create a universal editor/action runner, or require the current Drawing workspace to be refactored before Part／Relation can ship.
- Any step needs production/Supabase live changes, direct data repair/deletion, merge, PR, rollback or release artifacts.

### DEV-PDM-APPROVAL-PLATFORM-001

Status: Phase 1A-1B local implementation complete; Phase 1C-A reviewer entrypoint consolidation complete; Phase 1C-B legacy redirect implemented and locally verified; Phase 1C-C drawing object pending-review projection implemented and locally verified; Phase 1C-D / `DEV-067` is `Local RD Implemented / Local QA-QC Passed`; transitional adapters, friendly-route delegation and guarded migration dry-run/apply tooling present; release/live migration not authorized. DEV-090 is the current Relation amendment: new Relation matrix edits do not enter `/approvals`, and only Drawing／Part owner drawers provide matrix read/edit. Relation review traces／snapshots remain historical evidence only. It captures the user's 2026-07-08 decision that launch timing is not urgent, stability is preferred, and full-system approval platformization should be completed before launch. The selected architecture is shared approval core plus domain-specific handlers, not fragmented approval islands and not a monolithic all-domain apply module. ADR 002 selected additive v2 platform tables; local implementation added platform schema, APIs, `/approvals`, legacy adapters, friendly decision routes through the platform facade, focused QC, guarded migration reporting/self-test, build and browser evidence. Phase 1C-A now provides one `審核工作台` primary reviewer sidebar entry, a reviewer-role/company-scoped pending badge and workbench filters; Phase 1C-B now redirects legacy reviewer routes into equivalent workbench filter states after adding drawing revision impact review parity; Phase 1C-C now shows compact pending-review cues on affected drawing numbers and attachment revisions. The human-confirmed Phase 1C-D contract intentionally replaces approval-only visible details for Drawing/Part; `/approvals` remains the inbox, while assigned reviewers receive full projections only inside exact active request/company scope plus one context action bar and safe return path. Exact implementation and QA are in DEV-067 master SPEC/QA plan.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`
3. `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-001-shared-core-domain-handlers.md`
4. `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-002-v2-platform-tables.md`
5. `.ai-doc/qa/qa-pdm-approval-platform-validation-plan-2026-07-08.md`
6. `.ai-doc/qc/qc-pdm-approval-platform-report-2026-07-08.md`
7. Related numbering entrypoint authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
8. Related submission gate authority: `.ai-doc/specs/SPEC-PDM-SUBMISSION-GATE-001-research-transfer-package-readiness.md`
9. Related lifecycle authority: `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`
10. Current approval code anchors: `db/schema.sql`, `src/lib/repositories/approval-platform-async-repository.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/approval-platform.ts`, `src/app/api/approvals`, `src/app/api/numbering/drawings/route.ts`, `src/app/approvals/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `src/components/master-attachment-panel.tsx`, `scripts/qc-pdm-approval-platform.mjs`, `scripts/generate-pdm-approval-platform-migration-dry-run.mjs`
11. DEV-067 entity-detail UI authority: `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`; architecture: `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`; canonical Drawing data authority: `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md`
12. DEV-067 executable QA: `.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`

Current local implementation delivery:

- `DEV-067 / Phase 1C-D`（Drawing／Part current）：Drawing/Part converge on one `UnifiedPdmEntityDetailDrawer` composer; domain projections remain owner-controlled and assigned active review is a server-scoped full aggregate over the same locked owner data. Relation full-page owner/review is historical and superseded by DEV-090 inline matrix.
- Review context and decision descriptors enter the same projection order and single action bar for Drawing／Part; Relation direct save does not create an approval request or decision.
- Safe same-origin `returnTo` preserves the originating filters and selected request. DEV-090 is the current Relation authority; local implementation is complete, while production/schema/release remains unauthorized.

Human decisions:

- Launch timing is not urgent.
- Stability is preferred over short-term speed.
- Full-system approval platformization should be done before launch.
- Use shared approval core plus domain-specific handlers.
- Avoid both fragmented module-specific approval islands and one monolithic all-domain apply module.
- `1C`: Phase 1A starts with a no-migration architecture spike and ADR before choosing generalized existing tables or v2 platform tables.
- `2B`: Platform core, numbering/root/drawing/part and submission/BOM formal lifecycle are pre-launch blockers; cost/supplement may start as adapters.
- `3C`: All known historical approval-like records must be physically migrated before launch readiness; read adapters are transitional only.
- Reviewer-entrypoint decisions: `1B` single approval workbench primary sidebar entry; `2A` first anti-missed-review slice is pending-count badge only; `3 phased A -> B` keeps legacy reviewer pages reachable short-term and converges them into workbench filters/details long-term.

Authorization boundary:

- Phase 0 documentation is authorized and complete.
- Phase 1A-1C-C local product implementation is complete; further migration/release product work requires explicit authorization.
- Schema migration, Supabase live migration, production deploy/cutover, provider pointer change, direct data repair/deletion, merge, PR, rollback and release artifacts require separate authorization.
- Future migration/release work must start from the existing ADR 002 platform-table decision and the current dry-run/apply guardrails.

Stop if:

- RD needs live schema/data migration, deployment, rollback or production smoke without release/data authorization.
- RD needs fragmented formal approval inboxes at launch.
- RD needs one monolithic all-domain apply module.
- RD needs direct formal lifecycle mutation without platform audit.
- RD needs root obsolete without impact preview and aggregate root intent.
- RD needs an approval action without a deterministic domain handler.
- RD wants cost/supplement adapters to be the final launch-readiness state.
- RD cannot physically migrate known historical approval-like records without data loss or ambiguity.
- RD needs production/Supabase live migration, direct data repair/deletion or release artifacts.

### DEV-PDM-FILE-STORAGE-001

Status: Historical adapter implementation / local QC passed; its unexecuted production target was superseded on 2026-07-13 by `DEV-046`. The completed provider/bucket/key pointers, provider-aware reads, fail-closed Supabase adapter, local fallback, hash/manifest and migration/backup helpers remain reusable evidence. Current target: Cloud SQL PostgreSQL metadata/transactions + GCS binary authority in Google Taiwan; Shared Drive is approved delivery/collaboration only.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-FILE-STORAGE-001-supabase-core-google-drive-backup.md`
3. `.ai-doc/decisions/ADR-PDM-FILE-STORAGE-001-supabase-core-google-drive-backup.md`
4. `.ai-doc/qa/qa-pdm-file-storage-supabase-core-drive-backup-validation-plan-2026-07-08.md`
5. `.ai-doc/qc/qc-pdm-file-storage-supabase-core-drive-backup-report-2026-07-08.md`
6. Existing Supabase DB runtime authority: `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`
7. Existing Supabase target decision: `.ai-doc/decisions/ADR-SUPABASE-DB-001-runtime-provider-and-target.md`
8. Existing storage cost/provider background: `.ai-doc/reports/pm/pdm-file-storage-cost-control-development-plan-2026-06-10.md`
9. Relevant storage service code: `src/lib/file-storage.ts`
10. Relevant backup helper code: `src/lib/file-storage-backup.ts`, `scripts/generate-file-storage-drive-backup-plan.mjs`
11. Relevant legacy Drive code: `src/lib/gdrive.ts`
12. Relevant Drive settings UI/API surfaces: `src/app/settings/page.tsx`, `src/app/api/settings/gdrive/folders/route.ts`

Human decisions:

- 2026-07-13 supersession: `DEV-046` decisions `1B / 2A / 3A` replace the following storage-provider target while retaining its completed adapter evidence.

- `1B`: Supabase Postgres and Supabase Storage become the PDM core authority.
- `2A`: Existing local / legacy Google Drive files are migrated in one controlled migration before cutover; no long-term dual-primary.
- `3A`: Google Drive is async best-effort backup only, using version/type folders and manifest/hash evidence to avoid same-folder same-filename conflicts.
- RD supervisor `1C`: Drive backup uses tiered coverage: released files/packages are required and permanent in the first version, draft/in-review/master files are selective, generated preview derivatives are not backed up by default.
- RD supervisor `2A`: First-version Drive backup does not automatically delete or overwrite backed-up file blobs.
- RD supervisor `3B`: Drive backup includes non-secret metadata snapshots as restore aids only; snapshots are not PDM authority.

Authorization boundary:

- Local RD implementation and local QC are complete.
- Supabase bucket creation, RLS policy changes, provider pointer switch, one-time migration execution, Google Drive live backup worker/external writes, real restore drill, retention cleanup/deletion, production deploy/cutover, direct data repair/deletion, merge, PR, rollback and release artifacts require explicit separate authorization.
- `DEV-STORAGE-COST-001` remains cost-control / alternate-provider background; current production-provider authority is `DEV-046`.

Stop if:

- RD needs Google Drive as primary source, reverse-sync source, or release blocker.
- RD needs public Supabase PDM source buckets.
- RD needs service-role or S3 access keys exposed to browser/client code.
- RD needs Supabase Storage S3 bucket versioning as the PDM version model.
- RD needs long-term dual-primary local/Drive/Supabase storage after cutover.
- RD needs a runtime provider pointer switch before migration parity and rollback evidence exist.
- RD needs generated preview derivatives backed up by default.
- RD needs automated Drive backup deletion/overwrite in the first version.
- RD needs metadata snapshots containing secrets, credentials, session tokens, signed URLs or auth payloads.

### DEV-PDM-ACCESS-CONTROL-001

狀態: 授權的鉦富先上線切片已完成並通過本地驗證。角色管理規則矩陣已改為中文管理語言，並補上預設 v3 rule version seed 自修復。身分提供者、完整路由切換、久方工作區與正式環境階段仍是 RD Contract Ready / 未授權。

閱讀:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
3. 既有設定權責邊界: `.ai-doc/specs/SPEC-PDM-SETTINGS-CENTER-001-system-settings-center-secret-lifecycle.md`
4. 既有角色/代理 QA 脈絡: `.ai-doc/qa/qa-pdm-numbering-permission-guard-validation-plan-2026-06-01.md`, `.ai-doc/qa/qa-pdm-numbering-role-delegation-ui-validation-plan-2026-06-01.md`
5. 已實作的上線切片檔案：`db/schema.sql`, `db/postgres/005_access_control_launch_governance.sql`, `supabase/migrations/20260707010000_access_control_launch_governance.sql`, `src/lib/db.ts`, `src/lib/numbering-permission-codes.ts`, `src/lib/repositories/numbering-repository.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/access-control-async-repository.ts`, `src/app/api/numbering/admin/matrix/route.ts`, `src/app/settings/page.tsx`, `scripts/qc-pdm-access-control-governance.mjs`
6. 既有身分/auth 脈絡，只做理解用: `src/lib/auth-async.ts`, `src/lib/auth.ts`, `src/lib/repositories/user-async-repository.ts`, `src/lib/numbering-permission-guard.ts`, `src/lib/permissions.ts`, `src/lib/company-context.ts`

使用者決策:

- `PDM User ID` 獨立於 Google 信箱。
- Google 信箱與本機/無 Google 帳號都是登入方式，不是授權來源。
- 第一版只上線一個自動判斷的鉦富工作區；未來久方擴充必須沿用工作區抽象層，不新增一般管理員公司選擇器。
- 鉦富/久方這類法律公司或資料所有者是工作區內的選用隱藏分類，不是日常權限設定主軸。
- 部門用於歸屬、待辦分派與預設主管，不是動作權限來源。
- 角色決定可做的動作；範圍模板決定角色套用在哪裡。
- 角色權限設定 UI 拆開「角色/動作定義」與「使用者/範圍指派」。
- 一般管理員看到唯讀目前工作區，不看到公司選擇器。
- 角色 UI 用角色清單/詳情、使用者權限、外部專員、異動紀錄；不得變成公司 x 部門 x 角色 x 權限的大矩陣。
- 使用者指派要有範圍模板與儲存前權限預覽。
- 外部專員指派要有內部負責人、指定範圍與第一次 90 天複核日。
- HCS `1C`: 第一版用可上線的最小 UI 加保守後端相容層。
- HCS `2A`: 一般管理員只看保守範圍模板；`workspace_all` 只給系統/PDM 管理員或 seeded policy。
- HCS `3A`: 外部專員預設只能讀取、留言與提供建議；不預設建立、編輯、審核、發行、批次下載或不受控匯出。
- HCS follow-up `1`: 外部專員複核預設 90 天，到期提醒與留紀錄，不自動停權。
- HCS follow-up `2B`: 第一版角色範圍為研發/研發主管所屬部門、品保預設品質視圖、製造/採購正式資料、外部專員指定範圍。
- HCS follow-up `3B`: 無 Google 使用者由管理員邀請並於第一次登入設定密碼。
- 使用者確認 A+ 工作區策略：鉦富先上線、保留未來久方擴充，不做平台級 SaaS console 或一般管理員公司選擇器。
- RD 主管 follow-up `2A`: Google SSO/本機登入只能連到管理員已建立或已邀請的 PDM 使用者；不允許自行註冊或網域自動授權。
- RD 主管 follow-up `3B with guard`: 先建身分/組織/角色/範圍基礎，再旁路比對與受控 route migration；拒絕一次性完整權限切換。
- 使用者面向只使用「外部專員」。
- 必須支援多角色與多部門/專案/產品/客戶範圍。
- 外部專員是 PDM 使用者，但不在內部組織樹下；必須有內部負責人、指定範圍、90 天軟性複核提醒與異動紀錄。
- PDM 主控角色、審核與權限；Google Workspace 只提供帳號/Drive 來源。
- 拒絕共用人員帳號。

授權邊界:

- Phase 0 文件已完成。
- 2026-07-07 使用者授權的 Phase 2-4 本地上線切片已完成並驗證。
- 2026-07-07 依使用者回報修正角色管理規則矩陣：第一欄改為唯讀「規則摘要」並由觸發動作、條件、控制與審核角色自動產生；2026-07-08 進一步改成「情境 / 處理」使用者語言，避免斜線串欄位與系統控制詞，且情境與處理在畫面分行顯示；2026-07-09 依使用者決策移除一般審核矩陣的「阻擋使用 / 阻擋發行」手動設定，只保留「是否需要審核 / 標示方式」，一般審核規則由系統推導為不阻擋工作中使用、使用處標示風險、正式發行一律進 gate；動作、階段、狀態、料件、風險與硬性限制改用中文管理語言；QC 已防止自由輸入規則名稱、`actionCode`、`riskFlag`、狀態代碼與硬性規則代碼回到可見 UI。
- 2026-07-07 補上 numbering repository 的 v3 rule version seed 自修復，避免舊本機資料庫缺 `numbering-rule-v3-alpha-root` 時 admin matrix API 因 FK 失敗。
- Phase 1 無 Google 邀請/首次密碼設定已由 `DEV-PDM-ACCOUNT-INVITATION-001` 完成本地實作；`DEV-PDM-GOOGLE-IDENTITY-001` 已完成 `auth_identities`、Google 邀請式綁定、provider-neutral lookup 與帳號狀態 fail-closed。本地完成不等於 live provider 已啟用；Google Cloud credential、正式 migration、完整帳號生命週期與 release 仍需後續 gate。
- 目前相容面以外的完整路由盤點、旁路比對、feature-flag cutover 與權限整合仍未授權。
- 未來久方 provisioning 仍未授權。
- 正式 rollout、migration、provider cutover、live Supabase migration、直接修資料/刪資料與 release artifacts 需要明確 release 授權。

停止條件:

- RD 需要 Google Workspace 群組直接主控 PDM 角色。
- RD 需要一般管理員跨 tenant 公司切換。
- RD 需要一般鉦富使用者/角色設定時出現公司或工作區選擇器。
- RD 需要部門歸屬直接給動作權限。
- RD 需要 Google 自行註冊或依網域自動授權。
- RD 需要外部專員預設具備審核或發行權。
- RD 需要外部專員預設可建立、編輯、審核、發行、批次下載或不受控匯出。
- RD 需要把外部專員 90 天軟性複核改成自動停權或 hard expiry，且未另行授權。
- RD 需要共用人員帳號。
- RD 需要高風險角色/範圍變更不經預覽、原因與異動紀錄。
- RD 需要無路由盤點、無旁路差異證據、無 feature flag、無 rollback/recovery gate 的一次性完整權限切換。
- RD 需要正式部署、migration、live OAuth setup、直接修資料/刪資料，或改 production schema/RLS。

### DEV-PDM-NUMBERING-004

Status: Implemented / local verification passed for Phase 1-3; release not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
3. `.ai-doc/qa/qa-pdm-numbering-004-contextual-entrypoints-validation-plan-2026-07-08.md`
4. `.ai-doc/qc/qc-pdm-numbering-004-contextual-entrypoints-report-2026-07-08.md`
5. Existing identity authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-003-alphanumeric-root-identity.md`
6. Existing relation-view authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
7. Existing lifecycle authority: `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`
8. Existing ownership/security authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
9. Current implementation surfaces: `src/components/numbering-contextual-entrypoints.tsx`, `src/components/number-state-workspace.tsx`, `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/parts/page.tsx`, `src/app/api/numbering/roots/[rootCode]/*`, `src/app/api/lifecycle/obsolete-requests/route.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/lib/numbering-async.ts`, `src/lib/numbering-permission-codes.ts`, `db/schema.sql`, and `scripts/qc-pdm-numbering-contextual-entrypoints.mjs`; the former standalone request page was retired by DEV-048.

Human-confirmed problem:

- Existing root with `M01`: user cannot find where to add `M02` or `R01`.
- Existing drawing with `P01`: user cannot find where to add `P02`.
- Root/drawing/part formal obsolete request entrances are not discoverable in object-context UI.

Human decisions:

- `1B`: first delivery is a usable local vertical slice with UI/API/repository/audit/QA support.
- `2B+C`: root obsolete is a visible entry with impact preview and aggregate approval package supporting whole-root batch intent; no one-click mutation.
- `3B`: primary entries live in root/drawing/part detail drawers; `/numbering/request` is only a fallback with `既有主根號追加`.

Authorization boundary:

- Phase 1-3 local product implementation is authorized and complete.
- Production deploy, Supabase live cutover, provider pointer change, direct runtime DB mutation, direct data repair/deletion, merge, PR, rollback and release artifacts require separate authorization.

Stop if:

- RD needs root obsolete without impact preview and approval.
- RD needs existing-root append to create a new root.
- RD needs an `R` drawing to become manufacturing basis.
- RD cannot preserve root-level reason and child target list in root obsolete approval.
- RD needs production deploy, live migration, direct DB mutation or release artifacts.

### DEV-PDM-SUBMISSION-GATE-001

Status: Phase 1 local implementation passed on 2026-07-10. Parent Phase 2 and Phase 4 are RD Contract Ready / Not Requested This Turn. Technical-transfer Phase 3 implementation is delegated to child `DEV-041`: Phase 3A-0 Local Implementation Complete / QA Passed 2026-07-13; Phase 3A-1 through 3C RD Contract Ready / Not Requested This Turn. Release Gate Required for production work.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SUBMISSION-GATE-001-research-transfer-package-readiness.md`
3. `.ai-doc/decisions/ADR-PDM-SUBMISSION-GATE-001-transfer-package-and-exception-policy.md`
4. `.ai-doc/qa/qa-pdm-submission-gate-research-transfer-package-validation-plan-2026-07-07.md`
5. `.ai-doc/qc/qc-pdm-submission-gate-phase1-report-2026-07-10.md`
6. Phase 3A transfer intake spec: `.ai-doc/specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md`
7. Phase 3A QA plan: `.ai-doc/qa/qa-pdm-transfer-package-intake-pack-and-go-validation-plan-2026-07-10.md`
8. Phase 3A-0 QC report: `.ai-doc/qc/qc-pdm-transfer-package-phase3a0-report-2026-07-13.md`
9. Existing drawing submission authority: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
10. Existing workbench authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
11. Existing relation view context: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
12. Existing release lifecycle authority: `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
13. Implemented surfaces: `src/lib/transfer-packages.ts`, `src/lib/transfer-package-api.ts`, `src/lib/repositories/transfer-package-async-repository.ts`, `src/app/api/transfer-packages`, `src/components/transfer-package-workbench.tsx`, `src/app/transfer-packages`, `db/postgres/010_transfer_package_phase3a0.sql`, `scripts/qc-pdm-transfer-package-phase3a0.mjs`.

Human decisions:

- User selected `1B`: submission page must let the user choose `研發送審` or `技術移轉送審`.
- User amended the rule: `技術移轉送審` must not be a direct single drawing or single part submission; it must be a case-scoped transfer package for a development case or design-change case.
- User selected `2B`: required-data rules use a versioned submission rule matrix.
- User selected `3B`: technical transfer hard-blocks missing required data; research submission may allow controlled manager exception with reason and audit.
- Follow-up `1B`: one-item technical transfer package is allowed only with package context, case/change reason, `no other affected items` declaration and reviewer scope confirmation.
- Follow-up `2B`: technical transfer does not allow missing-required-data exception; applicable Manufacturing/Procurement/QA/QC sign off after readiness passes.
- Follow-up `3C`: research exceptions may be submitted with reason, but final approval requires reviewer or supervisor exception decision.
- RD supervisor review `1C`: `ApprovedForTransfer` is controlled handoff package approval, not formal master release. RD Manager/Admin must trigger existing release workflow separately.
- RD supervisor review `2B`: rule matrix determines sign-off applicability; applicable roles must sign, and not-applicable requires rule source or RD Manager/Admin reason/audit.
- RD supervisor review `3B`: package item or readiness-driving data changes invalidate readiness snapshot and affected sign-offs; package must be re-resolved and affected roles re-sign.
- 2026-07-10 Phase 3A guided decision `1B`: Pack-and-Go ZIP upload first enters `Transfer Intake`; integer major baseline is frozen only after human-confirmed classification, BOM, missing-file review and mapping.
- 2026-07-10 Phase 3A guided decision `2A`: first implementation path accepts Pack and Go or equivalent path-preserving ZIP and does not require SolidWorks Add-in; it preserves relative paths and must not overclaim native SolidWorks open verification.
- 2026-07-10 Phase 3A guided decision `3A`: system suggests classifications for part drawings, transient subassemblies, formal subassemblies and top assembly, but humans retain final adjustment authority over all classifications.
- 2026-07-10 UX guided decision `1B`: upgrade existing `/transfer-packages/new` into a transfer package workbench; do not create one page per transfer subtask.
- 2026-07-10 UX guided decision `2B`: use adapter cards inside the workbench to summarize existing BOM, attachment, drawing/part and approval modules; heavy editing stays in owner modules.
- 2026-07-10 UX guided decision `3B`: first recommended product slice is Phase 3A-0 workbench shell, module entry points and blocker summary; full ZIP parser is deferred to Phase 3A-1.
- 2026-07-10 RD completeness decision `1A`: positive integer major belongs to immutable transfer-package baseline; controlled parts, formal subassemblies and top assembly retain independent revisions, and each baseline stores exact revision/hash snapshots.
- 2026-07-10 RD completeness decision `2A`: opening `/transfer-packages/new` is read-only; only required case data plus explicit `建立技轉包` creates a persistent Draft and stable package ID.
- 2026-07-10 RD completeness decision `3A`: child product delivery is `DEV-041`; `DEV-005` remains complete for Phase 1 and parent governance.
- 2026-07-13 design-change decision `1A`: later changes create a new delta package linked to prior current-effective configurations; approved packages are terminal and unchanged evidence is inherited into complete candidates.
- 2026-07-13 multi-top decision `2A`: all governed top assemblies inside one package approve atomically; staged timing requires separate packages.
- 2026-07-13 formal defer decision `1C`: only interchangeable/backward-compatible, non-critical and sufficiently evidenced impacts may defer with R&D Manager reason, owner, due date, follow-up and exact-old-revision availability.
- 2026-07-13 visible-state decision: verified no-change shows `不需進版`; defer/update internal states both show only `已非最新版 / 待更新`.
- 2026-07-13 suggestion-authority decision `1A`: assembly-impact suggestions use deterministic, versioned pure rules with normalized input hash, matched rule IDs and reasons; no AI/LLM/network call or automatic decision authority is allowed.
- 2026-07-13 formal no-change decision `2B`: every formal-lane `no_change` requires R&D Manager approval after exact candidate configuration and SolidWorks verification evidence.
- 2026-07-13 defer-follow-up decision `3A`: formal defer creates canonical `transfer_follow_up` data with owner/due time/evidence and projects it idempotently into the existing workbench and `/numbering/tasks`; no standalone page or global generic-task due-date change is introduced.

Authorization boundary:

- Phase 1 local product slice is implemented and QC-passed.
- `DEV-041` Phase 3A-0 is implemented locally and QA-passed; its local evidence does not authorize live migration or release.
- `DEV-041` Phase 3A-1 through 3C are contract-ready. Each phase still requires the prior child-phase entry evidence before implementation or promotion.
- Parent Phase 2 research exception and Parent Phase 4 rule admin remain under `DEV-005` and were not requested this turn.
- Schema migration, production deploy, Supabase live cutover, direct data repair/deletion, merge, PR, rollback and release artifacts require separate release/high-risk authorization.

Stop if:

- RD needs to allow single-item technical-transfer submission.
- RD needs missing-required technical-transfer exception.
- RD needs research exception final approval without reviewer/supervisor decision.
- RD cannot enforce one-item package declaration and reviewer scope confirmation.
- RD needs `ApprovedForTransfer` to directly mutate drawing/part/root lifecycle to `Released / Release`.
- RD needs stale readiness snapshots or stale affected sign-offs to remain valid after package changes.
- RD cannot provide canonical access-control capability/auth/API assignment for quality sign-off before child Phase 3C.
- RD needs production deploy, live migration or direct DB mutation.
- RD cannot preserve drawing/part owner-domain responsibility.
- RD cannot capture rule-set version with package readiness.
- RD needs full ERP sync, supplier portal or visual BOM/CAD graph in the first slice.

### DEV-PDM-TRANSFER-PACKAGE-INTAKE-001

Status: `DEV-041` Phase 3A-0 Local Implementation Complete / QA Passed 2026-07-13; Phase 3A-1 to 3C RD Contract Ready / Not Requested This Turn.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-041`
2. `.ai-doc/specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md`
3. `.ai-doc/qa/qa-pdm-transfer-package-intake-pack-and-go-validation-plan-2026-07-10.md`
4. `.ai-doc/qc/qc-pdm-transfer-package-phase3a0-report-2026-07-13.md`
5. `.ai-doc/specs/SPEC-PDM-SUBMISSION-GATE-001-research-transfer-package-readiness.md`
6. `.ai-doc/decisions/ADR-PDM-SUBMISSION-GATE-001-transfer-package-and-exception-policy.md`
7. `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md`
8. `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`
9. `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
10. `.ai-doc/specs/SPEC-PDM-FILE-STORAGE-001-supabase-core-google-drive-backup.md`

Execution boundary:

- Phase 3A-0 is complete locally: explicit persistent Draft creation, stable package ID, shared workbench shell, scope, adapters, blockers and return context.
- The next possible product slice is Phase 3A-1 only after an explicit implementation request and acceptance of Phase 3A-0 evidence. ZIP parsing/classification belongs to 3A-1; mapping/BOM/baseline, readiness and review/sign-off remain later phases.
- Package baseline integer never synchronizes item revisions; incomplete manual/file-preview BOM never passes baseline.
- Formal submit requires real-machine SolidWorks open/missing-reference evidence for the exact materialized candidate configuration, without requiring an Add-in.
- One package may govern multiple explicitly selected top assemblies and approves atomically. Later design change uses a new delta package with inherited unchanged evidence; approved packages are terminal.
- System assembly-revision suggestions require human `no_change`/`defer`/`update`; development decimal and formal integer impacts are strictly isolated. Formal defer follows the Q5 `1C` compatibility/risk/manager/follow-up Gate. Human-visible status is limited to verified `不需進版` or `已非最新版 / 待更新`.
- Impact suggestions are deterministic and versioned with no AI/LLM/network authority. Every formal `no_change` requires R&D Manager approval. Formal defer owns a canonical `transfer_follow_up` with due time and an idempotent projection into the existing task center; the generic task remains non-canonical and its global no-due-date policy is unchanged.
- Formal package download, candidate materialization and SolidWorks verification resolve the exact configuration manifest, item revisions and hashes; ambiguous filename-based `latest` resolution is forbidden. Confirmed/approved canonical evidence is immutable. Drive backup remains tiered: released evidence is required/permanent in the first version, pre-release evidence is selective and existing mirrored blobs are never auto-overwritten or auto-deleted.
- No product code, schema migration, production data, provider change, SolidWorks integration or release work was performed by the document-completeness review.

Stop if:

- GET/open must create a package, owner logic must be duplicated, company/RLS boundary cannot be enforced, parser cannot stream/fail closed, a formal/top assembly can baseline without controlled identity, or transfer approval would directly release a master.
- Development impact would stale formal configuration, formal defer could bypass its Gate, UI must expose separate normal defer/in-progress badges, multi-root approval cannot be atomic, or an approved package must be reopened.

### DEV-PDM-BOM-MODULE-ENTRY-001

Status: `DEV-060 Local RD/QA/QC Passed / Commit Pending / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-060`
2. `.ai-doc/decisions/ADR-PDM-MATERIAL-IDENTITY-REVISION-001-part-number-vs-controlled-definition-revision.md`
3. `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md` section 17
4. `.ai-doc/qa/qa-dev-060-bom-entry-material-identity-validation-plan-2026-08-10.md`
5. `.ai-doc/qc/qc-dev-060-bom-entry-material-identity-validation-report-2026-08-10.md`
6. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`
7. `.ai-doc/specs/SPEC-PDM-REVISION-POLICY-002-release-gate-and-suggestion-engine.md`
8. `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md` only when changing the BOM
   review handoff

Execution boundary:

- Human decisions: `1A` = independent two-step full page; material identity rule = Part Number has no Revision,
  Drawing/BOM are independently revisioned; `3B` = CAD, SolidWorks XLS and blank/manual are all first-release sources.
- Phase 1A canonical ownership/migration、Phase 1B API/permission/idempotency、Phase 1C兩步驟三來源UI與Phase 1D
  review/release/export/read integration均已完成；server另阻擋occupied/non-forward BOM Rev。
- BOM review remains canonical `/approvals?domain=bom`; production-slice open-page/mutation allowlists remain unchanged.
- 本機產品與isolated migration/runtime已完成；沒有apply live migration、修改production資料、stage/commit、deploy或release。

Next step:

- 若要commit、live migration、staging/production deploy或release，另走Git/release gate；不得把本機PASS當作production evidence。

Stop if:

- Canonical Part Number ownership cannot replace submission ownership; legacy BOM Rev must be guessed or Released
  history changed/deleted; three sources cannot share atomic idempotent create authority; company/API permission cannot
  fail closed; or implementation requires approval-authority change, live migration, production mutation/deploy/release.

### DEV-PDM-BOM-VISUAL-EDITOR-002

Status: `DEV-071 Local RD Implemented / AI Real-browser QC Passed / Human Confirmed / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-071`
2. `.ai-doc/specs/SPEC-BOM-VISUAL-EDITOR-001-xmind-style-bom-editor.md` sections 7-8, especially section 8 RD Implementation Contract
3. `.ai-doc/qa/qa-dev-071-ai-full-operation-validation-plan-2026-08-13.md` for the current AI-operated, every-feature QC gate
4. `.ai-doc/qa/qa-dev-071-xmind-bom-editor-validation-plan-2026-08-13.md` for historical focused baseline only
5. `.ai-doc/qc/qc-dev-071-xmind-bom-editor-2026-08-13.md` for latest AI real-browser QC evidence and local release gate
6. `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md` for current Draft, review, release and export authority
7. `.ai-doc/specs/SPEC-PDM-DETAIL-DRAWER-001-system-detail-drawer-standard.md` only when changing drawer behavior

Human-confirmed decision:

- Floating Topic is required during editing. It belongs to a visibly separate `未納入 BOM` Draft staging area, may survive save/reopen, and becomes canonical only after the user places it into the formal tree.
- Unresolved Floating Topics block review, release and formal export in both UI and server paths. They must never be silently deleted, excluded or assigned a guessed parent.

Execution boundary:

- Local Phase 1A～1D is complete: schema/repository/API, editor core, XMind spatial UI and focused QA/QC all have traceable evidence.
- Preserve `DEV-060` as completed local entry/material-identity/revision integration; DEV-071 is a separate UX enhancement and does not reopen that delivery.
- Formal BOM remains a deterministic, auditable tree. XMind free positioning is only a Draft staging mental model, never canonical BOM order or relationship authority.
- Production/live migration、formal data、stage/commit/merge/PR/deploy/release remain separately gated.

Next step:

- Production adoption requires an explicit release gate: review migration plan, apply live PostgreSQL migration, deliberately activate `PDM_BOM_XMIND_EDITOR_V2_ENABLED`, deploy and run production smoke. None is authorized by this local completion.

Stop if:

- Floating Topics would share ambiguous `parent_line_id = null` semantics with root children, disappear after Draft save, bypass server submission/export gates, lose descendants silently, or cannot participate in deterministic Undo/Redo.
- Implementation would overwrite dirty `db/schema.sql`、`package.json`、`src/app/globals.css`、`src/lib/bom-create-context.ts` or untracked migration 033/034 instead of preserving them hunk-by-hunk.

### DEV-PDM-DRAWING-PART-RELATION-VIEW-001

Status: Implemented / local verification passed for Phase 1-3.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
3. `.ai-doc/qa/qa-pdm-drawing-part-relation-view-validation-plan-2026-07-07.md`
4. Existing ownership authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
5. Existing ownership ADR: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
6. Existing layout baseline: `.ai-doc/specs/SPEC-PDM-MASTER-WORKBENCH-001-drawing-part-master-layout.md`
7. Existing identity-list context: `.ai-doc/specs/SPEC-PDM-IDENTITY-LIST-001-master-list-primary-columns.md`
8. Implemented surfaces: `src/app/numbering/search/page.tsx`, `src/app/api/numbering/relations/route.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/lib/numbering-async.ts`, `src/app/globals.css`, `src/app/parts/page.tsx`, `scripts/qc-pdm-numbering-search-ui.mjs`, `scripts/qc-pdm-master-workbench-layout.mjs`, `scripts/qc-pdm-drawing-part-relation-view.mjs`.

Human-confirmed problem:

- Current 圖料工作台 flat list repeats root/drawing/part rows and does not show the relationship.
- The UI must support one root to many drawings, one drawing to many parts and one part to multiple drawings.
- Default view should be root-grouped relationship tree; matrix is a review mode.

Authorization boundary:

- Phase 1-3 local implementation is complete and verified.
- Production deploy, Supabase live cutover, schema migration, direct data repair/deletion, generic bulk relationship API, merge/PR/release/rollback artifacts remain not authorized.
- Verification evidence: `tsc`, lint, build, search UI 30/30, master workbench 205/205, relation view 56/56.

### DEV-PDM-NUMBERING-002

Status: Implemented / verification passed locally for Phase 1-4 local/runtime formal cutover. External production/Supabase live cutover remains approval-gated.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-002-compact-root-drawing-part-numbering.md`
3. `.ai-doc/decisions/ADR-PDM-NUMBERING-002-compact-root-drawing-part-identity.md`
4. `.ai-doc/qa/qa-pdm-numbering-v2-compact-identity-validation-plan-2026-07-07.md`
5. `.ai-doc/qc/qc-pdm-numbering-v2-compact-identity-report-2026-07-07.md`
6. `.ai-doc/qc/qc-pdm-numbering-v2-formal-cutover-report-2026-07-07.md`
7. Existing v1 authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-001-drawing-part-number-automation.md`
8. Related ownership/submission boundary: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
9. Implemented surfaces: `src/lib/numbering-identity.ts`, `db/schema.sql`, `db/postgres/001_initial_schema.sql`, `db/postgres/004_numbering_v2_compact_identity.sql`, `supabase/migrations/20260707000000_numbering_v2_compact_identity.sql`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/app/api/numbering/records/route.ts`, `src/app/api/numbering/drawings/route.ts`, `src/components/number-state-workspace.tsx`, `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, downstream submission/shared-3D/baseline helpers, import/export scripts, numbering QC scripts, `scripts/pdm-numbering-v2-cutover.mjs`, `scripts/qc-pdm-numbering-v2-formal-cutover.mjs`, `output/qc-pdm-numbering-v2-cutover/report.md` and `output/qc-pdm-numbering-v2-cutover-check/report.md`; DEV-048 later retired the standalone request page without changing identity authority.

Human decisions:

- New compact identities are `00001`, `00001-P01`, `00001-M01` and `00001-R01`.
- `00001` is a reusable PDM design-object root, not a project/order/equipment root.
- Visible drawing code only distinguishes manufacturing drawing from reference drawing.
- Reference subtype belongs in metadata, not number-code expansion.

Target behavior:

- New records use v2 compact format.
- v1 rows remain readable/searchable and gate-compatible.
- Manufacturing/reference logic is semantic: `MA/M` are manufacturing, `OT/R` are reference.
- `R/OT` drawings cannot become manufacturing basis.

Authorization boundary:

- Local Phase 1-4 implementation and runtime formal cutover are complete.
- Stop if work needs external production/Supabase live cutover, direct data repair/deletion outside the scripted cutover boundary, project/order/equipment numbering or more visible category codes.

### DEV-PDM-NUMBERING-003

Status: Implemented / verification passed locally for Phase 1-3; production/Supabase release remains not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-003-alphanumeric-root-identity.md`
3. `.ai-doc/decisions/ADR-PDM-NUMBERING-003-alphanumeric-root-identity.md`
4. `.ai-doc/qa/qa-pdm-numbering-003-alphanumeric-root-validation-plan-2026-07-07.md`
5. Existing implemented authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-002-compact-root-drawing-part-numbering.md`
6. Existing numbering ADR: `.ai-doc/decisions/ADR-PDM-NUMBERING-002-compact-root-drawing-part-identity.md`
7. Sequence integrity context: `.ai-doc/specs/SPEC-PDM-NUMBERING-SEQUENCE-CAPA-001-qc-isolation-and-sequence-integrity.md`

Human decisions:

- Future v3 roots use `A0001-Z9999`.
- Future v3 identities are `A0001-P01`, `A0001-M01` and `A0001-R01`.
- The leading letter is a capacity band only and must not be interpreted as project, customer, product line, drawing type or lifecycle state.
- Root remains a reusable PDM design-object root, not a project/order/equipment root.
- `P/M/R` remain the only visible identity/category codes.

Implemented behavior:

- New v3 creation generates alphanumeric roots instead of pure numeric roots.
- v1 and v2 rows remain readable/searchable.
- CSV/XLSX import/export preserves identity fields as strings and does not rely on user-adjusted spreadsheet formatting.
- Allocation order is `A0001 ... A9999, B0001 ... Z9999`, using the lowest available uncontrolled root.
- `R/OT` drawings remain blocked from manufacturing-basis gates.
- Local runtime master identities have been cut over to v3 through scripted dry-run, backup, apply and independent check.

Authorization boundary:

- Phase 1-3 local v3 creation/compatibility, dry-run and local/runtime cutover are implemented and verified.
- Current local code defaults normal new numbering to `numbering-rule-v3-alpha-root`, and local runtime master identities have been converted to v3.
- Do not run production/Supabase migration, provider pointer change, direct data repair/deletion outside the scripted local cutover boundary, release artifacts or allowed-letter changes such as excluding `I/O/Q` without explicit authorization.

Implemented Phase 1 surfaces:

- `src/lib/numbering-identity.ts`: v3 helper/parser/formatter and full `A-Z` letter sequence.
- `src/lib/repositories/numbering-async-repository.ts` and `src/lib/repositories/numbering-repository.ts`: v3 default creation, legacy numeric ordinal reservation and audit/control root evidence reservation.
- `src/app/api/numbering/relations/route.ts`, `src/app/numbering/search/page.tsx` and `src/app/parts/page.tsx`: wording separates manufacturing-basis relation from actual manufacturability.
- `scripts/qc-pdm-numbering-v3-alpha-root.mjs`: focused v3 governance QC.
- `scripts/pdm-numbering-v3-cutover.mjs`: v3 dry-run/apply/check with classifications `safe_map`, `collision`, `manual_review`, `protected_evidence_retained` and `out_of_scope`.
- `scripts/qc-pdm-numbering-v3-formal-cutover.mjs`: independent runtime cutover verification.

Verification:

- `npm.cmd run qc:pdm-numbering-v3-alpha-root`: passed 14/14.
- `npm.cmd run pdm:numbering-v3:cutover-dry-run`: passed with `safe_map=24`, `collision=0`, `manual_review=0`, `blockers=0`.
- `npm.cmd run pdm:numbering-v3:cutover-apply -- --allow-running-local-server`: passed; backup `data/backups/pdm-numbering-v3-cutover-20260707-131614/ai-pdm.sqlite`.
- `npm.cmd run qc:pdm-numbering-v3-formal-cutover`: passed 8/8.
- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm.cmd run qc:pdm-change-control`: passed 62/62.
- `npm.cmd run qc:pdm-numbering-core`: passed 241/241.
- `npm.cmd run qc:pdm-numbering-gap-reuse`: passed 8/8.
- `npm.cmd run qc:pdm-numbering-qc-isolation`: passed 46/46.
- `npm.cmd run build`: passed.
- `npm.cmd run dev:local:check`: passed; local URL `http://127.0.0.1:3000/`.

### DEV-PDM-NUMBERING-SEQUENCE-CAPA-001

Status: Implemented / verification passed locally for Phase 1-3. Phase 4 production/Supabase and any further data repair are blocked human re-entry.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-SEQUENCE-CAPA-001-qc-isolation-and-sequence-integrity.md`
3. `.ai-doc/qa/qa-pdm-numbering-sequence-capa-validation-plan-2026-07-07.md`
4. `.ai-doc/qc/qc-pdm-numbering-sequence-capa-report-2026-07-07.md`
5. `.ai-doc/qc/qc-pdm-numbering-sequence-repair-report-2026-07-07.md`
6. Existing numbering authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-002-compact-root-drawing-part-numbering.md`
7. Existing numbering ADR: `.ai-doc/decisions/ADR-PDM-NUMBERING-002-compact-root-drawing-part-identity.md`
8. Implemented surfaces: `scripts/numbering-qc-runtime-guard.mjs`, `scripts/pdm-numbering-sequence-repair-runtime.mjs`, `scripts/qc-pdm-numbering-qc-isolation.mjs`, `scripts/qc-pdm-numbering-sequence-integrity.mjs`, `scripts/qc-pdm-numbering-sequence-transaction.mjs`, `scripts/qc-pdm-numbering-duplicate-submit-guard.mjs`, `scripts/qc-pdm-numbering-gap-reuse.mjs`, `src/components/number-state-workspace.tsx`, `src/lib/db-async-provider.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`; UI idempotency ownership moved to the DEV-048 workspace.
9. Guarded allocating QC scripts include `scripts/qc-pdm-numbering-request-ui.mjs`, `scripts/qc-pdm-numbering-api-regression.mjs`, `scripts/qc-pdm-numbering-draft-lifecycle.mjs`, `scripts/qc-pdm-numbering-concurrency-reuse.mjs` and related numbering UI/API QC scripts that allocate roots.

Human decisions and assumptions:

- User reported serial-order mismatch and requested CAPA optimized with `#效用理論`.
- User later instructed `完成此開發任務`, authorizing local Phase 1/2 implementation and verification.
- User later decided that only records currently visible in the drawing-number module UI are formal local data; all other local numbering pollution is test data and may be purged by the documented repair.
- Existing v2 identity policy remains unchanged.
- `00056-M01` is correct as the first manufacturing drawing under root `00056`; the CAPA target is the root sequence jump.
- Retained formal roots after repair: `00007`, `00014`, `00056`, `00057`, `00058`.
- AI assumption after repair: further mutation of `data/ai-pdm.sqlite` still requires explicit data-policy authorization and backup.

Target behavior:

- Allocating numbering QC cannot consume root numbers from shared runtime `data/ai-pdm.sqlite`.
- Sequence integrity drift across `numbering_sequences`, master rows and audit evidence is detectable by an integrity gate.
- SQLite root/part/drawing create is atomic in the async repository path.
- Local repair has backup/apply guardrails, retains formal UI-visible records and purges local test sequence pollution.
- V2 create must allocate the lowest root absent from controlled master rows. Current runtime evidence says occupied roots are `00007`, `00014`, `00056`, `00057`, `00058`, `00059` and lowest available is `00001`.
- Same-form duplicate submit does not consume an additional root number.

Authorization boundary:

- Phase 1-3 implementation, repair and verification are complete.
- Do not treat Phase 3 local repair as authorization for Phase 4 release.
- Do not run further reset, reuse, backfill, voiding, deletion or direct DB mutation without explicit data-repair authorization and backup.
- Production/Supabase, merge, PR, deploy, rollback and production smoke artifacts require explicit release authorization.

Verification evidence:

- `npm run qc:pdm-numbering-qc-isolation`: passed 46/46.
- `npm run qc:pdm-numbering-sequence-integrity`: passed 3/3; current runtime `clean=true`, retained roots 6, audit-created roots 6, purged test roots 53.
- `npm run qc:pdm-numbering-sequence-transaction`: passed 4/4.
- `npm run qc:pdm-numbering-duplicate-submit-guard`: passed 10/10.
- `npm run qc:pdm-numbering-gap-reuse`: passed 8/8; runtime computed lowest available root `00001`.
- `node scripts/pdm-numbering-sequence-repair-runtime.mjs --apply --i-understand-local-runtime-data-repair`: applied with backup `data/backups/pdm-numbering-sequence-repair-20260707-160332/ai-pdm.sqlite`.
- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm run qc:pdm-numbering-core`: passed 241/241.

Stop if:

- Work needs mutation of `data/ai-pdm.sqlite` beyond the documented Phase 3 repair.
- Work needs production/Supabase target access.
- Work changes numbering identity policy, reuse policy, project/order/equipment numbering or visible category codes.

### DEV-PDM-WORKBENCH-PREVIEW-GALLERY-001

Status: `Phase 1 Drawing + Phase 2 Part Local RD Implemented / SQLite + Browser QA Passed / PostgreSQL Shadow Blocked / Capability Default Off / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` (`DEV-065`).
2. `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md` §0 — Phase 1 Drawing product／engineering／file-level RD authority；§0.16 — Phase 2 Part implementation authority與§0.16.18 local result；§0.16H與Historical marker後只保留provenance。
3. `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` — canonical workbench、opaque row key 與 current list/detail authority。
4. `.ai-doc/qa/qa-dev-065-workbench-preview-gallery-validation-plan-2026-08-11.md` §0 — Phase 1 `CPG-001`～`CPG-024` QA authority與§0.6 PASS evidence；§0.7 — Phase 2 `PPC-001..018` execution contract與§0.7.5 local result；Historical marker後的`PG-*`不得當current PASS。
5. `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md` — canonical Drawing/Revision/File identity。
6. `.ai-doc/specs/SPEC-PDM-FILE-OWNERSHIP-001-contextual-drawing-part-files-and-3d-reuse.md` — controlled 3D ownership/reuse。
7. `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md` — PNG derivative/hash/real-worker authority。
8. `.ai-doc/decisions/ADR-PDM-PART-PREVIEW-AUTHORITY-001-part-setting-and-shared-projection.md` — Part preview source、persistent setting、active delete與shared projection decision。
9. `.ai-doc/qc/qc-dev-065-part-preview-local-execution-2026-08-24.md` — current versions/hashes、SQLite/browser/regression evidence、PostgreSQL blocker與release boundary。

Phase 1 Drawing implementation contract：

- Phase 1只處理 canonical Drawing workbench；Relation不納入。
- 保留清單模式並新增預覽圖模式；首訪預設清單，有效 URL `layout` 優先於 Drawing local preference。
- 一個 canonical row 對應一張卡；production 與多筆 RD revision 不得因圖號相同而合併。
- Drawing list新增top-level`preview3dByRowKey`；preview必須使用row exact `revision_id`，並在existing list snapshot以兩個bounded statements批次取得；Drawing list總statements仍`<=12`。
- preview bytes 僅使用 `/api/pdm/file-assets/{fileAssetId}`；缺圖、等待、延遲、失敗或不可用仍保留卡片並可開同一明細抽屜。
- URL/storage key=`pdm-canonical-drawing-layout-v1`、switch replaceState、不refetch、latest-request-wins、append map merge；卡片保留最小資訊及完整keyboard/a11y/RWD。
- 不新增schema/migration/API route/feature flag；舊helper/route/flag/lane/token/status current caller必須為0。

Phase 1 implementation result（2026-08-23）：Phase 1A～1D 已完成；`qc:dev-065:contract` 24/24、`qc:dev-065:browser` 35/35，DEV-087 contract/repository/commands/file-read 分別 31/29/39/193，canonical workbench browser 118/118，typecheck、受影響檔 ESLint、isolated build（125/125）與 diff check 均 PASS。舊 `qc:pdm-entity-detail-drawer` 因期待已退役 `src/lib/pdm-entity-detail.ts` 無法執行，已記錄為 legacy runner disposition，不恢復舊 source；current drawer 已由 current canonical browser evidence 覆蓋。無 schema/migration/route/flag/data/release 變更。

Phase 2 Part RD implementation/result（2026-08-24）：

- Preview語意是Part本身。無custom override時只取direct unique`primary_manufacturing` Drawing；production ready優先，否則取latest open active RD ready。禁止root-min、最近附件、reference Drawing、historical／terminal RD、2D或任意附件fallback。
- 有`numbering.attachments.manage`且same-company owner scope者可在Part drawer上傳PNG／JPEG作custom override；custom標`自訂圖片`、auto依來源標`量產預覽／研發預覽`並帶Drawing/revision。Custom不是CAD、DrawingRevisionFile或approval authority。
- 有效custom優先；custom失效顯示`自訂圖片無法顯示`且不silent fallback。Reset必須是明確、idempotent、可readback command；upload／replace／reset失敗保留原來源。
- Part使用獨立`pdm-canonical-part-layout-v1`，list/gallery共享Part identity、排序、分頁、selection與drawer；formal/work/history同一Part共用entity-level override。
- 元件end-state採「共用穩定mechanics、分離domain policy」：safe `CanonicalPreviewProjection`、protected media/state renderer、single/tabs/grid panel與entity-neutral gallery共用；Drawing保留thin compatibility adapter，Part只新增source-control mutation。
- Part gallery與drawer使用同一PartPreviewResolver/projection；drawer只保留一個主要`料號預覽`、source label與`查看主要製造圖`入口，不常駐重複3D／2D board。真實任務證明需內嵌2D時，才另以`主要製造圖`區塊補回。
- 拒絕複製Part gallery/media、custom-as-Drawing-slot、entityType巨型component、boolean-prop soup與list/detail各自選圖SQL。
- 唯一資料權威為persistent `part_preview_settings`：無row=初始auto；set／replace／reset後保留row與monotonic row version，避免reset ABA。Custom是same-Part active `file_assets`、category=`part_preview_image`；setting才是active authority。
- Set／replace與reset routes、expected row version、Idempotency-Key、canonical receipt、append-only audit、permission/review lock、圖片PNG/JPEG <=10 MiB／64..8192、storage compensation均已固定。
- Active custom遭generic delete固定409 `PART_PREVIEW_ACTIVE_ASSET`；先reset／replace。舊asset不被隱式刪除，restore不重新指定。
- Phase 2原子將Drawing-only `preview3dByRowKey`收斂為neutral `previewByRowKey`；Part list/detail只用同一resolver/projection，query固定增量<=4、list/detail總上限<=14，2C exit由SQLite／PostgreSQL runner量測。
- Exact data/image：SQLite同marker＋PostgreSQL `046_part_preview_settings.sql`，DB trigger守company/custom pointer/active delete；direct pinned `sharp@0.35.3`正規化single PNG/JPEG。`part_preview_image`是dedicated route保留write category，generic附件POST不得寫。
- Capability固定default-off `PDM_PART_PREVIEW_V1`且依賴existing gallery/unified Part flags；rollback保留settings／assets／audit／receipts，不做destructive down migration。

Implementation facts：Human、engineering與local implementation blocker皆為0；`ADR-PDM-PART-PREVIEW-AUTHORITY-001`已Accepted。Schema 046／SQLite marker、image normalization、setting owner、best-available resolver、idempotent mutations、delete guard、neutral DTO、shared components與三支runner均已實作。Local evidence為contract 28/28、SQLite 30/30、Chromium 112 checks；A0005-P01四viewport顯示`研發預覽 · A0005-M01 · 0.1`；DEV-087/088 focused regressions與isolated build 126/126先前PASS；Part list 0/1/20/50 statements=2/7/7/7、detail=13。

Execution boundary：Phase 1／2本機RD已完成；PostgreSQL provider runner因缺safe disposable shadow為BLOCKED，不能宣稱full multi-provider QA或activation ready。Capability維持default off；production migration、deploy、release、stage/commit/merge/PR仍需獨立明確授權。

### DEV-PDM-SW-NATIVE-PREVIEW-WORKER-001

Status: `RD Implementation Complete / DEV-056 Phase 1E Local E2E Verified / P0 / Local Only / Production Release Gated`。舊auto-orchestration與Windows Shell `.SLDPRT` evidence只保留為partial baseline；A0002 `.SLDDRW`已完成UI-only credential hot apply、PNG kind一致、獨立renderer heartbeat與unified detail recovery，receipt與三viewport browser evidence已入庫。

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md`
3. `.ai-doc/decisions/ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-worker-derivative-boundary.md`
4. `.ai-doc/qa/qa-pdm-sw-native-preview-worker-validation-plan-2026-07-06.md`
5. Related settings secret context: `.ai-doc/specs/SPEC-PDM-SETTINGS-CENTER-001-system-settings-center-secret-lifecycle.md`, `.ai-doc/decisions/ADR-PDM-SETTINGS-CENTER-001-settings-center-secret-governance.md`
6. Implemented local Phase 1 surfaces: `db/schema.sql`, `db/postgres/001_initial_schema.sql`, `db/postgres/002_supabase_rls_plan.sql`, `src/lib/preview-derivatives.ts`, `src/lib/master-attachments-async.ts`, attachment routes under `src/app/api/numbering/drawings/[drawingNumber]/attachments/` and `src/app/api/parts/[partNumber]/attachments/`, `src/app/api/preview-jobs/*`, `src/app/api/preview-workers/heartbeat/route.ts`, `src/components/master-attachment-panel.tsx`, `scripts/run-solidworks-document-manager-preview-worker.mjs`, `scripts/qc-dev-056-2d-preview-e2e.mjs`, `scripts/qc-dev-056-2d-preview-browser.mjs`, `scripts/qc-pdm-sw-native-preview-worker.mjs`, `scripts/qc-pdm-sw-native-preview-redaction.mjs`, `scripts/qc-master-attachments.mjs`
7. Related native CAD evidence context: `scripts/probe-document-manager-extractor.mjs`, `scripts/document-manager-report-utils.mjs`, `DEV-CAD-001` external evidence row in `.ai-doc/dev_task.md`

Human decisions:

- Users need SolidWorks native attachment previews similar to Windows File Explorer.
- Phase 1 target is `.SLDPRT/.SLDASM/.SLDDRW -> PNG`.
- Phase 2 target is `.SLDDRW -> PDF`.
- Browser must display generated derivatives; it must not parse native SW files directly.
- The existing SolidWorks API key setting is only a prerequisite, not preview generation by itself.

Target behavior:

- Native source attachments enqueue preview jobs.
- A trusted Windows worker generates PNG/PDF derivatives and returns redacted evidence.
- Derivatives are tied to exact source content hash and become stale when source changes.
- Preview cards show generated PNG/PDF before falling back to PDF/image/Drive/source placeholder.
- Failed/skipped preview generation shows a next action and retry/settings recovery path.

Implementation / authorization boundary:

- Prior Phase 1 PDM pipeline evidence verifies a fake local PNG worker plus a real Windows Shell worker for `.SLDPRT`; it remains partial baseline context.
- Current Phase 1E receipt proves the persistent Document Manager worker resolves the UI-activated DPAPI/GSM exact version, claims `native_thumbnail_png`, produces a current-hash A0002 `.SLDDRW` PNG and updates the unified workspace automatically.
- Stop if RD needs browser access to secrets/native CAD tooling, plaintext secret persistence, synchronous COM/eDrawings/SolidWorks calls inside Next.js request handlers, release-blocking preview policy, direct data repair/deletion or production deploy.
- Local controlled Document Manager worker execution is authorized for Phase 1E evidence；Phase 2 `.SLDDRW -> PDF`, Phase 3 interactive 3D, production worker deployment, production migration/cutover and historical backfill remain unauthorized.

Verification evidence:

- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm.cmd run qc:pdm-sw-native-preview-worker`: passed 90/90.
- `npm.cmd run qc:pdm-sw-native-preview-redaction`: passed 68/68.
- `npm.cmd run qc:master-attachments`: passed 101/101.
- `npm.cmd run qc:pdm-settings-center-secret-lifecycle`: passed 22/22.
- `npm.cmd run qc:supabase-secret-boundary`: passed 15/15.
- `npm.cmd run qc:db-provider-contract`: passed 35/35.
- `npm.cmd run qc:db-provider-postgres`: passed 9/9.
- `npm.cmd run qc:pdm-shared-3d-ma-baseline`: passed 20/20.
- `npm.cmd run dev:local:check`: passed; local URL `http://127.0.0.1:3000/`.
- API worker smoke: `D-0007-MA1.SLDPRT` succeeds through `qc-windows-shell-worker` and creates real derivative `4fde352c-eb3c-416e-bcdd-3ccf1fec6640`.
- API worker smoke: `D-0007-MA1.SLDDRW` fails cleanly with the redacted blank-output message because this workstation's Shell provider returns a low-information thumbnail.
- Browser smoke: screenshot `output/playwright/master-attachment-preview/d0007-3d-ready-2d-key-missing-compact.png` shows real 3D preview, compact 2D failed/retry state, and no fake preview display.

DEV-056 Phase 1E local completion receipt (2026-08-19):

- `npm.cmd run qc:dev-056:2d-preview-e2e`: `18/18`; `npm.cmd run qc:dev-056:2d-preview-browser`: desktop/tablet/phone `PASS`; `npm.cmd run qc:dev-035:completion-gate`: `PASS`.
- A0002 `.SLDDRW` source bytes/hash preserved; dedicated worker claim/completion, secure version 3 acknowledgement, ready 640×480 current-hash PNG and no-stuck-processing browser state are recorded under `output/qa/dev-056-2d-preview/20260819132108/` and `output/qa/dev-056-2d-preview/20260819133305-browser/`.
- Temporary worker process was stopped after evidence capture; existing 3000 runtime was preserved. Production deploy/release/migration remains separately gated.

### DEV-PDM-SETTINGS-CENTER-001

Status: Generic lifecycle implemented / verification passed locally. Supabase provider authority superseded by `DEV-058`.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-GCP-SECRET-MANAGER-001-solidworks-worker-credential.md`
3. `.ai-doc/qa/qa-pdm-gcp-secret-manager-solidworks-worker-validation-plan-2026-08-07.md`
4. Historical generic lifecycle context: `.ai-doc/specs/SPEC-PDM-SETTINGS-CENTER-001-system-settings-center-secret-lifecycle.md`, `.ai-doc/decisions/ADR-PDM-SETTINGS-CENTER-001-settings-center-secret-governance.md`, `.ai-doc/qa/qa-pdm-settings-center-secret-lifecycle-validation-plan-2026-07-06.md`
5. Existing and new settings implementation: `src/app/settings/page.tsx`, `src/app/settings/integrations/page.tsx`, `src/app/settings/security/page.tsx`, `src/app/settings/workflow/page.tsx`, `src/app/settings/system/page.tsx`, `src/app/api/settings/route.ts`, `src/app/api/settings/secrets/`, `src/lib/settings-secret-lifecycle.ts`, `src/lib/repositories/settings-secret-async-repository.ts`, `src/lib/system-settings-async.ts`, `src/lib/repositories/system-settings-async-repository.ts`
6. Current platform authority: `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`, `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`
7. CAD blocker context: `DEV-CAD-001` external evidence row in `.ai-doc/dev_task.md`

Human decisions:

- `/settings` becomes a settings center work queue with five management areas.
- Google Secret Manager stores secret material; Cloud SQL stores metadata and exact version references only.
- PDM backend APIs operate Secret Manager through runtime identity; browser/frontend never accesses it directly.
- Google Workspace is account/Drive source; PDM remains role and approval authority.
- High-risk settings require draft, test and Admin activation.
- Visibility is classified by setting type; Manager/Reviewer can see selected redacted status only.
- First implementation slice is SolidWorks secret lifecycle.

Target behavior:

- Admin can enter a SolidWorks/CAD-reader secret once and only see masked/fingerprint status afterward.
- Backend adds a version to a pre-provisioned Google secret and keeps only exact version reference, status and test evidence metadata in Cloud SQL.
- Failed or untested drafts cannot be activated.
- `/settings` overview tells Admin what to do next for missing, test-failed, pending-activation and healthy settings.
- Existing Google Drive settings remain operational until deliberately migrated.

Authorization boundary:

- Historical Phase 1 local lifecycle implementation is complete using `local_test_double`; DEV-058 provider implementation has not started.
- Local Google provider/schema/lifecycle/broker/QC work is executable under `DEV-058`; live Secret Manager/IAM, deploy, production migration and native worker proof remain release-gated.
- Stop if RD needs plaintext storage, browser Secret Manager access, Google credential delivery to the Windows worker, broad Admin/destroy permission or Google Workspace direct PDM role authority.

### DEV-PDM-GCP-SECRET-MANAGER-SW-WORKER-001

Status: `RD Implementation Ready / Human Confirmed / RD Not Started / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` (`DEV-058` only)
2. `.ai-doc/specs/SPEC-PDM-GCP-SECRET-MANAGER-001-solidworks-worker-credential.md`
3. `.ai-doc/qa/qa-pdm-gcp-secret-manager-solidworks-worker-validation-plan-2026-08-07.md`
4. `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`
5. Existing implementation boundaries: `src/lib/settings-secret-lifecycle.ts`, `src/lib/repositories/settings-secret-async-repository.ts`, `src/app/api/settings/secrets/`, `src/app/api/preview-workers/solidworks-document-manager-key/route.ts`, `scripts/run-solidworks-document-manager-preview-worker.mjs`, `db/schema.sql`, `db/postgres/001_initial_schema.sql`

Execution boundary:

- Implement local provider/schema/lifecycle/broker/readiness/QC Phase 1A～1D only.
- Keep Cloud SQL metadata-only, pin exact Secret Manager versions and keep the Windows worker free of Google service-account keys.
- Live secret/IAM/Terraform, deploy, production migration, real `.SLDDRW` evidence and release remain under `DEV-032` / deployment release gate.

### DEV-PDM-SHARED-3D-MA-BASELINE-001

Status: Implemented / verification passed locally. Production deploy/migration, direct data repair/deletion, CAD/OCR extraction and production cutover remain gated.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SHARED-3D-MA-BASELINE-001-root-model-and-manufacturing-baseline.md`
3. `.ai-doc/decisions/ADR-PDM-SHARED-3D-MA-BASELINE-001-root-shared-model-and-manufacturing-baseline.md`
4. `.ai-doc/qa/qa-pdm-shared-3d-ma-baseline-validation-plan-2026-07-06.md`
5. Related drawing package model: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-PACKAGE-002-first-class-attachment-package-model.md`
6. Related drawing revision package flow: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md`
7. Related drawing/part workbench ownership: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
8. Related release lifecycle sync: `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
9. Implemented surfaces: `db/schema.sql`, `db/postgres/001_initial_schema.sql`, `db/postgres/002_supabase_rls_plan.sql`, `src/lib/db.ts`, `src/lib/shared-3d-baseline.ts`, `src/lib/repositories/shared-3d-baseline-async-repository.ts`, `src/lib/submission-release-workflow.ts`, shared model / model-basis / manufacturing baseline API routes, `src/lib/repositories/master-attachment-async-repository.ts`, `src/lib/repositories/master-attachment-repository.ts`, `src/components/master-attachment-panel.tsx`, `src/app/parts/page.tsx`, `scripts/qc-pdm-shared-3d-ma-baseline.mjs`, `package.json`.

Human decisions:

- Shared 3D belongs at part/root level, not under one MA drawing.
- Part/root search remains dynamic navigation.
- Manufacturing baseline is a formal frozen evidence object that locks shared 3D hash/model version and MA drawing package revisions.
- MA drawing release requires shared model link or reviewed `2D-only / no 3D impact` exception.

Target behavior:

- Part/root detail has shared 3D model version evidence and hash reuse guidance.
- MA drawing revision package shows linked shared 3D or reviewed 2D-only exception.
- Manufacturing baseline freezes exact shared 3D and MA package ids and is immutable after release.
- Baseline resolver prevents silent omission of required MA drawings.
- Shared model hash/revision conflicts are deterministic and review-gated.
- Model impact analysis lists MA drawings and baselines that use an older model version.

Authorization boundary:

- Local non-production implementation is complete and verified.
- Production deploy/migration, direct data repair/deletion, CAD/OCR extraction, forced part/BOM/FFF rule changes, production cutover and using one MA drawing as the shared 3D owner remain not authorized.
- Handoff/download baseline automation and historical migration dry-run are future gated work.

Evidence:

- `npx.cmd tsc --noEmit --pretty false` passed.
- `npm.cmd run lint -- --quiet` passed.
- `npm.cmd run qc:pdm-shared-3d-ma-baseline` passed 20/20.
- `npm.cmd run qc:pdm-drawing-revision-package-model` passed 59/59.
- `npm.cmd run qc:pdm-change-control` passed 61/61.
- `npm.cmd run qc:db-provider-contract` passed 35/35.
- `npm.cmd run qc:db-provider-postgres` passed 9/9.
- `npm.cmd run qc:supabase-current-change-impact` passed 15/15.
- Browser smoke passed on `http://localhost:3000/parts` with screenshot `output/playwright/shared-3d-ma-baseline/parts-shared-3d-baseline-desktop.png`.

### DEV-PDM-NEXT-STEP-UX-001

Status: Implemented / verification passed locally for Phase 1. Scanner/checklist hardening and production release are not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`
3. Existing status vocabulary context: `.ai-doc/specs/SPEC-PDM-STATUS-UX-001-unified-chinese-status-display.md`
4. Existing lifecycle UX context: `.ai-doc/specs/SPEC-UX-RD-LIFECYCLE-001-object-status-repair.md`
5. Existing platform routing context: `.ai-doc/specs/SPEC-UX-PLATFORM-001-multi-role-pdm-platform-ux.md`
6. Current Phase 1 surfaces: `src/components/dashboard.tsx`, `src/lib/status-display.ts`, `src/components/next-step-state.tsx`, `src/components/lifecycle-ux.tsx`, `src/app/numbering/revisions/page.tsx`, `src/app/numbering/dvt/page.tsx`, `src/app/submissions/[id]/page.tsx`, `src/app/handoff/page.tsx`, `src/app/numbering/search/page.tsx`, `src/app/parts/page.tsx`, `src/components/number-state-workspace.tsx`, `src/components/master-attachment-panel.tsx`, `src/app/numbering/reports/page.tsx`.

Human decisions:

- Normal user UI must answer `那我現在要幹嘛`.
- Correct next action can be `不用處理`, but it must be explicit.
- Main UI copy must not lead with raw backend code, SQL, HTTP status, enum names, internal IDs or audit detail.
- High-risk states must show responsible role and recovery path.
- Technical detail belongs in secondary details/debug/audit, not the primary answer.

Target behavior:

- Blockers, empty states, disabled actions, failure alerts and detail-page error states start with the user's next action.
- The first CTA matches the recommended next action.
- Terminal states do not invite unavailable actions.
- Recoverable states show owner and route.

Authorization boundary:

- Phase 0 documentation is complete.
- Phase 1 local UI implementation is complete and locally verified.
- Phase 2 scanner/checklist requires explicit authorization.
- Phase 3 production release requires release/deploy approval.
- Stop for PM/ADR if implementation needs DB/API/permission/state-machine changes, production deploy, direct data repair or historical cleanup.

Evidence:

- `npx.cmd tsc --noEmit --pretty false` passed.
- `npm.cmd run lint -- --quiet` passed.
- `npm.cmd run qc:pdm-status-ui-vocabulary` passed 44/44.
- `npm.cmd run qc:pdm-numbering-search-ui` passed 28/28.
- `npm.cmd run qc:pdm-numbering-dvt-ui` passed 24/24.
- `npm.cmd run qc:pdm-numbering-report-center-ui` passed 22/22.
- `npm.cmd run qc:master-attachments` passed 93/93.
- `npm.cmd run qc:pdm-drawing-submission-ui-operation` passed 14/14.
- `npm.cmd run dev:local:check` passed.
- `npm.cmd run build` was blocked by the intentional local-dev guard because AI_PDM was listening on port 3000; no bypass was used.

### DEV-PDM-STATUS-UX-001

Status: Implemented / verification passed locally for Phase 1. Remaining Phase 2 hardening, DB enum/schema rename, production deploy, production migration, audit payload migration and historical data repair are not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-STATUS-UX-001-unified-chinese-status-display.md`
3. Existing UI vocabulary authority: `.ai-doc/decisions/ADR-PDM-LIFECYCLE-ACTIONS-001-ui-vocabulary-and-backend-lifecycle.md`
4. Existing object lifecycle UX context: `.ai-doc/specs/SPEC-UX-RD-LIFECYCLE-001-object-status-repair.md`
5. Implemented surfaces include: `src/lib/status-display.ts`, `src/components/status-help-popover.tsx`, `src/components/lifecycle-ux.tsx`, `src/components/dashboard.tsx`, `src/components/dashboard/layout-parts.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `src/app/parts/page.tsx`, `src/components/number-state-workspace.tsx`, `src/app/submissions/[id]/page.tsx`, `src/app/upload/page.tsx`, `src/app/bom/workbench/page.tsx`, `src/app/numbering/tasks/page.tsx`, `src/app/numbering/approvals/page.tsx`, `src/app/numbering/reports/page.tsx`, `src/app/settings/page.tsx`, `scripts/qc-pdm-status-ui-vocabulary.mjs`, `package.json`.

Human decisions:

- UI layer must display user-understandable Traditional Chinese status wording only.
- Backend raw status codes may remain in DB/API/audit/debug; normal user UI must not expose them.
- `Released` object status is displayed as `已發布` in normal UI.
- Every table with a status column must add a unified `?` help button in the status column header.
- The status help popover closes on `ESC` and outside click, and must not trigger sort, filter, row selection or navigation.

Target behavior:

- Status badges, filters, table cells, blockers and visible errors use the central status dictionary.
- Status help content is generated from the same dictionary as the visible status label.
- Unknown status fails closed to `未分類狀態` or `異常`; it does not show the raw enum to normal users.

Authorization boundary:

- Phase 1 is implemented and locally verified.
- Remaining Phase 2 hardening/scanner expansion is RD Contract Ready only and requires explicit authorization.
- No DB enum/schema rename, production deploy, production migration, audit payload migration or historical data repair is authorized.

Evidence:

- `npm run qc:pdm-status-ui-vocabulary` passed 44/44.
- `npx tsc --noEmit --pretty false` passed.
- `npm run lint` passed.
- `npm run build` passed.
- Browser UI evidence passed on `/settings`; screenshot `output/playwright/status-ui/settings-status-help-open.png`.
- `npm run dev:local:check` passed after local 3000 restart.

### DEV-PDM-STATUS-UX-002

Status: Implemented / verification passed locally for Phase 1. Phase 2 scanner hardening/checklist remains RD Contract Ready / Not Authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-STATUS-UX-002-status-context-disambiguation.md`
3. `.ai-doc/qa/qa-pdm-status-context-disambiguation-validation-plan-2026-07-07.md`
4. Parent context: `.ai-doc/specs/SPEC-PDM-STATUS-UX-001-unified-chinese-status-display.md`, `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`
5. Implemented surfaces: `src/lib/status-display.ts`, `src/components/status-help-popover.tsx`, `src/app/numbering/tasks/page.tsx`, `src/app/settings/page.tsx`, `src/app/numbering/reports/page.tsx`, `src/app/numbering/approvals/page.tsx`, `src/app/bom/workbench/page.tsx`, `src/components/number-state-workspace.tsx`, `src/app/parts/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `scripts/qc-pdm-status-ui-vocabulary.mjs`.

Human-confirmed problem:

- The UI should explain task-specific status, not full raw enum lists.
- `?` help must match the column's real status context.
- Mixed columns must be named or grouped so users do not mistake phase/cost/warning chips for the same status.
- Raw DB/API/audit statuses remain unchanged.

Implementation / authorization boundary:

- Phase 1 is implemented and locally verified.
- Phase 2 scanner hardening is RD Contract Ready / Not Authorized.
- Stop if DB/API/schema migration, lifecycle semantic changes, production deploy, historical repair or direct data mutation are needed.

Verification evidence:

- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm.cmd run qc:pdm-status-ui-vocabulary`: passed 81/81.
- Browser status-context checks: passed 73/73 for tasks/imports/settings/reports/approvals.
- Browser DVT status-context check with QC-owned temporary fixture: passed 11/11.
- Browser 390px task status popover sanity: passed 4/4.
- Screenshots: `output/playwright/status-context-disambiguation/`.
- `npm.cmd run dev:local:check`: passed.

### DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002

Status: Implemented / verification passed locally for Phase 1; Phase 2+ RD Contract Ready. Production deploy, production migration, direct DB cleanup, historical data repair and data deletion remain unapproved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
3. Phase 1 QA plan: `.ai-doc/qa/qa-pdm-drawing-submission-workbench-recovery-validation-plan-2026-07-02.md`
4. Background/amended spec: `.ai-doc/specs/SPEC-PDM-SUBMISSION-CONFLICT-001-duplicate-active-submission.md`
5. Background/amended spec: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
6. Existing ADR authority with amendment note: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
7. Current / expected implementation surfaces: `db/schema.sql`, `src/lib/db.ts`, `src/lib/types.ts`, `src/lib/drawing-submission-workbench.ts`, `src/lib/submission-release-workflow.ts`, `src/lib/submission-status-async.ts`, `src/lib/repositories/submission-status-async-repository.ts`, `src/lib/repositories/submission-write-async-repository.ts`, `src/app/api/submissions/[id]/approve/route.ts`, `src/app/api/submissions/[id]/cancel/route.ts`, `src/app/api/submissions/[id]/retry-release/route.ts`, `src/app/api/submissions/[id]/return-for-correction/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-workbench/route.ts`, `src/app/numbering/submissions/drawings/[drawingNumber]/page.tsx`, `src/app/upload/page.tsx`, `src/app/submissions/[id]/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `src/components/dashboard.tsx`, `scripts/qc-pdm-drawing-submission-workbench-recovery.mjs`, `scripts/qc-pdm-drawing-submission-workbench-mutation.mjs`, `package.json`.

Human decisions:

- 送審入口保留在圖號 / 圖料工作台；工作台可獨立成 `/drawings/[drawingNumber]/submission-workbench`.
- Same-revision records are status-classified: in-progress, release incomplete, released/obsolete locked, and non-blocking history.
- Pending can be cancelled by submitter, R&D Manager or Admin and becomes `Cancelled`.
- ReleaseFailed UI language is `發行未完成`; unresolved ReleaseFailed blocks and must be handled by R&D Manager/Admin.
- ReleaseFailed can be retried or returned for correction; returned correction creates a linked new working submission.
- Successful linked release resolves the old ReleaseFailed, which no longer blocks or appears in main todo.
- All UI blocker/action copy must be user-understandable Traditional Chinese.

Phase 1 scope:

- New workbench route and module CTA target.
- Status-specific same-revision blocker classification.
- Pending cancellation.
- ReleaseFailed retry and return-for-correction.
- Resolved ReleaseFailed relation and de-noising.
- Focused QC and browser evidence.

Current Phase 1 continuation notes:

- Treat Phase 1 as implemented / verification passed locally. Continue only for APP validation feedback or explicitly authorized future phase work.
- Continue from `.ai-doc/dev_task.md` entry `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002`, especially the `Current local implementation status` subsection.
- No Phase 1 local gate remains. Do not start Phase 2+ unless the user explicitly authorizes it.
- Keep all UI copy in user-understandable Traditional Chinese; normal UI must not expose raw internal codes or SQL/constraint errors.

Out of scope for Phase 1:

- Master-data completion/writeback.
- Attachment upload/writeback.
- Collaborative editing.
- Full dashboard/todo refactor.
- Full history/reporting.
- Production deploy/migration or data cleanup.

Phase 2+ RD handoff continuity:

- Phase 2: master-data completion/writeback in the workbench through owner APIs, drawing attachment upload to the attachment library, writeback summary, save-and-submit ordering, stale-version protection, and immutable snapshot after writeback.
- Phase 3: collaboration toggle, invited same-company collaborators, per-field owner-domain permissions, operational edit history, automatic collaboration close, and dashboard/todo de-noising for resolved ReleaseFailed and non-actionable history.
- Phase 4: compatibility cleanup, production migration/cutover and historical repair are parked behind a release gate.
- All Phase 2+ handoff contracts include scope, out of scope, implementation/data/API/permission/state-machine impact, dependencies, entry conditions, acceptance, QA/QC gate, stop conditions, evidence required, deferred decisions and recovery conditions.
- Section 4.5 of the spec records the latest All-Phase Gate closure: Phase 1 is the only authorized implementation scope; Phase 2 and Phase 3 are RD Contract Ready only; Phase 4 is parked behind release gate approval.
- Required read for Phase 2+: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md` Sections 4.1-4.5 and `.ai-doc/dev_task.md` entry `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002-P2P`. The P2P row now carries the `dev-pm` executable schema fields for future scope, out-of-scope, implementation contract, acceptance, stop conditions, evidence and re-entry triggers; it is still documentation-only until explicitly authorized.

### DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-003

Status: Implemented / verification passed locally. Continue only for APP validation feedback or separately authorized future work.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-003-ui-self-recovery.md`
3. Current UI real-operation QA plan: `.ai-doc/qa/qa-pdm-drawing-submission-ui-real-operation-validation-plan-2026-07-02.md`
4. Legacy partial UI regression QA plan: `.ai-doc/qa/qa-pdm-drawing-submission-ui-operation-validation-plan-2026-07-02.md`
5. Parent recovery spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
6. Parent review-only spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
7. Parent data-ownership spec: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
8. Implemented surfaces: `src/app/upload/page.tsx`, `src/app/submissions/[id]/page.tsx`, `src/lib/drawing-submission-workbench.ts`, `src/lib/repositories/submission-status-async-repository.ts`, `src/app/api/submissions/[id]/return-for-correction/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/attachments/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-workbench/route.ts`, `scripts/qc-pdm-drawing-submission-ui-self-recovery.mjs`, `scripts/qc-pdm-drawing-submission-ui-operation-scenarios.mjs`, `package.json`.

Human decisions:

- D-0014-like release-incomplete failures must become UI-solvable.
- UI must show conflict filename, conflicting formal record and next action in Traditional Chinese.
- The workbench may organize drawing-owned attachments and create corrected submission packages, but must not overwrite released evidence or weaken release guards.
- `return-for-correction` must not blindly copy the old failed package when the problem is bad attachments.

Implemented scope:

- Release-incomplete recovery panel.
- Attachment organizer with upload/soft-delete/select.
- Server-side release preflight for selected attachments.
- Selected-attachment confirmation before creating a corrected Pending submission.
- Same-revision workflow map, formal-record lock state and role-aware CTAs.
- Submission-detail link back to the workbench for attachment/filename recovery.
- Focused QC command: `npm run qc:pdm-drawing-submission-ui-self-recovery`.
- UI real-operation QA baseline: `.ai-doc/qa/qa-pdm-drawing-submission-ui-real-operation-validation-plan-2026-07-02.md` defines the current 26-case browser UI matrix. This supersedes the ambiguous 14/28-case planning split for future QC closure.
- Legacy UI-only operation QC command: `npm run qc:pdm-drawing-submission-ui-operation`; latest local run passed 14/14 and writes `output/playwright/ui-operation-scenarios/pdm-drawing-submission-ui-operation-report.md`. Treat this as partial regression evidence, not full 26-case UI closure.
  - Clean database continuation note: the QC runner now bootstraps a minimal QC-owned `D-QC-SUBMIT-MA1` fixture only when absent, records fixture setup in the report, treats setup as prerequisite data rather than UI evidence, and removes QC-owned fixture rows/files after browser evidence is captured. Historical D-0014 data is not a required executable fixture.

Remaining high-risk boundaries:

- No production deploy/migration, direct DB cleanup, historical repair, data deletion or released-file overwrite.
- No collaboration/dashboard later phases or Google Drive production file movement without separate authorization.

### DEV-PDM-DRAWING-REVISION-SUBMISSION-001

Status: Implemented / verification passed locally for Phase 1, Phase 2, Phase 3 and Phase 4. Phase 1 includes 2026-07-05 APP feedback that prior-revision attachments must not pollute the primary new-revision work area. Phase 2 implements multi-file revision package intake, extension-based role correction, warning-only completeness and reviewer warning parity. Phase 3 implements out-of-order revision acceptance, duplicate formal same-revision blocking, deterministic latest/history recomputation and latest-only first-level grouping. Phase 4 implements the first-class revision attachment package model with stable `packageId`, package files, Released-core immutability, supplement request/approval, approved supplement `補件` tagging and migration dry-run reporting. Phase 5 CAD/OCR extraction assistance, Phase 6 production/historical classification, production deploy, production migration/cutover, direct data repair, forced part/BOM revision and dedicated mobile-phone UI are not authorized. Phones use the desktop/default surface.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md`
3. Phase 4 first-class package model: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-PACKAGE-002-first-class-attachment-package-model.md`
4. Phase 4 ADR: `.ai-doc/decisions/ADR-PDM-DRAWING-REVISION-PACKAGE-001-first-class-package-and-supplement.md`
5. Phase 4 QA plan: `.ai-doc/qa/qa-pdm-drawing-revision-package-model-validation-plan-2026-07-06.md`
6. `.ai-doc/qa/qa-pdm-drawing-revision-submission-validation-plan-2026-07-03.md`
7. Parent change-control spec: `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`
8. Parent drawing revision UX spec: `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`
9. Parent drawing submission workbench spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
10. UI self-recovery/attachment organizer context: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-003-ui-self-recovery.md`
11. Implemented surfaces: `src/app/numbering/revisions/page.tsx`, `src/lib/revision-policy.ts`, `src/lib/drawing-revision-workbench.ts`, `src/lib/pdm-change-control-domain.ts`, `src/lib/drawing-submission-workbench.ts`, `src/lib/submission-release-workflow.ts`, `src/lib/repositories/submission-status-async-repository.ts`, `src/lib/repositories/submission-repository.ts`, `src/app/api/submissions/[id]/approve/route.ts`, `src/app/api/submissions/[id]/retry-release/route.ts`, `src/components/master-attachment-panel.tsx`, `src/app/api/numbering/drawing-revisions/submissions/route.ts`, `src/app/api/numbering/drawing-revisions/fff-assessments/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-workbench/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `scripts/qc-pdm-change-control.mjs`, `src/app/upload/page.tsx`.

Human-confirmed problem:

- A drawing revision may advance from `0.1` to `0.2` while part number and BOM remain unchanged.
- An attachment-library file labelled `0.2` is not a formal drawing revision by itself.
- Formal drawing revision needs selected drawing files, FFF judgement, Pending submission package, reviewer confirmation and release/audit evidence.
- 2026-07-05 Phase 2 decision: a drawing revision upload is a multi-file `版次檔案包`; file category is auto-classified by extension with inline correction; completeness checks are warning-only after at least one valid file exists; the review page/drawer must show the same warnings before approval/rejection.
- 2026-07-05 Phase 3 decision: all revisions may be entered and approved in any order; the system suggests the next likely revision, prevents duplicate formal same drawing + same revision records, computes latest by revision order and moves non-latest approved revisions to history.
- 2026-07-06 Phase 4 decision: the package must become a first-class model with stable `packageId`; Released package core evidence is immutable; supplements are approved child records; approved supplements display in the same attachment list with `補件` tag/icon; ambiguous migration records are reported in IDE/Codex dry-run output, not product UI.

Target behavior:

- `/numbering/revisions` must include a `新版圖面` step.
- The primary `新版圖面` selectable list must show only files matching the intended revision; prior/other-revision files stay traceable in a default-collapsed read-only reference area with no checkbox.
- Attachment upload success must clarify the file is source/staging until included in the revision submission package.
- Formal action is `建立圖面進版送審`.
- The package creation flow links `drawing_revision_fff_assessments.submission_id` to the created Pending submission.
- No-impact path keeps part/BOM unchanged and requires reviewer BOM no-revision confirmation.
- Confirmed-impact path keeps existing replacement draft and drawing part-number match guards.
- Phase 2 implemented target: multi-file package upload, role auto-classification, category correction, warning-only submitter guidance and reviewer warning parity.
- Phase 3 implemented target: lower/skipped revisions can be approved after newer revisions exist; lower backfilled revisions become formal history and do not replace the current latest; higher revisions become latest; first-level views show latest only with older approved revisions in history.
- Phase 4 implemented target: package operations use `packageId`; same drawing + revision duplicate Released package is blocked; Released core files are immutable; late files use supplement request/approval; approved supplements are shown with `補件` marking.

Authorization boundary:

- Phase 1 implementation was authorized by the user's 2026-07-03 `執行開發` instruction and is complete locally.
- Phase 2 multi-file package intake was authorized by the user's 2026-07-05 `執行開發` instruction and is complete locally.
- Phase 3 out-of-order revision acceptance and latest/history view is implemented and locally verified.
- Phase 4 first-class package model is implemented / verification passed locally.
- Phase 5 CAD/OCR extraction assistance and Phase 6 production/historical classification are captured but not authorized.
- Production deploy, production migration/cutover, direct DB mutation against existing user data, historical repair, data deletion, CAD/OCR dependency, optional-warning hard-blocking, strict chronological approval, duplicate formal same-revision records, forced part/BOM revision or dedicated mobile-phone UI remain unauthorized after the Phase 4 local implementation.

Verification evidence:

- `npx tsc --noEmit --pretty false`: passed.
- `npm run lint -- --quiet`: passed on 2026-07-05 APP feedback fix.
- `npm run qc:pdm-change-control`: passed 61/61 after Phase 3 implementation, including lower-after-newer history, higher-as-latest, duplicate same-revision guard and static chronological-blocker removal checks.
- `npm run qc:pdm-drawing-submission-review-only`: passed 14/14.
- `npm run qc:pdm-drawing-submission-workbench-mutation`: passed 33/33.
- Playwright mock browser evidence passed on 2026-07-05 for target revision `0.2` with only prior `0.1` attachment at 1440x900 plus optional 390x844 sanity; screenshots are under `output/playwright/drawing-revision-reference-filter/`.
- Phase 2 Playwright smoke passed for multi-file package submitter guidance and reviewer warning parity. Evidence screenshots: `output/playwright/drawing-revision-package-p2/revision-package-submit-desktop.png`, `output/playwright/drawing-revision-package-p2/submission-review-warning-desktop.png`; `output/playwright/drawing-revision-package-p2/revision-package-submit-mobile.png` is optional viewport sanity only, not mobile support evidence.
- Local page smoke: `/numbering/revisions` returned HTTP 200 from the existing dev server.
- Protected API smoke: unauthenticated `/api/numbering/drawings/D-0007-MA1/submission-workbench?revision=0.2` returned HTTP 401 `需要登入`.
- `npm run build` was not run because the local-dev guard refused to clean `.next` while AI_PDM was already listening on port 3000.
- Phase 4 local implementation evidence: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-PACKAGE-002-first-class-attachment-package-model.md`, ADR, QA plan, package schema files, package domain/repository/API integration, `src/components/master-attachment-panel.tsx` supplement UI integration, `scripts/qc-pdm-drawing-revision-package-model.mjs`, `npm.cmd run qc:pdm-drawing-revision-package-model` 59/59, `npm.cmd run qc:pdm-change-control` 61/61, `npx.cmd tsc --noEmit --pretty false`, `npm.cmd run lint -- --quiet` and `npm.cmd run db:init`.

Required future evidence for future changes:

- `npx.cmd tsc --noEmit --pretty false`
- `npm.cmd run lint`
- `npm.cmd run build`
- `npm.cmd run qc:pdm-change-control`
- `npm.cmd run qc:pdm-drawing-submission-workbench-recovery`
- `npm.cmd run qc:pdm-drawing-submission-review-only`
- Focused QC if added: `npm.cmd run qc:pdm-drawing-revision-submission`
- Phase 4 focused QC: `npm.cmd run qc:pdm-drawing-revision-package-model` passed 59/59.
- Browser/API/DB evidence proving Pending submission and FFF assessment linkage, no-impact part/BOM unchanged state and reviewer BOM no-revision confirmation.
- Remaining recommended Phase 4 APP evidence: browser/API/migration evidence proving packageId operations, duplicate Released package guard, Released-core immutability, supplement approval/tagging and migration dry-run ambiguity reporting on real or seeded data.
- Phase 2 regression evidence if touched: multi-file package upload, category auto-classification, inline correction persistence, warning-only submit behavior, reviewer warning parity and shared warning-code evidence.
- Phase 3 evidence in this local pass: approve lower-after-newer into history, approve higher-as-latest, duplicate same-revision block, latest/history UI static guard and static/API proof that chronological order conflict no longer blocks approval. Manual browser evidence for every operational consumer remains recommended for APP validation.

### DEV-PDM-RELEASE-MASTER-STATUS-SYNC-001

Status: Phase 1 implemented / verification passed locally. Historical repair and production work require explicit authorization.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
3. Parent recovery spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
4. UI self-recovery spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-003-ui-self-recovery.md`
5. Data ownership ADR: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
6. Implemented surfaces: `src/lib/repositories/submission-status-async-repository.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/app/numbering/drawings/page.tsx`, `scripts/qc-pdm-release-master-status-sync.mjs`, `package.json`.

Human-confirmed problem:

- D-0014-MA1 has a released submission but drawing/part/root master statuses remain `Draft`.
- User-facing surfaces must not disagree about whether a drawing is already formal.

Phase 1 result:

- Release success must sync submission, source drawing, primary part and root lifecycle in one DB transaction.
- If master sync fails, the submission must not be reported as `Released`; it must remain recoverable as `發行未完成`.
- Audit must record before/after master status changes.
- Temporary UI guard should surface inconsistency until historical data is repaired.
- Local verification passed: `npm run qc:pdm-release-master-status-sync` 23/23, `npx tsc --noEmit --pretty false`, `npm run lint`, `npm run qc:pdm-drawing-submission-workbench-recovery` 27/27, `npm run qc:pdm-drawing-submission-ui-operation` 14/14, and `output/playwright/pdm-release-master-status-sync-guard-d0014.png`.

Not authorized:

- Historical D-0014 repair.
- Production migration or production data repair.
- Direct DB mutation or data deletion.

### DEV-PDM-SUBMISSION-CONFLICT-001

Status: Implemented / verification passed locally. Production deploy, production migration, direct DB cleanup, historical duplicate repair and data deletion remain unapproved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SUBMISSION-CONFLICT-001-duplicate-active-submission.md`
3. `.ai-doc/qa/qa-pdm-submission-conflict-duplicate-active-validation-plan-2026-07-02.md`
4. Parent spec: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
5. Existing ADR authority: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
6. Current implementation surfaces: `src/lib/drawing-submission-workbench.ts`, `src/app/numbering/submissions/drawings/[drawingNumber]/page.tsx`, `src/app/upload/page.tsx`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/app/api/numbering/roots/[rootCode]/submission-readiness/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-readiness/route.ts`, `src/lib/repositories/submission-write-async-repository.ts`.

Human decisions:

- `duplicate_active_submission` is a `submission_conflict`, not `master_data_missing`.
- Duplicate active drawing + revision submission is blocked, not warning-only.
- Errors must be human-readable Traditional Chinese and must not expose raw DB constraints.
- Blocked attempts retain audit trail.
- Reviewer approval/release must be guarded for legacy duplicate active conflicts.

Target behavior:

- Readiness API and UI group duplicate active conflicts separately from master-data missing blockers.
- Submit-time duplicate active conflict returns 409 with Chinese message and creates no second Pending submission.
- Same-key idempotent replay remains safe.
- Parallel different-key duplicate submit creates at most one active submission.
- Reviewer cannot approve/release legacy duplicate active submissions.

Implementation summary:

- Use `.ai-doc/specs/SPEC-PDM-SUBMISSION-CONFLICT-001-duplicate-active-submission.md` Section 12 as the authoritative plan.
- Implemented blocker grouping, existing-submission lookup, readiness classification, submit-time guard, raw DB shielding, UI grouped state, reviewer guard and focused QC.
- Idempotency replay is checked before duplicate conflict; duplicate conflict is checked before file storage and submission creation.
- Implemented surfaces: `src/lib/drawing-submission-workbench.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/app/upload/page.tsx`, `src/app/api/submissions/[id]/approve/route.ts`, `src/components/dashboard.tsx`, `scripts/qc-pdm-submission-conflict-duplicate-active.mjs`, `scripts/qc-pdm-drawing-submission-review-only.mjs`, `package.json`.

Verification evidence:

- `npx tsc --noEmit`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run qc:pdm-drawing-submission-review-only`: passed 14/14.
- `npm run qc:pdm-drawing-part-workbench-security`: passed.
- `npm run qc:pdm-submission-conflict-duplicate-active`: passed 10/10.
- Browser evidence captured:
  - `output/playwright/pdm-submission-conflict-duplicate-desktop.png` and `output/playwright/pdm-submission-conflict-mobile.png` show D-0014-MA1 duplicate conflict as `已有進行中的送審` with no duplicate-as-master-data wording.
  - `output/playwright/pdm-submission-conflict-ready-desktop.png`, `output/playwright/pdm-submission-conflict-note-required.png`, and `output/playwright/pdm-submission-conflict-mixed-blockers.png` cover ready, note-required and mixed blocker UI states through Playwright route-mock UI contract smoke.
- Reviewer legacy duplicate browser fixture remains recommended for APP validation when disposable duplicate-active data can be created safely; local reviewer guard is covered by API implementation and focused QC.

### Non-Production Completion Audit

Status: Completed locally. Production/cutover excluded.

Read:

1. `.ai-doc/dev_task.md` Section 1.1
2. `scripts/qc-dev-task-completion-audit.mjs`
3. `scripts/qc-production-readiness-test.mjs`

Verification evidence:

- `npm run qc:dev-task-evidence-sync`: passed 13/13.
- `npm run qc:dev-task-completion-audit`: passed 8/8.
- `npm run qc:production-readiness -- --allow-open`: passed with `ready=false`, `supabaseShadowEvidenceReady=true`, and one `external_field_test` gate visible; under the later Phase 3A.0/3A.1 decision this blocks wider opening/pilot acceptance, not the first named-user canary deploy.
- `npx tsc --noEmit`, `npm run lint -- --quiet`, and `npm run build`: passed.

`HD-9-1` cancels the former post-deploy `DEV-FIELD-001` fixed five-business-day acceptance task without treating it as passed. The remaining first-version blocker is production release readiness: DEV-046 Phase 2B staging activation is complete, and the next launch-moving gate is `DEV-032` production release, including the closed `HD-8-4 / 1A` pre-canary production DB restore/reconciliation evidence, rollback readiness, explicit allowlist and post-deploy smoke. `DEV-CAD-001`, `DEV-SW-001`, and `DEV-BACKUP-001` remain deferred full-PDM scopes; `DEV-IND-007` is complete for the disposable shadow gate.

### DEV-PDM-DRAWING-PART-WORKBENCH-001

Status: Implemented / verification passed locally on 2026-07-01. Production deploy, production migration, direct DB cleanup, data deletion and existing-data repair remain unapproved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
3. `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
4. `.ai-doc/qa/qa-pdm-drawing-part-workbench-data-flow-security-validation-plan-2026-07-01.md`
5. Superseded context: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
6. Layout baseline: `.ai-doc/specs/SPEC-PDM-MASTER-WORKBENCH-001-drawing-part-master-layout.md`
7. Implemented surfaces: `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/submissions/drawings/[drawingNumber]/page.tsx`, `src/app/upload/page.tsx`, `src/app/api/submissions/route.ts`, `src/app/api/numbering/roots/[rootCode]/submission-readiness/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-readiness/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/lib/drawing-submission-workbench.ts`, `src/lib/repositories/submission-write-async-repository.ts`, `src/lib/db.ts`, `db/schema.sql`, `scripts/qc-pdm-drawing-part-workbench-security.mjs`, `scripts/qc-pdm-drawing-submission-review-only.mjs`.

Human decisions:

- 圖號工作台 remains drawing-focused.
- 圖料工作台 is the root/drawing/part aggregation and submission-preparation workbench.
- Inline editing is allowed in 圖料工作台 but writes must go through owner domain APIs and audit.
- Submission freezes a snapshot at submit time.
- Send-review safety gate uses frontend visibility, backend enforcement and DB constraints.
- Duplicate attachment filenames are not allowed and must be blocked in Chinese before DB failure.
- Failed submit attempts retain audit trail.
- Generic `/upload` is fully retired from formal submission.
- Generic `POST /api/submissions` no longer creates formal submissions for the retired workflow.
- Ambiguous root/drawing/part relationships block submission and must show Chinese recovery messages.
- Snapshot must include version, rules version, source, canonical hash and immutable owner-field evidence.
- Idempotency must prevent retry/parallel duplicate submission.
- Released master data cannot be patched inline to make submission pass.

Target behavior:

- Drawing/part shortcuts route to 圖料 readiness, not generic upload.
- 圖料 readiness shows owner-labeled fields, blockers, eligible attachments and submit state.
- Successful submit creates Pending submission plus immutable snapshot and source traceability.
- `/upload` no longer shows the generic file dropzone/PDM attribute send-review form.
- Direct generic API bypass is rejected with human-readable Chinese error.

Verification evidence captured:

- `npx tsc --noEmit --pretty false`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run qc:pdm-numbering-api-regression` with temporary `PDM_BASE_URL=http://127.0.0.1:3100`: passed.
- `npm run qc:pdm-drawing-submission-review-only`: passed 14/14.
- `npm run qc:pdm-drawing-part-workbench-security`: passed.
- Browser evidence includes `output/playwright/pdm-upload-retired-desktop.png`, plus same-day drawing submission/master-data screenshots under `output/playwright/`.

### DEV-PDM-DRAWING-SUBMISSION-001

Status: Implemented / verification passed locally. Production deploy not approved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
3. `.ai-doc/qa/qa-pdm-drawing-submission-review-only-validation-plan-2026-06-30.md`
4. Existing auxiliary upload regression context: `.ai-doc/qa/qa-windows-upload-validation-plan-2026-05-26.md`
5. Implementation source files: `src/lib/drawing-submission-workbench.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-context/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/app/numbering/drawings/page.tsx`, `src/app/upload/page.tsx`, `src/lib/file-store.ts`, `src/lib/repositories/submission-write-async-repository.ts`, `db/schema.sql`, `scripts/qc-pdm-drawing-submission-review-only.mjs`.

Human decision:

- `送審階段不應該再補資料，這些應該都在圖號工作台完成`.

Target behavior:

- Drawing detail `送審` must not open a blank generic `/upload` form.
- Drawing-source submission page shows read-only drawing/part/attachment context.
- Missing master data blocks submission and routes back to master-data surfaces.
- Only review note/reason and selected source attachment(s) are editable.
- Generic `/upload` remains auxiliary/manual intake unless separately retired.

Verification evidence:

- `npx tsc --noEmit`, `npm run lint -- --quiet`, `npm run build`.
- `npm run qc:pdm-drawing-submission-review-only`, `npm run qc:pdm-change-control`, `PDM_BASE_URL=http://127.0.0.1:3001 npm run qc:pdm-numbering-api-regression`.
- Browser smoke screenshots: `output/playwright/pdm-drawing-submission-review-only-desktop.png`, `output/playwright/pdm-drawing-submission-review-only-mobile.png`.
- Final local `http://127.0.0.1:3000` smoke passed for `/upload?source=drawing&drawingNumber=D-0014-MA1`: review-only route, source banner, no generic upload form, zero editable master-data inputs, blocked submit while missing master data exists.
- API smoke with local `QC-DRS-*` fixture proved successful Pending submission creation, source traceability and duplicate-prevention 409.

### DEV-PDM-UI-POLISH-001

Status: Implemented / verification passed. Scope was user-facing UI simplification and polish only; backend rigor may remain complex.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`
3. `.ai-doc/qa/qa-pdm-drawing-revision-workbench-validation-plan-2026-06-30.md`
4. User APP validation screenshots and notes in the current thread
5. Relevant UI source files: `src/app/upload/page.tsx`, `src/lib/pdm-metadata.ts`, `src/components/master-attachment-panel.tsx`, `src/app/numbering/revisions/page.tsx`, `src/app/numbering/drawings/page.tsx`, and related CSS

Completed scope:

- Upload warning copy simplification for missing company-specific SolidWorks Document Manager or equivalent CAD metadata/reference adapter.
- Upload PDM attributes simplification: revision default `0.1`, product series optional, remove unnecessary fields, add remark, one reviewer by default.
- Multi-file upload with SolidWorks-primary metadata and conflict warnings.
- SolidWorks attachment 3D preview area with non-blocking fallback when no server-generated derivative/thumbnail exists.
- Drawing governance compact icon-free actions: `開啟圖料追溯`, `檢查 MA 影響文件`, `進版`, and `送審`. `申請新圖號` is intentionally not shown in the drawing detail governance area. The generic `送審 -> /upload` target is superseded by `DEV-PDM-DRAWING-SUBMISSION-001` for drawing-source review-only submission.
- Drawing revision workbench redesign: focused development spec exists at `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`. Implemented on 2026-06-30 with official drawing resolver, context summary, FFF outcome preview, confirmed-impact replacement branch, and human-readable error mapping.

Verification evidence is recorded in `.ai-doc/dev_task.md`: `tsc`, `lint`, `build`, focused `/upload` browser smoke, multi-file conflict warning smoke, drawing attachment preview fallback smoke, and compact governance action screenshot.

Implemented focused slice:

- `DEV-PDM-UI-POLISH-001A`: Drawing revision workbench. Required docs are `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md` and `.ai-doc/qa/qa-pdm-drawing-revision-workbench-validation-plan-2026-06-30.md`. State: implemented / verification passed. Evidence is recorded in `.ai-doc/dev_task.md`.

### DEV-SUPABASE-DB-001

Status: Staging GATE-B passed for `AI_PDM_STAGING`; production/cutover remains deferred.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`
3. `.ai-doc/decisions/ADR-SUPABASE-DB-001-runtime-provider-and-target.md`
4. `.ai-doc/qa/qa-supabase-runtime-provider-gate-validation-plan-2026-06-16.md`
5. `.ai-doc/reports/pm/pm-supabase-runtime-gate-b-approval-package-2026-06-16.md`
6. `.ai-doc/runbooks/runbook-supabase-runtime-gate-b-2026-06-16.md`
7. `.ai-doc/reports/qc/qc-supabase-runtime-smoke-report-2026-06-16.md`
8. `.ai-doc/reports/qc/qc-supabase-gate-b-staging-validation-report-2026-06-18.md`
9. `.ai-doc/reports/qc/qc-supabase-target-identity-receipt-2026-06-17.md`
10. `supabase/README.md`
11. `supabase/migrations/manifest.json`

### DEV-PDM-LIFECYCLE-ACTIONS-001

Status: Implemented local/staging package; local commit `21bcf16`; Logical Archive / Protected Evidence. Production and Supabase production cutover excluded.

Read only if debugging or extending lifecycle actions:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/decisions/ADR-PDM-LIFECYCLE-ACTIONS-001-ui-vocabulary-and-backend-lifecycle.md`
3. `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`
4. `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-implementation-contract.md`
5. `.ai-doc/qa/qa-pdm-lifecycle-actions-validation-plan-2026-06-29.md`
6. `.ai-doc/reports/pm/pdm-lifecycle-actions-phase-1-git-boundary-handoff-2026-06-29.md`
7. `src/app/api/lifecycle/controlled-history/route.ts`
8. `src/components/dashboard.tsx`
9. `scripts/qc-pdm-lifecycle-release-readiness.mjs`
10. `scripts/qc-pdm-lifecycle-controlled-history-ui.mjs`
11. `output/playwright/pdm-lifecycle-controlled-history-desktop.png`
12. `output/playwright/pdm-lifecycle-controlled-history-mobile.png`

QC contract phrase: production and Supabase production cutover excluded.

### DEV-PDM-CHANGE-CONTROL-001

Status: Phase 1-5 local implementation captured; production/Supabase migration remains approval-gated.

Read only if changing revision/part/BOM impact control:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/decisions/ADR-PDM-CHANGE-CONTROL-001-reserved-draft-number-policy.md`
3. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`
4. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-implementation-contract.md`
5. `.ai-doc/qa/qa-pdm-change-control-validation-plan-2026-06-24.md`
6. `scripts/qc-pdm-change-control.mjs`
7. `.ai-doc/reports/qc/qc-pdm-change-control-phase-1-report-2026-06-24.md`
8. `.ai-doc/reports/qc/qc-pdm-change-control-phase-2-report-2026-06-24.md`
9. `.ai-doc/reports/qc/qc-pdm-change-control-phase-3-report-2026-06-24.md`
10. `.ai-doc/reports/qc/qc-pdm-change-control-phase-4-5-report-2026-06-24.md`

## 4. Completed / Protected Packages

### Implemented SW License / PDM Company Package

`DEV-SW-LICENSE-PDM-001` is implemented and committed. It remains indexed here because `scripts/qc-sw-license-pdm-git-boundary.mjs` checks this map.

Read:

1. `.ai-doc/reports/pm/pm-sw-license-pdm-company-operational-shared-development-plan-2026-06-18.md`
2. `.ai-doc/specs/SPEC-SW-LICENSE-PDM-001-operational-shared-company-scope.md`
3. `.ai-doc/decisions/ADR-SW-LICENSE-PDM-001-operational-shared.md`
4. `.ai-doc/reports/pm/pm-sw-license-pdm-company-git-boundary-handoff-2026-06-18.md`
5. `.ai-doc/dev_task.md`
6. `scripts/qc-sw-license-pdm-git-boundary.mjs`

Commit boundary: Supabase staging evidence `be333eb`; SW/PDM company boundary `6f4dbab`.

### Revision Policy Package

`DEV-PDM-REVISION-001` is closed on branch `codex/pdm-revision-policy` with commits `8f472d0` and `af08d81`.

`DEV-PDM-REVISION-POLICY-002` / `DEV-050` is the active locally implemented package for lifecycle-aware revision release gating and server-created suggested revision snapshots. It does not repeal out-of-order controlled revision history, but it blocks minor revisions from becoming production-effective `Released`. Phase 1 does not add an independent policy decision table and does not open `ConditionalUse` / `TrialApproved`.

`DEV-PDM-REVISION-TIMING-UX-001` / `DEV-051` is the completed legacy reservation baseline with QA/QC evidence. It moved revision awareness earlier without moving formal revision authority into reservations: raw `v{rowVersion}` was removed and the drawer used a server-derived preview with formal revision editing in `/numbering/revisions`. For lifecycle-V2 candidate first revisions, the later `DEV-052` authority and `DEV-057` single-workspace UI intentionally replace that visible preparation path: candidate editing is inline in `DrawingWorkspaceDrawer` while formal revision authority remains unchanged. Resolve and submission context still use the same `DEV-050` suggestion lane. Historical evidence remains under `output/playwright/dev051-reservation-revision-timing-ux/`; merge, deploy and release remain separate gates.

Read:

1. `.ai-doc/specs/SPEC-PDM-REVISION-POLICY-002-release-gate-and-suggestion-engine.md`
2. `.ai-doc/qa/qa-pdm-revision-policy-release-gate-validation-plan-2026-07-17.md`
3. `.ai-doc/specs/SPEC-PDM-REVISION-TIMING-UX-001-reservation-first-drawing-revision-entry.md`
4. `.ai-doc/qa/qa-pdm-revision-timing-ux-validation-plan-2026-07-18.md`
5. `.ai-doc/qa/qa-pdm-revision-manual-validation-plan-2026-06-22.md`
6. `.ai-doc/dev_task.md`

### Storage Cost-Control Package

`DEV-STORAGE-COST-001` is parked / product rollout backlog. It must not be treated as part of the historical `DEV-SUPABASE-DB-001` completion. Current product authority for file storage direction is `DEV-046` / `ADR-PDM-ERP-PLATFORM-002`: Cloud SQL PostgreSQL metadata/transactions + Google Cloud Storage binary authority in Taiwan, with Shared Drive limited to approved delivery/collaboration. `DEV-PDM-FILE-STORAGE-001` is retained as historical adapter and migration-safety evidence.

Read:

1. `.ai-doc/reports/pm/pdm-file-storage-cost-control-development-plan-2026-06-10.md`
2. `.ai-doc/dev_task.md`

## 5. Protected Evidence

The following evidence is not physically archived in this pass because current scripts, package commands, or active docs reference hardcoded paths. Treat these as Logical Archive / Protected Evidence.

| Evidence group | Protected reason |
|---|---|
| `.ai-doc/dev_task.md` Supabase gate text | `qc:supabase-*` scripts read exact gate state, paths, and tokens. |
| `.ai-doc/documentation_map.md` lifecycle and SW/PDM package text | `qc:pdm-lifecycle-release-readiness` and `qc:sw-license-pdm-git-boundary` read exact paths and phrases. |
| `.ai-doc/reports/pm/pdm-lifecycle-actions-phase-1-git-boundary-handoff-2026-06-29.md` | `qc:pdm-lifecycle-actions-git-boundary` expects the handoff path and candidate group. |
| Lifecycle ADR/SPEC/QA/QC files | Release-readiness and boundary QC scripts check original paths. |
| Supabase QA/QC/runbook/report files | Runtime gate, smoke, receipt, local-readiness, rollback, and staging-validation QC scripts check original paths. |
| SW License / PDM company PM/SPEC/ADR/handoff files | SW/PDM git-boundary QC checks original paths and closure evidence. |
| Output screenshots under `output/playwright/` | Lifecycle UI QC and release-readiness evidence reference these paths. |

## 6. Archive Index

Use `.ai-doc/archived/completed-dev-index-2026-06.md` for completed DEV/Gate IDs, status, evidence, original/current path, and archive/protected reason.

Use `.ai-doc/archived/README.md` for archive policy:

- Unfinished tasks remain in `.ai-doc/dev_task.md`.
- Completed tasks can be summarized and indexed.
- Protected evidence stays at original path until QC scripts are updated.
- Historical snapshots are kept to avoid evidence loss when the active board is shortened.

## 7. Legacy Path Policy

The former `docs/` project-documentation tree was migrated into `.ai-doc` on 2026-06-09. Do not create new PM-dev project files under `docs/`.

## 8. DEV-090 supersession boundary

DEV-090 is the current Relation contract. It supersedes DEV-067／DEV-072／DEV-083／DEV-089 clauses that describe a current Relation list, drawer owner, full-page workspace, review route or `relation_change_works`. Those entries remain historical evidence only; current runtime owner surfaces are Drawing／Part drawers plus minimal `/numbering/search`, and the only formal relation writer is `RelationFormalAuthorityRepository`.
DEV-109 source-boundary latest checkpoint（2026-09-01 05:34Z）：DEV-032 commit plan 雙快照為 `stable=false`、included source=`294`、unknown risk=`0`，`safeToStageIncludedSource=false`／`safeToBuildForProduction=false`；commit-plan QC=`12/12`。本段為 point-in-time evidence，任何後續 source 變更均須重新產生 plan；不得以此作 exact release commit 或 production deployment 證據。

DEV-109 source-boundary recheck（2026-09-01 06:16Z）：plan 產生當下雙快照 `stable=true`、included source=`298`、unknown risk=`0`、`safeToStageIncludedSource=true`，但 `safeToBuildForProduction=false`、`exactReleaseCommitExists=false`；與 §31.10 planning ledger 僅 `52/54` 交集，另有 `246` 個非 CAPA paths，缺少 `src/lib/bom-submission-diff.ts` 與 `src/lib/repositories/numbering-repository.ts`。machine receipts=`output/qa/dev-109-capa-production/2026-09-01T0315Z/source-scope-overlap-2026-09-01T0616Z.json`、`release-owner-decision-packet-2026-09-01T0616Z.json`；本行更新後仍須於 scope/hunk 選定時重新產生 exact source boundary，未完成前不得 stage/build/deploy或關閉CAPA。

DEV-109 source-boundary latest recheck（2026-09-01 06:21Z）：雙快照期間 dirty entries `79,727 → 79,729`，故 `stable=false`、`safeToStageIncludedSource=false`、`safeToBuildForProduction=false`；commit-plan QC=`12/12`。並行 CUA/runtime 造成來源未凍結；須待 runtime 停止、scope/hunk 選定後重新產生 exact source boundary，未完成前不得 stage/build/deploy或關閉CAPA。

DEV-109 source-plan root-cause correction（2026-09-01 continuation）：stability gate 改以 release source/classification hashes、included source count 與 unknown-risk count 判定；generated evidence-only dirty count churn 不再被誤判為 source boundary change，仍保留 telemetry。修正後須重新產生 plan、選定 CAPA scope/hunk 並建立 exact commit；未完成前不得 stage/build/deploy或關閉CAPA。

DEV-109 corrected source-plan recheck（2026-09-01 06:34Z）：dirty evidence churn 下 plan `stable=true`、included source=`299`、unknown risk=`0`、`safeToStageIncludedSource=true`，但仍 `safeToBuildForProduction=false`、`exactReleaseCommitExists=false`；§31.10 planning ledger 交集 `52/54`、非 CAPA paths=`247`。scope/hunk selection與exact commit未完成前，不得進入production build/deploy或關閉CAPA；receipts=`output/qa/dev-109-capa-production/2026-09-01T0315Z/source-scope-overlap-2026-09-01T0634Z.json`、`release-owner-decision-packet-2026-09-01T0634Z.json`。
DEV-109 current local regression checkpoint（2026-09-01 05:44Z）：fresh unified aggregate `54/54 PASS`、`missing=[]`，task-owned provider/browser，`productionConnection=false`／`productionWrites=false`；evidence=`output/qa/dev-109-unified/2026-09-01T05-44-34-610Z/aggregate.json`。此證據仍不代表 production CAPA-P01～P04 完成。


### 2026-10-06 保存草稿收斂（HISTORY_ONLY）

[DEV-121 主線收斂／原稿保存](qa/DEV-121-preserved-workspace-drafts-2026-10-06.md)：RECONCILED_HISTORY_ONLY。相關 runtime 已在 main 或已確認不採用；原始文件與程式 patch 保存供追溯，不是新的待開發或發布指令。本批不改變 DEV-121 正式結案，DEV-122 延期與其他工作樹原稿保留；必要 CI／review 以本文件 PR 精確來源為準。

- [DEV-121 RD v7 ordinary worker evidence checkpoint](qa/DEV-121-rd-v7-worker-continuation-local-2026-10-11.md)：reuse→DAILY_REFRESH→full owner原生descriptor續接、Windows frozen-input LF checkout及單byte拒絕回歸、synthetic重試、bounded zero-only stdout readback與failure count證據、FAILED partial continuation及local/Production分界；沿DEV-121#rd-capabilities，依賴DEV-122既有daily worker，非新DEV或B35擴權。
  - 同checkpoint的 Daily metadata evidence propagation corrective：source-joined continuation接至ordinary pre-read／selftest／replay，錯full descriptor停寫前拒絕；synthetic focused5/5與完整required QC PASS，來源獨立審查P0=0/P1=0；Production待證。

  - 同checkpoint的 Current program-only serving and retained READY worker：native只讀版本分離、source-bound serving／worker雙鏈核對及停寫前穩定readback，positive／drift／replay／recovery回歸；local與Production分界。
  - 上述 current-serving checkpoint 最終分類相容 focused10/10、native QC350/350／typecheck／isolated build PASS；本地證據與085／RD正式驗收分開。

## DEV-127 — 平台與 AI-PDM 管理資格 consumer（IMPLEMENTING）

來源`JENFU/DEV-022#pdm-administration`。PR #575／#594／#596 已 protected merge；現行 `main@fca2a6a` 的 required checks 成功，正式 `ai-pdm-prod-a0a313a8ab4e` 承接100%流量，地端1020同 source。完整本人兩環境 fresh session、exact app-admin/UI 與 business-write deny 仍待 [Platform PR #198](https://github.com/jedchang0308-jenfu/Jenfu-Platform/pull/198) 已合併的 same-tab redirect 正式發布；維持AAL1、中文姓名，不新增財務業務權限。current exact事實見spec開頭與QA狀態。

- [Runner artifact builder](specs/DEV-127-platform-super-admin-consumer-contract.md#841-runner-image-refreshowner-artifact-builder-corrective-source)：原corrective已merge且正常build／rotation完成，保留17項closure與source／receipt provenance。
- OrgMaster047 typed Principal readers 歷史 checkpoint：consumer source已實作，provider先發布、consumer後部署；127 focused tests與PG18.4真consumer fixture通過。見[DEV127 §8.7](specs/DEV-127-platform-super-admin-consumer-contract.md#dev127-scoped-principal-readers)。
- [Typed operation source writer corrective](specs/DEV-127-platform-super-admin-consumer-contract.md#dev127-operation-source-writer)：closed own source create-only沿既有builder token，receipt／control／Job／readback維持主身分；相關 PR 已合併並由現行 release 取代「待 review／CI」描述。
- [管理資格契約與分版證據](specs/DEV-127-platform-super-admin-consumer-contract.md)：保留完整AAL1/AAL2、same-person、中文名、app/business權限與owner責任。
- [跨 owner smoke 核身與 credential authority](specs/DEV-121-target-authorization-boundary.md#platform-smoke-credential-authority)：Platform 一次 AAL1 核身並使用既有 immutable identity/readback receipt；AI-PDM 保留自己的 numeric Secret、GitHub environment secret、兩個 candidate-smoke Workflow version binding 與 owner receipt。此為文件契約，不宣稱 AI-PDM producer 已完成改造。
- [QA證據與缺口](qa/DEV-127-platform-super-admin-verification-status.md)：exact merge／required CI、immutable refs、runner gate與未執行範圍分層；synthetic SQL與真人驗收不混寫。
- [任務入口](dev_task.md#dev-127-platform-super-admin-pdm-consumer)：source、required CI、正式 release 與地端 source alignment 已完成；下一步只做指定本人兩環境 normal session／UI／deny-path 讀回，不以文件、immutable refs、CI或HTTP 200代替完整接受。

## DEV-128 — 遮罩正式資料供 AI-PDM 1020 地端測試

- [交付契約](specs/DEV-128-masked-local-production-snapshot.md) 界定現行正式來源、170 表 schema shape、固定 Job／workflow、單一密文物件權限、遮罩政策與獨立地端 profile 驗收。
- 實作候選與 58421 preparation 已通過本機檢查；正式 plan／apply、匯出、匯入與 1020 切換仍以受保護 main／required CI／provider readback 為前置。
