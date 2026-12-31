> [開發任務入口](../ai-doc/dev_task.md) · [按業務查規格](../ai-doc/documentation_map.md)。本檔保留[既有讀寫相依](../ai-doc/specs/README.md#相容路徑)與未驗項。已移交的項目以承接表為準，歷史結果不再派工。

<a id="dev-137"></a>

- [DEV-137 圖面預覽、辨識與進版的結果與未驗範圍](../ai-doc/dev_task.md#dev-137) · [七章規格](specs/DEV-137-drawing-workspace-simplification.md) · [原始決策](specs/DEV-137-drawing-workspace-simplification.md#decisions) · [五項複審修正](specs/DEV-137-drawing-workspace-simplification.md#cto-adoption) · [PR #744](https://github.com/jedchang0308-jenfu/AI-PDM/pull/744)

<a id="acceptance-dev-136"></a>

- **[DEV-136　圖料及附件存取](specs/DEV-136-product-data-acceptance.md#autonomy-p0)**　驗跨實例同檔、中央撤銷及在途附件拒絕。 · [Git 歷史索引](https://github.com/jedchang0308-jenfu/AI-PDM/blob/37e4cdc3d90ee44baafc11b129717b25679ce7e4/.ai-doc/dev_task.md)

- 2026-11-25 Platform DEV-015 consumer source candidate：[SSO 拒絕／取消返回及原目的頁恢復](specs/DEV-013-ai-pdm-sso-consumer.md#dev015-sso-error-return)。68 focused tests／app typecheck／isolated build PASS（限制見契約）；留獨立 worktree 給 Platform 整鏈，未發布。

<a id="dev-134-platform-ai-native-connection"></a>

## DEV-134：跨系統 AI 連線的 AI-PDM 本人同權接入

2026-12-15 `JENFU/DEV-023` 正式接線續作：已直接核對人類正式部署及公開主線授權，原 source export hold 僅作歷史。從最新 main 建乾淨交付 branch `codex/dev023-pdm-ai-production`，原 branch 保留；補固定正式 AI env、OIDC 正反與舊 runtime 相容、116／117 ledger／新隔離 initializer。PR／CI 完成後等主控窗口才 merge／正式寫入，不改其他同號工作台任務。資料／操作分母及真人待驗界線繼續沿下列契約，不能把接線或合成 PASS 當全量真人驗收。

Cross-ref `JENFU/DEV-023`。[本專案契約與交接](specs/DEV-134-platform-ai-native-connection.md)。本機 native／隔離同權、命令、原檔與撤權回歸已收斂；續補大型 multipart 分段暫存→原生命令及工作台無聚合上限續頁，描述版次 v4（組裝 BOM 清單、method/helper 分類、B19 接入與原生輸入／CAS 描述）。保留候選供主控真人／跨工具驗收，停在 merge／發布前。原生 API 分母與逐操作 available/pending 位於 `config/ai-app/native-catalog.v1.json`；原119條已按呼叫鏈分類 A98／B業務19＋metadata2／C0，現 170 native handlers available、179 pending，不做額外 legacy 遷移，不把 handler 接入或合成測試稱為全資料／真人同權驗收。專用 `localhost:12025`、disposable native PG；保留 DEV-021 runtime。GitHub remote 為 public，依源碼保密限制暫停 push／draft PR；主控另協調既有 private CI 的 source build。只更新本任務，不改既有 DEV-132／133 或其他工作樹。 2026-12-05 續驗已完成獨立人工辨識修訂／技轉正式料件正向鏈與原 operationId readback／重播；修正候選 ID 連續修訂超長，保留舊 ID／觀察來源與原判權。原生 rd 的辨識非本人編輯允許與技轉受限拒絕均已如實比對，詳契約與 source-bound 收據；不代表所有業務變體或真人驗收。

- 2026-12-09 JENFU/DEV-021：本 App `dev:local` 缺省改原生 solo，明示僅 solo／joint；BAT 明示 solo，stop／status 使用本 checkout 私有 owner 通道與原 IPC／lease 收尾。公開入口拒絕 legacy flags，內部舊控制器暫留給主控退役既有 runtime。本輪 RD 自查：入口／原生 lifecycle 9/9、保留 engineering caller 1/1 PASS（TEMP 假 child／隨機 port，含 shutdown 等待與 cleanup 失敗非成功）。首輪 fake socket 收尾等待已修正並重跑，未操作日常 runtime。來源與隔離測試不代替日常 live 切換／登入驗收；日常 runtime 與資料由主控保留。另已逐段修正README快速啟動與owner文件中的1001登入、背景關窗、舊預設埠／控制器及不存在別名指示；`owner-running`僅為程序狀態，HTTP模式與登入readiness由主控live驗證。本輪未改native auth或啟停runtime。詳 [README 本機入口](../README.md)。

<a id="pdm-session-revocation"></a>

## DEV-121：登入期間重用權限與工作階段撤銷

- **2026-12-14 · DEV-121**　[03 建置與終止、04 續行拒絕及新來源交接](specs/DEV-121-login-session-permissions-and-background-jobs.md#split-owner-recovery)。尚未切流。
- **2026-12-14 · P1**　[七站連線配額與本機負載](specs/DEV-121-login-session-permissions-and-background-jobs.md#seven-site-pool)。正式仍為 8。#673 候選池和代理限 6，十人短測已歸還，另列 DEV-129 資料夾與舊 N1C 缺口。跨版本排空待驗，未發布。

- **2026-12-14 · P1**　[工作台首個操作、裝置空轉與實際工作驗收](specs/DEV-121-login-session-permissions-and-background-jobs.md#workbench-and-worker-health)。沿用 #669，候選留在[草稿 #673](https://github.com/jedchang0308-jenfu/AI-PDM/pull/673)。[隔離收據](specs/DEV-121-login-session-permissions-and-background-jobs.md#workbench-health-results)顯示 OrgMaster 115 合成庫連續 6 小時 180 輪零失敗，暖樣本三段達標。舊庫 SSO 仍超標。OrgMaster 116 本機選用 v2 的三站聯測 14/14 通過，[組立回歸](specs/DEV-121-login-session-permissions-and-background-jobs.md#assembly-regression)分兩版補驗 5 個專用情境，實機 CAD LIVE 未驗。正式設定探測維持延後。
- 12/11 健檢：[Platform 單一目標 SSO 驗收](specs/DEV-121-login-session-permissions-and-background-jobs.md#shared-target-sso)。用 PDM 入口驗到帳號 API 與原工作台，另列換碼前授權變動與配對速度。切流後正式 HTTP 10/10 與隔離 3＋3 改前後配對已封存；真人 Google UI／線上延遲分布未驗。

- 2026-12-11　[一次登入，一份權限：發布證據與後續驗收](specs/DEV-121-login-session-permissions-and-background-jobs.md#performance-handoff)。PDM #669、遷移 114／115 及正式閒置報到已交付。後續核對實際工作／登入的耗時，並配合 JENFU/DEV-015、ORGMASTER/DEV-057 驗普通發布 v2；正式設定探測依使用者決定延後。下列紀錄保留既有快照切片歷程。
- 狀態：`三方隔離整合通過／AI-PDM 正式權限快照已啟用`。
- 主控：Jenfu-Platform 專案 session（`JENFU/DEV-015#pdm-session-revocation`）。
- 2026-11-15 正式讀回。OrgMaster `orgmaster-prod-92e871c4a0c8` 與 Platform `jenfu-platform-prod-87adc61bf43a` 先切流，OrgMaster 發布控制開啟至 revision 1，Platform 以原工作負載身分呼叫 PDM 初載回 200。PDM 正式 runtime 的唯讀 execution `aipdm-dev121-reviewer-readback-75b7feecf3b6-2ks8t` 同一交易核對本地及 OrgMaster 的初載來源版本皆為 302，綁 OrgMaster control receipt SHA-256 `75b7feecf3b6ed26c89e22ea3085275868de228cb0b6d21e1931a59ad8437f3c`，診斷 Job 已清理。
- AI-PDM 接收端首次候選因 middleware 未放行精確初載路徑而回 403，受保護流程於切流前中止且保留已套用的 104–106。修正後 [接收版發布](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43608329126) 成功，`ai-pdm-prod-c92e4574ee8d` 為可辨識撤銷並保留中央檢查的回復目標。
- [快照 PR #616](https://github.com/jedchang0308-jenfu/AI-PDM/pull/616) 合併為 `f9cecfed2eb4c64177a8d3d8e94e3e483f7f0d13`，[兩項合併後必要 CI](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43613120826) 通過。[正式 owner run](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43613564908) 於 00:25 台灣時間完成。`AIPDM-REL-20261114-SNAPSHOT-R1 / FINALIZED / RELEASED`，`ai-pdm-prod-c922471168f0` 100% 流量、無暫時 tag、generation 436 已收斂。撤銷、審核資格投影及權限快照旗標均為 1。DB boundary 通過，核對已套用的 47 筆遷移，本輪新增 0 筆。
- 零流量候選與正式入口均通過既有正式測試身分的 Portal SSO、PDM session 及料號工作台驗證。正式工作台回 200，登出後原 session 回 401，readiness 回 200。派送、讀回及審核初載三個入口無憑證皆回 401。候選與正式 smoke 收據位於 `gs://jenfu-platform-prod-aipdm-release/receipts/releases/AIPDM-REL-20261114-SNAPSHOT-R1/db72496c22ccdf5cdda040636588375b3b4f11326849402448e0ee08952bc221/` 的 `verify.json` 和 `canonical.json`。
- 三方隔離環境用正常行政發布及 Portal SSO 驗證先撤銷舊工作階段、終態後新權限可登入、首次與回訪登入各計算一次權限、兩個工作台及權限 API 上游查詢為 0。料號、圖號、圖號 RD 作廢與技轉四種送審及審核案例的上游查詢也為 0，涵蓋未登入候選可指派及已撤銷審核者拒絕。正式驗證使用發布測試身分，未修改員工授權、未重跑四種業務送審，也未量測正式資料庫的上游查詢次數。
- PDM 交付分支 `codex/pdm-session-revocation`，沿用 [PR #614](https://github.com/jedchang0308-jenfu/AI-PDM/pull/614)。歷史候選 `4ff428be92cb47a50f3b97ed525d3f9f7b2d6a84` 的 [兩項必要 CI](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43589103117) 均通過，證據只適用該提交。此次接收端對接 [Platform PR #219](https://github.com/jedchang0308-jenfu/Jenfu-Platform/pull/219) 的雙階段協定。
- 雙階段基線 `517a6e77faf9b551fba1c56a0ab09bd56a86ff89` 的 [兩項必要 CI](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43590449213) 均通過。首次登入單一來源變更以 [PR 最新提交的檢查](https://github.com/jedchang0308-jenfu/AI-PDM/pull/614/checks) 為準。
- 首次開通與回訪登入的正常 SSO handler 測試使用合成 broker 與資料庫介面，各讀一次 V6 授權；兩次正常權限 API 各只查 PDM session。隔離 PostgreSQL 另驗原生開通回傳同一來源、精確身分時間、公司範圍與舊版原子性。
- 首次登入單一來源程式 SHA 為 `47dd762dbd752c0c89e6617760e6bb19cdfaa3b5`，後續交接文件與該程式同分支。合併以 PR 最新提交的兩項 required CI 為準。
- OrgMaster 的登入來源須同時授予現有 `jenfu_ai_pdm_runtime` 和 `jenfu_ai_pdm_migrator` 精確 `EXECUTE`。後者是 PDM 首次開通 SECURITY DEFINER 的既有 owner，不能由 PDM migration 代授。隔離及正式開啟快照前須實際讀回這筆跨專案依賴。
- 啟用前提：主控須從正常登出、改權與登入入口驗證跨系統屏障及故障重送，並核對全部能改變 PDM 授權的中央來源。先以受保護 owner release 套用 migration 並部署支援新協定的 PDM 接收端與寫入屏障，綁定 Platform workload 及精確 OIDC audience；確認所有服務寫入 revision 與回復目標均支援屏障，再啟用派送，最後啟用 PDM 快照並要求舊 session 重登。
- 正式接收候選使用原 DEV-117 owner profile，以來源固定撤銷 `1`、快照 `0`，保留現有上游檢查。2026-11-14 Cloud Run v2 唯讀查證 generation 425 已收斂、100% 在 `ai-pdm-prod-28014e0d12e5`、無 tag、兩旗標未設定；PDM canonical origin 與 Platform workload 的帳號及唯一識別值已核對。此資料僅為準備證據，正式 prepare 仍讀回目前 revision。
- 快照切換將受保護 profile 的值由 `0` 改為 `1`，prepare 與切流前核對回復目標支援相同接收設定。若需回復，沿正常 owner 流程以接收版設定恢復中央檢查。先回復 PDM 再考慮回復上游，保留 migration、回執與 pending 屏障。
- 正常圖號／料號／圖號 RD 作廢／技轉送審共用本地審核資格投影。PDM 以本地帳戶與公司、OrgMaster 有效授權區間、PDM catalog 與優先序辨識候選，包含已開通而未登入的審核者。
- 主控已定案 OrgMaster reviewer authority v1 初載與 exact publication reader。PDM migration 106 在 prepare 回執前封鎖候選，終態同交易更新有效區間，取消依同一操作解除。快照模式的四種送審入口讀本地候選。曾在 OrgMaster 發布控制關閉時預熱者，須在啟用控制後以已驗 Platform OIDC 的 reviewer-bootstrap 重建，再驗證零上游與真實核准。隔離 PostgreSQL 已證未登入候選的舊 repeatable-read 選擇在 prepare 先完成時以序列化衝突拒絕。
- 角色設定正常導覽走 `/api/settings/access/role-policies/workspace`。快照模式的唯讀管理資格、草稿、發布及回執重放改用 PDM 本地權限。Migration 105 在一次登入授權讀取時記錄 native 資格，政策寫入在同一交易驗證 actor／會話／期限並保留 catalog 退役。隔離 PostgreSQL 已驗偽造 JSON、錯誤身分、撤銷與等待後到期的拒絕。舊旗標模式走原生 v2。
- `GET /api/settings/access/role-capabilities` 先經 `settings.admin_matrix` 驗證。快照模式以同一 OrgMaster 投影計算同公司各角色的有效持有人數，保留 workspace／global 範圍、去重及排除固定管理角色。現行角色設定元件未讀取這支 API。
- 其他上游來源仍納入驗收盤點。`/api/admin/accounts?view=principal-candidate` 讀的是待開通目標的 typed identity。帳戶外部登入方式的生命週期是管理目標資料。Windows service 裝置驗證、工作執行與秘密啟用會驗證裝置、發起者或留存同意，須沿各自入口檢查，不能用當前瀏覽者的 PDM 會話代替。驗收需保留既有工作台瀏覽器證據，補未登入候選可指派、登入後成功核准、撤權拒絕及四種送審入口的零上游查詢。
- [本專案開發契約](specs/DEV-121-target-authorization-boundary.md#pdm-session-revocation)

<a id="role-matrix-shared-review"></a>

### DEV-121：單一角色與能力矩陣及共用待審

- 2026-11-16 完成開發、隔離驗收及分階段正式發布。12:45 台灣時間確認 `ai-pdm-prod-435bcfa0d3a0` 承接 100% 正式流量，`PDM_SHARED_WORK_REVIEW_WRITE_ENABLED=1`，無暫時候選標籤。[開發契約與驗收條件](specs/DEV-121-target-authorization-boundary.md#role-matrix-shared-review)
- 本機 A0001-M01 原始案例，送審因相容選人路徑查詢隔離庫中不存在的 OrgMaster 檢視表而回 500。工作仍在，審核單 0 筆。
- 引導決策 1A、2B 已確認。新案由審核工作台與待審數呈現，送審人用同一工作台的「我的送審」跨四類追蹤本人案件。
- 獨立工作樹已接上四類共用送審、既有審核工作台與「我的送審」；新案寫入以 `PDM_SHARED_WORK_REVIEW_WRITE_ENABLED=1` 啟用。Migration 107 已接 owner 封存校驗。初次實作自查為 121 項聚焦測試、3 項 migration 封存契約與獨立 PostgreSQL 的舊案相容／本人追蹤／跨公司隔離／分頁通過。
- 三類原生送審重用同一筆交易的能力判定，技轉送審與決策在原子寫入中共用一次會話讀取。僅有送審權及資料可讀者從側欄直達「我的送審」。第一階段相容版關閉新案共用寫入，第二階段以已就緒的相容版作回復目標。
- 以本機遮罩資料的獨立副本重跑 A0001-M01，確認舊資料庫 trigger 原先仍要求指定審核人。Migration 108 新增同公司送審者檢查並保護送審資料，保留已提交的 Migration 107。修正後圖號版次可完成送審、明細、本人退回、同請求重送及「我的送審」結果讀回。研發版作廢、料號及技轉也通過正常 API 的送審和決策，且登出後舊會話回 401。另以聚焦回歸證明技轉重用會話查詢已驗證的帳戶，省去命令內的第二次查詢。
- 隔離 PostgreSQL 驗證四類正常入口、本人追蹤、待審數、跨範圍拒絕、重送、雙人並行決策及撤權後舊會話失效。代表性權限投影、工作台、明細及決策每次只讀一次本地會話，OrgMaster／Platform 權限查詢均為 0。關閉共用寫入時，既有共用案仍可處理。[實作與隔離驗收證據](https://github.com/jedchang0308-jenfu/AI-PDM/pull/621)
- 第一階段 `AIPDM-DEV121-SHARED-20261116-C1` 以合併來源 `81dc3def6a87ceb0792d0d759877593b678baf69` 新增 107／108，核對既有 47 筆，正式 ledger 49 筆，DB boundary 通過。相容版 `ai-pdm-prod-e2edad898d7b` 曾承接 100% 正式流量並完成候選與正式驗證。[合併後必要 CI](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43800286165) [第一階段正式發布](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43801128759)
- 第二階段 `AIPDM-DEV121-SHARED-20261116-E1` 以合併來源 `ce8268e396ef23dd560a120dc77807276ff30b0d` 啟用共用寫入，核對既有 49 筆、無新增遷移。候選與正式入口都通過 Portal SSO、PDM 工作階段、料號工作台、登出後原會話拒絕，以及撤權入口未登入拒絕。正式待審及「我的送審」API 的未登入請求均回 401。回復目標為第一階段相容版。[啟用 PR](https://github.com/jedchang0308-jenfu/AI-PDM/pull/622) [合併後必要 CI](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43803454097) [第二階段正式發布](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/43803834379)
- 正式發布以既有測試身分驗證，四類送審與決策寫入在隔離環境驗證。舊案仍沿原指派結案，待舊案結束且相容回復需求解除，再依呼叫端證據退役資格投影。

<a id="dev-128-masked-local-production-snapshot"></a>

## DEV-128：遮罩正式資料供 AI-PDM 1020 地端測試

- 2026-11-07 使用者授權完成 DEV-128 owner 審查、plan、限定 apply、遮罩匯出／地端匯入與 1020 驗證後切換；不得使用 overrides。現行正式來源、固定 snapshot Job、workflow claims、精確物件權限與收尾條件見 [交付契約](specs/DEV-128-masked-local-production-snapshot.md)。
- 實作候選已完成本機遮罩／固定 Job／無 overrides／同 schema 匯入測試 13/13、Terraform validate 與 2 個 plan cases、DB boundary、typecheck、isolated build。獨立 58421 profile preparation receipt 已核對 174 張地端表、514 條 FK 與本機測試超級管理員。正式 owner plan／apply、密文匯出／匯入及 1020 切換仍待受保護 main 與 required CI。

<a id="dev-126-frontend-permission-projection"></a>

## DEV-126：AI-PDM 單一前端權限來源與無感換頁

- 2026-12-10 本機持續登入增量沿 `JENFU/DEV-021#local-persistent-login`：DEV-126 增加 v3 local-unbounded 原生 session、solo/joint 正常 launcher 與 central/Google 精確交接相容；parser/session/launcher focused tests、DB boundary 已通過。原生 disposable PG component 已通過 local114/115、700 天 session、停用／登出及 policy manager；PG 已停止且 ports 釋放。typecheck 依主控排程重用後續 required CI。Google provider 撤銷在 session issuance 後的 owner 間傳播尚未證明；整體驗收未完成，draft 不合併。[增量規格與 handoff](specs/DEV-126-app-scoped-frontend-permission-projection.md#dev-126-本機持續登入增量2026-12-10候選)。
- 2026-12-03 JENFU/DEV-021 owner 候選 [PR #660](https://github.com/jedchang0308-jenfu/AI-PDM/pull/660)，工作樹 `C:/Users/user/.codex/worktrees/9027/AI_PDM`，分支 `codex/dev021-pdm-local-host`，基線 `3d00d496e` 已含 DEV-015 登入單次解析、角色聯集與審核人修正。自有 `npm run local:host` 使用 1021；整合加 `-- --integrated` 使用 1020，PKCE callback 已改接產品 `/api/auth/jenfu-sso/callback`。正式／本機 App admin 全權沿既有固定 v2 definition，新增 local-only 112、原生 manager admission 與審核候選相容。15 files／220 focused tests、四組隔離 PostgreSQL component 及自有安裝 data-service 1.0.1 lease 通過。先前 `acd3166d9` 兩項 required CI 全通過，最新增量依 PR head。12021 正常表單已建 A0065-M01／研發版 0.1，PDF 上下載雜湊一致；12020 正常中央測試 PKCE 登入跨模式讀回與下載一致。採購 server 修改／送審 403、資料不變、cookie 雙向隔離及登出撤銷通過。實鏈找到 schema search_path 缺漏已修並補兩模式入口回歸。中央撤銷整鏈／真人 Google 與主控總驗收仍待驗。[精確設定與交接](specs/DEV-126-app-scoped-frontend-permission-projection.md#dev-021-本機雙入口候選2026-12-03開發中)。DEV-126 維持 IN_PROGRESS。

- 2026-11-22 日常順暢度增量：[清單快取與文字復原契約](specs/DEV-126-app-scoped-frontend-permission-projection.md#daily-fluency-text-recovery)。沿既有 shell cache、身分失效與矩陣自動儲存；新增有界文字草稿，版本不同僅比對。只做 source／本機隔離驗證，不代表發布或既有完整 DEV-126 分母結案。

- 1020 日常整合由 Platform 主控，固定使用共用資料庫 `jenfu_local_shared_daily` 及 `C:\VIBE CODING\.local\jenfu-shared-daily` 下的 PDM 測試檔案。入口、重啟讀回與路徑契約見[日常地端測試與固定路徑](specs/DEV-126-app-scoped-frontend-permission-projection.md#daily-local-test-binding)。

- 2026-11-06 使用者追加 [PDM 獨立本機測試超級管理員](specs/DEV-126-app-scoped-frontend-permission-projection.md#local-test-super-admin)：PR #573 已合併並完成地端 1020 登入／登出／重登入與全部 5 頁、51 操作權限投影驗證；required CI 通過。地端固定入口 `npm run dev:local` 自動啟動或重用專用 PostgreSQL 18，再啟動 1020 TestAdmin runtime；實際入口健康 readback 通過，細節見 §14。使用者另要求複製目前正式資料；本機現有合約 §29.2 禁止 raw rows 落本機／non-production，故未執行未遮罩匯出；既有遮罩 importer 的輸入不是目前正式來源快照，需依核准資料邊界取得可用副本後再接入 PostgreSQL。

- 2026-11-02 Principal v2 quick-login corrective slice 已完成並合併：PR [#563](https://github.com/jedchang0308-jenfu/AI-PDM/pull/563)，merge commit `caf827a5798610fc8ee549bb00acccdf4a76711f`。`/api/auth/local-quick-login` 已移除可選 role／claims 的 legacy session 發行，固定改走 loopback `active` scenario、Platform PKCE handoff、Principal／Employee／grant／company／scope／profile／epoch 驗證及 native v2 session registration/readback；舊 role picker 與未授權自訂 claims 不再是可用入口。合併後 main CI `41376437991` SUCCESS：Production Slice QC 與 DEV-012 Isolated PostgreSQL Cutover 均通過。此為局部 corrective delivery，不改寫既有首敗或未執行證據，也不代表 DEV-126 整體 release acceptance；其餘寫入 allow／deny、lifecycle／drift／recover、固定埠交接、真實非正式整鏈及 managed Principal 撤權仍依下方分母維持未完成／DEFERRED。

- 2026-10-30 真實非正式連線池修復：[native pool R1](qa/evidence/DEV126-REAL-POSTGRES-POOL-20261030-R1.json) 綁定 source `de7b8fb`，保留 SQLSTATE 53300／role limit 12 與 idle 12 首敗；process 共用、按完整設定 digest 隔離 PostgreSQL client 後，六 API 平行五輪共 30 次全 200，idle 12→6，未提高連線上限。R1 的六項測試、typecheck／lint、四系統舊 session 401、其他 Principal 不受影響及新 session/business API 200 均維持原證據時點。PR [#559](https://github.com/jedchang0308-jenfu/AI-PDM/pull/559) 已合併 `78c65b2`，required CI `41032625465` SUCCESS；PR [#560](https://github.com/jedchang0308-jenfu/AI-PDM/pull/560) 已合併 `80fd548`，required CI `41070084560` SUCCESS；#560 後續 close-failure drain 回歸為七案。本機 SQLite 相容性案例在 native binding 前置條件失敗，相關業務 assertions 未執行；既有首敗保留，未改共享依賴。綠色 CI 不改寫 R1 時點或此本機前置條件失敗。以上不代表完整 P126 或正式發布驗收。

- 2026-10-30 最新增量：主控 [R7 真實timeout與reset恢復](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/5da4a38b4efaa04ba2cba2d4247ff74db6a207db/ai-doc/qa/evidence/DEV021-LOCAL-ACTUAL-FAILURE-RECOVERY-20261030-R7.json) 已驗真實Central row contention／client timeout、PDM callback安全303／native401；首次repository restore失敗後保持maintenance，以同reset ID恢復ready，四個明確舊cookie401、新正常SSO200，FMS業務摘要／草稿保留。[R8 lifecycle與UI](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/5da4a38b4efaa04ba2cba2d4247ff74db6a207db/ai-doc/qa/evidence/DEV021-LOCAL-LIFECYCLE-LOGOUT-20261030-R8.json) 已驗全域登出、切換帳號及OrgMaster synthetic停用／撤銷／撤grant的舊session失效和新登入／入口拒絕。[R9 native admission](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/5da4a38b4efaa04ba2cba2d4247ff74db6a207db/ai-doc/qa/evidence/DEV021-LOCAL-NATIVE-ADMISSION-20261030-R9.json) 已驗原cookie在binding pending時401、恢復原ack後200、移除該筆synthetic native record後401；runtime DELETE先被42501拒絕，負向fixture僅由已驗明隔離cluster管理身分建立，未擴runtime權限。原first failure保留；這些有界結果不代表完整P126或真實managed-identity／發布通過。外部專員project搜尋維持人類已決定的後續業務範圍。
- 現行狀態：`IN_PROGRESS / Local Principal Sandbox / Workbench API 200 / Release Not Accepted`；writer=`C:\VIBE CODING\.worktrees\AI_PDM\dev126-local-principal-sandbox-20261029`，目前合併基線 `origin/main@80fd548b13b67992b02fec34c3133d27e3e52cdf`。§13 的 Principal-v2 adapter、本機 request gate、canonical workbench authority 初始化入口及 reset target guard已有實作；reset orchestration已有兩輪實際PG／Chrome有限結果，完整接受範圍仍未完成。使用 exact-lock／710 個實際版本符合的 dependency junction；未把一般工作樹 dirty 搬入。
- 本輪 source 自查（不代表 main PG／Chrome 結果）：local PostgreSQL search path 固定為 `ai_pdm_core,pg_catalog`；owner facade 可產生 pinned local-only DEV-090 043 source，並沿既有 `executeMigration` 設定／readback migrator role 與 search path；DEV-126 baseline helper 只在既有 `canonical_only/dev090-v1` row 上以 rowVersion CAS 綁定空 expected commit，不自行切換 authority mode。`node --test` owner tests `52/52`、Principal API／guard tests `44/44`、local sandbox tests `24/24`、authority/search-path tests `12 passed`、app TypeScript PASS。未過濾的 provider test 有一項既有 SQLite 測試因共享 `better-sqlite3` native binding 不可用而失敗；`qc:dev-090:contract` 另有兩項 `src/components/canonical-pdm-workbench.tsx` 的既有 static UI assertions 失敗，該元件本輪未修改。
- Main 回報的 task-owned 隔離 PostgreSQL／Chrome 證據（非本 source 自查）：local-only 043 收據 `b06fb129-9ded-4a14-8ca0-58a835918877`，source/applied SHA256=`9fffda2c684be440115a0a3e83fcd4f57248340f12077971fd210c9f9cac634e`，drawing-part links 前後皆為 0 且 hash 相同；local-only 093 收據 `b78c359e-a9a5-4608-b431-fddc9c9055f5`，僅公開／runtime 撤權並授予 runtime SELECT。最終 authority readback=`id=1, canonical_only, dev090-v1, rowVersion=3, expectedCommit=local-dev`。`/api/auth/me`、`/api/numbering/permissions`、料號與圖號 workbench API 均回 `200`；Chrome 圖號頁顯示合法空集合，正常畫面建立 A0001／A0001-P01／A0001-M01 回 `201`，搜尋讀回成功，圖號／料號／編號搜尋三頁共用一次 permission summary request。此為本機隔離驗證，不是正式驗收或發布。
- 主控最新隔離結果（2026-10-30）：[九角色 HTTP R1](qa/DEV126-LOCAL-HTTP-20261030-R1.json)記錄正常 Platform 換帳號／PKCE 後九個 native session 200、27 項唯讀 API allow／deny符合v7，另管理員跨公司查詢403 `entitlement_scope_mismatch`。[reset R2](<C:/VIBE CODING/.worktrees/Jenfu-Platform/dev021-local-principal-sandbox-20261029/ai-doc/qa/evidence/DEV021-LOCAL-RESET-20261030-R2.json>)記錄兩輪回到 pinned baseline、舊 session 401 與新登入恢復。現行 Node sandbox 70 PASS／1 symlink EPERM skip、TS session 11 PASS；`ea7aef701` exact-head CI run `40962027823` SUCCESS。首敗與有限範圍保留，不宣稱完整 v7 矩陣。
- 正常工作草稿增量：[canonical work R2](qa/DEV126-LOCAL-CANONICAL-WORK-20261030-R2.json) 綁定 `1ea15bb0`，正常UI建立料號201、建立change-work 200、自動保存PATCH200，GET與完整重載觀察到更新名稱及rowVersion2。runtime意外停止後由具名owner安全續啟，原generation與工作版本2仍在；fresh SSO後正常確認取消200，工作GET404，重載只剩原formal主檔、名稱未受未核准草稿影響。舊root PATCH503與初始readiness／harness等待失敗保留，不以工作草稿通過冒稱全部legacy CRUD。公開native111步、五階段postnative及唯讀resume已由主控fresh PG R4驗明。
- pending 復原增量：[R3](qa/DEV126-LOCAL-PENDING-RESET-20261030-R3.json) 綁定 `792aa7ec5`，兩項 required CI成功、fresh native112步含095。從真實SSO binding建立受控pending／NULL-ack狀態，公開fenced reset首次ready，舊binding為registration_abandoned且ack仍NULL、native registry0，原PDM cookie401／fresh正常SSO200；1020三頁permission request 1→1。非實際HTTP503注入，不代替其餘P126矩陣或正式驗收。owner/reset72 PASS／1symlink skip、session12 PASS、type／lint／DB boundary與095rollback-only證據保留。
- 2026-10-30 人類範圍決策：外部專員維持目前拒絕；project 範圍編號搜尋列為後續業務功能，`FOLLOW_UP_BUSINESS_SCOPE / NOT_IMPLEMENTED`，不為湊 allow 擴權，不計本輪 merge／release blocker、不記 PASS。定義、資料 project 關聯及正反案例見§13.2後續項目；catalog／guard本輪未改。
- 尚未完成：其餘寫入命令 allow／deny、LS lifecycle／drift／recover剩餘cell、日常固定埠交接、真實非正式整鏈、發布與結案。#559／#560 source merge 與所列 CI 已完成，不再列為待辦；P126-A～G 其餘分母保留，不能依上述局部 source／PG／Chrome 結果標記整體完成。project-scope 搜尋仍是 `FOLLOW_UP_BUSINESS_SCOPE / NOT_IMPLEMENTED`（非 blocker、非 PASS）；managed Principal lifecycle 撤權維持使用者 `DEFERRED / NOT_RUN`。
- 前階段成果：`Source / Local + Live SSO Acceptance Complete`；[PR #555](https://github.com/jedchang0308-jenfu/AI-PDM/pull/555)。六個 consumer 共用 provider；真實 non-production SSO 首次建帳、三頁僅一次 permission request、直接入口與全域登出已實測。Principal 撤權依使用者決定 `DEFERRED / NOT_RUN`；完整分層結果見契約§12。
- 來源：`JENFU/DEV-021`；AI-PDM 是本 session 第一個具體缺陷切片，但仍以本 repo 的 API、測試及 release gate 獨立驗收。
- 問題：`SidebarNav`、建立編號 action、workbench、附件與 transfer package 等 consumer 各自取得 `/api/numbering/permissions`；元件 mount 時會重查，建立按鈕並顯示「確認權限中…」，造成換頁等待與畫面閃爍。
- 目標：在持久 root app shell 建立唯一 app-scoped permission provider／snapshot，頁面只消費投影；登出、換帳號或明確權限失效才刷新。敏感 API 仍逐次在 server 授權。
- 唯一契約：[DEV-126 前端權限投影契約](specs/DEV-126-app-scoped-frontend-permission-projection.md)。
- 交付：使用者已授權 protected merge，合併／最新 CI 以 PR #555 provider 為準；未正式發布。既有163項及兩埠各7案證據保留，launcher擴至20個情境且QC通過。自有npm40056程序樹、Chrome、PG及其他App已停止，12020／15432釋放；資料與私密fixture保留供後續，未入Git。

<a id="legacy-handoff"></a>

## DEV-122／124／125：現行任務分工（2026-10-28）

依使用者「系統精簡、OpenSWX 不使用就拆掉、不雙系統並行、舊任務盡量結案、新架構移到新任務」指示，以下是唯一現行工作分配。任務結案不等於功能 PASS，舊失敗與未驗證據保留。

| 任務 | 處置 | 後續責任 |
|---|---|---|
| DEV-122 舊缺陷整治 | `CLOSED_PARTIAL_HANDOFF` | 01～04、06 本機成果保留；05／管理員辨識／完整 CAD 及必要未驗結果依[承接表](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md#legacy-outcome-handoff)移交 125。原七項整體仍 NOT_ACCEPTED；07 維持停用延期。 |
| DEV-124 OpenSWX 修復 | `CLOSED_CANCELLED_REPLACED / RETIREMENT_COMPLETED_BY_DEV-125` | 取消修復及恢復排程；原 UNKNOWN 作為歷史保留。DEV-125 已完成 DB 排空、專用 provider 資源及 active source 退出，不將退役完成回寫成 124 功能 PASS。 |
| DEV-125 Windows SolidWorks 解析服務與 OpenSWX 退役 | `CLOSED_BY_SCOPE_DECISION / RELEASED_PDF_PREVIEW_PASS / 125-C EXIT COMPLETE` | `.1405` 安裝／Google 連結已由使用者完成；PR #554 corrective 與外部 Chrome PDF 預覽已發布並記錄 PASS。三角色、原生三格式、Windows lifecycle／撤權／離線及 redaction 正式驗證依使用者決定確定不執行，保留 `NOT_EXECUTED_NOT_PASS`，不再形成待辦。 |

<a id="dev-125-windows-service"></a>

DEV-125：[唯一契約 §11.15 結案處置](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md#1115-dev-125-結案處置2026-10-28)／[驗收 JSON](qa/DEV-125-production-release-and-openswx-retirement-2026-10-27.json)。R30／後續 corrective 程式、CI、正式發布與 provider 讀回已交付；外部 Chrome PDF 預覽 PASS。使用者明確決定其餘正式 Windows／角色／原生 CAD／redaction 驗證確定不執行，DEV-125 以範圍決策結案；未執行項不列 PASS。OrgMaster 仍只做人員角色指派，無裝置 writer／安裝管理修改。

現行 installer：`.1405` 已由 R30 正式發布；#544 修正服務停止／移除／覆寫等待與禁止跳過，#545 移除 DB-free producer 的 eager pg 相依；PR #554 的外部 Chrome PDF 修正已發布。原 `.1400` 首敗與確切 Win32 原因 UNKNOWN 保留。依最新結案決定，AI 不再執行實機／三角色／原生 CAD／redaction 驗收，未執行項明確標為 `NOT_EXECUTED_NOT_PASS`。

R25 heartbeat admission 首敗保留在 §11.7；#539／#540 與 R26／R27 已修正相關入口，最新 23 條正式拒絕通過。171 個 focused、7 個 worker runtime、11 組隔離 PG 與後續 40 個 route 案各依其證據範圍通過；R27 main CI `40589008519`／owner `40589771592`／唯讀 provider `40591599517` 成功。三角色／實機／原生 CAD／redaction 依結案範圍決策確定不執行，不以本機測試或管理員結果改判 PASS。舊 #533 worktree `C:/VIBE CODING/.worktrees/d125-infra-20261027/AI_PDM` 的未知 merge 修改保留。

§11.9 typed 403／503 已由 #540 合併並 R27 發布，domain 權限／attempt guard 不變。程式／CI／發布部分完成；前版收據保留，§11.10 已 R28 修正正式 enroll 500；Windows 重新連結／角色驗收等待人類操作及適當帳號後續接，不縮減原驗收分母。

以下 DEV-122／124 段落是移交前狀態與來源，不再作 active 待辦；其他 DEV 的責任與狀態不受本次整理改動。PR #500 fixed readback 已於 run `40498277520` 完成 R15；PR #525／#526 其後完成 provider／active source 退出，不需要再次擴張 IAM、重建 OpenSWX 或重放已刪 executor。

## DEV-122 D122-05 — 移交前 A0001-M01 正式預覽缺口（2026-10-27）

移交時正式公司 Google SSO 下，`A0001-M01` 的 3D `D-0007-MA1.SLDPRT` 回覆 `PREVIEW_FAILED / preview_worker_unavailable`，2D `D-0007-MA1.pdf` 回覆 `PREVIEW_UNSUPPORTED / unsupported_preview_source`。R15 fixed readback 現已完成：兩檔 current binding 均 `MISSING`，asset／preview job／derivative 數量皆 0，兩個歷史 worker heartbeat 缺少或不新鮮。這是有效根因讀回，不是預覽 PASS；DEV-125 下一個實作／驗收點是建立正式 current asset binding，再以 Windows Document Manager 實機產生 current-hash 結果並在 mounted UI 讀回。精確觀察、證據限制與關閉條件見 [DEV-122 契約](specs/DEV-122-ai-pdm-internal-function-issues.md#d122-05-production-preview-gap-20261027)及[結構化紀錄](qa/DEV-122-A0001-preview-production-gap-2026-10-27.json)。

R15 是唯讀 DB 診斷加 immutable evidence side effects，沒有修改 preview 業務資料；後續 OpenSWX cleanup 只在 exact owner 契約下轉終態 2 筆已退役工作。不得將 SolidWorks preview gap 轉回已取消且已完成安全退出的 DEV-124。D122-05／`drawing_preview` 正式驗收仍為 `FAIL`，DEV-122 整體維持 `NOT_ACCEPTED`。

## DEV-122 — 辨識 worker Production dispatch（修正／受保護交付中）

B68 已實證專用 RD 測試帳號正常登入、grant、工作台與辨識 GET；現有辨識 session 仍 queued／attempt 0。正式 revision 的 `official-numbering-draft` 與原始 middleware 三個合成 403 證明 worker 必經路徑未開通；尚無 worker 實際送出請求的證據。精確修正及安全界線見 [DEV-122](specs/DEV-122-ai-pdm-internal-function-issues.md#辨識-worker-production-dispatch2026-10-23)。不重送／重排既有工作；部署、正常 claim→complete 與內容品質須分開驗證，原 7／29 不提升。

## DEV-122 R-01A — 辨識讀取錯誤禁止快取與 GET-only 復原

共用錯誤回應補 private／no-store，保留安全 body、Principal 與撤銷規則；route red／22 項聚焦、型別、增量 lint、選定 planner／release-core、隔離 build 及 actual HTTP／1440×900 同頁重試已驗。詳見[既有 DEV-122 契約](specs/DEV-122-ai-pdm-internal-function-issues.md#r-01a-辨識讀取錯誤回應2026-10-23)。另保存 P-02C 與 Part reader 窄範圍本地證據；原 7／29 不提升、正式 RD 登入仍阻擋，無 migration／部署／切流。

## DEV-122 F-01B — preview worker 租約 v2（本地安全實作／受保護 source 交付切片）

沿既有 F-01B 收斂共用 generation fence、DB 時鐘、正常取消、失效來源 recovery 與 fake path 退役。新增鎖等待後 PostgreSQL 6 案／closed13 的選定案例通過，精確邊界與 mounted 行為另有本機回歸；原失敗及層級分開保留，見[唯一現行契約](specs/DEV-122-ai-pdm-internal-function-issues.md#f01b-preview-worker-lease-v2)。無 migration、本輪不部署；需正式 server／兩個 worker v2 process rollout 與獨立 parent-lock 驗收，不提升原 7／29 NOT_ACCEPTED。

## DEV-122 P-03B／F-01A — 決策拒絕與附件重載提示修正

沿原 7／29 收斂兩項 exact deployed tree 缺陷：403 字串碼顯示可操作提示且留在原審核頁；附件上傳後清單重載失敗不得顯示已確認成功或舊清單。施工與未驗範圍見 [既有契約](specs/DEV-122-ai-pdm-internal-function-issues.md#p-03bf-01a-決策拒絕與附件重載提示2026-10-23)。本地聚焦回歸後交付 normal PR／required CI；不與現有 owner 競爭發布，不改正式資料／grant，不宣稱完整業務驗收通過。

## DEV-122 優先項目 2 — 2026-10-23 RD 權限切片已完成專用測試帳號驗證

PR #453／exact main `c549271ab2ad906f41f369cd514e100d92211c21` 的 required CI、正式 owner run `39808504957` 與發布後 readback `39810618145` 均成功。指定 `JFS9014` 經 Google popup 正常登入後，圖號 UI／API 正向與審核唯讀拒絕均成立；隔離負向保留原來源與重用依據。完整驗收、immutable 證據及未驗證項見 [DEV-122 當前契約](specs/DEV-122-ai-pdm-internal-function-issues.md#rd-圖號工作台切片驗收2026-10-23)。只完成 RD 權限切片；其餘 DEV-122 與 DEV-124 繼續暫停，原 7 issues／29 groups 不宣告 PASS。

## DEV-121#rd-capabilities — 2026-10-22 applied migration 證據隔離（本地 affected-slice PASS，待受保護交付）

PR #444 合併的 exact main `a563bd1b93be132227da2b884dd6e6ad5a673a1b` 已通過 required CI。正式 run `39756624774` 建立 fresh intent `DEV122-RD-WIF-39756624774-1` 後，prepare 以 `DEV121_OWNER_RELEASE_PROOF_REF_INVALID` 停止；build／migration／candidate／traffic 均未執行，recovery 成功。直接根因是已套用 migration continuation 仍呼叫完整 owner source proof；C95 歷史 intent 恰好包含 OpenSWX worker，reader 遂遞迴重播 worker descriptor／profile／deadline／provider history，讓與 RD migration 無關的 worker 證據成為正式阻擋。

本切片把已套用 migration 的權威讀取收斂為 source lock、prepare／migrate、migration bundle、runner identity、ledger35／085及既有 recovery 的單一路徑；不再讀取 worker descriptor、profile、deadline、IAM continuation 或 provider history。C110 現存 worker runtime binding僅 byte-equivalent 被動帶過，不重建、不執行、不驗收；未綁 worker 的 applied continuation 亦可成立。worker 自身錯誤移至 `DEV-124`，不得阻擋或被本 RD 結果改判 PASS。

實際 planner=`AFFECTED_SLICES(documentation, database, release-control)`；worker／app／authorization／preview／recognition／infrastructure／abort／lint／isolated build均未選。fresh planner 17／17、release-core 214／214、database 27／27與 `DEV010_DB_RULESET_V1` PASS；evidence SHA `c89e25edcd3d8534eceabc3f91e5f786591981b086a850d524df22c3672ddb37`。本地唯讀 production-shaped C95 replay亦以 ledger35／terminal `ai-pdm-085` PASS，且 OpenSWX 讀取數為0。正式重試、candidate／activate及專用測試 RD actor UI／API 正負驗收須待 protected PR／required CI 後執行；DEV-122原7 issues／29 groups維持`NOT_ACCEPTED`。

## DEV-124 — 已取消修復，拆除移交 DEV-125

狀態 `CLOSED_CANCELLED_REPLACED / RETIREMENT_COMPLETED_BY_DEV-125`；[封存契約](specs/DEV-124-openswx-worker-independent-repair.md)保留 124-A readback 失敗及當時 active row UNKNOWN，不把後續退役完成改寫為功能 PASS。[DEV-125 §7](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md#openswx-retirement)已完成 exact DB cleanup／readback、Job／Scheduler／service accounts／token／roles 移除及 active source 退出；不恢復 124-B 修復或 124-C 排程驗收。

## DEV-121#rd-capabilities — 2026-10-22 RD readback relevance 與關卡解耦（本地驗證中，正式服務未變更）

C110與其後的唯讀 diagnostics 已確認085套用、catalog v7/hash及專用測試RD grant一致。PR #435／#436後的正式run `39723589561`在capsule refresh以`DEV121_OWNER_RELEASE_PROOF_PROVIDER_READBACK_FAILED`停止；AI-COO review查明builder WIF token未綁入verifier transport的secondary provider-proof讀取。PR #437（head `1c569cdccfc4c489e4250d62b4b42418cfb7265e`）已以merge commit `1614054e08fbe6274c6a76070c9ef1f0a07516ff`合併，exact-main CI run `39726772045`兩項required checks均SUCCESS。接續正式run `39727734796`通過上述provider proof後，在同一refresh的真實pre-activation continuation路徑以`transport.readOwnerRun is not a function`停止；effective capsule selection與prepare／build／migrate／ledger readback／candidate／traffic等owner stages均未執行，沒有Job、DB、service或traffic mutation。依同步呼叫順序，refresh先前已成功返回的immutable source/runtime/infra receipts屬部分證據發布，不改寫舊receipt，也不等同正式發布完成。

PR #438 已以 exact main `78cdd4da82cbce04042076ba3761bfb56f54ee78` 合併，exact-main required CI run `39732218893` 兩項 required checks 均 SUCCESS。續跑 `39733602118` 已越過 `readOwnerRun`，但同一 refresh 在任何 owner stage 前以 raw `DENIED:403` 停止。錯誤型別排除 GitHub owner-run；實際可達鏈在 owner-run 後需要 Cloud Build `builds.list`，而 refresh facade 將所有 generic `request` 錯送 deployer。repo IAM 與正式 `prepare` 的既有契約均表明：Cloud Build list 屬 verifier，只有 exact migration Job／Execution GET 應以 `migrationExecutionReadbackToken` 切到 deployer。

當前修正不新增 IAM 或另一套 URL gate，而是直接重用正式 `prepare` 的 verifier-primary transport：verifier 同時持有 builder provider-proof readback token 與 deployer migration-execution readback token；generic request 回到 verifier，既有 exact classifier 只把 migration Job／Execution 讀取切到 deployer；immutable evidence 寫入仍只有 builder。並刪除沒有方法責任的第三個 deployer transport instance。production-shaped bearer 回歸驗證 Cloud Build list→verifier、migration Job／Execution→deployer、GitHub owner-run→無 Google bearer；真實 routine-authority 與 PAUSED repair 共享入口均 PASS。085 維持已套用且不得重送；正式發布與專用測試 actor UI／API 正負驗收仍待 protected merge 後完成，DEV-122 原 7 issues／29 groups不因本切片縮減。

舊 v2 planner 曾把這個 release-control 變更升級為 `FULL`；已完成且保留的 continuous 466／466（379881 ms）與 abort 6／6 是真實舊結果，不重寫也不因規則修正而冒稱新來源驗證。AI-COO review確認該耦合會無差別載入 worker、preview、recognition、DB、app build、infrastructure、abort、audit與lint，讓未改產品功能的缺陷阻擋 RD 切片。v3 planner改為unknown path才`FULL`，已分類release-control只選planner＋release-core；本分支實際plan SHA `7c855f772dd5d64516d74e58ce4eb16a025193576a0115e28ecfe339b7d40956`，上述無關gates全為false，fresh affected-slice 214／214 PASS（約41.6秒，evidence SHA `ab1fd9c30d5740cb9201cf05ed7002d902960740f896ab5c39a90f2c8bcc3434`）。其他功能的新失敗須另建修復任務，不再阻擋本切片或被改判PASS。這些仍是本地契約證據，不是正式RD驗收。

PR #439 已以 exact main `5da8c5a76144209eeaf9f04a9f7af9e787aa1b72` 合併；PR run `39737445920` 與 main run `39737769628` 的兩項 required checks 均 SUCCESS，實際未執行DB／Docker／Playwright／audit／lint／infra／preview／abort／app build。exact-main service diagnostics `39738097353` 與 permission-state `39738279784` SUCCESS；後者安全重用相同operation/hash的既有state。續接 `39738441291` 越過先前raw provider 403後，在owner-run readback以`CONTROL_OWNER_RUN_READBACK_FAILED:403`停止，所有owner stages與recovery skipped、正式mutation為0。直接原因是共同transport未接收GitHub專用token，workflow亦未宣告`actions: read`；修正只加入separate GitHub token欄位與該read-only workflow permission，禁止把Google bearer送往GitHub或把GitHub token送往GCP。

PR #440 已以 exact main `c93f250d004fadd14233b9c3b5be79501160f0c5` 合併，exact-main required CI run `39739940025` 兩項 required checks均SUCCESS。正式run `39740283317`成功刷新exact-main capsule後，在prepare以`RD_READBACK_PROFILE_DRIFT`首敗；build／migrate／candidate／traffic全未執行，migration 085未重送。直接證據顯示sealed ledger intent、raw profile及35／34／33 migration probes一致；executor為principal-only模式把current profile的`dataCutover.gateMode`投影成`HISTORICAL_ONLY`後，continuation卻重算整份profile hash並在probe比較前拒絕。故根因是將無關current workflow/runtime欄位誤當已套用083–085的證據，不是migration、catalog或grant漂移。

corrective在共同applied-continuation validator刪除current whole-profile equality，只保留sealed intent自證、exact migration probes、runner／Job／provider receipt、ledger35／085 APPLIED及no-mutation守門；production-shaped回歸直接覆蓋`HISTORICAL_ONLY`並保留probe漂移拒絕。planner同時解除「database／worker／infrastructure自動繼承整套release-core」的耦合，CI改由各自affected slice觸發；本切片實際只保留planner、release-control、RD ledger／migration continuation與DB boundary，app／UI／worker／preview／recognition／infra／abort／audit／lint／isolated build均不選。其他功能缺陷須另立修復，不阻擋或被改判本RD切片PASS；正式發布與專用測試actor UI／API正負驗收仍待protected merge後續行，DEV-122原7 issues／29 groups維持`NOT_ACCEPTED`。

PR #442 已以 merge commit `0face9e870d600d38c0730fb5e5d2e71aa347361` 合併，PR run `39746077375` 與 exact-main run `39746438131` required CI均SUCCESS；未選的app／worker／preview／infra／abort／lint／isolated build確實skipped。正式run `39746767600`成功refresh並越過原`RD_READBACK_PROFILE_DRIFT`，接著prepare以`REPAIR_DATA_CUTOVER_BASIS_INVALID`停止；recovery SUCCESS，build／migrate／candidate／traffic均skipped。根因是executor已依權威policy把非one-time-cutover profile設為`HISTORICAL_ONLY`，repair call site卻仍要求`NEUTRAL_AUTHORITY_LIVE`，使已完成的一次性cutover歷史事實繼續阻擋日常RD continuation。corrective把該判定綁回`CUTOVER_OR_LIVE_AUTHORITY`模式；one-time cutover仍fail closed，historical模式不再重讀或要求cutover receipts。

PR #443 已以 merge commit `3d0e66bf95050b501f19a743c84f5be25d6acc3c` 合併，PR run `39751519996` 與 exact-main run `39751877206` required CI均SUCCESS。正式run `39752276582`在任何prepare／build／migration／candidate／traffic前，以`DEV121_PREACTIVATION_CONTINUATION_INVALID`停止；根因是前次recovery已把active control前移至`DEV122-RD-WIF-39746767600-1`，refresh仍從C110模板重用舊baseline，並再次重播整段歷史abort鏈。corrective改由active control解析唯一當前baseline；085 applied continuation若本次在prepare前失敗，只驗exact control／failed owner run、零build／零migration、live service／traffic、recovery UID／image與immutable continuation，後續不再重新解讀舊cutover／worker／receipt分支。來源、rollback、provider readback與未授權寫入拒絕仍fail closed；production-shaped「第二次失敗後第三次續跑」及hash、traffic、stage、owner-run負例已覆蓋。正式發布與專用測試actor驗收仍未完成，DEV-122原7／29不變。

上述 exact-source 首輪 affected runner 因 `dev121-preactivation-abort-continuation` 未分類、`principal-owner-recovery` 又被名稱關鍵字誤判成產品授權，錯誤升級為 30 組 `FULL`；真實結果完整保存為 PASS（evidence SHA `17da2fb671b5089951cd7bfa7355013de3c8d443d3d0f6a8620707d2936ea6d5`），其中未受影響的 OpenSWX worker 單組耗時約 327.5 秒。planner 現以明確 release-state responsibility 優先於檔名關鍵字，該 exact diff 只保留 planner＋release-core；app／authorization／DB／worker／preview／recognition／infra／abort／audit／lint／build 等未受影響關卡不再執行，其缺陷另立所屬功能任務，不阻擋亦不冒充 RD 切片 PASS。

## DEV-121#rd-capabilities — 2026-10-21 retained migration-fence source model（本地完整 gate PASS，待受保護交付）

C91 full35 run `39477631378` 的 prepare／build 成功，migration runner execution `ai-pdm-prod-migration-runner-85njg` 在 SQL 前以 `DEV121_MIGRATION_073_FENCE_INVALID` 停止；failure／recovery 完成，candidate／traffic 未執行。後續官方唯讀 run `39484845437` 證明 ledger count 33、084／085 `NOT_APPLIED`。根因是 runner 用本次 release source `02239aaeaac82702bbc8c4d58b38d47fca051afe` 比對 retained fence，而該 fence 正確保留 recovery proof source `753d90c9285a0e37966c13f47cfa1c4dfdef06be`。

最小修正將 fence proof 自身來源驗證與 caller-owned recovery join 分開：prepare／operator／principal apply 明確以 recovery source 驗 fence；migration runner 仍受 current capsule／bundle source 約束，但不把 current release source冒充 fence provenance。source format、hash、service、revision、MANUAL0、tag、writer與 provider readback守門不變。planner=`FULL`；focused 76／76、continuous 430／430、required QC 483／483、catalog 3／3、abort 6／6、DB boundary、typecheck、isolated build均PASS。首次 sandbox run 的5個EACCES保留為環境失敗，任務專屬 `C:\tmp` 重跑全綠。required CI／protected merge、新 exact-main runner image與 fresh full35、085、active catalog及專用測試 RD actor UI／API正負驗收仍待完成；不宣稱 RD production acceptance 或 DEV-122 PASS。

## DEV-121#rd-capabilities — 2026-10-20 large private-object media window（本地驗證中，C83 不重送）

PR #403 exact main `7ce68d041ecf664931b0ded9447e6ff7e3187fca` 的 C83 source lock、76,625,920-byte worker archive與 current v5 input均完成 immutable provider readback；兩次 artifact-reuse 在任何新 evidence publication前回傳 `OUTCOME_UNKNOWN`，readback證明除 input 外沒有 association／descriptor／request／output，未 dispatch owner workflow，service／traffic未變。直接失效是共用 owner transport 的固定 60秒單次 GCS media期限短於同一物件實測約130～150秒；C83 deadline已過且不得重送。

corrective code commit `bc4d9358a11ec894d0a0b79449327683112281bd` 在共用 `readBytes` 依 provider metadata size產生有上限的read-only window，保留generation／CRC／SHA／maxBytes與未知寫入規則。planner=`FULL`／plan SHA `0098d9413d038b0f2630194387dc2a1f970f57f265865b89f57d60dcbc8f88b3`；production-shaped C79／C83 focused regression、exact-source affected runner 27 groups、continuous QC 483／483、preview 33／33、image converter 8／8、catalog v7 3／3、abort 6／6、DB boundary、typecheck與isolated build均PASS。第一次dirty-source full gate保留一個Windows長路徑fixture FAIL，短 `C:\tmp` 原案例1／1與exact-source同檔25／25均PASS；未改產品或test oracle。protected PR／required CI／merge及fresh exact-main C84仍待完成；085、catalog v7與專用測試RD actor正式UI／API驗收未完成，不宣稱RD production acceptance或DEV-122 PASS。

## DEV-121#rd-capabilities — 2026-10-20 postbuild lineage reconciliation（本地完整 gate PASS，待受保護交付）

C70 的 prepare／build 已完成而 migration outcome 為 `UNKNOWN`；其 immutable prepare 合法攜帶 `ai-pdm.principal-postbuild-pre-migration-abort-basis.v1`。C77／C78 exact-main worker reuse 在 publication 前以 `DEV121_PREACTIVATION_CONTINUATION_INVALID` 拒絕。共用 continuation reader 的 completed-build allowlist 接受 prebuild／unpublished basis，卻漏掉同一模組產生的 postbuild-pre-migration basis，造成第二次 postbuild attempt 無法承接前一次 postbuild／UNKNOWN migration lineage。最小修正只將該具名 schema 加入 closed allowlist；failed intent、previous revision、control SHA、source／hash、provider readback與零重送守門不變，未知 schema仍拒絕。production-shaped `postbuild → postbuild → UNKNOWN migration` 正向與未知 schema負向 fixture已補。

Planner 對本切片判定 `FULL`。本機 focused 33／33、worker 108／108、完整下游 130／130、required continuous QC 479／479、catalog v7 3／3、abort 6／6、DB boundary、typecheck及 isolated build均 PASS；首次 runner 失敗保留為 sandbox Temp `.git/config` 拒絕，第二次在建立臨時 worktree時被 sandbox及長路徑拒絕，改用 `C:\tmp\aipdm-c78-tests` 後 25／25 PASS且臨時 worktree清理完成。獨立 GPT-5.6 Luna xhigh 唯讀 QA 判定無 permissive fallback或 commit blocker。required CI、protected merge、新 exact-main immutable evidence、full35、085、active catalog與專用測試 RD actor UI／API正負驗收仍待完成；不宣稱正式 RD acceptance或 DEV-122 PASS。

<a id="dev-123-role-permission-editor"></a>

## DEV-123#role-permission-editor — 正式管理生命週期通過／整體驗收部分完成（2026-10-27）

七角色、五作業、20動作、角色增停恢復與原子套用已實作並正式發布。AI-PDM [PR #487](https://github.com/jedchang0308-jenfu/AI-PDM/pull/487)合併至main `ad74f179…`，required CI與owner release [40231963098](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/40231963098)成功；revision `ai-pdm-prod-3092d00b3653`承接100%流量，terminal為`PASS / RELEASED`。PDM 086–088沿已封存forward收據重用，本次沒有重送migration job。

OrgMaster相容reader亦已正式發布：[40234669430](https://github.com/jedchang0308-jenfu/OrgMaster/actions/runs/40234669430)以source `20a0a584…`完成candidate／canonical SSO、governance session、managed identity read、未登入及撤銷正反例，revision `orgmaster-prod-a3b9e9e107ca`承接100%流量；先前consumer 401阻塞與writer held已解除。OrgMaster仍只負責人員指派、scope、期間、代理、撤銷與特權任用，AI-PDM沒有接手或改寫該責任。

fresh公司Google登入後，正式AI-PDM正常入口已讀回七canonical角色、五作業／五同格動作、角色工作台、歷史詳情與停用custom角色；active版唯讀、PDM管理資格仍明示由OrgMaster指派，desktop與390×844均無page-level水平溢出且console error=0。R23／R24完成正式同管理者雙分頁CAS、unknown outcome provider readback、custom角色20-action設定與OrgMaster第23／24版任用／撤銷；恢復角色後已撤指派沒有復活，最終custom角色inactive、兩項臨時指派revoked。先前本機R14／R17、R18與R19證據繼續支持正常任用／代理、合法三role review package、model-basis與baseline mutations。精確來源、首敗、收據與清理見[QA §6](qa/qa-dev-123-role-permission-editor-validation-plan-2026-10-12.md#6-2026-10-23-本機-implementation-evidence)。

目前結論：`Production Released / Formal Administration Lifecycle PASS / Current-source Regression PASS / Whole Acceptance Partial`。正式consumer／writer、schema、部署、正常SSO、同管理者CAS、unknown與390×844不再是缺口；52 QA／17 AC／CG仍保留原分母。R25 已以正式 `DEV014 Free Google（JFS9014）` 實際逐項重播 20 個 business caller，結果 9/20 PASS、11/20 `BLOCKED_NOT_RUN`／`NOT_RUN`；完整證據見 [DEV-123 formal business callers](qa/DEV-123-formal-business-callers-2026-10-27.json)。不同管理者同時CAS、七角色逐一任用及in-flight業務寫入／長任務撤權競爭依使用者決定列為 `Owner Cancelled / Not Required`，不重開。本輪正式新增資料只限 disposable `A0062` 圖料與 `TP-2026-0002` Draft 技轉包，未發布、未刪除；沒有新增localhost、IAM、Secret、migration或部署。OrgMaster相容範圍另列[SPEC §9](specs/DEV-123-role-permission-editor-contract.md#9-orgmaster-相容範圍另案執行)。

2026-10-26 R22 缺口續查：在 `codex/dev123-gap-closure-20261026` 隔離工作樹重播 `test:dev-123:contracts`，registry `9/20/66`、Node `8/8`、Vitest `62 files／595 tests` PASS；focused role-policy 首次 `48/49` 僅因未設 `ORGMASTER_DEV058_ROOT` fail-closed，綁定隔離 OrgMaster contract source 後 `49/49` PASS；`test:dev-123:bilateral` owner／consumer `1＋1` PASS，DB boundary與typecheck PASS。高成長 DEV-117 continuous本輪因 Governor 10 GiB 預留會低於 C: 保護底線而未重跑，R21 的 497/497、隔離 QC、abort 6/6 只在輸入無漂移時重用，未冒稱為本輪新結果。正式 CAS／unknown／撤權競爭、20-action 全caller、七角色逐一任用、正式窄版 viewport仍是未充分驗證，不縮減原52／17／CG分母。

2026-10-26～27 R23／R24 正式管理生命週期：正常SSO管理者在正式AI-PDM完成390×844、同管理者雙分頁CAS拒絕、custom角色20-action設定與apply結果不明查回；OrgMaster stale catalog先拒絕，fresh後發布第23版臨時任用，再於角色inactive時撤銷並發布第24版。AI-PDM恢復角色後OrgMaster兩項已撤指派未復活，最後再停用角色。provider記錄AI-PDM applications POST 200及OrgMaster versions POST 201；final readback為`ai-pdm-prod-3092d00b3653`與`orgmaster-prod-ea3dfa78a218`各100% traffic，角色inactive、指派revoked。未修改IAM／Secret／migration／PDM業務資料；不是獨立QC。不同管理者CAS、20 business caller逐一旅程、七canonical角色逐一正式任用及in-flight業務寫入／長任務撤權競爭仍未執行。

2026-10-27 R25 正式 business caller：依使用者指定只執行 20 個 `pdm.*` action。以 `DEV014 Free Google（JFS9014）` 在 `ai-pdm-prod-3092d00b3653` 操作正式圖號／料號／模型／技轉讀取、下載、編輯及可用工作流；9/20 PASS，11/20 因 pending／reviewer／published fixture、未開放 production slice 或目前 actor deny 而保持 `BLOCKED_NOT_RUN`／`NOT_RUN`。正式建立 `A0062`／`A0062-P01`／`A0062-M01` 及 `TP-2026-0002` Draft 作為 disposable 驗收資料，未刪除、未發布；沒有 migration、部署、IAM／Secret。結構化收據為 [DEV-123-formal-business-callers-2026-10-27.json](qa/DEV-123-formal-business-callers-2026-10-27.json)。

RD 能力修正見[現行交付](#dev-121-rd-capabilities)。[既有升級、重播與回復證據](https://github.com/jedchang0308-jenfu/AI-PDM/blob/ad77c115058000cbd573d564c2290d3d347ee826/.ai-doc/dev_task.md#L225-L357)

<a id="dev-122-current"></a>

## DEV-122 結案入口（2026-10-27）

- 狀態：`CLOSED_PARTIAL_HANDOFF`；原功能整體仍 `NOT_ACCEPTED`。
- 後續工作：[DEV-125 唯一契約與承接表](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md#legacy-outcome-handoff)。01～04、06 已有本機結果，05／辨識／CAD 與適用未驗結果移交；四項能力與 11 案保留為可重用選測視圖。
- 原始七項結果與 29 診斷 ID 保留，結案不刪未驗項或增加 PASS。
- 處置來源：[DEV-122 結案與證據](specs/DEV-122-ai-pdm-internal-function-issues.md#dev122-closure-handoff-20261027)。
- 機器可讀分母：[DEV-122 self-use acceptance](specs/DEV-122-self-use-acceptance.v1.json)。
- 歷史原文：[DEV-122 contract history](specs/DEV-122-ai-pdm-internal-function-issues.history-through-2026-10-19.md) 與 [DEV task history](dev_task.DEV-122-history-through-2026-10-19.md)。
- supplier 維持 `DISABLED_DEFERRED / NOT_PASS`；完整原生 CAD 的未驗結果交 125，不在 122 另行施工。
- 以下 release-control／RD 恢復點保留歷史語境，不是本次重播指示。
- release-control 收斂沿用 PR #387：reviewed application source 只由 protected intent revision／canonical source lock 負責；worker artifact 由 input manifest、effective recipe、provider build identity 與 image digest 負責。tar／gzip／GCS object hash 只驗各自傳輸物件，不再跨 app、worker、attempt 或 descriptor 充當 source identity。reader capability、requested revision 的 profile policy 與 executable byte origin 分開判定；舊 receipt 維持 immutable，正式 recovery 仍引用者不刪相容 reader。
- RD 正式發布恢復點維持可追溯：C67 owner run `39254333670` 在 prepare 以 `DATA_CUTOVER_AUTHORITY_REF_INVALID` 停止，build／migration／candidate／traffic 均未執行；C69 只有 exact-source 輸入準備，未派送。正式 service 仍在既有 revision／traffic，085、catalog v7 與專用測試 RD 帳號正負驗收仍未完成。
- 2026-10-27 D122-05 歷史 ID／DEV-125 退出盤點：正式 A0001 preview root-cause readback 已由舊 RD permission operation 證明會先卡 catalog；本輪新增 actor-independent fixed diagnostic，綁 exact drawing／files／舊 worker heartbeat、current-hash job／derivative、OpenSWX counts及唯一100% serving revision flag。DB 為 repeatable-read readonly；Cloud Run execution／immutable GCS receipts明列為 evidence side effects。它未讀完整 OpenSWX Job／Scheduler／execution inventory，故零 pending＋flag off 仍只標示「provider inventory required」，不宣稱 no current need／可刪除。Local focused tests通過；PR／required CI／正式 runner rollout／fresh readback 尚未完成，故 D122-05 不改判，DEV-124維持取消，後續責任在DEV-125。

<a id="dev-121-current-contract"></a>

## DEV-121 現行交付

<a id="dev-121-rd-capabilities"></a>

### RD 能力修正（2026-10-10，LOCAL_CANDIDATE／Production 未發布）

沿用 DEV-121。人類規則：RD 可以查看／編輯圖號與料號及送審，不能核准。已以 synthetic 有效typed identity/published RD grant重現v6缺drawing view；新immutable v7只增加RD的 `page:numbering.drawings.view`，編輯／送審既有能力與八角色保持，approval decision deny不變。085 forward-only／order35及source/archive exact pins／081同等maintenance fence已加入；B35 closed34/read-only33不得承載v7。根因、diff、分層證據與剩餘發布前提見[契約](specs/DEV-121-target-authorization-boundary.md#rd-capabilities)及[本機驗證](qa/DEV-121-rd-capabilities-v7-local-2026-10-10.md)。

- [ ] OrgMaster相同v7 artifact的相容讀取及受保護發布：目前既有邊界只讀，待新明確授權；正式指派不改。
- [ ] 取得同source的完整maintenance recovery/fence及prebuild readiness證據，再依own protected流程發布；不提交未知或缺proof的paid build。
- [ ] Production migration／部署／切流與兩fixture正常圖/料workbench讀取、編輯/送審/核准拒絕、刷新結果，均NOT_RUN；本人驗證不由fixture替代。

保存位置為本工作樹的code/report与private output；保留本worktree供review/owner continuation，root負責dependency junction／本次runtime cleanup，其他owner既有private證據不改。
<a id="dev-121-authorized-first-login"></a>

### 有效 OrgMaster 授權的首次登入自動開通（2026-10-08，執行中）

沿用 `AIPDM/DEV-121#authorized-first-login`，不新增主任務。人類已確認 OrgMaster 已發布且有效的 AI-PDM role／grant 即為 PDM 開通授權；Platform、OrgMaster 本輪僅唯讀查證。修正前 callback 已證實在 grant 驗證前要求本地 `principal_accounts`，所以「active typed Principal＋有效 grant＋無本地帳戶」會先回 `principal_account_missing`／畫面 `principal_not_active`，未進入任何建立流程。

- [ ] 使用者驗證仍待完成：舊 Google fixture 以既有 Platform session 經正常 PDM 入口進工作台並 reload PASS；fresh Google challenge／global logout 後登入 UNVERIFIED。第二 fixture：R4 後既有 Platform session 正常載入／reload 並顯示同一 Employee PASS（非 fresh Google challenge），正常 PDM link 已 OPENED；但瀏覽器 saved-deny 阻擋，PDM entry/reload UNVERIFIED，不重試；本人實際登入 UNVERIFIED。既有 session／fixture 結果不代表 fresh provisioning 或本人登入。

現行契約：[authorized first login](specs/DEV-121-target-authorization-boundary.md#authorized-first-login)。OrgMaster published state 的唯讀查證只作授權來源證據，不證明任何特定員工的發布後登入；歷史目標來源／歸屬仍未確認，精確處置證據保持私有，disposition 尚未完成。不以名稱或 Email 推定關聯或刪除。正式資料與 Production 狀態只按受保護 owner receipt、provider readback 與實際登入結果更新。原首次登入授權範圍內 Platform／OrgMaster 仍僅唯讀；後續另行明確授權的 Platform Google popup timeout 小修只沿 Platform/DEV-015#Google-popup，不擴張 OrgMaster。

<a id="dev-121-unlinked-profile-cleanup"></a>

### Generic 清理程式公開／Production 證據私存（2026-10-10，執行中）

沿用 AIPDM/DEV-121#unlinked-profile-cleanup；最新人類決策取代完整清理包的公開方案。新分支从 current main 開始，原私有歷史保留，不帶入公開 Git ancestry。範圍為 AI-PDM 自有程式與既有受保護 Production 流程內的單筆處置；Platform／OrgMaster 只讀，無其他帳號、引用資料、IAM、schema ownership 或新資源授權。

- [ ] 既有私有 bucket prefix provider 權限及不可公開讀取核對；source-bound 私有 input 再由 own workflow 執行 exact 單筆處置，target absence／audit／ledger／副作用 readback。
- [ ] 本人正常 SSO 登入另驗；歷史 profile 清理不作身分歸屬或登入成功證據。

依[generic cleanup current contract](specs/DEV-121-target-authorization-boundary.md#unlinked-profile-cleanup)及[local validation](qa/qa-dev-121-generic-unlinked-profile-cleanup-2026-10-10.md)執行。公開驗證只使用合成資料與 bounded 結果；完整 prior-row snapshot 在 native audit、provider/readback 存私有 evidence，未驗不得認列 Production PASS。保留本工作樹供此次 protected merge/release；root 負責本次 dependency junction／task-owned runtime／UI 清理，其他 owner 環境保留。

<a id="dev-121-system-admin-follow-up"></a>

### 最高管理能力批次正式結案（2026-10-06，現行）

[本owner正式結果](qa/DEV-121-admin-capabilities-v6-production-closure-2026-10-06.json)／私人JENFU exact raw及獨立QC為本批唯一最終判定。PR216、required PR/main CI、owner run37342672866已成功；source `2e4485cca9f332e37317f7ce7c9d72ba089d2cf2`，`ai-pdm-prod-5c8854b292a1` 正式100%／零tag。R4 applied0/replayed31；原081與歷史migration不改。Org22e81先完成active reader及正常workspace；Platform session owner不變。

- ADMIN01～05 結案，適用範圍及原查核見下方驗收索引。

<a id="dev-121-system-admin-qa"></a>

本批獨立QA5/5與QC無P1/P2，57raw皆驗hash。角色頁只讀，不新增能力編輯器。400、Org500／503及R3 exact頁blocked各自原因與原FAIL保留；真正provider pair／P／company／grant／scope／撤權均保留。新正式頁及API實跑零業務寫入；未驗business lifecycle／DEV-122與其他owner義務不改PASS，原global logout transport UNKNOWN及所有fresh=false沿用標記保持。

<a id="dev-121-system-admin-qa-history-20261005"></a>
[R3 角色能力查核](https://github.com/jedchang0308-jenfu/AI-PDM/blob/ad77c115058000cbd573d564c2290d3d347ee826/.ai-doc/dev_task.md#L442-L469)

### R81 已交付基線（HISTORY_ONLY；原結論保留）

**2026-10-05 本輪授權出口完成：** AI-PDM R81 的 Principal-only source `56ecb7a`／`ai-pdm-prod-ec2ae6647962` 已 owner-native RELEASED／100%／0 tags。正常 Google／Portal SSO、AAL1 Principal 一致、JENFU 查詢 allow／他公司 deny、local／global logout 及正常復原已有正式效果證據；實際 producer／consumer PostgreSQL 的指派／撤權／scope及 commands／receipt／outbox／audit／typed workload 與 frozen caller closure已核對。依[本 owner 結案](qa/DEV-121-principal-authorization-production-closure-2026-10-05.json)分清整合與正式層級，未驗 share-specific bytes／held workload 不冒稱 Production 業務 PASS。

後續 main tests-only 差異沒有改變正式 runtime，無須為文件再發版。回復只可使用已 Ready 的 DB-free Principal-only maintenance revision，舊 UID revision禁止。未核實／原停用者沒有啟用；一般業務仍 DEV-122 `DEFERRED_NOT_PASS`。本輪剩餘文件 PR／CI及共同結案 QC；下方設定 probe／R79 舊進度僅為 HISTORY_ONLY，不是新的施工佇列。

本輪有效出口只有 [Principal-only 身分／授權整合契約](specs/DEV-121-target-authorization-boundary.md)：verified Principal、唯一 published grants、scope／撤權、caller／reviewer／receipt／worker actor 與安全發布／回復一致。2026-10-03 人類收斂範圍後，一般 canonical lifecycle、首次發行 UI、附件／工作流功能整理改由 [DEV-122 集中問題列表](specs/DEV-122-ai-pdm-internal-function-issues.md) 延後處理。已完成的本機修正與原始 FAIL 證據保留，不撤回，也不算本輪驗收 PASS。

歷史原文在 [HISTORY_ONLY 任務快照](dev_task-history-2026-10-03.md)，不讀為當前命令。共同驗收依 [JENFU 既有盤點](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/qa/DEV-015-principal-only-authorization-inventory-2026-09-29.md)；scope／publish／verified Principal 防漏洞及可靠發布 storage validator 仍由 DEV-121 處理，不能搬到延期業務待辦。各層證據僅證明實際本機／整合／正式實測範圍。AI-PDM DEV-121 依自己的 Principal consumer 正常入口安全及正式 owner release／L4／recovery 出口獨立結案，DEV-122 不阻擋；`JENFU/DEV-015` 彙整 joint 結果，任一 owner PASS 不推定三 owner joint PASS。

[R79 及 Secret 探測舊紀錄](https://github.com/jedchang0308-jenfu/AI-PDM/blob/ad77c115058000cbd573d564c2290d3d347ee826/.ai-doc/dev_task.md#L481-L501)

---

## 總任務清單

這是目前 AI/PM 協作的任務容器，不是冷啟動的全文讀取範圍。`DEV-001` 這類短碼是溝通用別名；
原本的語意來源 ID 仍是規格、QC 腳本、證據路徑與歷史引用的權威 ID。

已知 DEV 時按[任務入口](../ai-doc/dev_task.md)定位原項目，讀到下一個同層任務為止。需要派工才核對[派工規則](#派工規則)與[目前派工任務清單](#目前派工任務清單)。


狀態符號：

- `○` 待排
- `☐` 可執行
- `◐` 執行中
- `◇` 驗證中
- `✓` 本輪本地範圍已完成
- `!` 阻塞 / 需高風險確認或外部證據
- `↷` 延後
- `×` 關閉 / 取消 / 已整併 / 非現行範圍

### 派工規則

- 狀態符號直接決定可否派工：`☐` 才是一般可派工；`○` 需先選定切片或使用者提出實作型指令；`!` 與 `↷` 不可由 RD 直接執行。

- CAD 原檔解析、SolidWorks Add-in、完整 PDM 離線檔案還原演練與 live Supabase 資料工作都不是本輪自動可執行範圍。使用者於 2026-07-14 以 `HD-9-1` 取消 `DEV-FIELD-001` 固定五個工作日正式現場驗證；既有真人 UI 登入、領號、重登持久性與系列代號重測只保留為本機功能證據，不冒充 production canary evidence。此決策不豁免 `DEV-032`、production post-deploy smoke、allowlist、零 open P0/P1 與 `HD-8-4 / 1A` continuity gate。

### 目前派工任務清單

按[任務入口](../ai-doc/dev_task.md)查受影響工作與[原任務索引](#任務索引)。未完成關卡、外部阻塞及相容表只在涉及該作業時核對。已完成本機開發不代表正式放行。

### 任務索引
- × DEV-085 [歷史／已整併] [Historical / Superseded by DEV-087 and DEV-090 / Shared Mechanics Retained / No Separate Release Target] [P1] [Historical Only] 三工作台 Excel 式複選篩選器 · `DEV-PDM-WORKBENCH-MULTISELECT-FILTER-001` · [規格](specs/SPEC-PDM-WORKBENCH-MULTISELECT-FILTER-001-excel-style-filter-contract.md)
- × DEV-086 [歷史／已整併] [Historical Runtime Baseline / Superseded by DEV-087 and DEV-090 / Shared Mechanics Retained / No Separate Release Target] [P0] [Historical Only] 三工作台量產／研發最新版雙列投影 · `DEV-PDM-WORKBENCH-PRODUCTION-RD-LANES-001` · [規格](specs/SPEC-PDM-WORKBENCH-PRODUCTION-RD-LANES-001-dual-latest-projection.md)
- ✓ DEV-087 [交付點] [Local RD/QA-QC Complete / Human Confirmed；2026-08-31 post-FFF source revalidation PASS] [P0] [94/94 Product Cases + 3/3 Quality Gates PASS / Production Release Gated] 三工作臺狀態資料重建與漏接功能回復 · `DEV-PDM-STATUS-DATA-REBUILD-001` · [規格](specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md)
  - 下一步：本機RD與單人可信QA-QC已完成，沒有待補的current產品案例。若要進入production，須另行明確授權並依release gate執行正式Cloud SQL restore rehearsal、migration／cutover、deploy、production smoke與監測；實際輔助科技維持非阻擋選配。
- × DEV-097 [開發點] [跳過 / Historical Supporting] [P0] [Superseded by Trusted-Solo QA Decision] QA完成分母與反假PASS封口 · `DEV-PDM-QA-INTEGRITY-GATE-001`
- ✓ DEV-092 [開發點] [RD Implemented / QA-087-179..186 PASS / Browser PASS / Disposable PostgreSQL PASS] [P0] [Local CAPA Implemented / Production Data Repair & Release Gated] 遷移圖號工作檔案快照完整性修復 · `DEV-PDM-DRAWING-WORK-FILE-SNAPSHOT-CAPA-001` · [規格](specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md)
- ✓ DEV-094 [開發點] [Local RD Implemented / QA-QC PASS / CAPA Effective] [P0 Closed] [CAPA-PDM-2026-08-24-001 / Production Release Gated] SQLite 圖料主檔遷移完整性與 runtime 隔離修復 · `DEV-PDM-SQLITE-MIGRATION-INTEGRITY-CAPA-001` · `CAPA-PDM-2026-08-24-001` · [規格](specs/SPEC-PDM-SQLITE-MIGRATION-INTEGRITY-CAPA-001-root-recovery-and-runtime-isolation.md)
- ✓ DEV-088 [交付點] [Local RD Implemented / Focused QA-QC PASS] [P1] [Production Migration & Release Gated] 替代料號附件人工沿用與安靜選擇 · `DEV-PDM-REPLACEMENT-PART-ATTACHMENT-REUSE-002` · [規格](specs/SPEC-PDM-PART-ATTACHMENT-REUSE-002-replacement-selection-snapshot.md)
- ✓ DEV-089 [歷史基線／已由 DEV-090 取代] [Local RD Implemented / Focused QA-QC PASS] [P1] [Superseded / Production Release Gated] Canonical 圖料工作臺抽屜關聯矩陣 · `DEV-PDM-CANONICAL-RELATION-MATRIX-001` · [規格](specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md)
- ✓ DEV-095 [退役點] [Closed / Local Hard Retirement Complete / Focused QC PASS / Typecheck PASS / Isolated Build PASS / Production Retirement Out of Scope] [P0] [結案／正式環境退役不在範圍] BOM 模組硬刪除（建立日期：2026-08-24） · `DEV-PDM-ASSEMBLY-LEGACY-WORKFLOW-RETIREMENT-001`
- × DEV-096 [交付點] [Historical / Superseded by DEV-095 BOM Hard Retirement] [P1] [Do Not Restore] 組立件情境式共用 BOM 重建 · `DEV-PDM-ASSEMBLY-BOM-REBUILD-001` · [規格](specs/SPEC-PDM-ASSEMBLY-BOM-REBUILD-001-contextual-shared-structure.md)
- × DEV-099 [交付點] [Historical / Superseded by DEV-095 BOM Hard Retirement] [P1] [Do Not Restore] 結構型態延後分類與 BOM readiness 解耦 · `DEV-PDM-DEFERRED-STRUCTURE-CLASSIFICATION-001` · [規格](specs/SPEC-PDM-DEFERRED-STRUCTURE-CLASSIFICATION-001-numbering-and-bom-readiness.md)
- ✓ DEV-100 [開發點] [Local RD Implemented / CAPA Effective / Local QA-QC Complete] [P1] [Local Fix Verified / A0044 Data Repair Human-Gated / Production Release Gated] 遷移圖號工作檔案合法替換後快照一致性 CAPA · `DEV-PDM-DRAWING-WORK-FILE-REPLACEMENT-CAPA-001` · `CAPA-PDM-2026-08-26-001` · [規格](specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md)
- ✓ DEV-101 [交付點] [Local RD Implemented / Independent QA-QC Complete / Fixed QA 48 of 48 PASS] [P1] [Production Release Gated] 審核工作臺共用圖號／料號完整工作區 · `DEV-PDM-APPROVAL-CANONICAL-REVIEW-WORKSPACE-001` · [規格](specs/SPEC-PDM-APPROVAL-CANONICAL-REVIEW-WORKSPACE-001-snapshot-package-and-shared-renderers.md)
  - 下一步：本DEV沒有未完成的本機RD／QA／QC工作。若要進正式環境，只能由`DEV-032`／release owner選定
- ✓ DEV-090 [交付點] [RD Implementation Complete / Human Confirmed / Local QA-QC Complete] [P1] [Local Only / Production Release Gated] 圖料工作台退役與抽屜關聯矩陣直接編輯 · `DEV-PDM-RELATION-WORKBENCH-REPLACEMENT-001` · [規格](specs/SPEC-PDM-INLINE-RELATION-MATRIX-001-direct-formal-edit.md)
- ✓ DEV-093 [交付點] [Local RD Implemented / Corrective QA-QC Passed] [P0] [Local Complete / Production Release Gated] Canonical 統一建立編號 · `DEV-PDM-CANONICAL-NUMBER-CREATION-001` · [規格](specs/SPEC-PDM-CANONICAL-NUMBER-CREATION-001-unified-contextual-create.md)
- ✓ DEV-111 [已結案，正式已發布] 料號核准後狀態與矩陣導覽 · [規格](specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md)

<a id="dev-135-pdm-lifecycle"></a>

- ◇ DEV-135 [交付點] [P0／已實作，1021 主流程與隔離建置通過，未發布] 三工作台流程精簡、管理辦法與舊架構退役
  - [同案正式發行](specs/DEV-135-joint-release.md) 開發中，正式驗收待完成。
  - [發布前核對與驗證界線](specs/DEV-135-pdm-lifecycle-simplification.md#發布前核對)　FULL 32 組通過。非預設組態、v1 舊案與角色撤權的驗證環境分列，不視為 1021 全覆蓋。
  - 2026-12-15　[開發契約與驗收](specs/DEV-135-pdm-lifecycle-simplification.md)。[1021 實測與缺口](specs/DEV-135-pdm-lifecycle-simplification.md#dev135-evidence)。單一有效檔案清單、同物件一稿一案、唯讀預檢、獨立 BOM。沿用 DEV-129、130、132、134 共用編輯的原交付與驗收，以下為同一交付點的工作拆分。
  - **DEV-135-01 [P0] [進版與發行檔案](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-01)**　RD 先重現 1021 A0001-M01 0.2 → 1 三檔六筆綁定，驗重開、缺 DWG、替換、組立包及核准內容。
  - **DEV-135-02 [P0] [共用狀態與審核互斥](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-02)**　跨入口單人編輯、同物件單一審核、退回與衝突提示。可與 01 並行。
  - **DEV-135-03 [P1] [唯讀預檢與批次送審](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-03)**　既有工作樹有部分實作。依 01、02 完成真實正式圖料、跨頁、共用料號衝突與效能對照。先前研發測試不替代正式圖料驗收。
  - **DEV-135-04 [P1] [圖號與 BOM 解耦](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-04)**　銜接 DEV-129-01～08。取消新圖號審核包的用料投影，CAD 差異僅提醒，保留舊案與人工決定。
  - **DEV-135-05 [P1] [管理辦法頁面與內容](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-05)**　RD 與文件負責人依任務重排查閱、改寫互斥條文，同步全文、搜尋及 AI 引用，隨功能生效驗收。
  - **DEV-135-06 [隨各項] [退役架構拆除](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-06)**　逐項盤點、驗證替代路徑及歷史讀回、移除舊寫入與重複判定。需留的相容入口記錄原因、責任及解除條件。

<a id="dev-134-shared-workbench-edit-save-return"></a>

- ◇ DEV-134 [交付點] [規格定案／待開發與驗收] 圖號、料號與 BOM 共用編輯、儲存及返回
  - 目標：三個工作台共用單人編輯鎖、儲存與未存返回、唯讀接手、斷線復原及版本清單呈現。各模組保有資料、權限及生命週期責任。
  - 契約：[DEV-134 開發文件](specs/DEV-134-shared-workbench-edit-save-return.md)；行為依[共用工作台規格](specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md)。
  - 依賴：共用機制先定義，BOM 接線銜接 DEV-129-01、02。圖號與料號沿既有工作 ID 接入。
  - 下一步：實作共用編輯鎖與互動，再接三個工作台，完成 C01～C07 的三工作台驗收。現有程式與歷史證據供實作者定位，新增契約尚待產品驗證。

<a id="dev-133-contextual-drawing-part-numbering"></a>

- ◇ DEV-133 [交付點] [Local Implementation Complete／Automated Functional Checks PASS; Human Usability Pending] 建圖面與建料件的共用領號流程
  - 目標：由使用者的建立目標決定產物，由來源決定所屬組與返回落點。新組一次配根號，既有組直接追加。
  - 地端交付：獨立工作樹 `.tmp/dev133-contextual-numbering`、分支 `codex/dev133-contextual-numbering`，未 push／合併／部署。三入口、四種建號意圖、製造圖選填、精確落點與穩定重送已實作；28 案、原生交易／真實簽署 API／Edge、相容性、lint、DB boundary、隔離建置通過。七項原驗收分母及未重跑／真人待驗範圍見[開發文件](specs/DEV-133-contextual-drawing-part-numbering.md)地端交付節，不宣稱 7/7 正式驗收。

<a id="dev-132-rd-part-number-batch-formal-release"></a>

- ◇ DEV-132 [交付點] [Implementation Merged／Production Candidate Ready 0%; General Traffic Unchanged] [P1] 研發提前領料號與正式圖料同批發布
  - 目標及定案維持 1A、2A＋用途非阻擋警示、3A、4A、5B、6B；正式版只由進版建立，已發布料號所有業務修改核准後生效。
  - 已實作：研發無料號建圖、圖中提前領號、正式圖面及全部直接製造 Draft 料號的不可變審核包、整批核准／退回／回滾、已發布料號欄位／附件／預覽／關聯的工作暫存與核准生效。
  - UI 沿用研發／正式共用三分頁、儲存／刪除／送審及核准範圍；辨識與矩陣雙向同步。辨識移交保留來源、指定歸屬與異值選擇、按需 amendment、工作漂移拒絕及審核事件指紋均已有對應回歸。
  - 證據：原 25 項驗收分母不變。第 14 節分別記錄真實簽署本機 Principal／Next API、native PostgreSQL 18 組、實際元件瀏覽器、乾淨來源建置與 FULL 32 組。這些不是正式使用者或原生 CAD 擷取驗收；未把 API fixture 或容量阻擋的重跑記成通過。
  - 交付：PR #657 已合併（a193a3e2），合併 main 必要 CI 46933535969 通過；candidate_only owner 46934389828 成功。service-state 46935475731 確認原版 100%、新候選 0%，未切一般流量。實際收據及驗收界線見契約第 15 節；DEV-133 已另建工作樹，僅地端開發，不部署。
  - 發布控制：固定 candidate_only 模式沿用受保護 owner 流程，執行器拒絕 activation stages 與流量方法；637be70b8 的 planner 28 案及 release-core 294 案通過。
  - 契約：[DEV-132 開發文件](specs/DEV-132-rd-part-number-batch-formal-release.md)。直接沿用 DEV-101 snapshot、DEV-090 relation、DEV-130 檔案門檻、DEV-098 版次及 DEV-121 權限；各證據層與未完成項見第 14 節。

<a id="dev-131-shared-windows-cad-parser"></a>

- DEV-131 [已發布／已結案] 公司共用 Windows 解析機與故障引導

<a id="dev-130-png-preview-optional-pdf-formal-file-gate"></a>

- ◇ DEV-130 [交付點] [RD Complete／Local Verification Passed／Not Released] [P1] PNG 簡易預覽、選配 PDF 辨識與正式版檔案門檻
  - 人類定案：AI-PDM 不執行 `.SLDDRW -> PDF` 自動轉換；現有 PNG 只作簡易預覽。智慧辨識處理本版原生檔屬性，只有使用者已上傳 PDF 時才追加 PDF 文字／OCR。
  - 研發版最低要求為本版 `.SLDDRW` 與一個 primary `.SLDPRT/.SLDASM`；PDF、DWG 選配且缺少時不警告。引導決策 Q1=`A`：正式版工作可先建立及編輯，只有執行「送出正式版」時才在同一 server transaction 內要求 2D 原檔、3D 原檔、PDF、DWG；不得提前阻擋工作建立或延後到最終核准。DXF 不替代 DWG；既有 Released 歷史不回溯失效。
  - UI 在沒有 PDF 時把 2D PNG 標為`簡易預覽`，並說明尺寸、圖框與完整圖面須上傳 PDF；辨識區顯示原生屬性已完成、未執行 PDF 圖框文字辨識，不呈現等待狀態。PDF 存在後移除提示並優先使用既有 PDF viewer／browser OCR。
  - 引導決策 Q2=`A`：本版同時有 PDF 與 PNG 時，2D 頁籤自動顯示 PDF；PNG 只在沒有 PDF 或 PDF 讀取失敗時作簡易降級，失敗狀態不得被 PNG 靜默掩蓋。
  - 引導決策 Q3=`B`：正式版 `.SLDDRW`／PDF／DWG 主檔名不一致時仍可送出，但產生 `FORMAL_2D_FILENAME_MISMATCH` 非阻擋 warning，並隨送審快照保留給審核者；不增加確認 modal。
  - 引導決策 Q4=`A`：本版最多各一個 current active PDF／DWG；重傳以受控 replacement 取代舊檔且歷史可追溯，不新增 primary 選擇。既有重複 active 資料在正式送出時以 duplicate blocker 拒絕，不由server猜測主檔。
  - 引導決策 Q5=`B`：PDF 上傳成功後立即在目前瀏覽器自動執行既有 PDF 文字／OCR，不等待切換分頁且不新增按鈕；關頁中斷後於下次進入同一工作區重跑未完成 adapter，不建立 server OCR job。
  - 引導決策 Q6=`A`：PDF 辨識未完成、部分完成或失敗不阻擋正式送出；辨識狀態與缺漏隨 snapshot 保留。PDF 本身仍須是可讀的有效檔案，不能以損壞檔案滿足門檻。
  - 引導決策 Q7=`A`：正式版工作區在上傳區及送出動作附近固定顯示精簡四項狀態；缺件逐項可見，齊備後收斂成一行，不另建說明卡，也不延後到送出失敗才揭露。
  - 引導決策 Q8=`A`：研發版主上傳區只突出2D／3D必要檔；PDF、DWG及其他選配附件共用一個`加入其他檔案`入口，不常駐顯示選填slot，但上傳後照常參與預覽、辨識與下載。
  - 引導決策 Q9=`A`：從已核准研發版建立正式工作時，以相同canonical asset／hash受控帶入目前有效2D、3D、PDF、DWG並建立server receipt，不複製bytes；缺PDF／DWG仍可建立，送出前可替換且送出時重驗。
  - RD交付：readiness、正式版交易內 gate、current-only preview／recognition、PDF／DWG replacement／rollback、carry-forward receipt、取消來源保護及 shell-owned PDF bytes 共用已完成。17項驗收對照在[開發契約 §13](specs/DEV-130-png-preview-optional-pdf-formal-file-gate.md#13-最終本機-rd-驗收對照)。Vitest 18檔171案加新增OCR續跑案通過；native PG 5案、Edge桌面／窄版6情境、affected-slice、typecheck、focused lint及隔離建置通過。db-boundary通過，主要資料未變，task-owned runtime已清理。
  - 計入交付：本機產品開發與RD自查完成一次；非獨立QC／正式登入驗收，未部署、未修改正式資料。既有dirty UI修改保留，本機工作樹交付。

<a id="dev-129-assembly-package-cad-bom-draft"></a>

- ◐ DEV-129 [交付點] [組立包復原 RD 完成／正式能力與原案待驗] 組立包上傳與自動 BOM 草稿
  - 2026-12-21 [P0／P1 直接引用既有零件](specs/DEV-129-assembly-package-cad-bom-draft.md#reference-v3)。#696 發布 50728833015，現場 1419 回傳 v3。A0053-M01 預設組態從 A0029-M01 0.1 與 A0033-P01 附件補入，1+2 實例、3 筆外部參照均已解析，重開待處理 0。BOM 兩列仍是建議。補件提示計數另修正，排除重複的幾何參照。
  - ◐ 2026-12-21 [DEV-121／129 背景工作重送與續租](specs/DEV-121-login-session-permissions-and-background-jobs.md) [PR #694](https://github.com/jedchang0308-jenfu/AI-PDM/pull/694)。隔離 PostgreSQL 13 項通過，6 個指定實檔情境未跑。原案以兩位編輯者的合成登入及 ZIP 驗證，修正測試交接租約與登入識別長度後通過。正式 A0053-M01 待發布後讀回。
  - **2026-12-17｜組立包上傳可靠性**　[開發契約與驗收矩陣](specs/DEV-129-assembly-package-cad-bom-draft.md#assembly-upload-recovery)。以下為新增範圍，保留 01～08、B01～B14 及既有驗收結果。[開發結果、隔離及 1021 驗證、驗收缺口](specs/DEV-129-assembly-package-cad-bom-draft.md#recovery-results)。
  - **DEV-129-09 [P0 本機 HTTP 通過／U08 待驗] 雲端分段傳輸**　[契約](specs/DEV-129-assembly-package-cad-bom-draft.md#dev-129-09)。首步將 Node 真實 HTTP 308 首敗寫成回歸測試，修正後驗證分段、失聯讀回及轉址保護。
  - **DEV-129-10 [P0 已實作／U09 待驗] 未完成上傳與安全復原**　[契約](specs/DEV-129-assembly-package-cad-bom-draft.md#dev-129-10)。先驗證舊包保護、接手及逾時競態。Peter 的 A0040-M01 研發版 0.1 另列正式復原待驗，未操作正式資料。
  - **DEV-129-11 [P1 已實作／1021 已測] 工作台操作與診斷**　[契約](specs/DEV-129-assembly-package-cad-bom-draft.md#dev-129-11)。依 DEV-129-10 的合法操作與本節錯誤碼，在同一上傳區提供重試、重新選檔與取消，於 1021 驗收。
  - **DEV-129-12 [P1 已檢視／取件異常待追蹤] 相鄰流程阻塞檢查**　[契約](specs/DEV-129-assembly-package-cad-bom-draft.md#dev-129-12)。逐項查智慧辨識、Windows 解析、BOM、批次送審，僅將確定缺陷交回所屬模組。
  - <a id="dev-129-bom-results"></a>2026-12-11 後續階段：[獨立 BOM 模組與審核發布](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md)。DEV-129-01～08 已有 [DEV-135 整合證據](specs/DEV-135-pdm-lifecycle-simplification.md#dev-135-04)，未覆蓋的組合維持待驗。三工作台共用編輯與返回機制獨立由 DEV-134 交付。父任務仍涵蓋 B01～B14 及全部補充情境。
  - **DEV-129-01 [已有實作] 獨立資料與遷移**：[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-01)。承接舊草稿及人工修改，建立獨立 BOM 身分，解除圖號送審相依。遷移對照見 DEV-134 基礎測試。
  - **DEV-129-02 [已有實作] 工作台與組立入口**：[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-02)。依 DEV-129-01 與 DEV-134 接清單、搜尋建單、同頁開啟與返回。
  - **DEV-129-03 [已有實作] 用料編輯與未建模用料**：[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-03)。依 DEV-129-01、02 實作配號、人工加入、用量單位、排除與缺漏定位。
  - **DEV-129-04 [已有實作] CAD 匯入與用料差異**　[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-04)。依 DEV-129-01、03 固定來源及匯入候選。按需採用或保留差異，承接人工更正。未採用只提醒。
  - **DEV-129-05 [已有實作] 版本與草稿生命週期**：[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-05)。依 DEV-129-01 與 DEV-134 實作共用草稿、保版、修訂、取消與版號管理。
  - **DEV-129-06 [已有實作] 審核與發行**　[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-06)。依 DEV-129-03、05 與 DEV-134 接研發／正式審核、退回重送、撤回與核准發行。同母件一次只審一案。CAD 情境另接 04。
  - **DEV-129-07 [已有實作] 審核比較與歷史查閱**：[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-07)。依 DEV-129-05、06 接比較基準、歷史下載及子 BOM 當時版本。
  - **DEV-129 [本機自查完成]**　[已確認圖檔引用直接帶入用料 P0、P1](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#reference-bom)。聚焦 110 項、隔離 PostgreSQL 13 項通過，另 6 項專用情境未執行。正式 A0053-M01 母子件與用量另驗。
  - **DEV-129-08 [分層驗收] 整合驗收**：[範圍與驗收](specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-08)。依 DEV-129-01～07 與 DEV-134 完成工作台／組立入口、遷移、授權及 B01～B14 全部情境，沿用仍有效的來源證據。
  - 2026-12-10 [BOM 母件建議與採用](specs/SPEC-PDM-ASSEMBLY-BOM-WORKSPACE-001.md#bom-mother-selection) 首版 RD 開發與本機自查完成。唯一有效製造關聯可在樹根一鍵採用，候選附品名。6A 允許人工選有效且有權查看的既有料號。39 個不同聚焦／授權案例、隔離 PostgreSQL／Edge 11 案、型別、lint、DB 邊界及隔離建置通過；6 個原生或專用模式案例本輪未執行，依既有來源證據引用。1021 A0054 樹根建議已唯讀查核。測試環境與建置暫存已清理、容量預留已釋放。成果保留於本機既有未提交工作樹。
  - 2026-12-09 引導決策 3A／4B／5A 已實作：首版 BOM 不人工改掛父件；缺檔可確認採用同公司有權查看／下載的既有確切 CAD 版本，包含未核准研發草稿。固定採用時內容，產生新來源後重驗，不隨後續修改或進版變動。A0054 的原生 Windows worker／隔離 PostgreSQL／Edge／凍結下載完整流程通過，母件與人工用量保留；UJoint 補回子組立仍缺後代時維持 blocked。43 版本分頁及權限／版本衝突拒絕已驗。聚焦 88 案、PostgreSQL／Edge 預設 11 案、型別、lint、DB 邊界與隔離建置通過；詳見[固定版本引用實作與 V6 證據](specs/SPEC-PDM-ASSEMBLY-BOM-WORKSPACE-001.md#fixed-reference-validation)。保留所有既有未提交修改；未執行正式發布。
  - 2026-12-09 雙檢視 RD 已實作：[圖檔結構與用料 BOM 草稿](specs/SPEC-PDM-ASSEMBLY-BOM-WORKSPACE-001.md#assembly-dual-view)。reader v3 保存原始父子與幾何參照，圖號入口預設核檔、BOM 入口預設用料；候選料號需採用，母件指定與人工修改保留在組態草稿。V1–V5 的原生提升／缺檔、11 實例完整上傳／worker／雙檢視、原生 2B 與隔離母件／快照已查核，層級及引用見規格。聚焦 56 案、原生接點 76 案、worker 14 案與 PostgreSQL／Edge 預設 10 案通過；正式發布依既有流程。
  - 後續開發任務：[獨立 BOM 工作台與組立工作圖](specs/SPEC-PDM-ASSEMBLY-BOM-WORKSPACE-001.md)。1A／2B 的共用草稿、緊湊樹、跨包用量比對、前值還原及唯讀已實作。1021 A0054 首屏、原生 CAD 2→人工3→新 CAD4、隔離 PostgreSQL 承接／還原與快照、worker、UI 送審及 11 節點真實巢狀 CAD 通過。實際領號往返、重送單筆、跨父件／組態／缺件／409／快取／唯讀 UI 查核通過；聚焦 169 案與 migration 112 接線 61 案、型別及資料庫邊界通過。僅提取任務來源至隔離分支；required CI／隔離建置與合併結果見 [PR #663](https://github.com/jedchang0308-jenfu/AI-PDM/pull/663)。正式發布與正式身分驗收未執行。
  - 目標為從同一圖號版次下載完整 SolidWorks 組立包，並從同一份來源自動產生指定組態的 BOM 草稿。2026-11-19 後續統一上傳入口，支援多檔／資料夾／ZIP；本次只接 1021 試用，1020 保持 main，未合併或正式部署。
  - 2026-11-19 已確認引導決策 1A、2C、3A、4A。正常交接只需上傳一次及下載一次，背景綁定 3D 主檔、檢查必要參照並產生 BOM 草稿，只提示需要處理的例外。
  - A0054 在 Edge 一次選檔、一次下載，經實際 Windows worker 與授權的 Document Manager 自動建立草稿。接手端的下載副本可用完整 SOLIDWORKS 開啟重建，3 種零件、4 個實例的數量與原生 BOM 相符。
  - [RD 實作交接](specs/DEV-129-assembly-package-cad-bom-draft.md#7-rd-實作交接)含版次頁例外處理。各案例的測試資料、實測範圍及隔離環境限制見[驗收記錄](specs/DEV-129-assembly-package-cad-bom-draft.md#6-驗收)。

- × DEV-122 [舊階段結案，部分移交] [7 ISSUES／29 GROUPS NOT_ACCEPTED] AI-PDM 內部自用核心能力 · [移交與原驗收缺口](#legacy-handoff)
  - 摘要：保留原始 7 issues／29 groups 總分母，以 `identity_roles`、`pdm_lifecycle`、`drawing_preview`、`operations` 四項能力與 11 個優先核心案例管理施工與選測。
  - 來源 ID：使用者 2026-10-03 集中問題，以及 2026-10-19 內部自用精簡決策。
  - 原驗收缺口依[結案入口](#dev-122-current)與[承接表](specs/DEV-125-windows-solidworks-service-and-openswx-retirement.md#legacy-outcome-handoff)追溯。
  - 保留原始 FAIL、PENDING 及 7／29 分母。未驗不計通過，不重開供應商或完整原生 CAD 範圍。
  - 證據：[現行契約](specs/DEV-122-ai-pdm-internal-function-issues.md)、[machine-readable acceptance](specs/DEV-122-self-use-acceptance.v1.json)、[完整歷史原文](specs/DEV-122-ai-pdm-internal-function-issues.history-through-2026-10-19.md)。既有 R10／B37 與原始 FAIL／UNKNOWN 保留。
  - 計入交付：能力可獨立交付；局部 PASS 不推定其他能力或整體 PASS。
- ✓ DEV-121 [開發點] [本批最高管理能力正式結案／其他子項原判定] [P0] [Principal-only owner release] 目標端授權邊界重構
  - 摘要：追加 system_admin 完整 typed 能力、nav/API 與 PostgreSQL 角色設定讀取修正；R81 結案保留，本批另驗。
  - 來源 ID：`JENFU/DEV-015#target-authorization`；owner `AIPDM/DEV-121`；producer `ORGMASTER/DEV-057#identity-grants`。
  - 下一步：本批已達出口；後續一般業務依DEV-122原待辦，不把下方歷史NOT_RUN重開為發布佇列。
  - 證據：[正式授權結案](qa/DEV-121-principal-authorization-production-closure-2026-10-05.json)、[唯一契約](specs/DEV-121-target-authorization-boundary.md)、[歷史驗證](dev_task-history-2026-10-03.md)。
  - 計入交付：否；沿既有開發點與原歷史分母，不改 DEV-122 獨立進度或判定。

- ◇ DEV-120 [開發點] [Local Fix Complete / Protected Production Release Pending] [P0] [DEV-013 P_BOTH] target session expiry 不得受 handoff assertion TTL 截短
  - 摘要：Platform `DEV-013` production P_BOTH 切換已證明 AI-PDM normal entry 可在不再輸入密碼下建立本地session，但舊callback將 `handoff.expiresAt` 一併放入session expiry的最小值，使約5分鐘的單次assertion壽命誤成應用session壽命，稍後 `/api/numbering/permissions` 等受保護API回401。依Platform契約，target session expiry固定為 `min(now + appMaxAge, sourceSessionExpiresAt)`；assertion `expiresAt`僅在callback parse時驗證freshness。
  - 來源 ID：Platform `DEV-013 / 013-R1-P_BOTH-AIPDM-SESSION-TTL`。
  - 變更：`src/lib/jenfu-sso-handoff.ts`新增集中計算器與8小時app上限，callback不再用assertion expiry截短session；`src/lib/jenfu-sso-handoff.test.ts`鎖定8小時上限、較早source session上限及過期source拒絕。
  - Production事實：固定catalog `ai-pdm.role-catalog.2026-09-03.v3`已發布；`employee-shijie / ai-pdm`曾由`legacy_authority:3`切至`orgmaster_authority:4`，發現TTL缺陷後已以可驗證receipt回切`legacy_authority:5`。兩個exact Cloud Run Jobs均已刪除；未修改schema、migration、service、traffic、IAM或Secret。
  - 驗證：`npm run test:dev-013` 4／4 PASS；`npm run test:dev-013:l3` 17／17 PASS；`npm run typecheck:app`、`npm run check:db-boundary`、`npm run build:isolated` PASS，isolated build artifact／primary invariant／cleanup均為true。
  - 下一步：合併clean exact revision後，依DEV-117 owner-native protected release為`ai-pdm-prod`建立immutable artifact並發布；再以新authority versions重新切換單一employee，完成Platform→AI-PDM持續session、permission surface、global logout與rollback readback。未完成前不得宣稱DEV-013完成。
  - 證據：[DEV-120 QC receipt](qc/qc-dev-120-dev013-target-session-expiry-2026-09-21.md)。
  - 計入交付：否；這是DEV-013 production defect correction，完整Production L4通過後由Platform DEV-013計一次。
- ✓ DEV-119 [開發點] [013-S4-L3-AIPDM-ENV READY_FOR_NONPROD_APPLY] [P0] [Shared staging only] DEV-013 owner-native staging release adapter · [關聯規格](specs/DEV-013-ai-pdm-sso-consumer.md) · [驗收](qc/qc-dev-119-dev013-staging-release-readiness-2026-09-17.md)

- ◐ DEV-118 [開發點] [Production Released；Workspace Google + Global Logout Current Evidence；C01／C02 Four-cell Verification Pending] [P0] [RD／Owner Release Complete／正式互動驗證待完成] 平台登入入口對齊
  - 摘要：Google 是身分驗證方式，工號是同一核准身分的登入別名；SSO 啟用後由平台集中登入，
    PDM 只提供平台主要入口。Workspace 與 Cloud Identity Free 都走 Google，不以 Gmail 信箱分類 provider；
    Google 管 credential，OrgMaster 管員工／工號／linking，Platform 管登入與中央 admission，PDM 管自己的 user／company／permission。既有 non-Google 相容保留原 gate，不另建應用密碼。
  - 來源 ID：`DEV-PDM-PRODUCTION-GOOGLE-SIGN-IN-READINESS-001`。
  - 父任務／關聯：`DEV-003` 身分／權限、Platform `DEV-013` SSO、Platform `DEV-014 / 014-LOGIN`；沿用 `DEV-046` 與 `DEV-117` 邊界。
  - 下一步：不重做已完成的owner release、migration或admission；在production canonical以受控Workspace／Cloud Identity Free principals完成八個identity cells與PDM C01／C02四格、必要拒絕路徑、reload及global logout。
    118-A 無未完成本地項目；PDM C01／C02 保留 Workspace／Free × Google／工號四個整合 cells，與 Platform LOGIN-06 共用合格 evidence。
  - 阻塞／恢復條件：source、artifact、owner finalize、conformance receipt、admission與Firebase Google provider均已完成。唯一尚未取得的是受控帳號的互動browser evidence；production C01／C02及拒絕路徑未PASS前不得宣稱功能LIVE_VERIFIED，若security或核心登入失敗須依既有workflow回previous known-good revision。
  - 證據：[DEV-118 唯一契約](specs/SPEC-PDM-PRODUCTION-GOOGLE-SIGN-IN-READINESS-001-provider-capability-and-entrypoint-gate.md)、[118-A QC receipt](qc/qc-dev-118-local-implementation-2026-09-17.md)、[118-B Platform 唯讀交接查核](qc/qc-dev-118-platform-handoff-readonly-2026-09-17.md)。
    2026-09-17 依 Free 帳號決策及兩專案文件授權同步 §6.1／Platform §18，更正舊 non-Google 分類建議；[Platform 014-LOGIN](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/specs/DEV-014-managed-identity-production-activation.md#dev014-login) 已登錄本來源。
    118-A 歷史 contract 10/10、browser 12/12、DEV-013 handoff 3/3、DEV-046 alias 21/21、typecheck、isolated build PASS；Browser evidence：`output/qa/dev-118-login-entry/DEV118-browser-2026-09-17T00-48-58-748Z/manifest.json`。Platform R2／LOGIN-R1均Architecture Finalized，QA分別0／20與0／6。2026-09-17依「升級到架構確定」同步API／state／recovery／runner契約與ADR／QA；118-B/C仍未驗收，本輪未執行產品測試。
    同日RD技術主管複審修正Platform重試／清理、取消競態、unknown readback與啟用驗證循環；PDM §7固定`PDM-W-G／PDM-W-E／PDM-F-G／PDM-F-E`，與LOGIN-06引用同一份target evidence。維持LOGIN-R1；文件檢查不計入產品PASS。
    目標續行另補A03真實缺陷：10秒timeout／abort、缺少SSO狀態不fallback、重試晚回隔離；修正browser viewport設定。最新`DEV118-browser-2026-09-21T03-13-12-373Z`綁定HEAD `4de5cdc1f6452ae153d91ddb04bde2c255b8377d`與dirty fingerprint `7defab02835b80a41ccf3e65902400a6f7f5e4533bd2ae18fa760cad13488415`，30/30、typecheck、affected lint 0 error／2既有warning、isolated build PASS，temporary runtime／port／data／Next dist與隔離worktree均清理。同日20:00的來源靜態交接審查曾記錄active工號、orphan rollback、generation／TTL、重試command與final admission五項P1；這些後續已由Platform R1～R5 source closure及local gate關閉。118-C owner release、provider啟用與normal-entry account chooser已實際完成；受控帳號矩陣仍待互動驗證。
  - 計入交付：否；本次收斂為既有身分／SSO 交付的開發點，不增加分母。
    原直接 Google scope 被取代不記 PASS，DEV-013 已有 SSO 成果不重複計入。
- ✓ DEV-117 [交付點] [Production Level 4 Complete / R78 RELEASED] [P0] [Provider PASS／100% canonical traffic] AI_PDM 獨立正式部署 adapter · `DEV-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001` · [規格](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md)
- ✓ DEV-116 [開發點] [Local RD Implemented / Tech Lead Approved after Corrections / 116-A-B-C Complete / QA-QC 31 of 31 PASS / R02 Receipt 5 of 5 + Browser 7 of 7 + Provider Producer 5 of 5 PASS / local-foundation] [P0] [DEV-010 R1E Source Blocker Closed / Production Binding and 116-R Activation Gated] Production Level 4 smoke tenant 隔離與可稽核證據關卡 · `DEV-PDM-PRODUCTION-SMOKE-TENANT-ISOLATION-001` · [規格](specs/SPEC-PDM-PRODUCTION-SMOKE-TENANT-001-level4-isolation-and-evidence.md)
- ✓ DEV-106 [CAPA/Release] [P0] [Local RD + Pre-release QA/QC Complete / Production Release Owned by DEV-032] 退役Relation/BOM殘留清除與recovery防回流 · [規格](specs/SPEC-PDM-RETIREMENT-RESIDUE-CLEANUP-001-forward-only-recovery-guard.md)
- × DEV-104 [交付點] [Historical Planning Only / Superseded by DEV-095 BOM Hard Retirement] [P1] [Do Not Implement or Restore] BOM 工作台 V2 受控產品結構與精簡編輯重構 · `DEV-PDM-BOM-WORKBENCH-V2-001`
- ✓ DEV-103 [交付點] [Local RD Implemented / Focused Contract QC 25/25 / Browser PASS] [P1] [Typecheck + Isolated Build PASS / Production Release Gated] 工作臺關聯矩陣編輯入口與冗餘提示收斂 · `DEV-PDM-CANONICAL-DRAWER-PREVIEW-RELATION-ACTION-UI-001`
  - 下一步：若要正式上線仍需既有 production release gate；若要改版本更新提示，須提供現行 route／component 或另立明確產品需求。
- ✓ DEV-102 [交付點] [Local RD Implemented / Focused Retirement QC 13/13 / Browser PASS] [P1] [Typecheck + Isolated Build PASS / Production Release Gated] 圖號報表獨立頁面拆除 · `DEV-PDM-NUMBERING-REPORT-CENTER-RETIREMENT-001`
  - 下一步：若要正式上線仍需既有 production release gate；若要恢復報表 UI，須另立新設計與明確實作指令。
- ✓ DEV-098 [交付點] [Local RD/QA-QC Complete / Human Confirmed] [P0] [Fixed QA 31/31 PASS / Production Release Gated] 圖面版次與研發分支統一生命週期 · `DEV-PDM-DRAWING-REVISION-BRANCH-LIFECYCLE-001`
  - 下一步：若要求實作，依SPEC §15的098-B1～B3與`QA-098-001..031`開始；full QA需disposable PostgreSQL，完成後仍需Independent QC，production另走release gate。
- ✓ DEV-046 [開發點] [Phase 2B Staging Activation Complete / Future Phases Gated] [P0] Google Cloud SQL 五年 ERP 平台與本體論基礎 · `DEV-PDM-ERP-GOOGLE-CLOUDSQL-001` · [規格](specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md) · DEV-032 Gate A-E · `output/dev-046-live-migration/execution-summary.json`
- × DEV-047 [開發點] [Accepted Technical Debt / Phase A0 Tooling Preserved / Closed Until Trigger] [P1] Legacy public schema bounded migration · `DEV-PDM-ERP-BOUNDED-SCHEMA-MIGRATION-001` · [規格](specs/SPEC-PDM-ERP-BOUNDED-SCHEMA-MIGRATION-001.md)
- ✓ DEV-048 [開發點] [本機整合完成] [P1] [Phase 1E P0 QC Passed / Local Only] 圖料號、草稿、狀態與技術移轉入口整合 · `DEV-PDM-NUMBER-STATE-FLOW-001` · [規格](specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md)
- ✓ DEV-050 [交付點] [本輪本地範圍已完成 / Focused QC Passed] [P0] [Phase 1A+1B Local] 版次發布閘門與建議版次決策引擎 · `DEV-PDM-REVISION-POLICY-002` · [規格](specs/SPEC-PDM-REVISION-POLICY-002-release-gate-and-suggestion-engine.md)
- ✓ DEV-051 [交付點] [本機完成 / QA-QC Passed] [P1] [Local Only / Release Gate Required] 保留號首版圖面版次預告與建立入口 · `DEV-PDM-REVISION-TIMING-UX-001` · [規格](specs/SPEC-PDM-REVISION-TIMING-UX-001-reservation-first-drawing-revision-entry.md)
- ✓ DEV-052 [交付點] [本機完成] [P0] [Phase 1A-1D Local QC Passed / Production Release Gated] 圖料生命週期效率優先簡化 · `DEV-PDM-NUMBER-LIFECYCLE-SIMPLIFICATION-001` · [規格](specs/SPEC-PDM-NUMBER-LIFECYCLE-SIMPLIFICATION-001-efficiency-first-bundle-flow.md) · [發布前核對 GCS、舊號來源、回讀及復原](https://github.com/jedchang0308-jenfu/AI-PDM/blob/37e4cdc3d90ee44baafc11b129717b25679ce7e4/.ai-doc/dev_task.md#L2437-L2473)
- ✓ DEV-053 [交付點] [本機開發關閉] [P0] [Phase 1H Independent Local QC Passed / Production Activation Owned by DEV-032] 單一圖號工作台與審核權威收斂 · `DEV-PDM-UNIFIED-DRAWING-WORKBENCH-001` · [規格](specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md)
  - 阻塞 / 恢復條件：無待人類產品決策。啟用前的active-workflow adoption dry-run必須`blocked=0`；任一進行中案件無法無重播地轉接、cleanup需放寬其他approval領域append-only／RLS、無法保留正式版次／檔案／多料號scope、需要觸及DEV-054或既有已完成資料時，停止回PM。Phase 1G confirmed-impact多料號仍fail closed；production migration/deploy/release另走release gate。
- ✓ DEV-045 [交付點] [本機完成] [P0] [Phase 1+2 + Phase 3A Local QC Passed / Release Gate Required] 帳號生命週期與安全管理台 · `DEV-PDM-ACCOUNT-LIFECYCLE-001` · [規格](specs/SPEC-PDM-ACCOUNT-LIFECYCLE-001-admin-account-security-console.md) · [Phase 3B 由 DEV-046 承接](https://github.com/jedchang0308-jenfu/AI-PDM/blob/37e4cdc3d90ee44baafc11b129717b25679ce7e4/.ai-doc/dev_task.md#L2621-L2642)
- ✓ DEV-044 [開發點] [本機完成] [P0] [Phase 1-3 QC Passed] ERP-ready AI_PDM 模組基礎 · `DEV-PDM-ERP-MODULE-FOUNDATION-001` · [規格](specs/SPEC-PDM-ERP-MODULE-FOUNDATION-001-platform-contract.md) · [Phase 4 待 ERP 決策，Phase 5 依 DEV-032](https://github.com/jedchang0308-jenfu/AI-PDM/blob/37e4cdc3d90ee44baafc11b129717b25679ce7e4/.ai-doc/dev_task.md#L2643-L2660)
- ✓ DEV-001 [交付點] [完成] [P0] [已歸檔] 全系統審核平台化 · `DEV-PDM-APPROVAL-PLATFORM-001` · [規格](specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md)
- ✓ DEV-054 [交付點] [本機 RD/QA/QC 通過] [P0] [Production Release Gated] 移除 PDM 專案狀態權威 · `DEV-PDM-PROJECT-STATUS-BOUNDARY-001` · [規格](specs/SPEC-PDM-PROJECT-STATUS-BOUNDARY-001-remove-project-phase-authority.md) · 承接 DEV-049
- ✓ DEV-055 [交付點] [完成] [P1] [Phase 1A～1D 本機] 任務導向的人類狀態投影 · `DEV-PDM-HUMAN-STATUS-PROJECTION-001` · [規格](specs/SPEC-PDM-STATUS-UX-004-human-status-projection.md)
- ☑ DEV-056 [交付點] [RD Implementation Complete / Local E2E Verified / Production Release Gated] [P0] [Phase 1E 本機可執行] SolidWorks 2D PNG 預覽端到端修復 · `DEV-PDM-SW-NATIVE-PREVIEW-WORKER-001-AUTOPILOT-001` · [規格](specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md)
- ✓ DEV-057 [交付點] [Local RD Implemented / QA-QC Passed by DEV-059 / Commit Pending / Release Not Authorized] [P0] [本機已完成／Production Release Gated] 精簡圖號明細工作卡與狀態導向入口 · `DEV-PDM-DRAWING-WORKBENCH-SIMPLIFICATION-001` · [規格](specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md)
- ✓ DEV-058 [交付點] [RD Implemented / Local Phase 1A-1D QC Passed / Production Release Gated] [P0] [本機與 staging-ready 開發] Google Secret Manager 與 SolidWorks 2D Worker 憑證整合 · `DEV-PDM-GCP-SECRET-MANAGER-SW-WORKER-001` · [規格](specs/SPEC-PDM-GCP-SECRET-MANAGER-001-solidworks-worker-credential.md)
- ✓ DEV-059 [開發點] [Local RD Implemented / AI QA-QC Passed / Commit Pending / Production Release Gated] [P0] [本機已完成] 候選整包送審確認視窗與 runtime 復原 · `DEV-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001` · [規格](specs/SPEC-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001.md)
  - 下一步：DEV-059 extended gate 已完成，父 `DEV-057` 本機 QA/QC 恢復 PASS；保留 commit、merge、PR、deploy、production 與 release gate，未執行上述動作。
- ✓ DEV-060 [交付點] [Local RD/QA/QC Passed] [P1] [Commit Pending / Production Release Gated] BOM 工作台入口與建立 BOM 清單 · `DEV-PDM-BOM-MODULE-ENTRY-001` · `DEV-PDM-APPROVAL-PLATFORM-001` · [規格](specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md)
- ✓ DEV-061 [交付點] [本機完成 / Local QA/QC Passed] [P1] [Production Deletion & Release Gated] 圖號／料號檔案歸屬精簡與 3D 共用 · `DEV-PDM-FILE-OWNERSHIP-001` · [規格](specs/SPEC-PDM-FILE-OWNERSHIP-001-contextual-drawing-part-files-and-3d-reuse.md)
- ✓ DEV-062 [交付點] [本機完成 / Fixed-3000 QA-QC Passed] [P1] [Release Gated] 料號／圖料單頁工作台與共用 Workbench Core · `DEV-PDM-UNIFIED-PART-RELATION-WORKBENCH-001` · [規格](specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md)
- ✓ DEV-064 [交付點] [本機 RD/QA/QC 完成 / Human Directed] [P0] [Local Only / Production Migration & Release Gated] 圖號單一資料層與共用明細入口 · `DEV-PDM-UNIFIED-DRAWING-AGGREGATE-001` · [規格](specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md)
  - 下一步：若要進 staging／production，需另走 release/data gate，取得 disposable PostgreSQL shadow 做 030 migration/compare，再由 `DEV-032` 規劃 backup/PITR、全量 source/adoption manifest、flag-off readback、live backfill、canary、deploy、smoke 與保留資料的flag rollback；本輪未執行。
- ✓ DEV-065 [交付點] [Phase 1 + Phase 2 Local RD Implemented] [P1] [SQLite + Browser QA Passed / PostgreSQL Shadow Blocked / Capability Default Off / Production Release Gated] 圖號／料號工作台預覽圖模式 · `DEV-PDM-WORKBENCH-PREVIEW-GALLERY-001`
- × DEV-066 [歷史／已整併] [Superseded by DEV-087/DEV-090/DEV-112 / Shared Mechanics Retained / No Separate Release Target] [P1] [Historical Only] 三工作台頂部欄一致化與肌肉記憶 · `SPEC-UX-PDM-WORKBENCH-TOPBAR-001` · [規格](specs/SPEC-UX-PDM-WORKBENCH-TOPBAR-001-unified-toolbar-muscle-memory.md)
- ✓ DEV-067 [交付點] [RD Implementation Ready / Human Confirmed] [P0] [Local RD Implemented / Contract + Query + Lock + Build + Authenticated Browser Matrix Passed / Production Release Gated] PDM 統一實體明細投影、審核全景與送審鎖定 · `DEV-PDM-UNIFIED-ENTITY-DETAIL-REVIEW-001` · [規格](specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md)
- ✓ DEV-068 [交付點] [RD/QC Local Passed / Evidence Reconciled] [P1] [本輪完成 / Production Release Gated] 圖面／CAD 全項辨識與人工確認入庫 · `DEV-PDM-DRAWING-ATTRIBUTE-RECOGNITION-001` · [規格](specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md)
- ✓ DEV-082 [開發點] [RD Implemented / Local QA-QC Complete / OCR-082-001..044 PASS] [P1] [Local Only / Production Release Gated] PDF OCR 跨來源版次整合、證據定位與高解析放大鏡 · `DEV-PDM-PDF-BROWSER-OCR-001` · [規格](specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md)
- × DEV-069 [開發點／已整併] [Closed / First-version Live Release Obligation Completed through DEV-032] [P0] AI-PDM 預上線 GCP 降本與低成本 Staging · `DEV-PDM-GCP-PRELAUNCH-COST-OPTIMIZATION-001` · [規格](specs/SPEC-PDM-GCP-COST-OPTIMIZATION-001-prelaunch-runtime-topology.md)
- ✓ DEV-070 [交付點] [RD Implementation Ready / Human Confirmed] [P1] [Local RD Implemented / Focused Contract + Query + Browser QC Passed / Full APW Matrix Pending / Production Release Gated] 審核清單共用 PDM 工作台骨架與精確返回 · `DEV-PDM-APPROVAL-INBOX-WORKBENCH-001` · [規格](specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md)
- ✓ DEV-071 [交付點] [本機 RD/QA/QC 完成 / Human Confirmed] [P1] [Local Only / Production Release Gated] BOM 樹狀編輯直覺化與 Floating Topic 暫存區 · `DEV-PDM-BOM-VISUAL-EDITOR-002` · [規格](specs/SPEC-BOM-VISUAL-EDITOR-001-xmind-style-bom-editor.md)
- ✓ DEV-072 [交付點] [本機 RD/QA/QC 完成 / Human Confirmed] [P1] [Local Only / Production Release Gated] PDM 四工作台明細動作可發現性與鎖定提示 · `DEV-PDM-DETAIL-ACTION-DISCOVERABILITY-001`
- ✓ DEV-073 [交付點] [Local RD/QA/QC Complete / Human Confirmed] [P1] [Production Release Gated] 狀態、責任與審核工作項一致性 CAPA · `DEV-PDM-STATUS-ACTIONABILITY-CAPA-001` · [規格](specs/SPEC-PDM-STATUS-ACTIONABILITY-CAPA-001-state-workitem-consistency.md)
- ✓ DEV-074 [驗證點] [Executed / QC Passed 58/58 / Historical Pre-DEV-087 Baseline] [P0] [Local Isolated Only] 料號／圖號全生命週期 AI UI 真實操作驗證
- ✓ DEV-076 [交付點] [RD/QA/QC Complete / Authenticated Staging Read-only Passed] [P0] [Production Release Gated] 還原資料候選關聯自動投影與移轉對帳
- ✓ DEV-077 [交付點] [RD Implementation Ready / Human Confirmed / RD Implemented] [P0] [Local-Staging Implementation Complete / Production Release Gated] 正式編號草稿作廢與 production lifecycle 收斂 · `DEV-PDM-NUMBERING-ROOT-LIFECYCLE-001` · HD-077-01、HD-077-02、HD-077-03（草稿作廢與正式核准分流）
- ✓ DEV-078 [交付點] [Phase 2 Local RD Implemented / Human Confirmed / Full Aggregate QC Passed] [P1] [Local Implementation Complete / Production Release Gated] 固定責任稱謂與六狀態 UI 投影 · `DEV-PDM-RESPONSIBILITY-STATUS-VOCABULARY-001`
- ✓ DEV-115 [開發點] [Local RD/QA-QC Complete / DEV-079 42 of 42 + DEV-080 12 of 12 PASS] [P1] [Local QA Infrastructure Only] DEV-079／080 current QA gate 收斂 · `DEV-PDM-QA-GATE-CONVERGENCE-001` · 相容 DEV-107
- ✓ DEV-079 [交付點] [Local RD/QA-QC Complete / Current Matrix 42 of 42 PASS / Production Release Gated] [P1] 圖號唯讀抽屜與全頁編輯工作區分流 · `DEV-PDM-DRAWING-READONLY-DRAWER-FULLPAGE-EDITOR-001` · [規格](specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md)
- ✓ DEV-083 [交付點] [RD Implemented / Human Confirmed / Focused Contract+API+Authenticated Browser PASS / Disposable Mutation PASS / Typecheck + Affected Lint + Isolated Build PASS / Latest completed aggregate 29/30 PASS with one accepted-superseded parent baseline / QA-083-01～24 PASS / QA-083-24 Closed by QC disposition] [P1] [Local QA/QC Complete / Production Release Gated] 料號／圖料唯讀抽屜與完整 URL 編輯工作區 · `DEV-PDM-PART-RELATION-READONLY-DRAWER-FULLPAGE-EDITOR-001`
- × DEV-084 [交付點] [Superseded by DEV-088 / Historical ID Only] [P2] [Do Not Execute] 替代料號附件人工沿用與安靜選擇（歷史大包） · `DEV-PDM-REPLACEMENT-PART-ATTACHMENT-REUSE-001` · [規格](specs/SPEC-PDM-PART-ATTACHMENT-REUSE-001-replacement-snapshot-and-part-lock.md)
- × DEV-080 [交付點／已整併] [Local QA-QC Complete 12 of 12 / Merged into DEV-087 and DEV-112] [P1] 全系統第一層狀態可見性與例外分層 · `DEV-PDM-STATUS-VISIBILITY-POLICY-001` · [規格](specs/SPEC-PDM-STATUS-UX-005-first-layer-status-visibility-policy.md)
- ✓ DEV-081 [交付點] [Local RD Implemented / Human Confirmed / Focused QA Passed / Disposable Mutation QC Passed] [P0] [Production Release Gated] 工程師、主管與系統管理員跨負責人編輯 · `DEV-PDM-SUPERVISOR-EDIT-SCOPE-001` · [規格](specs/SPEC-PDM-SUPERVISOR-EDIT-SCOPE-001-manager-admin-nonowner-edit.md)
- ✓ DEV-063 [交付點] [本機 RD/QA/QC 完成 / Human Confirmed] [P1] [Local Only / Production Release Gated] 編號、圖號、料號與圖料根號使用者詞彙統一 · `DEV-PDM-NUMBERING-IDENTITY-VOCABULARY-001`
- ✓ DEV-002 [交付點] [完成] [P1] [已歸檔] Supabase 核心檔案權威與 Google Drive 備份鏡像 · `DEV-PDM-FILE-STORAGE-001` · [規格](specs/SPEC-PDM-FILE-STORAGE-001-supabase-core-google-drive-backup.md)
- ✓ DEV-003 [交付點] [完成] [P0] [已歸檔] 使用者身分、組織範圍與權限架構 · `DEV-PDM-ACCESS-CONTROL-001` · [規格](specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md)
- ✓ DEV-042 [交付點] [本地完成] [P0] 內部帳號邀請與首次密碼設定 · `DEV-PDM-ACCOUNT-INVITATION-001`
- ✓ DEV-043 [交付點] [本地完成] [P0] Google 身分與 provider-neutral identity · `DEV-PDM-GOOGLE-IDENTITY-001`
- ✓ DEV-004 [交付點] [完成] [P0] [已歸檔] 情境式編號生命週期入口 · `DEV-PDM-NUMBERING-004` · [規格](specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md)
- ✓ DEV-005 [交付點] [Phase 1 本地完成] [P1] [已完成 / 後續交付分流] 研發 / 技術移轉送審關卡 · `DEV-PDM-SUBMISSION-GATE-001` · [規格](specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md)
- × DEV-041 [交付點] [Current Scope Closed at Phase 3A-0 / Future Capsule Only] [P1] 技轉包工作台、Pack-and-Go Intake 與整數 Baseline · `DEV-PDM-TRANSFER-PACKAGE-INTAKE-001` · [規格](specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md)
- ✓ DEV-006 [交付點] [完成] [P1] [已歸檔] 圖料工作台關係視圖 · `DEV-PDM-DRAWING-PART-RELATION-VIEW-001` · [規格](specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md)
- ✓ DEV-007 [交付點] [完成] [P2] [已歸檔] 全系統可行動狀態提示與下一步 UX · `DEV-PDM-NEXT-STEP-UX-001` · [規格](specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md)
- ✓ DEV-039 [交付點] [完成] [P1] [已歸檔] 圖號 / 料號 / 主根號統一物件詳情抽屜 · `DEV-PDM-ENTITY-DETAIL-DRAWER-001` · [規格](specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md)
- ✓ DEV-008 [PM 證據] [完成] [P3] [已歸檔] 本地開發入口 CAPA 預防措施 · `PA-LOCAL-DEV-3000-001`
- ✓ DEV-009 [交付點] [完成] [P2] [已歸檔] 全系統狀態中文化與狀態欄說明 · `DEV-PDM-STATUS-UX-001` · [規格](specs/SPEC-PDM-STATUS-UX-001-unified-chinese-status-display.md)
- ✓ DEV-010 [開發點] [完成] [P2] [已歸檔] 狀態語意分層與狀態混用修正 · `DEV-PDM-STATUS-UX-002` · [規格](specs/SPEC-PDM-STATUS-UX-002-status-context-disambiguation.md)
- ✓ DEV-011 [交付點] [完成] [P1] [已歸檔] 緊湊編號核心 V2 · `DEV-PDM-NUMBERING-002` · [規格](specs/SPEC-PDM-NUMBERING-002-compact-root-drawing-part-numbering.md)
- ✓ DEV-012 [交付點] [完成] [P1] [已歸檔] 英數主根號身分 V3 · `DEV-PDM-NUMBERING-003` · [規格](specs/SPEC-PDM-NUMBERING-003-alphanumeric-root-identity.md)
- ✓ DEV-013 [開發點] [完成] [P1] [已歸檔] QC 隔離、流水號完整性與本機修復 · `DEV-PDM-NUMBERING-SEQUENCE-CAPA-001` · [規格](specs/DEV-013-ai-pdm-sso-consumer.md)
- ✓ DEV-014 [交付點] [完成] [P1] [已歸檔] 圖面送審工作台與發行未完成恢復流程 · `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002` · [規格](specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md)
- × DEV-015 [開發點] [Closed Without Selection / Historical Handoff Only] [P1] 圖面送審工作台第 2+ 階段交接包 · `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002-P2P`
- ✓ DEV-016 [開發點] [完成] [P1] [已歸檔] 發行未完成 UI 自救流程 · `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-003` · [規格](specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-003-ui-self-recovery.md)
- ✓ DEV-017 [交付點] [完成] [P1] [已歸檔] 圖面進版受控送審包第 1 階段 · `DEV-PDM-DRAWING-REVISION-SUBMISSION-001` · [規格](specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md)
- ✓ DEV-018 [交付點] [完成] [P1] [已歸檔] 多檔版次包送審 · `DEV-PDM-DRAWING-REVISION-SUBMISSION-001-P2` · [規格](specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md)
- ✓ DEV-019 [交付點] [完成] [P1] [已歸檔] 非依序進版與最新 / 歷史行為 · `DEV-PDM-DRAWING-REVISION-SUBMISSION-001-P3` · [規格](specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md)
- ✓ DEV-020 [交付點] [完成] [P1] [已歸檔] 一級版次附件包模型 · `DEV-PDM-DRAWING-REVISION-SUBMISSION-001-P4` · [規格](specs/SPEC-PDM-DRAWING-REVISION-PACKAGE-002-first-class-attachment-package-model.md)
- ✓ DEV-021 [交付點] [完成] [P1] [已歸檔] 共用 3D 主檔與 MA 製造基準包 · `DEV-PDM-SHARED-3D-MA-BASELINE-001` · [規格](specs/SPEC-PDM-SHARED-3D-MA-BASELINE-001-root-model-and-manufacturing-baseline.md)
- ✓ DEV-022 [交付點] [完成] [P2] [已歸檔] 系統設定中心與 Secret 生命週期治理 · `DEV-PDM-SETTINGS-CENTER-001` · [規格](specs/SPEC-PDM-SETTINGS-CENTER-001-system-settings-center-secret-lifecycle.md)
- ✓ DEV-023 [交付點] [完成] [P1] [已歸檔] Windows SolidWorks 原檔預覽衍生檔 · `DEV-PDM-SW-NATIVE-PREVIEW-WORKER-001` · [規格](specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md)
- ✓ DEV-024 [交付點] [完成] [P1] [已歸檔] 送審發行後主檔生命週期同步 · `DEV-PDM-RELEASE-MASTER-STATUS-SYNC-001` · [規格](specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md)
- ✓ DEV-025 [開發點] [完成] [P2] [已歸檔] 重複進行中送審衝突分類 · `DEV-PDM-SUBMISSION-CONFLICT-001` · [規格](specs/SPEC-PDM-SUBMISSION-CONFLICT-001-duplicate-active-submission.md)
- ✓ DEV-026 [交付點] [完成] [P1] [已歸檔] 圖料工作台資料流與送審安全架構 · `DEV-PDM-DRAWING-PART-WORKBENCH-001` · [規格](specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md)
- ✓ DEV-027 [交付點] [完成] [P2] [已歸檔] 圖面來源只送審流程 · `DEV-PDM-DRAWING-SUBMISSION-001` · [規格](specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md)
- ✓ DEV-028 [開發點] [完成] [P3] [已歸檔] APP 人工驗證 UI 打磨包 · `DEV-PDM-UI-POLISH-001`
- ✓ DEV-029 [開發點] [完成] [P3] [已歸檔] 圖面進版工作台聚焦切片 · `DEV-PDM-UI-POLISH-001A` · [規格](specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md)
- × DEV-030 [關卡] [不獨立派工 / 已併入 DEV-032] [P0] Cloud SQL operational provider 與正式環境切換 · `DEV-CLOUDSQL-DB-001` · `DEV-SUPABASE-DB-001`
- × DEV-031 [QA/QC] [不獨立派工 / 已併入 DEV-032 Gate C] [P0] Cloud SQL clean-production seed / archive 一致性執行 · `DEV-CLOUDSQL-DB-001-DATA-PARITY`
- ✓ DEV-032 [關卡] [Closed / Production Released 2026-09-03] [P0] ERP 平台 production release work package · `DEV-CLOUDSQL-DB-001-PROD-GATE` · `DEV-CLOUDSQL-DB-001` · 吸收 DEV-109 正式成效查核
  - 下一步：DEV-032無剩餘開發或發布工作；進入一般營運監控。未來若改動source、migration、release scope、file workflow或production authority，必須建立新release capsule並重新取得與該artifact綁定的Gate C2／D／E證據，不得沿用本次收據。
- × DEV-033 [開發點] [Future Capsule / Not Current Backlog / Includes DEV-037] [P2] GCS 檔案權威、保留、成本與 continuity package · `DEV-STORAGE-COST-001`
- ✓ DEV-034 [關卡] [完成] [P0] [本機 disposable Postgres shadow gate 通過] SQLite 到 PostgreSQL 影子遷移 · `DEV-IND-007`
- ✓ DEV-035 [開發點] [Local RD/QA-QC Complete] [P1] [Real A0002 Closure 21/21 PASS / Production Release Gated] SolidWorks 原生屬性讀取與辨識診斷可視化 · `DEV-CAD-001` · `DEV-068` · [規格](specs/SPEC-PDM-SOLIDWORKS-METADATA-READER-001-native-property-extraction.md)
- × DEV-036 [關卡] [停止追蹤 / 未納入目前產品路線] [P3] SolidWorks Add-in 實機驗證 · `DEV-SW-001`
- × DEV-037 [關卡／已整併] [併入 DEV-033 Continuity 子關卡] [P2] [完整 PDM / 檔案保存階段] 離線單向備份與還原演練 · `DEV-BACKUP-001` · [離線備份與還原條件](https://github.com/jedchang0308-jenfu/AI-PDM/blob/37e4cdc3d90ee44baafc11b129717b25679ce7e4/.ai-doc/dev_task.md#L4960-L4971)
- × DEV-038 [關卡] [人類決策取消] [不計為通過] 正式現場測試證據 · `DEV-FIELD-001`
- ✓ DEV-040 [交付點] [本輪本地範圍已完成] [P0] [Release Gate Required for production use] 正式領號 / 草稿 production slice · `DEV-PDM-PRODUCTION-SLICE-001` · [規格](specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md)

<a id="pending-gates"></a>

## 1. 未完成任務與 release gate 明細

此 active board 只保留尚未完成、本輪可執行、需高風險確認、需外部證據、需產品上線決策，或本地已完成但仍需 release gate 的項目。已完成任務的完整歷史細節已歸檔到 2026-07 completed index 與 sweep 前快照；本節只作為派工與恢復條件的明細。

| 狀態 | DEV | 來源 ID | 類型 | 下一步 / 恢復條件 |
|---|---|---|---|---|
| ✓ 本輪本地範圍已完成 | `DEV-005` | `DEV-PDM-SUBMISSION-GATE-001` | 交付點 | Phase 1 local QC passed；Phase 2+ 需另指定，release/deploy 走 `DEV-032` |
| ✓ Phase 2B complete | `DEV-046` | `DEV-PDM-ERP-GOOGLE-CLOUDSQL-001` | 開發點 | staging activation已完成；Phase 3A production由`DEV-032`執行，Phase 3B+只保留future capsules |
| × 關閉／未選擇 | `DEV-015` | `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002-P2P` | 歷史交接 | successor已承接主要需求；新問題另立DEV，不直接恢復舊大包 |
| ✓ 本輪本地範圍已完成 | `DEV-050` | `DEV-PDM-REVISION-POLICY-002` | 交付點 | Phase 1A suggestion snapshot、Phase 1B release gate focused QC passed；Phase 1C emergency-use deferred；release/deploy 另走 gate |
| ✓ 本輪本地範圍已完成 | `DEV-051` | `DEV-PDM-REVISION-TIMING-UX-001` | 交付點 | Phase 1A-1D 本機實作與 QA/QC passed；candidate suggestion 提前、CTA 於 publication/promotion 前 fail-closed；release/deploy 另走 gate |
| × 併入 | `DEV-030` | `DEV-CLOUDSQL-DB-001` | 關卡 | target/capacity/apply併入`DEV-032 Gate B`，migration/continuity併入`Gate C` |
| × 併入 | `DEV-031` | `DEV-CLOUDSQL-DB-001-DATA-PARITY` | QA/QC | clean seed/archive/restore/reconciliation保留角色分離QC，統一由`DEV-032 Gate C`派工 |
| ✓ 完成／已發布 | `DEV-032` | `DEV-CLOUDSQL-DB-001-PROD-GATE` | 關卡 | Gate A-E完成；`bb30682c`／`ai-pdm-prod-gh-bb30682c-33729286511`已承接100% production流量，canonical 14/14與authenticated workbench readback通過 |
| × 併入 | `DEV-066` | `SPEC-UX-PDM-WORKBENCH-TOPBAR-001` | 歷史／已整併 | current authority由DEV-087／090／112承接；shared mechanics與歷史evidence保留，不再獨立派工或重跑舊matrix |
| ✓ 117-S1 local implementation complete／12 of 12 PASS／Release gated | `DEV-117` | `DEV-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001` | 交付點 | neutral profile／validator、六階段AI-only workflow、receipt join與aggregate已完成；provider NOT_RUN。正式deploy另受clean main、billing、DEV-010、DEV-116 R02、canonical evidence與獨立GO限制 |
| ✓ Local foundation complete／Tech Lead approved／31 of 31 PASS／116-R gated | `DEV-116` | `DEV-PDM-PRODUCTION-SMOKE-TENANT-ISOLATION-001` | 開發點 | A→B→C依序完成；PG 063 artifact、single audit classifier、side-effect fail-closed、smoke-only badge、六producer＋aggregate與primary invariant PASS；production R01-R04仍NOT_RUN |
| ✓ 完成 | `DEV-115` | `DEV-PDM-QA-GATE-CONVERGENCE-001` | QA基礎設施 | DEV-079 42/42、DEV-080 12/12 current aggregate PASS；primary invariant與cleanup完成 |
| ✓ 完成 | `DEV-079` | `DEV-PDM-DRAWING-READONLY-DRAWER-FULLPAGE-EDITOR-001` | QA/QC | current 42案已封口；production發布只由DEV-032承接 |
| × 併入 | `DEV-080` | `DEV-PDM-STATUS-VISIBILITY-POLICY-001` | QA/QC | current 12案已封口，產品authority併入DEV-087／112，不再獨立計算 |
| × 技術債接受 | `DEV-047` | `DEV-PDM-ERP-BOUNDED-SCHEMA-MIGRATION-001` | 平台治理 | Phase A0證據保存；僅在量測到隔離／合規／維護觸發時重開新DEV |
| × 併入 | `DEV-069` | `DEV-PDM-GCP-PRELAUNCH-COST-OPTIMIZATION-001` | 開發點 | local RD/QC關閉；OAuth/ADC、credentialled plan、live apply與readback由DEV-032統一派工 |
| ✓ 本輪本地範圍已完成／production gate | `DEV-092` | `DEV-PDM-DRAWING-WORK-FILE-SNAPSHOT-CAPA-001` | 開發點 | QA-087-179..186、browser與disposable PostgreSQL均PASS；正式備份兩次rehearsal、production資料修復、cutover與release仍由`DEV-032`另行授權 |
| × future capsule | `DEV-033` | `DEV-STORAGE-COST-001` | 非現行backlog | 保存GCS authority/cost/retention/continuity決策脈絡；已吸收DEV-037，需求出現時另立DEV |
| ✓ 完成 | `DEV-034` | `DEV-IND-007` | 關卡 | disposable local PostgreSQL shadow gate 已通過；正式 Cloud SQL release只走`DEV-032` |
| ✓ 本輪本地範圍已完成 | `DEV-035` | `DEV-CAD-001` | 開發點 | Real A0002 closure 21/21 PASS；production credential／migration／worker deploy／release另走DEV-032 |
| × 停止追蹤 | `DEV-036` | `DEV-SW-001` | 關卡 | 目前無 Add-in 產品路線；保留歷史 ID，未來需新產品決策才恢復 |
| × 併入 | `DEV-037` | `DEV-BACKUP-001` | 關卡 | 併入DEV-033 continuity子關卡；完整PDM file/GCS/offline restore drill不再獨立派工 |
| × 取消 | `DEV-038` | `DEV-FIELD-001` | 關卡 | `HD-9-1` 於 2026-07-14 取消固定五個工作日驗證；不執行、不算通過，且不再是第一版 blocker |
| ✓ 本輪本地範圍已完成 | `DEV-040` | `DEV-PDM-PRODUCTION-SLICE-001` | 交付點 | Phase 1 local product slice 已完成並驗證；正式部署、production smoke、release report 另走 `DEV-032` |

稽核紀錄：2026-08-19曾發現`qc:dev-task-completion-audit`漏讀active`☐ DEV-*`；DEV-035 Phase F已修正parser與runtime completion gate。現行DEV-035只有在real secure provider、probe、exact worker ack與兩個獨立A0002 session同時PASS時才能標記`✓`。`DEV-FIELD-001`仍是cancelled而非evidence passed，production readiness仍須顯示`DEV-PDM-ERP-GOOGLE-CLOUDSQL-001` blocker。

<a id="release-gates"></a>

## 2. 批次發版與正式環境關卡

第一版共用 release gate 已由 `DEV-032` 完成。下列 A-E 保留為本次結案紀錄與未來新release capsule的最低模板，不再表示DEV-032仍active：

- `DEV-032 Gate A`：✓ production provider/env/secret metadata、target與plan review完成。
- `Gate B`：✓ production resource apply/readback完成；原`DEV-030` target/capacity/resource scope已驗收。
- `Gate C`：✓ 53筆／最高056 migration、backup、獨立restore、idempotence與reconciliation完成；原`DEV-031` continuity QC已驗收。
- `Gate D`：✓ immutable zero-traffic candidate、rollback contract與authenticated Level 4完成。
- `Gate E`：✓ zero open P0/P1、Product Owner GO、exact promotion、100% traffic與canonical smoke完成；具名Wave 0／waiver維持退役。
- `DEV-034`：SQLite 到 PostgreSQL 影子遷移已完成本機 disposable gate；正式 Cloud SQL target只走`DEV-032`。
- `DEV-040`：正式領號 / 草稿 production slice；Phase 1 local product slice 已完成並驗證，release/deploy 仍走 `DEV-032`。

使用者已授權本輪依Gate A-E順序執行所有Codex可完成工作；任何delete/replace、USD 240以上估算、target/provenance不一致、migration/restore/rollback/reconciliation/Level 3或4失敗仍須立即停止。Google re-auth、provider/MFA、DNS與必要的authenticated Level 4集中在人類／具登入能力的工作包；不再建立named-user Wave 0工作包。

<a id="parked-scope"></a>

## 3. External Blockers / Parked Scope（外部阻塞與暫停範圍）

這些項目沒有外部證據、高風險確認或 release-gate 指令時，不可交給 RD 直接執行。表格保留原始 task line，讓 `qc:dev-task-evidence-sync` 可以持續稽核已完成 gate 與延後範圍。

| 狀態 | ID | 範圍 | 阻塞原因 / 恢復條件 |
|---|---|---|---|
| [x] | DEV-IND-007 | SQLite to Postgres / Supabase shadow migration | DEV-034 disposable PostgreSQL shadow 26/26與target guard 11/11已通過；正式Cloud SQL target／migration／release只由`DEV-032`承接。 |
| [x] | DEV-CAD-001 | SolidWorks Document Manager native metadata reader | DEV-035 Current Phase已取得real native probe、recognition worker exact-version acknowledgment與A0002兩次可重現observations；2D preview與production release仍不在本DEV。 |
| [ ] | DEV-SW-001（建立日期：2026-06-03） | SolidWorks Add-in real-machine validation | Cancelled as a product route, not evidence-passed. Historical ID retained; a new product decision is required to reopen it. |
| [ ] | DEV-BACKUP-001（建立日期：2026-06-03） | Offline one-way backup and restore drill | Full PDM file/GCS/offline restore drill deferred to Phase 3B/full file readiness; Phase 3A separately requires closed DEV-046 `HD-8-4 / 1A` pre-canary Cloud SQL restore/reconciliation evidence. |
| [x] | DEV-FIELD-001 | Formal field-test evidence | Cancelled by Human Decision `HD-9-1` on 2026-07-14; closed without execution or acceptance evidence and no longer a first-version blocker. |
| [x] | DEV-PDM-ERP-GOOGLE-CLOUDSQL-001 | Live platform and release readiness | DEV-032於2026-09-03完成Gate A-E；production authority為Firebase Hosting → Cloud Run → Cloud SQL PostgreSQL，第一版file workflow維持fail-closed。current source/revision/image、authenticated Level 4、zero P0/P1、rollback、Product Owner GO、exact promotion與canonical smoke均有current evidence；未來release不得重用本次artifact-bound收據。Evidence：`.ai-doc/qc/qc-dev-032-production-release-closure-2026-09-03.md`與`output/qa/dev-032-production-release/final-release-manifest.json`。 |
| [!] | DEV-STORAGE-COST-001（建立日期：2026-06-19） | Future GCS authority/cost/continuity package | Parked with DEV-046 Phase 3B and DEV-037 until Phase 3A is stable and file-workflow scope, inventory, lifecycle policy, cost and recovery ownership are approved. |

保留給 `qc:dev-task-evidence-sync` 的外部證據 checklist：

- [x] 取得 disposable Supabase / Postgres shadow target。
- [x] `npm.cmd run qc:postgres-shadow` 在 disposable target 通過（26/26；target guard 11/11）。
- [x] `P1` 完成035-E implementation：UI安全儲存、real native probe job、test-double activation deny、recognition worker hot apply／exact-version heartbeat與038 additive migration；real runtime PASS仍待QA。
- [x] `P1` 完成035-F：只透過UI且不restart的invalid-key／rotation／revoke／restart persistence／redaction／三viewport evidence。
- [x] `P1` 以A0002代表檔完成file-level／configuration-specific property、中文alias、原始／resolved value與安全diagnostics；real native adapter兩次successor、八欄exact與21/21 completion均PASS。
- [x] `P1` 固定 `製圖=drawn_by_name` drawing-revision metadata字串、`3D圖號(主)=model_root_number` drawing identity evidence；兩者均不查user ID或自動改canonical identity。

<a id="completed-results"></a>

## 4. 已完成任務與證據摘要

[DEV-105、DEV-108、DEV-110、DEV-113、DEV-114 早期變更](https://github.com/jedchang0308-jenfu/AI-PDM/blob/ad77c115058000cbd573d564c2290d3d347ee826/.ai-doc/dev_task.md#L5251-L5341)

完整已完成任務索引：`.ai-doc/archived/completed-dev-index-2026-06.md`；`.ai-doc/archived/completed-dev-index-2026-07.md`。

| ID | 完成狀態 | 目前處理 | 證據摘要 |
|---|---|---|---|
| `DEV-PDM-LIFECYCLE-ACTIONS-001` | Phase 1-6 local/staging implementation and QC evidence are captured; local commit `21bcf16`. | Logical Archive / Protected Evidence. Production/Supabase production cutover remains outside release gate. | Phase 5 unified controlled-history UI/API slice is implemented/QC-checked. Phase 6 local/staging release readiness records production/Supabase production exclusion and user-requested scoped Git/index cleanup. User has authorized scoped Git/index cleanup. Unified controlled history covers released submissions, formal part numbers, formal drawing numbers, and released BOM. Evidence includes `npm.cmd run qc:pdm-lifecycle-controlled-history` 56/56, `npm.cmd run qc:pdm-lifecycle-controlled-history-ui` 30/30, `npm.cmd run qc:pdm-lifecycle-submission-obsolete` 20/20, `npm.cmd run qc:pdm-lifecycle-release-readiness` 47/47, and screenshots `output/playwright/pdm-lifecycle-controlled-history-desktop.png`, `output/playwright/pdm-lifecycle-controlled-history-mobile.png`. |
| `DEV-PDM-CHANGE-CONTROL-001` | Phase 1-5 local implementation completed and QC-captured. | Logical Archive / Protected Evidence; optional follow-up only if PM expands scope. | ADR/SPEC/implementation contract/QA and `scripts/qc-pdm-change-control.mjs`; QC reports for Phase 1, 2, 3, and 4-5; `npm.cmd run qc:pdm-change-control` 50/50; `npx.cmd tsc --noEmit --pretty false`. |
| `DEV-PDM-REVISION-001` | Numeric no-`V` revision policy implemented; manual QA plan prepared. | Closed local package. | Branch `codex/pdm-revision-policy`; commits `8f472d0`, `af08d81`; `qc:master-attachments`, `qc:revision-lifecycle`, `qc:policy-alignment`; QA plan `.ai-doc/qa/qa-pdm-revision-manual-validation-plan-2026-06-22.md`. |
| `DEV-SW-LICENSE-PDM-001` | Company-scoped PDM boundary implemented and committed. | Logical Archive / Protected Evidence because QC scripts reference original package paths. | Supabase staged evidence commit `be333eb` (`DEV-SUPABASE-DB-001 record staging gate B evidence`), scoped SW/PDM commit `6f4dbab` (`DEV-SW-LICENSE-PDM-001 add company-scoped PDM boundary`), PM handoff `.ai-doc/reports/pm/pm-sw-license-pdm-company-git-boundary-handoff-2026-06-18.md`, and `qc:sw-license-pdm-git-boundary`. |
| `DEV-SUPABASE-DB-001-GATE-B` | Staging gate passed for `AI_PDM_STAGING`; smoke write/readback/cleanup and rollback proof captured. | Protected Evidence; parent production/cutover remains deferred. | Approval package, runbook, smoke API matrix, target identity receipt, execution report, QA/QC staging validation, permission seed repair, rule seed repair, migration history policy, rollback readiness, data parity policy. |
| `DEV-SUPABASE-DB-001-GATE-B-STAGING-QA-QC` | QA/QC staging validation passed for `AI_PDM_STAGING`. | Protected Evidence. | QA plan and QC read-only report; zero active smoke residue; production and cutover remain explicitly unapproved. |
| `DEV-SUPABASE-DB-001-GATE-B-PERMISSION-SEED` | Permission repair passed. | Protected Evidence. | `roles=6`, `role_permissions=86`, active priority=1; admin matrix, rule simulator, duplicate check returned HTTP 200. |
| `DEV-SUPABASE-DB-001-GATE-B-RULE-SEED` | Minimal `numbering-rule-v1` seed repair passed. | Protected Evidence. | `numbering_rule_versions=1`; `numbering-rule-v1` exists and is active; write path no longer fails FK. |
| `DEV-SUPABASE-DB-001-MIGRATION-HISTORY` | Migration history policy accepted for staging exception; Supabase CLI is absent locally. | Protected Evidence. | Migration history policy; `qc:supabase-migration-history-policy`; `qc:supabase-runtime-migrations`; `supabase/migrations/manifest.json`. |
| `DEV-SUPABASE-DB-001-ROLLBACK-PROOF` | Rollback readiness prepared and passed after stopping Postgres-mode local process. | Protected Evidence. | `.ai-doc/qa/qa-supabase-runtime-rollback-readiness-plan-2026-06-16.md`; `qc:supabase-runtime-rollback-readiness`; `PDM_DB_PROVIDER=<unset>` and `PDM_POSTGRES_URL=<missing>`. |

## 5. Supabase 受保護證據契約

本節刻意保留 exact evidence names，因為多個 QC scripts 會直接讀取 `dev_task.md`。

Protected QC marker: Production gate; staging GATE-B passed; production/cutover remains unapproved and deferred.

| Evidence / gate | 目前狀態 | QC token or path |
|---|---|---|
| `DEV-SUPABASE-DB-001-GATE-A` | Done for preparation; runtime execution evidence belongs to GATE-B. | `.ai-doc/qa/qa-supabase-runtime-provider-gate-validation-plan-2026-06-16.md`; `qc:supabase-runtime-gate-plan` |
| `DEV-SUPABASE-DB-001-GATE-B` | Staging GATE-B passed for `AI_PDM_STAGING`; production/cutover remains unapproved and deferred. | `.ai-doc/reports/pm/pm-supabase-runtime-gate-b-approval-package-2026-06-16.md`; GATE-B approval package; `qc:supabase-runtime-approval-package` |
| GATE-B execution runbook | GATE-B execution runbook prepared. | `.ai-doc/runbooks/runbook-supabase-runtime-gate-b-2026-06-16.md`; `qc:supabase-runtime-gate-b-runbook` |
| Runtime smoke API matrix | Prepared. | `.ai-doc/qa/qa-supabase-runtime-smoke-api-matrix-2026-06-16.md`; `qc:supabase-runtime-smoke-api-matrix` |
| Runtime smoke auth/session boundary | Prepared. | `.ai-doc/qa/qa-supabase-runtime-smoke-auth-session-boundary-2026-06-16.md`; `qc:supabase-runtime-smoke-auth-session-boundary` |
| Runtime smoke report template | Prepared controlled evidence. | `.ai-doc/reports/qc/qc-supabase-runtime-smoke-report-template-2026-06-16.md`; `qc:supabase-runtime-smoke-report-template` |
| Runtime smoke execution report | Passed; app API write/readback/cleanup and current state captured. | `.ai-doc/reports/qc/qc-supabase-runtime-smoke-report-2026-06-16.md`; `qc:supabase-runtime-smoke-report` |
| GATE-B local pre-approval suite report | Prepared. | `qc:supabase-runtime-gate-b-local-suite-report` |
| GATE-B staging QA/QC validation | QA/QC staging validation passed for `AI_PDM_STAGING`; No production access. No production cutover. | `.ai-doc/qa/qa-supabase-gate-b-staging-validation-plan-2026-06-18.md`; `.ai-doc/reports/qc/qc-supabase-gate-b-staging-validation-report-2026-06-18.md` |
| Target identity receipt template and user-provided receipt | Recorded; target is `AI_PDM_STAGING`; no production/cutover approval. | `.ai-doc/reports/qc/qc-supabase-target-identity-receipt-template-2026-06-16.md`; `.ai-doc/reports/qc/qc-supabase-target-identity-receipt-2026-06-17.md`; `qc:supabase-target-identity-receipt` |
| Runtime rollback readiness | Rollback readiness prepared and passed. | `.ai-doc/qa/qa-supabase-runtime-rollback-readiness-plan-2026-06-16.md`; `qc:supabase-runtime-rollback-readiness` |
| Data parity policy | `DEV-SUPABASE-DB-001-DATA-PARITY` policy prepared; execution not approved. | `.ai-doc/qa/qa-supabase-data-parity-policy-2026-06-16.md`; `qc:supabase-data-parity-policy` |
| Current Supabase change impact audit | Current Supabase change impact audit is prepared as local evidence. | `.ai-doc/qa/qa-supabase-current-change-impact-audit-2026-06-16.md`; `qc:supabase-current-change-impact` |

QC 要求保留的 Supabase stop wording：

- Production target setup or production cutover is not approved.
- Cost-incurring actions are not approved.
- No repository file contains runtime secrets.
- Service role, secret keys, database passwords, and pooler URLs must never be exposed through `NEXT_PUBLIC_*`.

## 6. 驗證契約

此 control board 的靜態檢查：

- `git diff --check -- .ai-doc/dev_task.md .ai-doc/documentation_map.md .ai-doc/archived`
- Search all `DEV-` IDs and confirm unfinished IDs remain in this file.
- Confirm moved or logically archived evidence has no broken active link.

主要 QC 指令：

- `npm.cmd run qc:dev-task-evidence-sync`
- `npm.cmd run qc:dev-task-completion-audit`
- `npm.cmd run qc:pdm-lifecycle-release-readiness`
- `npm.cmd run qc:sw-license-pdm-git-boundary`
- `npm.cmd run qc:supabase-runtime-local-readiness` only when Supabase runtime docs are touched or as regression evidence.

已知限制：

- `qc:pdm-lifecycle-actions-git-boundary` is a historical pre-commit boundary script. After the lifecycle package was closed in commit `21bcf16`, it can fail because it still expects lifecycle candidate files to be present in staged, unstaged, or untracked changes. Treat `qc:pdm-lifecycle-release-readiness` plus commit `21bcf16` as the current closed-package evidence unless the boundary script is explicitly updated.

## 7. 停止條件

- Do not mark documentation restructuring as product Done.
- Do not delete unfinished tasks or move them only to archive.
- Do not physically move protected evidence while QC scripts still reference hardcoded paths.
- Do not execute blocked, deferred, parked, production, cutover, migration, data parity, or external-service scopes without a matching execution boundary, high-risk confirmation, or release gate.
- Do not stage unrelated dirty files.

<a id="dev-127-platform-super-admin-pdm-consumer"></a>

## DEV-127：平台超級管理員的 AI-PDM consumer 契約

2026-12-01 全能力修訂：AI-PDM 本機 RD source 已加入固定行政定義 v2
(`ai-pdm.administration.2026-12-01.v2`、SHA-256
`cb5faa69f9adf0055f0ee9fb2dd72840a94823d18a802ff8f6b8654355e630e4`)；
只有 OrgMaster 精確 v2 app-admin grant 可取得 AI-PDM 全部應用能力。舊 v1 grant 沿原
11 項能力相容，其他身分、scope、session/epoch、狀態和資料 guard 保留。
本機原切片 focused 7 檔 75/75、typecheck、ESLint、隔離 build PASS；
後續補正常矩陣 DOM 與同一 session 撤權 smoke：6 檔 76/76 PASS。
撤權後矩陣清除並提示重新登入；DEV-127 disposable PostgreSQL 原 native
session/expiry fence 14 項 PASS，producer 為 SYNTHETIC_CONTRACT、未觸及 persistent DB。
未執行 provider
definition 發布/readback、grant 換發、真人 UI 或正式發布。見
[DEV-127 當日修訂](specs/DEV-127-platform-super-admin-consumer-contract.md#2026-12-01-管理員全能力-consumer-修訂本機-rd)。

2026-11-10 final：改採[行政權限 v2 consumer](specs/DEV-127-platform-super-admin-consumer-contract.md#0-行政權限-v2-consumer-契約2026-11-08優先於本文舊流程)。PR #601 已 protected merge 為 `main@f219f4c623ede6683b90438f55d4f6ef7fe1a062`，merge-head run `42820777771` 成功。地端 loopback correction 僅作用於 development local-sandbox request/session helper，外部／偽造 Host 仍拒絕；沒有 production app executable delta，因此正式 `ai-pdm-prod-a0a313a8ab4e` 維持服務、不重建或切換 revision。exact candidate authenticated cold start 已完成；既有真人 AAL1、中文姓名及未變的 app-admin／UI 證據依契約重用，不再要求相同登入或完整 A01–A08 重播。PDM administrative definition 與 dynamic business catalog 分離，授權只讀 OrgMaster exact app-admin projection，不自動升級既有角色，不新增財務業務權限。

2026-11-09 credential authority amendment：跨 owner candidate smoke 由 Platform 作唯一人類核身與 credential issuance authority；人類只需一次 Platform AAL1，AI-PDM 消費既有 immutable receipt `jenfu.dev012.firebase-identity-readback.v1`，並保留 AI-PDM owner-specific numeric Secret、GitHub environment secret、兩個 candidate-smoke Workflow version binding 與 owner receipt。完整分界見[DEV-121 契約](specs/DEV-121-target-authorization-boundary.md#platform-smoke-credential-authority)及[DEV-127 §0](specs/DEV-127-platform-super-admin-consumer-contract.md#0-行政權限-v2-consumer-契約2026-11-08優先於本文舊流程)。此為文件契約更新；AI-PDM producer 尚未改碼，不代表新流程已實作或驗收。

本輪正式首敗在 product build／migration／candidate 前停止：affected-slice main CI 正確跳過未受影響的 Windows worker，但 owner workflow 仍跨 run 強制下載 same-SHA installer artifact。修正收斂為同一 owner run 的隔離 Windows job直接建置／驗證 exact-source installer並交接給 production build；移除 `actions:read` 與跨 run 查找，不變更 installer source binding、AAL、管理授權、資料、IAM／Secret或正式流量。

OrgMaster047 typed Principal readers 歷史 checkpoint：consumer source已實作，provider先發布、consumer後部署；127 focused tests與PG18.4真consumer fixture通過，當時未取得該 source 的正式 CPU／capacity PASS。現行 protected source／release 以上述 current 為準。見[DEV127 §8.7](specs/DEV-127-platform-super-admin-consumer-contract.md#dev127-scoped-principal-readers)。

來源：`JENFU/DEV-022#pdm-administration`。狀態 `SOURCE_MERGED / LOCAL_ACCEPTED / PRODUCTION_NOT_AFFECTED`。現行受保護來源為 `main@f219f4c623ede6683b90438f55d4f6ef7fe1a062`；正式 `ai-pdm-prod-a0a313a8ab4e` 維持服務。本輪 local loopback normalization 已完成 PR、required CI 與 authenticated local cold start；它不影響 production runtime，故不執行 owner release。未變的本人 app-admin／UI 與 deny-path 證據重用，不以重複登入增加驗收負擔。

[管理資格契約與分版證據](specs/DEV-127-platform-super-admin-consumer-contract.md)及[QA狀態](qa/DEV-127-platform-super-admin-verification-status.md)。現行 main 的 `DEV-012 Isolated PostgreSQL Cutover` 與 `Production Slice QC` 均成功；PR571／572、CI42130771577及較早SQL component42120180413保留原source／nonce／skipped界線，不改綁現行 source。

歷史 release `REL-AIPDM-DEV127-20261106-002`／workflow42155111795 的 gen368、operation source DENIED、catalog Job 未執行與 rollback fence 保留作 attempt 紀錄；它們不是現行待部署狀態。現行受保護 `main@fca2a6a`、正式 `ai-pdm-prod-a0a313a8ab4e`（100%）及地端1020同 source 已就緒；剩餘是指定本人兩環境 fresh session、exact app-admin/UI 與 business-write deny 的正常讀回。local-only091–095／097不入formal profile；自由DB URL commit仍在connect前拒絕。

Runner corrective source（歷史自查與已完成交付）：own standalone artifact CLI只接受immutable own source-lock，重算clean tree／profile／manifest並provider驗protected merged main及兩required CI；共用createBuild的lookup／bounded fence／unknown readback保留app installer gate與原runtime／SQL。原mock10例、focused53例及affected CI-profile318例各保留原來源與分母；當時未build／apply的狀態不作目前待辦。PR572 review／protected merge／required CI與後續normal Cloud Build／85-address Job image rotation均已完成，實際provenance見spec§8.4–§8.4.1，不重播已完成rotation。

下一步：收斂PR575 typed source writer的review／required CI／protected merge，再以新source／新capsule走normal owner attempt；既有gate計算artifact reuse／build、runner compatibility與已套ledger replay，不重播原096或已完成rotation，不偽造舊workflowSHA。primary-local另由各owner提供OrgMaster 044/045及三個versioned contract ACL證據，再以clean merged source和同profile重做readonly plan，接原atomic install／catalog CAS；本source切片沒有執行primary或正式provider寫入。驗收固定同一Google個人帳號`jedchang0308@jenfu.com.tw`／張仕杰`JFS0005`，地端與production都需真AAL1最低、保留有效AAL2、正常Platform root/admin及PDM app-admin UI；legacy相容、business-write拒絕、圖號及policy create/save/apply/reload、中文名/reload分母不縮減。
