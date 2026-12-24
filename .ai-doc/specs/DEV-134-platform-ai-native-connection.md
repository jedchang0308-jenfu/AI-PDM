# DEV-134：AI-PDM 本人同權 AI 接入

## DEV-023 P1-3 版本核對（隔離候選）

Platform #416 由 `describe.checkedInvoke` 判斷能否使用 `POST /api/ai/v1/invoke-checked`。既有五條路徑保留。新入口先驗 Platform workload、原生連線、本人可見性、版本及操作類型，命令仍沿原回執，工作台兩個交易階段均以當下權限為準。操作結構可共用，本人清單不共用。隱藏操作名稱不列入回應的 coverage，完整盤點保留於站內。

沿 `node scripts/dev134-test-postgres.mjs` 驗合成身分與一次性原生 PG，含簽名 HTTP、版本及類型漂移、禁用、權限變化、原生撤銷、附件及命令防重。原生分派效果使用測試替身。跨站驗收由 Platform 統整，未正式發布。

本切片保留 6986116b 的原目錄 304 路徑、349 方法、170 可分派操作及 3 項上傳傳輸。生成器排除 AI 入口，原目錄重建會得到 325 路徑、375 方法、194 可分派操作，既有 170 項均保留同類型。新增 24 項須逐項驗收後另行接入，目錄一致性檢查尚未通過。

2026-12-15 正式接線續作（僅 `JENFU/DEV-023`，不改同號工作台任務）：使用者已直接授權四個業務系統接上 AI 並部署正式環境，另允許 AI-PDM 經敏感資料排除後走公開 PR／受保護主線。本節與歷史證據中的 public export hold／停發布狀態已由新授權取代；本輪仍依主控協調，完成 PR／CI 後暫停 merge 與正式寫入。原 DEV-023 branch 保留，交付使用從最新 main 建立的乾淨 `codex/dev023-pdm-ai-production`，不公開舊私有驗收歷史、ignored 資料或憑證。

正式 appKey `ai_pdm`、wire `jenfu.ai-app.v1`、environment `production`；origin／OIDC audience 固定 `https://ai-pdm-prod-9536592944.asia-east1.run.app`，反向 handoff 使用 app 自身 workload 身分，目的為 `https://jenfu-platform-prod-9536592944.asia-east1.run.app`。Platform caller 沿既有 native OIDC exact subject `101029748006912113815`／service email，未新增 SA、IAM、Secret 或 credential。正式 runtime SA 為 `aipdm-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com`，只讀 provider metadata 得 numeric subject `103071522732370836810`，供主控同一契約註冊核對；不用本人 credential 或合成人員取代正式 Principal。

正式 profile 增加五個固定非秘密 AI env，須 native permission snapshot 與兩筆 AI migration 同時存在才允許啟用。先前已驗 source 檔名 `112_dev134_ai_app_sessions.sql`／`113_dev134_native_catalog_consumer_acl.sql` 保持原 bytes，native ledger 以既有映射記 `116／117`，避免和 main 的 `112` BOM／`113` login-state 衝突；前 55 筆與歷史 receipt 相容仍由原生執行器驗證。新增 schema 為 additive，舊 runtime 環境不強加 AI flags；既有 rollback／撤權／CAS／原 operationId readback 規則不變。

隔離接線沿 owner initializer／`localhost:12025`。本輪新 shared PG 是 `127.0.0.1:65354/jenfu_local_dev023`，用獨立 `DEV134_TASK_DIR` 保留新環境 receipt；不沿舊 `57075` signer／資料／owner 交接。新環境的 Platform-owned PDM catalog placeholder 已有 Org grants view 依賴，原 producer 必須先正常交接 view／schema owner；PDM 只採納已屬自身 migrator、exact source hash 相符且唯一的 placeholder，沿 055 原位替換保留 OID，不 DROP／rename／CASCADE，不套用舊 exact-target 授權。正常測試資料與 key 僅存 ignored task 目錄，不提交。

## 2026-12-14 主線對齊

整合 4f73c20d6。v4 以 304 條路由、349 個方法為分母，170 個可用，179 個待接或原生未開放。新增組裝 BOM 清單沿原生 query 與 nextCursor。local host 登入、內部 publication 和 Windows service report 均不列入業務工具。
主線保留資料庫版本 112–115。DEV-134 兩份既有 SQL 保持原始路徑與內容，候選發布清單依序使用 116、117。未套用資料庫或變更舊收據。原本地依賴連結在 Turbopack 根目錄外，改用 Webpack 驗證建置。原先真實 HTTP 與跨系統證據僅限當時版本。

Cross-reference：`JENFU/DEV-023`。來源為 Platform owner 的 `contracts/ai-app/v1/README.md`，wire version `jenfu.ai-app.v1`、appKey `ai_pdm`。本任務停在發布前；不 merge、不發布、不寫正式業務資料、不擴張 IAM／Secret／billing。

正常入口的 native handler、Principal snapshot、公司／資源／附件能力、資料狀態及版本 CAS 是唯一判權與業務實作。新增五個 `/api/ai/v1` 入口：`sessions`、`describe`、`invoke`、`operations/readback`、`connections/revoke`。不接受 caller 提供的 Principal/email；工具 OAuth token 不交給 App。一般操作只用本機 native session snapshot，既有中央撤權／全域登出／停用會使該 session 失效。

Native API 全量分母由 `scripts/dev134-build-ai-native-catalog.mjs` 從本 repo route exports 產生，保留現行、legacy/retired、service、model-proxy 的狀態。`config/ai-app/native-catalog.v1.json` 是逐操作清單；available 表示接入了原生 handler，不能單憑此狀態宣稱資料或真人驗收 PASS。未提供能力的使用者看不到該操作描述，invoke 仍由原生 handler 作最終 resource/action 決定。舊 Principal 本來不可用的 API 以 pending 保留，不恢復 legacy email/UID 授權，也不把 pending 當作空結果。

完整資料範圍包含正常 native 圖料工作台、精確圖／料號、草稿與正式狀態、版次及歷史、關聯矩陣、審核、技轉包、附件、預覽與 CAD 原檔，以及原生管理操作；實際接入與驗證狀態仍以逐操作清單為準。結果保留 native DTO，另提供穩定 ID、native 來源 URL、資料時間／版次與完整性。圖／料清單在受信任的 in-process AI request 讀取全部 native 範圍後按 1–200 筆分頁；一般瀏覽器清單維持原行為。工作台逐次讀取原生 1–100 groups/page，以 completeness.nextCursor 持續取齊，不再聚合後施加 100 頁／8 MiB 上限。持久 cursor 綁 session、Principal、operation/input，期限不超過 session 或每次續頁後五分鐘；每頁重驗 native 權限與 app 自有業務 tuple 的 server-only MVCC stamp，資料漂移回 cursor_stale，須重新查詢。stamp 不對工具揭露資料值、隱藏 ID 或筆數，也不查上游；此方案保守地拒絕任何相關 app 業務變更，不假裝跨變更仍是同一快照。

附件 input 使用原生 path／query，並指定 action preview/download。原生 file-assets preview 能力和 download 能力分開，preview 不自動退回原檔。原檔／預覽以最多 1 MiB 的 MIME/base64 區塊與 session-bound cursor 取齊，每段重新執行 native 權限及整檔 SHA256；沒有 8 MiB 的整檔上限。ZIP 原檔下載不假裝預覽。命令提供 UUID operationId，固定產生 native idempotency key；receipt、native DB effect 與 result 同交易，禁止 adapter 自動重播 serialization 失敗。原操作 readback 只回本人狀態，不執行命令、不洩露過期業務 payload；要讀最新紀錄用 native query。

大型原生 multipart 使用三個額外 transport controls，不增加原生業務操作分母：先呼叫 transport.files.begin，固定原 businessOperationId、原生命令及 path/query/form、檔名／類型／大小／SHA256；再以 transport.files.append 依 offset 傳送最多 1 MiB decoded 的區塊。每個 begin/append 自有 operationId，重送沿原 ID；begin 回應遺失先用 operations/readback，再以 transport.files.status 的 stagingOperationId 取回 uploadId。status 僅回本人進度，staged 不代表業務已提交或整檔已通過驗證。最後沿原生命令與原 businessOperationId，送原 input、正常 CAS headers 與 files:[{uploadId}]；完整性驗證後才組成原生 FormData，由原 handler 判權、類型／大小、CAS 與狀態，無新增 AI 檔案大小上限。主檔附件仍用原生 upload policy（預設 50 MiB），其他路徑沿各自原生限制。

暫存資料使用既有 app-private query_pages，不新增 migration／provider／IAM。manifest 綁 Principal、原生命令、原 businessOperationId 與 target hash，期限不超過建立時 session；同 Principal 新 session 仍須通過當前原生權限。不同 owner／intent、不連續 offset、未齊或 SHA 不符拒絕。原生命令成功後同 receipt 交易清除暫存 chunk payload；過期傳輸 cache 以有界批次清除，不碰業務資料或普通 query snapshot。原命令重送重新查核 native resource，權限內容一致而僅來源版次更新可回原結果；權限內容改變則 operation_unknown，要求 readback／最新 native query，絕不重寫業務。私有 replay 權限摘要不出現在回應。

單連線撤銷以 PostgreSQL connection/generation row lock 與持久 tombstone 實作，等待已取得 barrier 的在途交易，再標記對應 native sessions revoked。延遲交接拒絕；另一工具、瀏覽器 session 不受該單連線撤銷影響。中央改權仍依既有 DEV-015 先撤再發布。

原生模型代理端點列為 pending，避免這條外部工具路徑代呼公司付費模型；Codex／Antigravity 用自己的登入方案。這不限制一般業務讀寫或額外要求 AI 同意。

## 本機交接

本機 canonical origin `http://localhost:12025`，listen `127.0.0.1`；Platform `12023`。保留 DEV-021 既有 runtime。入口：

```powershell
$env:DEV134_PLATFORM_PRIVATE_RECORD='<Platform owner 本次 disposable private.json 絕對路徑>'
node scripts/dev134-ai-app-postgres.mjs --start
```

Initializer 驗 private record format、exact database `jenfu_local_dev023`、loopback/port、live data_directory，僅初始化 AI-PDM schema；已有未知 owner schema 拒絕，逐 migration checkpoint 可安全續跑。私有 runtime key、DB URL、transport keys 僅存在 `.tmp/dev134-integration`／process env，不提交、不輸出。原生 schema 包含 production profile 的現行 native migrations，再套本次 forward-only 112；這是 disposable 證據，不是正式 migration 或發布證明。

這次 shared fixture 的原始 placeholder 由 Org lifecycle fixture 373–384 建立，owner 為 Platform。原審查拒絕保留；之後使用者直接回答「授權本次 disposable owner 交接」，本次 exact target 的授權、原 placeholder hash、old/new owner 與 readback 存於 task-owned `.tmp/dev134-integration`，不把此授權套用到其他環境。

## 驗證與尚待驗項

2026-12-04 RD 自查：focused 9 files／55 tests PASS；獨立 native PostgreSQL 8/8 PASS，包含原生 104 真函式、signed HTTP central-revoke/readback、持久 barrier、在途等待、同事件穩定 receipt、舊／延遲 session 拒絕、另一 Principal 保留，以及 pool=1 的唯讀查詢／讀取中撤權不得回傳或保存 cursor。每次隔離 cluster 均已停止、移除且 port 釋放。原生共用 guard／handoff／revocation／DB regression 7 files／62 tests 的未變行為證據仍適用；各批分母有重疊，不相加。

共用 disposable 的原生 admission 實讀 CEO `role-application-system-admin`，definition v2/hash 與中央正常任用一致；普通員工為 Org 正常發布的 `role-rd`，native／AI 料件查詢一致，帳號管理雙入口均拒絕。首次 ordinary 新 admission 前的原生 session metadata 為空；這次首次任用不作 scoped 撤權 PASS。本人真 Google、實際 Codex／Antigravity、正式與三入口人工驗收仍由 Platform 主控接續，合成 fixture 不替代真人。

Owner parity 已實測正常圖料清單、canonical 工作台及 detail／歷史、關聯矩陣、完整 9,437,215 bytes 合成 STEP 原檔的分段 SHA256，以及原生命令 create/update/CAS/同 operationId 重送/readback/cancel。合成 STEP 是傳輸試件，不代表 CAD 幾何有效性。完整 browser context 測試使用本任務獨立的 headless Edge，實際套用原生 Set-Cookie，證明 localhost:12025／1020 intent/session/cancel/logout 互不覆寫；未操作使用者瀏覽器。

同切片修正：113 恢復 OrgMaster 原 definer 對 PDM v1 catalog 的最小 SELECT；native application_system_admin 納入既有料件非本人編輯範圍；共用 dev087 parser 的 CAS/contract headers 納入描述；create receipt 以持久 effect ID 重新 native 查權。工作台原生 READ ONLY 快照先完成並釋放唯一連線，再於 AI metadata transaction 重驗 session／generation、保存 cursor 並回傳，避免 pool=1 自鎖；commands 的原子交易與 revoke barrier 不變。一般操作不新增上游查權。

Native central-revoke 為 `/api/internal/pdm-session-revocation/v1` 及 `/readback`；local 僅在 nondeployed development／loopback 使用共用 exact Platform Ed25519 proof。正式 exact OIDC 契約不變，PDM 不另合成 Google provider label、不新增 Org registry admission。Platform 原 producer／consumer 保有該 typed workload registry 責任。

本次 task-local signer 因主控誤讀舊 runtime.json 而意外進工具輸出，已停止 task runtime、輪換並刪除舊 secret 檔，沒有 previous-key grace；舊簽章於其有效期內驗證仍拒絕。新值僅保存在 ignored `.tmp/dev134-integration/session.private.json`；安全 `runtime-owner.json` 僅含 PID／port／時間／用途。不要輸出或提交 private 檔。

覆蓋分母仍為 299 routes／343 methods。v3 按 exported HTTP method、實際 named import／local helper／domain service 呼叫鏈及先行 guard 產生 nativeSupport，取代全檔 Principal／RETIRED regex。原 119 方法的 d0b 靜態核對為 A98（95 原生 503、3 退役 410）、B19 個原生 Principal 業務入口、另 2 公開 feature/status metadata、C0；C0 僅指該批呼叫鏈已釐清，不是全量動態驗收。B19 已接入原 handler。part-number-drafts POST 的前置 legacy guard 仍優先阻擋，lifecycle obsolete-requests 缺原生 route policy 仍 503，未遷移 A98。

同檔 method 誤標另修正 6 條原 available（邀請 GET／POST／PATCH、舊審核明細 GET、退役圖號附件 POST、月稽核報表 POST）；保留原生拒絕，不恢復舊授權。管理辦法 GET、歷史送審 GET 原被同檔 PUT／POST 的退役 regex 誤傷，亦沿現有 Principal native GET 接入，原 PUT／POST 繼續退役。現為 169 available 原生 handler（154+19-6+2），另有 3 transport controls；174 pending 分為 100 原生拒絕（98 legacy guard 503、1 enrollment required、1 缺 command route policy 503）、17 retired、52 service/auth lifecycle、3 公司模型代理、2 非業務 metadata。metadata2 不成為模型業務工具，也不算 Principal 同權證明。描述版次 ai-pdm.native.2026-12-04.v3、wire v1 不變。逐項理由及來源鏈見 `config/ai-app/native-catalog.v1.json`。不把 handler 接入、空資料、拒絕或靜態分類當作全資料／真人 PASS。

可探索性沿原 exported DTO／parser 產生 inputContract：path 參數除了子欄位 required，外層亦 required path；body/query/form/headers 提供型別、已知 enum／必填及原生 read context。圖面進版直接描述 DrawingRevisionCreateSelection 的兩個互斥 variant；料件 payload 的型別／enum 來自 PartChangePayload、必填來自 validatePartChangePayload；file-assets 的 context enum 來自 PDM_FILE_READ_CONTEXTS。複雜文件保留原生 GET 的 document/payload shape，不推導 actor/company 或另造權限。工作台 limit/filter/sort、歷史送審 offset、附件 contextId/bindingId、multipart field 與分段／暫存流程均可從 describe 取得。未知的深層原生業務值仍以對應 GET shape 及原生 parser 為準，不將推導當成新的驗證器。

dev087 CAS 明確說明 AI 回應中的 data.data.rowVersion（work）、data.data.row.rowVersion（detail）或 data.data.groups[].rows[].rowVersion（list），以及 data.meta.contractToken。x-pdm-workbench-contract 必須是本人／公司正常 read 回傳的 signed token（原生 15 分鐘期限）；dev087-canonical-workbench-v2 是 payload version，不能當 header 常數。矩陣另使用 native matrixEtag。原 native binary ETag 僅投影為附件 data.etag，不轉送 Cookie／認證 headers。原 guard、版本 CAS、operationId／receipt 與 native payload 驗證不變。

v3 focused 證據包含：B19／先行 guard／同檔 method／metadata／export 分類回歸；實際 native CEO／員工查詢與 allow/deny；CSV 32-byte 續段完整 SHA；30 個真 command handler 的不存在資源／parser／deny 對照；正常 root-part command 以原 operationId 提交、native／AI 去重與 committed readback（保留 disposable Z9134-P02）；代表性 schema 正反與正常 CAS lifecycle，只從正常 read 取得 rowVersion/token，驗缺 If-Match／錯型別／stale CAS 拒絕並正常 cancel。這些只證明所列 fixture／邊界；當時未驗的 recognition／transfer 正向鏈另見下節，完整業務資料與真人兩客戶端仍非全量 PASS。原命令 negative fixtures 不觸發模型；recognition amendment 沿原 source reuse 分支（session_purpose=amendment）不排新的辨識 job。沒有代呼公司模型或付費生成。

### 人工辨識修訂與技轉正向續驗（2026-12-05）

2026-12-06 附件 MCP 探索差額：原普通員工 live describe 為 115 項且缺 file-assets GET，CEO 172 項包含；原生／直接 invoke 可讀，但 MCP lookup 在 app dispatch 前回 not_found。原因是 discovery 把多 discriminator 原生替代分支中的 approval-evidence 權限當成整個端點資格，忽略 existing_path／authenticated_domain 資源分支。現按原生 OR 語意曝光這些分支的可呼叫 schema，具體 resource/context/preview/download 仍由原 handler 判權；不新增 AI 白名單、角色或其他 null-policy 限制。focused 回歸及 public describe→lookup→invoke 已驗 ordinary 工具可見、CEO 保留、explicit-only 管理權限仍不開放，deleted／無審核權 approval-evidence context 仍由 native 拒絕；原 live MCP 失敗保留，修後共享 SHA 證據由 Platform 自有 signer 續驗。

同一 disposable PG 的獨立 `dev134-positive-*` fixture，不改首題／scoped／大檔既有資料。正常 CEO 與普通員工 admission 沿原 Org 任用；沒有假造 Principal／permission／command／transaction。fixture 的起點是明示人工合成的既有 formalized 辨識證據，不是 OCR／CAD／模型成功證明。測試程序正常啟用原有 recognition／unified drawing workbench／number lifecycle 旗標；不呼叫模型、worker、cloud storage 或正式資料。

技轉以正式料件為範圍，native-first 與 AI-first 兩條獨立鏈實際完成建立、送審、撤回、重新送審、核准、發布（各一正式項、無 draft workspace）；CAS stale 拒絕、原 operationId committed readback 與重播無第二筆效果。普通員工 submit／withdraw／decide／publish 均與原生一致拒絕。approval decision 的原生 detail GET 仍不可用，因此原契約的結果重播回 `operation_unknown`，沿 operations/readback 確認 committed，不重新執行寫入；不把此情況宣稱可重播完整業務 payload。證據 `positive-lifecycle-e9db28e1-9e83-45ae-ac7f-13e8d10ba4ef.json` 的兩個 transfer scope PASS；該檔後續 recognition 失敗保留，不標整檔 PASS。

辨識實際完成 amendment → decisions／commit → 再 amendment／decisions／write-impact／formalize → part-work handoff（create）→ ordinary handoff（update）→ 新 amendment／cancel。native-first／AI-first 同等效果：正式材質 SUS430，CEO handoff 工作材質 SUS304，後續 ordinary 正常更新為 SUS316；新工作與正式資料分離。每個 outbox command 沿原 operationId 比對 native receipt、AI readback／重播；普通 PATCH 決策原生沒有冪等 receipt，依原 CAS 執行，AI lane 由 AI 原 operationId 保證重播不再次套用。原生 `rd` 明確有非本人編輯範圍，故辨識 amendment／handoff 是允許，不能假稱員工必須被拒。技轉拒絕證據與這些允許並存。

續驗發現並修正原生候選 ID 遞代膨脹：原先 successor session ID 與 parent candidate ID 串接，每代增加 81 字元，兩代可超過 parser 原限 200。新候選使用 company／successor session／parent candidate 的固定長度 SHA256 identity，候選與觀察關聯採同一對映，仍在原 create-session transaction；不改舊 ID、不改 guard／角色／migration。真 native 鏈已核 81 字元舊來源與正常 UUID 來源的連續多代、原觀察 ID／內容一致；原 162 字元來源保留，正常 cancel 243 字元失敗子版本後以新 intent 成功建立 96 字元 successor、decisions／commit，未重寫歷史。focused identity 回歸另涵蓋 UUID／81／162 各連續 20 代與跨 company／session／candidate 唯一性。

辨識完整 scope 與舊 fixture 復原證據 `positive-lifecycle-a8993f58-42b2-496c-8d43-2b160e91ebf0.json`；正常 UUID 原生來源的觀察繼承另以本次 `positive-lifecycle-*` 安全收據及 source-hash manifest 綁定。最早 fixture search_path／Principal FK／feature flag、replay flag 比較與 ordinary 權限假設失敗均保留；未知結果先 readback，不直接重寫。這輪只補受影響辨識鏈、focused／type／lint／catalog／DB-boundary；既有 transfer、55／8、大檔及 512 schema consumer 證據沿用。完整業務變體、模型／CAD 解析、真人與雙客戶端驗收仍不因此成為 PASS。

第二切片受影響回歸：獨立 disposable PG 驗 lost-begin/status 恢復、逐 chunk 原 operationId、錯 owner／intent、不完整與 SHA 不符拒絕、完整暫存清除／原命令 readback、同權限新來源版次 replay、不同權限拒絕，以及 121 頁、總量超過 8 MiB 的工作台取齊／來源漂移與他 session 拒絕。共用 disposable 的 v1 signed HTTP 另實測 9,437,215 bytes 原生 multipart finalize、同 operationId 不重寫及 normal cancel。原 HTTP 測試 fixture 缺 required search_path 的首失敗保留；先 readback 證明原 main 無 effect，再補齊與 runtime 相同 fixture 前提並沿原 ID 續作通過。未重跑不受影響的 baseline 8/8 或 55 tests。

App typecheck、scoped ESLint、generated catalog --check、DB boundary（48 governed files）與選定 planner／release-core／database／authorization 檢查通過。首次有效失敗（fixture 綁定／狀態／row key、舊 migration count、CAS header、RO snapshot、pool 邊界等）及後續收據保留於工具紀錄與 ignored task evidence，不覆寫成 PASS。選定 runner 的不可相容 sandbox preflight 為 NOT_RUN，已沿正常 sandbox 核准在可用 host 執行。

Migration 112／113 追加到原 profile 第 52／53 筆，source/applied SHA256 封裝核對並保留前 51 筆與歷史 51 相容性；僅為 source preparation。本機 build 被 res unknown-build 最小 25 GiB 預留阻擋，未執行或改 policy 繞過；原單次風險問題未重問。GitHub remote 經 provider metadata 確認 public，依保密限制沒有公開 push／draft PR／PDM required CI；沒有 merge、發布、正式資料寫入或 IAM／Secret／billing 擴張。私有 harness exact-source build 另記來源與結果，不代替 PDM required CI 或正式驗收。

安全證據在 ignored `.tmp/dev134-integration`：`owner-receipt.json`、`administration-definition-readback.json`、`business-fixture-readback.json`、`native-ceo-grant-after-publication.json`、`native-owner-parity.latest.json`、native central-revoke／rotation／transport receipts，以及 pending-principal-classification-d0b1ba082c3d、method-native-*、schema-native-cas-*。最新 runtime 來源／PID／port 以不含 secret 的 runtime-owner.json／owner-ready 收據為準。v3 在本任務既有隔離 worktree 續作，當前真用途另正常 ensure session；不復活已 ended 的舊 session 作清理資格。原工作樹／12025 保持 d0b 至候選完成後一次受控切換；只清理由本 owner 驗明的程序／worktree／junction，保留原 fixture 與其他工作樹，closeout 原 native failure 仍保留不繞過。公開 remote 禁止 source push。d0b 的 private harness exact-source build 已 PASS（Platform run47352408794），僅覆蓋 d0b；v3 另交 tracked-only base/candidate/tree/patch hash 與 manifest 給同一 private build，結果前保持 NOT_RUN，不冒稱 PDM required CI 或 release PASS。
