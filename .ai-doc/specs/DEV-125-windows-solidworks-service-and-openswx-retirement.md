# DEV-125：Windows SolidWorks 解析服務與 OpenSWX 退役

2026-12-11 後續開發見 [DEV-121 一次登入，一份權限](DEV-121-login-session-permissions-and-background-jobs.md)。個人裝置的心跳與空領取改以裝置驗身，使用者工作依發起登入的快照執行。下列逐次查 OrgMaster 的契約記錄既有行為，增量待實作。

> **2026-11-27 架構後續。**以下個人裝置的登錄與單一 Principal 契約繼續適用於個人裝置。[DEV-131](DEV-131-shared-windows-cad-parser.md) 是公司指定共用主機模式的目標契約，取代本文件原先排除共用主機的部署選擇。匿名、固定帳號及跨裝置共用憑證的禁止條件同樣適用於共用主機。

狀態：`CLOSED_BY_SCOPE_DECISION / RELEASED_PDF_PREVIEW_PASS / 125-C_OPENSWX_EXIT_COMPLETE`。`.1405` 安裝與 Google 自助連結已由使用者在正式環境完成；外部 Chrome PDF 預覽 corrective 已發布並記錄 PASS。使用者明確決定不再執行三角色、原生三格式、Windows lifecycle／撤權／離線及 redaction 正式驗證，這些維持 `NOT_EXECUTED_NOT_PASS`，不阻擋本任務結案。§3～9 保留資料／API／架構契約，§11.6～11.14 保留歷史收據及首敗，最新結案處置見 §11.15。

> **2026-10-28 取代聲明：**本次使用者定案完整取代 PR #533 草案的匿名 worker、固定 `windows-parser` 身分、共用 API key、任何可連線 caller 可下載 CAD／取得 Document Manager key／claim／complete，以及「使用者已接受匿名風險」等敘述。使用者從未授權匿名開放。所有 Windows 解析請求必須來自公司 Google SSO 自助連結後建立的單機、單一 Principal、可撤銷裝置身分；無此身分一律拒絕。PR #533 未完成 merge 不得成為實作或發布來源。

前次 `.1400` 覆蓋安裝失敗並由使用者中止；當次最後讀回 registry `.1393`、舊服務已移除，設定／資料保留。R30 已發布等待服務停止與覆寫失敗處理修正；目前正式安裝包為 `.1405`。使用者已回報安裝／Google 連結完成；外部 Chrome PDF 預覽 corrective 已另行發布並記錄 PASS。其餘正式角色／原生 CAD／lifecycle／redaction 驗證依 §11.15 確定不執行，不再形成待辦。

決策來源：2026-10-27 使用者確認直接提供電腦清單、OpenSWX 完整拆除、不雙系統並行；PR #496～#509 完成架構、Windows 裝置／worker source、OpenSWX active source 退役、fixed readback 與受保護發布續接。正式 owner run `40473862392` 已將 exact source `606c5aff0af85c88749f571018a5204417d521b8` 發布並切換 100% traffic；其後完成 OpenSWX DB 排空、provider 資源刪除及 readback。PR #525 合併已刪 provider declarations，PR #526 合併退役 source／diagnostic executors 移除。PR #529～#531 已完成 Windows 安裝修正、same-source installer 發布綁定、artifact 權限隔離及既有 v1 infra receipt 相容修正；現行已發布 source 為 `ef8a7b9ebddc8e820e44874e34cf17c52a670d33`。後續結果須以各切片 exact source／CI／發布讀回為準。

最新發布來源的 main CI run `40523534853` 已對 exact main `ef8a7b9ebddc8e820e44874e34cf17c52a670d33` 完成 `DEV-012 Isolated PostgreSQL Cutover`與 `Production Slice QC`，兩者均 `SUCCESS`；這是 source／build／contract 證據，不代替下列 Windows 實機驗收。

## 1. 要交付的結果

AI-PDM 網頁與資料管理維持雲端；每位有效 AI-PDM 使用者可在自己的 Windows 電腦安裝同一套「AI-PDM Windows 解析服務」。每台電腦以公司 Google SSO 自助連結到當下使用者的 company、Principal 與 active account，再只領取該使用者目前可查閱／下載來源的工作，使用官方 SolidWorks Document Manager 讀取原生屬性及可取得的已儲存預覽，回傳與原檔版本綁定的結果。不設公司共用或要求不關機的解析主機。

產品只維持這一條原生 CAD 解析路徑。OpenSWX 輔助屬性功能、worker、派送及日常發布依賴全部退役；不保留 provider 選單、雙讀比對或自動回退至 OpenSWX。Windows 尚未上線時顯示等待／未設定，不用 OpenSWX 暫代成功。

## 2. 舊任務如何結束

| 任務 | 任務處置 | 保留的事實與責任 |
|---|---|---|
| DEV-122 | `CLOSED_PARTIAL_HANDOFF`：舊缺陷整治階段結案 | 01～04、06 的既有本機成果封存；正式整組未驗不改為 PASS。05 及管理員辨識、完整原生 CAD 的剩餘結果移至本任務。原七個 issue 與 29 診斷 ID 保留對照。 |
| DEV-124 | `CLOSED_CANCELLED_REPLACED`：取消 OpenSWX 修復 | 不再排修復、重建或恢復 Scheduler。移交時的 readback 失敗／active row UNKNOWN 作為歷史保留；其後已由本任務完成 DB 排空、provider 資源與 active source 退出，不重開 124-A／B／C。 |
| DEV-125 | 唯一後續開發任務 | 交付 Windows 安裝及電腦清單、原生解析、舊缺口整合驗收與 OpenSWX 完整退出。 |

任務關閉是工作歸屬的處置，不增加功能 PASS 數。DEV-122 原始七個結果的完整驗收仍為 `NOT_ACCEPTED`；本任務逐項補證或保留未驗，不能用新編號洗掉原失敗。供應商 D122-07 維持 `DISABLED_DEFERRED`，不恢復也不算通過。

<a id="legacy-outcome-handoff"></a>

| 原責任／證據 | DEV-125 承接方式 | 完成所需結果 |
|---|---|---|
| D122-01～04、06 | 保留本機成果；相容驗收列，無新缺陷不重做產品實作 | 重用有效證據，只刷新受影響行為；尚未做的正式整組結果繼續明列未驗，不計正式 PASS。若要宣稱原七項整體通過，仍須補足其適用層級。 |
| D122-05／F-01A 附件 | 整合驗收 | 正常上傳、重載、受保護下載、原始 bytes／hash 與拒絕零副作用。 |
| D122-05／F-01B～E 原生預覽 | Windows 服務整合及來源安全 | A0001-M01 等受控來源經正常 claim／heartbeat／complete 產生 current-hash 真實 PNG，桌面可見；取消、失聯重領、舊租約提交及 parent-lock 拒絕正確。 |
| D122-05 PDF | 獨立於 Windows 安裝的相容修復 | 查明 `unsupported_preview_source` 的 metadata／binding／derivative 原因；現有 PDF 直接顯示正確版本與完整圖框尺寸，不要求先完成原生 CAD 轉 PDF。 |
| 管理員辨識／F-01F | 同一套 Windows 安裝中的原生屬性處理能力 | 正常 actor allow／deny、原生 reader、document／configuration scopes、來源 hash 與辨識結果可互相對應。既有單樣本 native reader PASS 僅重用在其實測範圍。 |
| DEV-124 OpenSWX | 退出工作 | 無產品入口、無 active caller、無排程或執行資源、無現行發布必需依賴；歷史內容可查而不能再執行。 |

D122-05A／05B 原 ID 僅作來源引用，後續診斷、修復與驗收都在 DEV-125 更新；不再維護第二份 active 排程。DEV-123 與 OrgMaster 的人員角色責任不在本任務。

## 3. 架構定案與使用流程

固定為 `AI-PDM 網頁／API／既有佇列 → HTTPS 輪詢 → Windows 服務 → Document Manager → 原佇列 complete`。雲端不載入 COM，電腦不開 inbound port；只有一套原生 CAD 引擎。沒有 OpenSWX、Shell thumbnail handler、eDrawings 或完整 SolidWorks 自動回退。舊 Shell 實測只保留歷史證據，不是第一版交付路徑。

網頁入口固定 `/settings/windows-service`（系統設定 → Windows 解析服務）。頁面只有「下載安裝程式」「連結這台電腦」及清單；不得出現「註冊 ID」「單次註冊碼」或貼碼欄位。一般有效使用者只看自己的裝置，PDM 管理員可看全公司並於異常時撤銷；欄位為電腦名稱、版本、連線狀態、可處理項目、最後連線、解除連結。連線與能力分開；不蒐集活動、硬體清單或遠端桌面。解除連結永久撤銷該筆憑證，恢復使用須重新連結，不復活舊 token。

固定操作為：`AI-PDM 下載安裝程式 → 執行安裝／UAC → 安裝工具自動開啟系統瀏覽器 → 公司 Google SSO → 使用者按一次「連結這台電腦」→ 瀏覽器以 loopback callback 將短效交換資料交回本機工具 → 系統自動完成`。RD、採購／生管、生產人員及其他有效 AI-PDM 使用者均可自助連結自己的電腦，不需 PDM 管理員逐台核准；管理員只處理異常撤銷。網頁不能靜默繞過 UAC。連結後背景服務開機啟動，日常不需保持網頁開啟。沒有任何使用者裝置在線時，工作維持 `queued`，不增加業務 attempt；裝置重新上線後自動接續。

連結頁讀取帳號回 `401` 時，直接導向既有公司 SSO start，將原 `/settings/windows-service` pairing query 完整保留為受控 `returnTo`，登入後回到同一連結請求；已有有效登入則直接顯示連結確認。`403` 保留帳號拒絕、`503` 顯示相依服務失敗，不能當成未登入反覆導向 Google。

| 決策 | 第一版固定實作 |
|---|---|
| 安裝形式 | NSIS 3 Unicode 的 `AI-PDM-Windows-Setup-<version>.exe`；不另做 MSI。打包既有 Node 24 LTS 執行碼、WinSW 2.12.0 與預編譯 x64 C# extractor，使用 .NET Framework 4.8；第一版在 Windows 11 x64 驗證。使用者端不安裝 Node、編譯器或完整 SolidWorks。 |
| 服務帳號／檔案 | WinSW 服務 `AipdmWindowsParsing` 使用 LocalService，啟用 service SID；程式在 `%ProgramFiles%\AI-PDM Windows Service`，credential／暫存在 `%ProgramData%\AI-PDM Windows Service`，ACL 僅該 service SID、SYSTEM、Administrators。安裝／解除安裝才需管理員；解析不以 LocalSystem 或人員帳號執行。 |
| 原生元件 | 官方 Document Manager x64 COM runtime；extractor 從已註冊 native COM server 的同目錄載入官方 `SolidWorks.Interop.swdocumentmgr.dll`，驗證 assembly 名稱與 SolidWorks public-key token，再用明確 COM interface 呼叫。SolidWorks runtime／managed interop 都不放入公開原始碼或安裝包。安裝時驗證 native runtime 與官方 interop，將兩者版本、來源檔名及 SHA-256 寫入本機 runtime receipt。使用公司合法取得、與 key／目標檔版本相容的元件；相容者重用，不複製、覆蓋或解除註冊他人路徑。不相容則安裝失敗並說明。 |
| 引擎能力 | 屬性讀取沿 DEV-035 document／configuration scope；PRT／ASM 取 active configuration 的已儲存 PNG，SLDDRW 取第一張 sheet 的已儲存 PNG，無 sheet 圖才查文件內已儲存預覽。全部經同一 Document Manager extractor，不合成假圖。不提供模型重建、互動 3D、任意解析度或 CAD 轉 PDF。 |
| 套件／更新 | 每次產物固定 app source SHA、版本、protocolVersion=1、檔案 hashes、依賴版本與 notices。Windows CI 產出安裝包，既有 app build 依同 source 與 hash 收入 image 的 `worker-downloads/`，下載 API 只讀該唯讀目錄的 manifest；不新增 runtime 儲存桶讀權、GitHub token 或任意 URL 下載。第一版人工下載新版覆蓋安裝、保留本機身分；無自動更新平台。預設不採購簽章、不宣稱 SmartScreen 信任。 |

工具依據：[NSIS 官方介紹](https://nsis.sourceforge.io/Docs/Chapter1.html)、[WinSW 官方版本](https://github.com/winsw/winsw/releases/tag/v2.12.0)、[Document Manager 官方 Getting Started](https://help.solidworks.com/2026/english/api/swdocmgrapi/GettingStarted-swdocmgrapi.html)、[configuration PNG API](https://help.solidworks.com/2026/English/api/swdocmgrapi/SolidWorks.Interop.swdocumentmgr~SolidWorks.Interop.swdocumentmgr.ISwDMConfiguration9_members.html)。公司 key 的合法使用與元件相容是打包／原生驗收的前置條件；本文件不宣稱已取得多裝置授權或新版本 key。

## 4. 資料與身分契約

已發布的 migration 089 保持 immutable；它建立裝置、短效 enrollment 與 completion readback。新增 forward-only migration 090，在 `windows_service_devices` 加入不可變、不可為空的 `owner_principal_id`，以 089 的 `registered_by` 回填既有列，建立 `(company_id, owner_principal_id)` 外鍵、owner/status 索引與禁止改綁 trigger。短效 enrollment 仍是系統內部交換資料，不是人類輸入的註冊碼產品流程。不建通用 fleet、第二套 queue 或新的跨應用 contract；company 永遠由已驗證登入／裝置身分決定，不能接受 request 自選。

| 表 | 必要欄位與限制 |
|---|---|
| `windows_service_devices` | 保留 089 欄位；090 新增 `owner_principal_id text NOT NULL`，以 `(company_id,owner_principal_id)` 參照 active-account authority 所在的 app-owned Principal account，並禁止 UPDATE 改綁。`credential_hash` 只存 SHA-256；每台電腦一個獨立 token，可單獨撤銷。`registered_by` 保留建立歷史，不代替永久 owner。 |
| `windows_service_enrollments` | 保留 089 的短效、單次、hash-only 交換欄位；由已登入頁面與 loopback callback 自動使用。原碼不得呈現在人工輸入欄位、localStorage、server log 或 evidence；不建立 Secret Manager version。 |

`preview_jobs`、`drawing_recognition_sessions`、`settings_secret_probe_jobs` 各加 nullable `worker_completion_json jsonb`，只存最後一次已接受完成的 `{workerId,leaseBasis,resultDigest,terminalStatus,committedAt}`；與原結果在同一 owner transaction 寫入，原有歷史 NULL 不回填。resultDigest 是 canonical complete payload 的 SHA-256；retry 新 attempt 時清除舊 completion，原事件歷史仍保留。這是 ACK 遺失的唯讀確認依據，不是第二份業務結果或新 receipt 服務。

新增表不回填假裝置，不修改既有人員／角色／圖料。註冊、撤銷沿既有 audit 記錄 actor、device ID、前後狀態及結果；不稽核每次 heartbeat，不記 code、token、key 或檔案內容。Enrollment／device 保留供稽核，第一版不另建自動清理工作。沿既有 runtime role 只授予必要 SELECT／INSERT／UPDATE，無 DELETE／DDL；所有存取經 company-scoped repository，無匿名 SQL 或新跨應用 view。SQLite 隔離模式需同義 schema／transaction，正式授權並行測試以 PostgreSQL 為準。

**憑證生命週期：**安裝工具先建立 loopback listener、不可猜 state、UUID device ID 與 32 bytes 隨機 bearer token，開啟 AI-PDM 連結頁。Google SSO 後由頁面建立十分鐘、單次、hash-only enrollment，使用者只按一次「連結這台電腦」，頁面將短效交換資料送到 `127.0.0.1`；本機工具完成交換後才以 DPAPI LocalMachine 與 service SID ACL 保存裝置 token，服務端只存 hash。消耗 enrollment 與新增 device 在同一 transaction，並把當下 company／Principal 永久寫入 owner。相同 enrollment＋device ID＋credential hash 的未知結果重送只回原結果；換內容 409，過期 410，已撤銷裝置不可復活。電腦名稱只是顯示資訊，不是授權依據。

**人員權限：**下載、建立自己的短效連結、查看／解除自己的裝置，對所有具現行 AI-PDM 有效 grant 的 active Principal 開放，不要求 PDM 管理員資格。具 `settings.secret.manage` 的直接全域 PDM 管理員另可列出並緊急撤銷全公司裝置，但不參與日常安裝核准。不新增 MFA、角色 action 或 OrgMaster writer；OrgMaster 仍只負責人員角色指派。

**服務權限：**裝置 actor 固定為 `companyId + ownerPrincipalId + deviceId + instanceId`。每次 `claim`、source download、heartbeat、key/probe access、complete 及 completion readback 都從 DB 重新驗證：裝置 active、永久 owner 相符、Principal account active、OrgMaster current active mapping 唯一、至少一項現行已發布 AI-PDM grant，並對該工作來源重新判斷 owner 的查閱／下載或必要 action。禁止匿名 worker、固定 `windows-parser` 身分、共用 API key、環境 token fallback，亦禁止把「可連線」當成 CAD／key／工作權限。Document Manager key 只在通過上述檢查且持有當前 probe／工作租約的受控程序記憶體內短暫使用；不回 UI、不寫磁碟、不進 payload／log／evidence。帳號停用、角色撤銷、Principal mapping 失效或裝置解除連結後，下一次請求立即拒絕。

## 5. API、狀態與失敗處理

新增 route 均登錄現行 Principal route map／workload disposition；不能用 middleware 全域放行。人員 API 沿用既有回應／錯誤 wrapper，以下 body 是新增欄位；服務回應一律 `private, no-store`，最大註冊 JSON 2 KiB。API 不回傳磁碟絕對路徑、服務 token 或資料庫細節。

| Method／path | 請求與結果／權限 |
|---|---|
| `GET /api/settings/windows-service/devices` | 任一 active AI-PDM Principal 可讀自己的裝置；PDM 管理員可讀全公司。回 `{devices:[{id,name,serviceVersion,status,connection,capabilities,lastSeenAt,rowVersion,ownedByCurrentUser}],canManageAll}`。connection 依 DB 時鐘與近期 heartbeat；清單不授予工作或來源存取。 |
| `GET /api/settings/windows-service/installer` | 任一 active AI-PDM Principal；回 same-source 受控安裝 bytes，固定檔名／版本／SHA-256，缺產物 503 `INSTALLER_UNAVAILABLE`；不接受 filename／URL／object key 參數。 |
| `POST /api/settings/windows-service/enrollments` | 任一 active AI-PDM Principal；由連結頁自動送 `{requestId,codeHash}`，相同 request/body 重送 200，body 不同 409。原 code 不呈現在 UI；此 route 不是管理員核准。 |
| `POST /api/settings/windows-service/devices/{id}/revoke` | owner 可解除自己的裝置；PDM 管理員可緊急撤銷同公司的任一裝置。row lock 下重驗 current account／grant／owner 或管理權限；已 revoked 重送 200、版本不符 409、非 owner 且非管理員 403，無 DELETE API。 |
| `POST /api/windows-service/enroll` | 只交換瀏覽器已建立的短效 enrollment 與本機產生的裝置 public hash；無效／過期／已消耗拒絕且有 rate limit。成功列永久綁定 `company_id + owner_principal_id`。它不授予工作權限；後續每個 workload request 仍須完整重驗。 |
| `GET /api/windows-service/self`、`POST /api/windows-service/start` | 這兩個 bootstrap API 只驗 active device bearer，不要求已啟動 instance；self 回自己的狀態／rowVersion，及該裝置的 `activeJob:{kind,id,leaseBasis}\|null` 供 claim ACK 遺失讀回，不 enqueue／recover。start `{instanceId,expectedRowVersion,serviceVersion,protocolVersion:1}` 原子設定啟動實例，回 rowVersion。同 instance 重送 200；版本衝突或另一 instance 30 秒內仍在線則 409，重啟者等離線後讀新版本再啟動，不盲目覆蓋。程序用本機 singleton mutex；每次真正啟動產生新 instanceId，跨重啟舊租約失效。其餘 API 全部要求 current instance。 |
| `POST /api/windows-service/heartbeat` | current-instance bearer 與 `x-pdm-worker-id=<deviceId>:<instanceId>`，每 10 秒更新裝置 lastSeenAt；沿用既有 capability heartbeat 的 code／version／fingerprint 欄位，不由 client 自訂授權用途。 |
| `GET /api/windows-service/jobs/{kind}/{id}/status` | current-instance bearer；kind 固定 preview／recognition／probe。只回同公司、目前租約或 completion.workerId 屬該 instance 的 `{status,leaseBasis,completion:{resultDigest,terminalStatus,committedAt}|null}`；其他身分／工作 404，無來源內容，不 enqueue／recover／更新 attempt。供 complete ACK 遺失讀回，最多三次；digest 與本次不同則衝突，不自動補送。 |
| 既有 worker API | 保留 `/api/preview-jobs/**`、`/api/preview-workers/**`、`/api/recognition-jobs/**`、`/api/recognition-workers/heartbeat`、`/api/settings-secret-probe-jobs/**`；每個 claim／source／heartbeat／complete 均取得 owner-bound device actor 並重驗 current account／Principal mapping／grant／resource permission。不得留下 native 靜態 token、匿名、固定身分或共享 key fallback。 |
| Native key broker | `GET /api/preview-workers/solidworks-document-manager-key?kind=preview&jobId=…` 必須攜帶既有 `x-pdm-preview-lease`；`kind=recognition` 另帶 `sourceId` 與 `x-pdm-recognition-lease`。沿原 owner／company／generation／current source permission 驗證，不讀 CAD bytes；provider I/O 後再重驗裝置與工作才回 credential。無工作租約的 idle 裝置回 403，無跨工作 key cache。管理 probe 仍使用自己 job 的 credential API。 |
| Native readiness | 同一裝置驗證入口的 `GET …/solidworks-document-manager-key?readiness=1` 只回 `{available:boolean}`，只讀 active reference／支援的 provider metadata，不讀或回傳 key。無 active credential 時 worker 不 claim 業務工作；claim 後 provider 暫時故障在同一 lease 下等待、heartbeat 持續，不 failed complete 或重新 claim；真正 device／job authority 拒絕仍立即停止。 |

裝置 protocol 不支援 → 426 `WORKER_PROTOCOL_UNSUPPORTED`；preview lease envelope 缺漏／不合法沿既有 400。無效／已撤銷 bearer 或 owner account／Principal／grant 失效 → 403 `WORKER_DEVICE_UNAUTHORIZED`；typed 工作資源拒絕回 403 `PRINCIPAL_JOB_RESOURCE_VIEW_DENIED`、typed authority 不可用回 503 `PRINCIPAL_JOB_AUTHORITY_UNAVAILABLE`，只回 enum code 且 private/no-store，不將授權拒絕誤轉 500。已失效的 preview source／lease 仍可由既有 409 `PREVIEW_JOB_CLAIM_LOST` 拒絕；key 無工作租約回 403 `WORKER_JOB_LEASE_REQUIRED`。這些都是拒絕，不回 source／key 或接受結果；不 fallback 至 env。未有 ready 電腦不消耗業務 attempt；queued 等待不逾時失敗或增 attempt，只有 running/extracting 租約逾期才依既有上限回收。無工作沿既有 200-null／204 契約。

安裝後尚未連結只顯示等待連結且不輪詢工作；連結後 online／offline 與 ready／blocked 分開。服務遇 403 停止工作並清除自有暫存；網路／503 使用 2、5、15、30 秒上限退避。一次請求最多重送三次，之後回等待狀態而非快速空轉；只有 heartbeat、具同一 idempotency 身分的 enroll/start 才可直接重送。claim 回應遺失先 self 讀回 activeJob 接續該租約，確認無有效租約才再 claim；complete 回應遺失先讀該工作的 owner／終態與 digest，確認已成功才回報成功；無法確認標為 unconfirmed，不能重新上傳或重寫業務結果。

## 6. 既有工作整合與來源安全

每台服務只有一個排程器、同時一個 CAD 子程序；有 pending key probe 時優先一次，preview／recognition 輪替，無工作時每 5 秒 poll。每個子程序唯讀開啟原檔，使用工作專用暫存路徑，禁止任意 shell command／外部路徑／URL；來源上限沿現有 256 MiB、原生處理 timeout 最長 120 秒，timeout 終止自己建立的子程序並清理。正常結束／失敗／下次啟動都清理本服務的過期暫存；卸載清除自己的 credential／暫存，不碰使用者 CAD。已下載資料無法保證由雲端遠端抹除。

| 既有 owner | 必須保留與補齊 |
|---|---|
| Preview | claim 同時限定 actor.companyId 與 job metadata 的 initiator Principal；content／heartbeat／complete 每次重驗 owner 的 current resource view/download、lease 與 source hash。A 的裝置不能取得 B-only source。只有 running stale lease可回收，未領取 queued 工作保留至可處理裝置上線或業務端取消。 |
| Recognition | claim 同時限定 `drawing_recognition_sessions.initiator_principal_id = ownerPrincipalId`，source／heartbeat／complete 重驗 current authority 與 fingerprint；ownerless 歷史 native 工作不交給使用者裝置。瀏覽器 exact-session non-native baseline 保留獨立內部路徑，不是匿名 Windows worker。worker 只產生 observations，不自行 formalize。 |
| Settings probe | claim 限定 company 與 initiator Principal；claim／heartbeat／credential／complete 每次重驗 owner current `settings.secret.manage` 與 exact probe lease。key 只送進授權裝置的受控程序記憶體，不出現在 UI、API readback、DB completion 或 log。 |
| PDF／附件 | 先在固定唯讀來源查明 MIME／extension／source binding／current hash；只修被證明錯誤的 resolver／viewer。PDF 原檔走既有受保護 preview API，不送 Document Manager，不把可閱讀 PDF 改成 PNG。若需修正式 metadata，另用正常 writer 與具名資料範圍，不能在 viewer GET 偷做回填。 |

每個 request 先從 DB 重驗 active device／instance、owner account、Principal mapping 與 published grant；job／source owner 再於自己的 transaction 重驗現行資源權限及 generation fence。provider I/O 不跨網路持有 DB lock，key 回傳前重新驗證 device 及工作；來源 bytes 沿既有讀取前後 source／resource fence。撤銷 commit 後開始的後續 request 必須拒絕；先前已授權的串流或已啟動 COM 不承諾中途回收。這是本任務的立即撤權契約，不宣稱尚未實作的跨三個 queue device-row 互斥。

使用者電腦會收到原始 CAD，preview／recognition 的 claim、source、heartbeat、complete 與工作 key guard 均須同時通過來源所屬作業的 `view` 及 `download`；只有查看權不能藉 parser 取得原檔。SLDPRT／SLDASM 即使歷史 upload category 為 generic drawing，也必須包含 model 的兩項權限。領取前拒絕不得增加 attempt；領取後撤銷其中任一權限，下一次請求拒絕且不交付 bytes／key 或寫入結果。

Windows 排程器維持單一原生執行。一般逐件處理；若業務工作尚未取得 key、亦未下載／執行 CAD，保留原工作 heartbeat／attempt，允許管理 probe 在同一程序取得序列化的恢復回合，以免唯一使用者電腦等待失效 active key 時無法測試替代版本。probe 與業務工作各用自己的 owner／company／generation，非管理員仍取不到 probe。恢復後重新驗證工作及 key 才繼續；不建立另一個 parser 或常開主機。原 parent-lock、initiator 撤權、source-hash guard、5 秒工作 heartbeat／失聯回收與 attempt 上限保留，重領後舊 fence 的結果零寫入。

<a id="openswx-retirement"></a>

<a id="openswx-retirement"></a>

## 7. Repository 施工對照與 OpenSWX 完整拆除

下列是原始施工定位與完成邊界；實際進度以 §11 為準。PR #498／#499 已依此完成主要 source 變更，新檔命名可作局部調整，但 owner、API 與契約不能改回雙軌。

| 範圍 | 現有定位／預定修改 |
|---|---|
| 頁面／API／DB | 新 `src/app/settings/windows-service/page.tsx`、`src/components/windows-service-settings.tsx`、§5 route families、`src/lib/windows-service-devices.ts` 與 repository；新增 migration 及隔離 schema，更新 `config/access-control/jenfu-route-permission-map.v2.json`／既有生成器與 workload disposition。 |
| 共用授權 | `src/lib/worker-service-auth.ts` 改 async DB device auth，全部 preview／recognition／probe caller await；`settings-secret-lifecycle.ts` 的 readiness 從 env 是否存在改為有效裝置／probe 能力；管理員 guard 從 `role-policy-apply-authorization.ts` 共用，不修改 OrgMaster。 |
| Worker／安裝 | 重用 `scripts/run-drawing-recognition-worker.mjs`、`run-solidworks-document-manager-metadata-extractor.mjs`、`run-solidworks-document-manager-preview-worker.mjs`、`solidworks-document-manager-preview-exporter.cs`、`scripts/lib/preview-worker-lease.mjs`；抽出同一排程器可呼叫的處理函式，新增 `windows-service/` 的 WinSW／NSIS／啟動及設定工具與固定依賴 manifest。舊 standalone native／Shell 產品啟動入口退出，不另維護一套安裝。 |
| 結果／UI | `src/lib/repositories/drawing-recognition-async-repository.ts`、`src/lib/repositories/settings-secret-async-repository.ts` 與既有 preview repository 補公司與 lease 檢查；沿 `master-attachment-panel.tsx`／既有 canonical preview resolver 修 PDF、狀態與同頁更新。 |
| OpenSWX 產品刪除 | `drawing-recognition-workspace-panel.tsx` 的 OpenSWX panel／CTA、`src/app/api/numbering/openswx-metadata/**`、`src/app/api/openswx-metadata-jobs/**`、`src/app/api/openswx-metadata-dispatch/**`、`src/lib/openswx-metadata*.ts`、`src/lib/repositories/openswx-metadata-async-repository.ts` 與專用測試；共用檔只刪相關分支。 |
| OpenSWX 建置／發布刪除 | `scripts/run-openswx-metadata-job.mjs`、`scripts/lib/openswx-reader/**`、`scripts/lib/dev122-openswx-*.mjs` 專用執行器、`config/release/dev122-openswx-worker.json`；共用 `dev012-owner-*`、`dev117-ai-pdm-continuous-release`、`dev121-owner-release-proof`、applied-continuation、planner、production Dockerfile／package scripts 移除 imports／descriptor／worker receipt 硬依賴。`read-ai-pdm-rd-permission-state-production.yml` 只退役 OpenSWX operation，其他固定診斷保留。 |
| 共用發布契約 | `config/release/dev117-ai-pdm-independent-production-v3.json` 移除 openswxDispatch／workerRef 要求，082 ledger entry 保留；`dev117-production-release-infra-plan.json` 及 `infra/google-cloud/dev-117-production-release` 僅移除 OpenSWX 專用 binding／讀回。同步 release SPEC 與 affected tests，不讓 required executor 仍要求已刪 profile。 |

### 7.1 專用雲端退出範圍

來源為現有 `config/release/dev122-openswx-worker.json` 與 `infra/google-cloud/dev-122-openswx-worker`／`dev-122-openswx-release-readback`；它們是規劃清單，執行前仍需 fresh provider readback。目標僅 `jenfu-platform-prod`／`asia-east1` 的 AI-PDM 資源。

| 退出目標 | 範圍與保留限制 |
|---|---|
| 計算／排程 | Cloud Run Job `ai-pdm-prod-openswx-metadata`、Scheduler `aipdm-prod-openswx-dispatch` 及尚在執行的該 Job executions；先排空／取消，再刪除。不可只保留 PAUSED 或空殼 Job。 |
| 專用身分／權限 | `aipdm-prod-openswx-reader`、`aipdm-prod-openswx-dispatch` service accounts；其專用 token accessor、actAs、Job invoker／readback／lifecycle bindings；`aipdmOpenswxJobReadback`、`aipdmOpenswxJobLifecycle`、`aipdmOpenswxVerifierJobReadback`、`aipdmOpenswxSchedulerReadback`、`aipdmOpenswxSecretVersionReadback` 僅在全數引用退出後刪除。保留 app／deployer／verifier 本身與其他權限。 |
| 憑證／產物 | 撤銷專用 `aipdm-prod-openswx-reader-token`；共享 `aipdm-prod-workload-auth-credentials` 只退出 OpenSWX entry，Windows 靜態項在新版 device auth 切換後退出。所有 caller 零引用前不得刪整個共享 Secret。只處理 `aipdm-release/ai-pdm-openswx-worker` 的可執行 image／部署引用，不整桶、整個 Artifact Registry repository 刪除。 |
| IaC／歷史 | 兩個專用 Terraform root 先經 exact-resource retirement plan 移除 prevent_destroy／deletion protection 的必要項再執行退役，不能先刪 IaC 遺留孤兒。state 與不可變 receipts 留歷史；`aipdmDev122PrebuildList` 等同檔的共用能力須依現存 consumer 保留／移回共用 owner，不因路徑 dev122 全刪。082 舊表／原 CAD／業務結果與歷史 migration 永久不在本次 DROP 範圍。 |

### 7.2 切換順序與 recovery

1. 取得固定唯讀 DB／provider 盤點，列出 queued／running／dispatch_unknown 的 exact job、execution 與 source；DEV-124 的 UNKNOWN 不能當零工作。先停新入口及派送，維持 Scheduler 停止，不再修復或喚醒 OpenSWX。
2. 用現有 owner 取消／失效租約並讀回 execution。若缺少取消入口，在 125-C 實作一次性、固定範圍的 owner retirement command：輸入預覽過的 job IDs／expected row basis，DB transaction 比對並只轉 `cancelled`／`dispatch_state=terminal`，留下原因／audit，不能改 completed 或刪行。unknown provider 操作先確認終態；無法確認只停止受影響退出動作。
3. 新裝置 schema/API 與 Windows 套件先在隔離環境聯測；正式啟用 Windows 前，上述 OpenSWX 新工作入口與執行都必須為零。新 app 切到 device auth 時，停止舊 standalone native worker；過渡只為部署切換，不提供使用者 provider 選單或永久雙授權。
4. 發布無 OpenSWX 執行依賴的 app／owner source，建立該版本的可用 recovery baseline；沿既有 source-bound applied-migration receipts 重用已套用 082，不重新驗 OpenSWX 的執行能力。對歷史收據只驗現行安全復原需要的 immutable provenance，不能將歷史 workerJob 存活當 prerequisite。必須通過「OpenSWX profile／模組不存在」的 prepare／build／recovery 測試才刪專用資源；尚未通過不能宣告 C 完成。
5. 執行精確資源退出、讀回不存在，從現行 source 移除所有 OpenSWX 執行 reader／builder／dispatch／fallback。歷史資料、applied SQL、證據引用不是 active dependency；檢查例外只限這些歷史資料，不豁免 executable compatibility reader。
6. 最終 recovery 只回到已驗證的 Windows 架構 revision／相容套件；若服務不可用，停解析並保留原檔／有效結果，不重新建立 OpenSWX、不回滾新 schema、不恢復靜態 token。尚在過渡的既有 owner recovery 不能被提前刪掉；需先證明 replacement，再移除舊路徑。

正式資源刪除、IAM／Secret 撤銷是後續執行責任，須提供上述清單的 fresh exact-resource plan 及既有授權核對。本輪文件成熟度不授權或執行任何正式刪除。

## 8. 實作切片、相容發布與失敗退出

| 切片 | 可開始施工的內容／完成出口 |
|---|---|
| 125-A 安裝與裝置 | §3～5 的 migration、API／guard、設定頁、NSIS／WinSW 與自有暫存；用可撤銷測試裝置完成註冊／重啟／卸載。公司合法 key 與相容 runtime 在這階段核實，不能拖到發布才發現。 |
| 125-B 單一解析與舊缺口 | §6 的 auth 全 caller、租約與原生 extractor；PDF／附件先按實際原因修復；完成真實三格式、管理員辨識與 UI 可見結果。沒有符合來源的預覽就保留原失敗，不能降格成只驗 worker 啟動。 |
| 125-C 完整退出與交付 | §7 的 source／release／provider 去依賴和退出；通過無 OpenSWX 的正常發布與復原、重跑受影響結果，維護原 7／29 對照。A、B、C 都完成才關 DEV-125。 |

每個可獨立發布切片一個 active PR，不新增三個 DEV／CAPA／第二套 QA 系統。先 migration（只加表）→ app candidate／新 protocol 與安裝產物 → 單台受控裝置 normal claim smoke → canonical 啟用；API 與安裝 manifest 固定 protocol=1，舊 binary 收 426 且停止領取。正式版本升級用同一安裝包人工更新，不做靜默自動升級。Windows COM／原生樣本可在一台設備完成主要驗證；兩台租約競爭用隔離服務 instance，不強制安排兩位真人在正式資料上操作。

App 及 release adapter 使用現有 affected-slice planner、required CI、owner workflow；修改 SQL 執行 `npm run check:db-boundary`，修改 app 執行既定 typecheck／isolated build；修改 release adapter 依既有 DEV-117 continuous／QC／abort 驗證。installer build 在 Windows runner 產出獨立 immutable artifact 與 hash，成功只代表可安裝，不代替真實 COM 驗收。AI-PDM owner build receipt 增加 `windowsInstaller={sourceRevision,version,protocolVersion,sha256}` 並與 image 內 manifest 比對；固定 same-source artifact 輸入，拒絕 actor 提供 URL 或 mutable latest。現行 owner workflow 由無 production environment、無 GCP 身分且只有 `contents:read` 的隔離 Windows job，直接從同一 protected exact source 建置、驗證並在 workflow 內交接 installer；不再查找另一個 CI run 的 artifact，也不需要 `actions:read`。這項相容擴充與 OpenSWX workerRef 移除在同一發布契約修訂，不另建 owner workflow。不得為此新增 GCP Windows VM、公司 IAM 管理平台或跨專案 reader/writer。OrgMaster／Jenfu-Platform／JF-FMS：無程式／schema／部署修改範圍。

本次發布必須從最新 protected `main` 的正常 PR 合併來源建立，保留 PR #535 的官方 Document Manager interop 修復；migration manifest 在既有 39 筆後只追加 090，089 bytes／checksum 不變。PR #533 已關閉為 superseded，不能 merge。正式 owner workflow只使用本次 exact merged source、same-source installer 與 40-entry migration bundle；不新增 IAM、Secret、GCP credential、OrgMaster 或其他專案責任。使用者自助連結時簽發裝置憑證屬 §4～5 的既定產品流程。

發布包必須綁定實際 app SHA、migration ledger、安裝 hash／protocol 與 provider retirement plan；這些由 exact-source builder 生成，不填假值。缺合法 key、COM 不相容、未證明新的 recovery 或 provider UNKNOWN 時，阻擋各自相關的打包／原生驗收／刪除，其他隔離工作繼續；不以新增備援引擎解決。

## 9. 精簡驗證計畫與完成定義

以下是 12 組必要結果，每組涵蓋所列正反情境；不是把舊 7 issues／29 診斷 ID 改成新的 PASS 分母。自動化優先、相同未變證據重用；實際進度見 §11，未列完成者仍為 `NOT_RUN` 或 `PARTIAL`。

| ID | 必須看到的結果 | 驗證層級／原責任 |
|---|---|---|
| V125-01 | RD、採購／生管、生產人員等 active AI-PDM Principal 均可下載並以公司 Google SSO 自助連結自己的電腦；非 PDM 管理員不被擋，PDM 管理員只多全公司清單與緊急撤銷；OrgMaster 未新增 writer。 | 角色化 API／UI、隔離 PostgreSQL及正式正常 SSO smoke。 |
| V125-02 | 畫面與安裝工具都沒有人工「註冊 ID／單次註冊碼」欄位；loopback state、短效交換與 unknown-result readback 正常，日誌／DB／UI 無明文 Document Manager key、device token 或 CAD bytes。 | source contract＋API／瀏覽器／Windows 安裝流程。 |
| V125-03 | 全新 Windows 安裝、Google 自助連結、關機／上線、重啟、覆蓋更新、重裝、多電腦及卸載；每台裝置有獨立可撤銷身分，服務以低權限 session 0 真正解析。 | Windows 11 x64 實機；記套件 hash／COM 版本，不要求共用常開主機。 |
| V125-04 | A 的裝置不能 claim、下載、heartbeat 或 complete 只有 B 有權的工作；帳號停用、角色撤銷、Principal mapping 失效、owner 不符或裝置解除連結後下一次 caller／key broker／source／complete 立即拒絕。 | 全 caller route contract＋隔離 PostgreSQL＋正式撤銷 smoke。 |
| V125-05 | preview／recognition／probe 領取用途分離；同工作兩 instance 只一有效 owner；失聯重領、舊 attempt、重啟、取消／parent-lock／initiator 撤權均零錯寫。無裝置在線時 queued 工作保留且 attempt 不增加，上線後自動接續。 | 既有 lease／source／PostgreSQL regression；D122-05 F-01B～F。 |
| V125-06 | known-preview `.SLDPRT`／`.SLDASM`／`.SLDDRW` 各至少一個真實來源，原始 hash→讀取證據→正確 PNG；document／configuration 屬性與預期一致。缺圖、壞檔、較新格式、錯 key 明確失敗。 | 真實 Document Manager／相同產物；沿用有效單樣本證據但不跨格式冒用。 |
| V125-07 | 原檔 bytes／hash 一致；新版來源不取舊結果；亂序／重複 complete 及 ACK 遺失不重寫；timeout／crash 清理自己暫存，原 CAD 零修改。 | 隔離 fault 測試＋真實 reader；D122-05 F-01A～E。 |
| V125-08 | A0001-M01 對應受控來源的原生預覽與 PDF：正常頁面 current-hash、完整圖框可讀、同頁等待轉成功；缺 Windows 顯示等待，ready 不重排。 | 實際正常 UI／受控資料；正式 smoke 與隔離回歸分列，不用本機代正式。 |
| V125-09 | 附件上傳／重載／下載、各有效角色依自己權限執行原生辨識；PDF 不依賴 Windows；Document Manager key、裝置 token、CAD bytes 在 UI／回應／log／evidence 零洩漏。 | §2 原責任對照＋redaction sweep；D122-07 保持 DISABLED_DEFERRED。 |
| V125-10 | 不含 OpenSWX 模組／profile 的 app build、owner prepare／recovery 可用；其 UI／API／imports／package command／環境變數／active IaC 零執行入口，無 Shell 替代雙軌。 | source dependency 搜尋＋affected release suite＋required CI。歷史例外逐類確認，不能把活程式列歷史。 |
| V125-11 | exact 舊工作全終態、無 active／unknown execution；專用 Job／Scheduler／SA／binding／token 已退出，shared 資源與 immutable receipts 保留。 | fresh DB／provider readback；UNKNOWN 不計 PASS，僅 PAUSED 不通過。 |
| V125-12 | immutable 089＋forward-only 090→candidate→使用者自有 Windows→正式 UI→新架構 recovery 的版本／hash 對得上；失敗停解析仍可下載，不重啟 OpenSWX。 | 既有 owner release＋正式受控 smoke；以本次 exact merged source 更新結果。 |

結案需 V125-01～12 的適用結果完整且 Windows 功能可用、OpenSWX 確實退出。保留 DEV-122 的原始七項／29 組完整對照與未驗，不將 deferred supplier 或尚未做的正式旅程計 PASS；DEV-125 完成也不能自動改寫 DEV-122 原七項整體通過。紀錄只需沿既有 QA 入口存受測 source／artifact、環境、樣本 hash、實際結果及失敗，無須新增簽核層、逐案真人操作或任務登錄平台。

## 10. Architecture Closure Review（2026-10-27）

本次由 PM／技術主管對照合併後 main 做文件自查，不宣稱獨立 QC 或執行驗收。

| 實際 source 發現 | 已封口的架構決策／實作定位 |
|---|---|
| `worker-service-auth.ts` 現為同步 env credential，沒有 device company；不能直接宣稱每台可撤銷。 | §4～6 固定兩表、async 全 caller、DB 即時撤銷、company filter 與 instance fence；舊 env auth 一起退出。 |
| preview 已有 v2，recognition 有 attempt／locked_at／fingerprint，probe 已有 company／initiator／v2。 | 重用 owner 與現有欄位加嚴，不創第二套 queue 或 lease 服務；parent／人員權限保護保留。 |
| 現有 C# PNG exporter 主要是 SLDDRW，另有 Shell 路徑；不能宣稱三格式已完成。 | §3 定案 Document Manager 單引擎，PRT／ASM 擴充已儲存 configuration PNG；V125-03／06 真實驗收，無圖明確失敗。 |
| OpenSWX 進入 UI、API、build、owner proof、applied continuation 與專用 IaC；刪 worker 不足。 | §7 全面退出清單與 replacement recovery 在前、provider 刪除在後；共享權限按 consumer 處置，歷史 SQL／收據保留。 |
| 舊文件將安裝工具／資料/API 留待實作再選，PDF 與 CAD scope 易混。 | §3～9 完成 installer、data／API／auth／failure／release／QA 決策；PDF 獨立修復；無 OrgMaster 相容程式任務。 |

當時結論為 `RD Implementation Ready / Architecture Finalized`，且沒有尚待選架構的 P0／P1 設計缺口；其後 125-A／B 及 125-C source／provider 退役已依此契約實作，現況以 §11 為準。合法 key／指定版本 COM、三格式實機、正式 Windows worker／A0001 預覽與原缺口驗收仍是待取得的執行證據，不標 PASS；這些是執行與驗收缺口，不需要重開 DEV-122 或另一輪架構規劃。

## 11. Implementation Progress（2026-10-27）

本節依時間保留當日發布與退役檢查點；較早段落的「尚待」不是現行狀態，最新且權威的收斂結果以 §11.1 為準。

125-A 已由 PR #498 合併：migration 089、管理員電腦清單／下載／註冊／停用 API、device enroll／self／start／heartbeat、設定頁、DB 即時裝置身分、NSIS 3.11＋WinSW 2.12.0＋Node 24 套件、LocalService/service SID、DPAPI LocalMachine credential、Document Manager x64 runtime 版本／SHA-256 probe，以及 same-source installer manifest／CI artifact。

125-A RD 證據：隔離 PostgreSQL 6 組通過（單次碼／重送／錯碼限流／過期／session 撤權／instance 競爭／heartbeat／撤銷）；installer 實際編譯及 manifest digest readback 通過；本機既有 Document Manager x64 major 33 COM runtime 啟動及 runtime digest probe 通過。早期 extractor 的 `dynamic` COM 假設其後由 §11.5 實機首敗推翻，現行定案改為執行時載入電腦既有官方 interop 並以明確 interface 呼叫，仍不散布專有 DLL；DEV-125 contract、既有 release、slice planner、typecheck 與 DB boundary通過。管理員正常 SSO、安裝／重啟／覆蓋／卸載實機操作仍未完整驗證，因此 V125-01／03／04 維持 `PARTIAL`；V125-02 自動化範圍為 `PASS`。

125-B 與 125-C 的 source 層已由 PR #499 合併至 `9d4881755bae7f6b77d77487e32e9d9bec9f50dd`，required CI run `40460654463` 的 `DEV-012 Isolated PostgreSQL Cutover` 與 `Production Slice QC` 均通過：Windows service 增加統一工作排程器及 completion-status 入口，preview／recognition／probe caller 收斂至 DB device auth 與 lease fence；OpenSWX active UI／API／repository／reader／worker、release profile、建置與 owner proof 依賴已移除。PR #501（merge `f635ef426540e810eacc532aa42ef59bfb098ebe`）另讓正常 release producer 可驗證帶有已退役 worker reference 的舊 intent，但 current release 仍拒絕重新引入 OpenSWX。這些只證明 source 與 required CI 收斂，不等於真實三格式 Document Manager、A0001 3D／PDF、管理員辨識、正式 SSO／裝置、candidate／traffic／recovery 或雲端資源退出通過。在 PR #499 當時，V125-05～09 標 `NOT_RUN`／`PARTIAL`、V125-10 只有 source／CI 與 recovery 部分成立、V125-11 未通過、V125-12 為 `PARTIAL / NOT_ACCEPTED`；後續證據已取代其中的 OpenSWX 項，現況以 §11.1 為準。

125-C 退出前唯讀基線新增 fixed `preview-openswx-runtime-state` operation：固定 `company-jenfu`／`A0001-M01`／兩個指定檔案，DB 以 `REPEATABLE READ READ ONLY` 讀 current binding、current-hash preview job／derivative、舊 worker identity heartbeat 與 OpenSWX grouped／active state；provider 只投影唯一 100% serving revision 的非敏感 dispatch flag。operation、migration-runner digest、source revision、child output path 與 final receipt均綁 operation hash，不接受任意 target／SQL／command；不新增 IAM／Secret／schema，也不寫 business row／service configuration。heartbeat 明示不等於 OS process。此讀回尚未涵蓋 OpenSWX Job／Scheduler／execution及所有 caller inventory，因此 receipt 只能回 `DRAIN_OR_ENTRY_SHUTDOWN_REQUIRED` 或 `DB_AND_APP_ENTRY_CLEAR_PROVIDER_INVENTORY_REQUIRED`，`providerInventoryComplete=false`；兩者都不是 V125-11 PASS、no-current-need 或刪除授權。實作已由 PR #500 合併至 main `b7b0f4e59165c00f6f39850170707e7ca9d9174b`；required CI run `40462399916` 與 main push CI run `40463285926` 均通過。因下述正式發布 attempt 綁定較早 source `f635ef426…`，目前正式 migration-runner 尚未含 PR #500；必須先完成 `b7b0f4e…` 的 fresh source-bound 發布，才可建立及執行 fresh immutable operation。正式 readback 仍未執行。

2026-10-27 正式 owner release run `40462943166` 使用 source `f635ef426540e810eacc532aa42ef59bfb098ebe` 與其 immutable release capsule。preflight、build、forward-only migrate、candidate 及 entrypoint 均通過；verify 在 Firebase refresh 成功後，Platform `POST /api/auth/firebase/session` 回非 200，終止碼為 `PRINCIPAL_SMOKE_PORTAL_LOGIN_FAILED`。decision／activation 未執行，沒有切換正式流量；recovery／rollback terminal 為 PASS。此結果證明失敗路徑安全停止及 recovery 可用，不證明 candidate 功能、正常 SSO、Windows 裝置、A0001 預覽或 V125-12 通過，也不把已成功的 build／migration 誤記為產品驗收。

下一次正式發布不得重用上述舊 capsule。既有 reauthentication 已完成且不得為同一原因重複輪替；後續須以 corrective 合併後的 exact main 產生 fresh capsule並走完整 owner release。若 smoke 仍失敗，只保留該次 provider readback並停止 activation；不得繞過 verify。發布成功後才執行 fixed runtime readback，之後仍須另做 §7.1 的 Job／Scheduler／execution／IAM／Secret fresh provider inventory，兩者不能互相代替。

R4 之後的 prerequisite 續接另揭露三個 release-adapter 缺口。第一，ordinary abort reader 原本由 deployment 直接跳 candidate，漏讀已封存的 migration-admission；PR #504 已改為 `deployment → migration-admission → candidate` 並通過 required CI。第二，released predecessor `DEV122-RD-WIF-40231212962-1` 合法保留歷史 `openswxWorkerRef`、runtime extension 與當時的兩項 RD smoke，但 current validator 把它們誤當現行發布輸入。PR #505～#508 已把歷史 ref 限定為只供 observation、從現行 capsule 投影移除，封閉驗證 worker／flag／numeric Secret version，並在套用現行 runtime validator 前精確正規化退役欄位；本 corrective 只再補齊當時 exact RD smoke。不讀或執行舊 descriptor，也不把任何 worker 欄位帶入新 runtime。該 predecessor 的 smoke 只接受封存的 `rd-candidate-ready=200` 與 `rd-permission-unauthenticated-denied=401` exact shape；現行普通發布仍須完整 SSO smoke。第三，optional forward-submission object 的 provider 404 原先比對錯誤字串，本 corrective 只將 `MIGRATION_GCS_METADATA_FAILED:*:404` 的既定終態轉成 `MISSING`，403／media failure 等維持拒絕。

上述 local corrective 已以 focused 18／18、owner／runtime／stage／prerequisite aggregate 145／145 通過；另以正式 R4 immutable refs 執行唯讀 continuation，已讀回 `PRINCIPAL_ORDINARY_ABORT`，未寫正式資料、未切流、未建立 capsule。此結果在當時只證明 fresh release 的 prerequisite 可安全解析歷史證據；當時 V125-10／11／12 都不可改為 PASS。後續 owner release、OpenSWX cleanup／provider retirement 及 source cleanup 已完成，現況以 §11.1 為準。

### 11.1 現行結案修訂（取代上述當時的待辦敘述）

- 正式 owner run `40473862392` 以 exact merged source `606c5aff0af85c88749f571018a5204417d521b8` 完成 prepare、build、migration admission、candidate、入口、verify、decision、activate、canonical 與 finalize；現行 `ai-pdm-prod-f48bd0c43f8c` 承接 100% traffic，image digest 為 `sha256:481644eeb72d2606e4298117d6c903dc688d5a62df055ddb71b01aec99d1df4f`。這取代上述 R4 失敗後「fresh release 尚待執行」的狀態。
- OpenSWX retirement operation `DEV125-OPENSWX-RETIREMENT-20261027-R14` 在 `SERIALIZABLE` transaction 依已證明的 2 筆 active row 完成取消，`mutatedRowCount=2`、`remainingActiveRowCount=0`，provider 前置讀回為 Scheduler `PAUSED`與 active execution `0`；immutable cleanup receipt status=`RETIREMENT_COMPLETE`。
- 後續 fixed runtime readback `DEV125-RUNTIME-20261027-R15` 證明 OpenSWX `pendingCount=0`、`activeRowCount=0`、serving app dispatch 未設定且 disabled。同一讀回也證明 A0001 兩個指定檔案 current binding 都是 `MISSING`，preview job／derivative 都是 0，兩個歷史 worker identity 沒有 fresh heartbeat；因此 A0001 現行缺口是正式檔案綁定與 Windows runtime，不是再開 OpenSWX。
- PR #525 合併後，精確 provider apply 已刪除 OpenSWX Job、Scheduler、reader／dispatch service accounts、reader-token Secret 與五個專用 custom roles，project OpenSWX binding 讀回為 0。worker tfstate lineage `c0d4a392-6333-a452-a390-6eb88a09e91f`／serial 7 為 0 個 managed address；readback tfstate lineage `e23b4b1d-ccce-1d26-e962-7a73ddfeb83a`／serial 5 只保留兩個 shared prebuild readback control。PR #526 合併後又刪除已完成的 Terraform roots、runtime readback／cleanup executor 與 workflow operation，不再保留可重播的 OpenSWX 執行入口。PR #527 因該資源已退出而關閉為 superseded，其 executor 未合併、不重新引入已刪 surface。

依上述 exact receipts、provider readback 與 source 退出，V125-10／V125-11 收斂為 `PASS`；V125-12 僅完成正式發布與 OpenSWX 不回復部分，仍為 `PARTIAL / NOT_ACCEPTED`。V125-01／03～09 仍依現有證據為 `PARTIAL`／`NOT_RUN`；必須完成 Windows 11 x64 服務實機、三格式 Document Manager、正式裝置註冊／停用、A0001 current binding 建立後的 3D／PDF 預覽、管理員辨識及原缺口對照，DEV-125 才能整體結案。

### 11.2 R18 正式發布收斂（2026-10-27）

PR #526 合併 exact main `3720c7cea8f294f086e34a175fdf911283971007`，required CI run `40505306777` 兩項必要檢查通過；正式 owner release `DEV125-FINAL-20261027-R18`／run `40507513920` 完成 preflight、build、migrate、candidate、verify、decision、activate、canonical 與 finalize。terminal 為 `PASS / RELEASED / remainingHumanAction=0`，migration applied 0／replayed 39／ledger 39；`ai-pdm-prod-66f9b3ca5852` 以 image digest `sha256:00080078bfa210441f3e2538184bee437793e64d3fb9ae8622e898eeca380497` 承接唯一 100% traffic、零 tag。candidate 與 canonical 的 Platform session、SSO callback、authenticated probe 皆 200／303，未登入與撤銷 session 皆 401。此結果取代 §11.1 較早的 serving revision，但不替代 Windows／A0001 產品驗收；結構化資料見 [正式發布與退役證據](../qa/DEV-125-production-release-and-openswx-retirement-2026-10-27.json)。

### 11.3 Windows 首次實機安裝缺陷與修正（2026-10-27）

同來源 `0.1.0-ci.1356` 安裝包已在 Windows 11 x64 實機完成安裝，但使用者取消註冊，因此未產生 `credential.bin`、device identity 或正式裝置資料。安裝後 readback 顯示 `AipdmWindowsParsing` 為 `Running / Auto`，實際登入身分卻是 `LocalSystem`，而且 Windows「程式和功能」沒有解除安裝項目；這兩項使 V125-03 維持 `FAIL / REMEDIATION_IN_PROGRESS`，不可用原 contract 測試或服務啟動取代。

根因是 WinSW 2.12.0 的服務帳號 schema 應使用 `<domain>NT AUTHORITY</domain>` 與 `<user>LocalService</user>`，現有 XML 誤用 WinSW 3.x 的 `<username>` 而被 2.12.0 忽略；NSIS 也只寫自有版本 key，未寫 Windows 標準 uninstall key。PR #529 的 `6758bb6088e11970949c2ca499680964c8247524` 修正服務帳號與標準解除安裝登錄，`fdbc32ec35909b9f1ca5d1377251058e3b29f2fd` 補 64-bit 登錄檢視，`ebeceaebc42603f6294ac05e2f6b6f02653b4d98` 再將解除安裝改為服務確實不存在後才刪檔／登錄，固定安裝路徑並只刪本產品捷徑；focused contract 11 項通過。最新 required CI run `40514708934` 的兩項必要檢查均通過，並產生 installer `0.1.0-ci.1361`（artifact ID `12739205967`、protocol 1、SHA-256 `8936eb286d0c1c3b570ef11230651c4c0ddcc57ce450f181b0519865b657cfba`、size `29257184`）。artifact 綁 GitHub PR merge ref `9f8bf4995234a88fc562741c78fccda76018e322`；其 tree `490028618f513d46fce45dbf9aac1a8ee69fba6c` 與 PR head `ebeceaebc42603f6294ac05e2f6b6f02653b4d98` 完全相同，下載後 manifest／build evidence／實檔 hash 與 size 讀回一致。

缺陷版已依使用者明確授權完成解除安裝；2026-10-27T14:00:33.906Z 讀回服務不存在、相關程序 0、程式目錄不存在、資料目錄不存在、自有登錄與標準 uninstall key 均不存在。這只證明失敗安裝已清除，不代表修正版驗收通過；以修正版重新安裝前仍須取得 action-time confirmation，驗證 LocalService、service SID、ACL、程式和功能項目、重啟／覆蓋／卸載及不註冊時零 credential／device side effect。V125-03 只有在這些實機結果成立後才可改為 PASS。

後續查核同時發現 owner release 的 source archive 仍只有 clean Git tree，runner image 也未複製 `worker-downloads/windows-service`；因此即使 required CI 已產生 immutable installer，正式下載 API 仍可能因 image 缺檔回 503。這是 §3／§9 既定 same-source 契約的實作缺口。PR #530 已把 same-source artifact、archive、image 與 receipt 接縫合併至 `main`；本分支保留該修正，並將 `actions: read` 從同時持有 production environment／GCP `id-token` 的 job 收斂到無 production environment、無 `id-token`、無 GCP 身分的隔離 binding job。production job 只接收同一 workflow run 重新驗明的 artifact，且不再有 Actions artifact 讀權。不得使用 mutable latest、name-only 最近一筆、actor URL、runtime 網路下載或新增 GCP runtime 讀權。

### 11.4 R20 Windows 交付路徑發布與正式讀回（2026-10-27）

PR #529～#531 已合併；exact main `ef8a7b9ebddc8e820e44874e34cf17c52a670d33` 的 main CI run `40523534853` 兩項必要檢查均通過，產生 installer `0.1.0-ci.1370`（protocol 1、SHA-256 `906807b7df3e1bb80304418f3c75380c7661795db11b5ebde0f353b77451be73`、size `29257933`）。正式 owner release `DEV125-WINDOWS-20261027-R20`／run `40524682058` 的 preflight、isolated installer binding、build、migration、candidate smoke、activate readback 全部 `SUCCESS`；terminal 為 `PASS / RELEASED / remainingHumanAction=0`。migration applied 0／replayed 39／ledger 39；`ai-pdm-prod-39846fac3736` 以 image digest `sha256:b1634e283dc0edaceb942b9f80af42abf14abaf3370ce03ea7b86841a431dae4` 承接正式流量。build、provenance 與 deployment capsule 三方都綁同一 installer source／version／protocol／digest；R19 只留下 source/runtime 前置收據，未建立 release intent、未部署或切流，且未重用。

公司 Google SSO 管理員在正式 `/settings/windows-service` 已能讀取下載入口、建立註冊碼入口及空裝置清單；未登入直接 GET installer API 回 `401 / private,no-store`。登入後兩次瀏覽器下載均取得 `29257933` bytes，實際 SHA-256 都是 `906807b7df3e1bb80304418f3c75380c7661795db11b5ebde0f353b77451be73`，與 manifest／R20 receipt 一致；Chrome 因可執行檔下載保留為未確認暫存，本輪未繞過警示、未執行安裝。正式頁面仍有一項顯示缺陷：`/settings` 總覽在 production-slice 模式把已開放的 Windows 解析服務誤標為「未開放」且隱藏管理連結。本切片修正該卡片為固定「電腦管理」並保留 `/settings/windows-service` 連結，focused presentation test 8／8 PASS；發布前 V125-01 仍維持 `PARTIAL`。

同一 Windows 11 x64 主機的 `SwDocumentMgr.SwDMClassFactory` late-bound COM probe 已實際通過：Document Manager 2025 `33.3.0.0092`、runtime major 33、x64；授權檔含可用 key（內容未輸出或記錄）。這只建立 V125-03／06 的前置條件，不替代修正版安裝、低權限 service、三格式讀取或正式 UI 結果。現行缺口仍為修正版實機重裝／更新／卸載、正式裝置註冊與撤權、SLDPRT／SLDASM／SLDDRW 原生結果、A0001 current binding、3D／PDF 預覽及管理員辨識。

### 11.5 R21 UI 發布與 Document Manager 實呼叫 corrective（2026-10-28）

PR #534 合併 source `04bf38f1e1e69fb014280a471bb7bb94b5cda50a`；exact-main CI run `40531212142` 的兩項必要檢查通過。正式 owner release `DEV125-WINDOWS-20261027-R21`／run `40533200961` 為 `PASS / RELEASED / remainingHumanAction=0`，active revision `ai-pdm-prod-23016668ce55` 承接 100% traffic；same-source installer `0.1.0-ci.1373` 的 SHA-256 為 `fd75f9565e4c62062d3fd39318c8bcbfc52c0e8e72b07d1ef388b0a33a556fc6`。公司 Google SSO 管理員已在正式 `/settings` 讀回 Windows 解析服務 `電腦管理` 卡片與 `/settings/windows-service` 連結，V125-01 的總覽誤標 corrective 通過。

Windows 11 x64 實機目前安裝 R20 `.1370`；讀回服務為 `Running / Auto / NT AUTHORITY\\LocalService`、service SID `UNRESTRICTED`，64-bit Programs & Features 項目存在。因非提升權限工作階段無法讀取 installer 所設的受限 Program Files／ProgramData ACL，ACL、credential 與裝置檔案仍不得推定通過；也不能用 `.1370` 代替 R21／後續 corrective installer 的同來源驗收。

在不安裝、不連正式 worker 的隔離 stage，以授權金鑰對 `D-0007-MA1.SLDPRT`、`A0053.SLDASM`、`D-0007-MA1.SLDDRW` 首次執行實際 credential、metadata 與 preview 時，原 `.1373` source 的 credential probe 與三格式 metadata 全部失敗，preview 均回 `RuntimeBinderException`：`System.__ComObject` 不包含 `GetApplication`。實機進一步證實該 COM class factory 不支援 `IDispatch`；先前 probe 只證明 ProgID activation，沒有證明功能呼叫。依官方 interface 契約，本 corrective 改為從已註冊 native server 同目錄載入強式簽章身分為 `SolidWorks.Interop.swdocumentmgr`／public-key token `e52dfa2d3a1e978a` 的官方 interop，以 `ISwDMClassFactory` 等明確 interface 反射呼叫；安裝包仍不含 native 或 managed SolidWorks DLL。

修正後同一組隔離實機重播：credential probe 通過；三格式 metadata 分別讀得 14／5／3 個屬性，PNG 分別為 6,483／36,707／13,105 bytes且視覺內容有效；三個原檔前後 SHA-256 完全一致。installer probe 亦會在安裝前 eager-resolve extractor 實際需要的 factory、application、document、configuration 與 sheet interface／member，避免只有 class factory 可啟動、工作執行時才發現版本不相容。DEV-125 contract `13/13`、Vitest `29/29`、affected slice `20/20`、typecheck、lint（0 error；9 existing warnings）及 isolated build（artifact／primary／cleanup=true）通過。這證明 corrective candidate 與三個授權樣本可運作，尚未替代 PR／required CI／正式新 installer、服務身分下執行、註冊／撤權與 A0001 正式 UI 驗收。

### 11.6 Google 自助連結與 R25 正式發布（2026-10-28）

PR #533 已於 `2026-10-27T17:24:02Z` 關閉且未合併；未知 worktree 修改保留。PR #535 的官方 interop 修復保留，PR #536 完成 owner-bound device auth、Google 自助連結、全 caller 重新授權與 forward-only migration 090。PR #537 修復舊 credential 檔案使覆蓋安裝跳過連結的問題；PR #538 再將覆蓋安裝收斂為先向 `/api/windows-service/self` 驗證既有 DPAPI credential，有效即保留相同裝置身分，失效才開啟 Google 自助連結，網路／server 暫時失敗則停止，不建立重複裝置。人工註冊 ID／碼 UI 已移除。

正式發布來源是 PR #538 merged main `06d370bba2749230e4c70c8ae7bfa4580613a6e6`；required PR CI run `40565759836` 與 main CI run `40566610056` 的兩項必要檢查皆成功。`DEV125-SELFLINK-20261028-R25`／[owner run 40567208247](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/40567208247) 完成所有階段，terminal 為 `PASS / RELEASED / remainingHumanAction=0`（此欄只代表發布工作流）。migration readback=`applied 0 / replayed 40 / ledgerCount 40 / boundary PASS`；090 已套用且此次重播，089 未修改。正式 revision `ai-pdm-prod-8effb9783333`、image digest `sha256:d9088c0f17638c43d24f95f62a677394ff2121095151016e6f23180405433816`，provider 讀回唯一 100% traffic、零 tag、Ready=True。

same-source installer=`0.1.0-ci.1383 / protocol 1 / 29,267,355 bytes / SHA-256 aa49888b9bcc7f9a9ac7d771c9f8ea480969af5f02793f86a68045465ecc790d`。CI artifact、build evidence、release capsule 及下載實檔一致。candidate／canonical smoke 的 session、登入 probe 均 200，SSO start／authorize／callback 303，未登入／撤銷 session 401。terminal receipt 外部 SHA-256=`41e9c1152bae64982bf4fd7ce17b8256500dc56649b0901fe4178266208b70fb`；完整 refs 見 QA JSON。

實機 R25 安裝目前停在 Windows UAC 等待使用者本人確認；舊服務仍為 `.1370 / Running / NT AUTHORITY\\LocalService`。新版自助連結、低權限服務三格式工作、正式撤銷、重啟／覆蓋／重裝／多電腦與 A0001 UI 尚未取得完整證據，維持 `PARTIAL / NOT_RUN`。已定位真實 `A0053.SLDASM`（174,437 bytes、SHA-256 `a742e01991a82f08170e82fb137819bb0b1b4ebad8096fe035f841c383385694`）；定位與隔離 native reader 結果不能代替正式服務驗收。此次未新增 IAM、Secret 或 OrgMaster／其他專案修改。

驗收補強使用既有 `qc:dev-125:postgres`，由 9 組增加至 11 組且全通過：RD／採購（對應採購生管）／生產三個非管理角色各自建立兩個不同裝置憑證，驗證自己的清單、拒絕他人撤銷、撤銷其中一台不影響另一台；另在每次 repository authentication 之間實際移除／變更／加入歧義的 Principal mapping，原 credential 隨即拒絕，恢復 mapping 後再驗可用。這些是隔離 DB 行為證據，不是正式 Google SSO／安裝／多實體電腦 PASS。task-owned PostgreSQL 暫存目錄與 port `53223` 已確認移除／釋放。

### 11.7 R25 正式 worker admission 首敗與修正（2026-10-28）

正式 canonical 的 21 個無有效憑證請求皆回 403、private/no-store，未記錄回應原文／key／token／CAD bytes；其中 20 個由 device auth 拒絕，`POST /api/preview-workers/heartbeat` 卻是 middleware 回 `feature_not_open_in_production_slice`。因此它只證明未匿名開放，也揭露合法裝置的 capability heartbeat 同樣被 production-slice admission 阻擋，不能把 21 個拒絕統稱為功能 PASS。首份原始結果保留在 task-owned `output/dev125-acceptance/r25-anonymous-denial-smoke.json`，SHA-256=`eb955652b576df4ea4e854bdc17d4b697d4669b94eec77f02026a20c80405880`。

PR #539 在同一切片加入 exact `POST /api/preview-workers/heartbeat` admission，仍經既有 current device auth／company／capability guard；不開 wildcard、非 POST 或未知 slice。回歸先重現 `expected false to be true`，修正後 Windows middleware／實際 heartbeat handler 37/37 PASS；另新增 Recognition source GET 與 Probe credential／heartbeat／complete 的實際 handler＋共享 auth 撤銷測試 8/8 PASS（repository lookup／domain 依賴為 test doubles），保留 owner／company 參數及拒絕前零 domain side effect 的斷言。typecheck 與受影響檢查通過；local isolated build 因容量預留不足未啟動，由 required CI 的隔離 runner 執行。required CI／修正版發布及正式正向結果尚待完成。

R25 安裝的提升權限呼叫已由 Windows 回覆「操作被使用者取消」；沒有完成安裝，本機版本仍 `.1370`。後續只安裝修正版正式發布所綁定的套件；Google 自助連結、Windows lifecycle 及低權限原生三格式驗收仍未完成。

同一 corrective 查核另發現非管理員每輪都先呼叫 probe claim，而該 owner 要求 `settings.secret.manage`，導致 RD 等使用者在進入正常工作前反覆 503；修正為裝置有效但不具管理 probe 權限時回空 queue 204，且在任何 reconciliation／claim 前判斷，依賴不可用仍 503。原本 key broker 只驗裝置、worker 又在 claim 前抓取並 cache 60 秒，亦不符合 §4；改為 preview／recognition claim 成功後依精確租約取 key，不保留跨工作 cache，provider 回覆前後均重驗 device、owner 與來源權限。probe 原生驗證成功時，在自己的 lease 下回報相符版本／fingerprint heartbeat，保留既有 activation 的 ready 證據來源。

新增的實際 handler＋auth／lease 檢查合計 85 個 focused Vitest、worker 排程 2 個 Node 情境通過；key broker 覆蓋無租約、錯 owner／來源、非原生來源、provider I/O 期間裝置或資源撤權及依賴錯誤遮蔽。worker 情境以隔離 stage 與 mock HTTP 證明 idle 不取 key、claim→工作租約 key→source 順序，沒有執行原生 COM。DEV-125 contract 為 Node 13／Vitest 39 通過；原生三格式與正式修正版結果仍需另外驗收。

後續 source review 發現 claim-first 若直接將 key 404／503 當業務失敗會損失 attempt，已在同 PR 修正：先做不含明文的 active-reference readiness；無 active credential 不 claim，claim 後暫時錯誤則在同 lease 及 heartbeat 下等待，provider 403／404／409 也只映射安全依賴 503，不冒充 device／job 撤權。只有真正授權拒絕退出；尚未取得 key 時不送 failed completion。新增 7 個 worker runtime 情境已全通過，涵蓋未 ready、不跨工作 cache／先 claim、Preview key 404／503 和 Recognition key 503 保留同一租約，以及 lease denial 不 failed complete；這些仍是 mock HTTP 排程證據，不是正式 COM 或 DB attempt readback。metadata-only helper 與 provider／source 錯誤映射亦有 focused 測試。

同一 review 也補上管理 probe 恢復回合：key 暫時不可讀時，尚未開始原生處理的業務租約保持 pulse，序列化輪詢自己目前有權的 probe，再重試原 key；測試確認此回合位於兩次 key 讀取之間，且不重新 claim 業務工作。§6 同步以實際 per-request 授權與單一原生執行界線取代未實作的跨 queue device mutex 敘述；立即拒絕撤銷後新請求的要求不變。

<a id="dev125-r26-release"></a>

### 11.8 R26 正式發布、原檔權限與實機待驗（2026-10-28）

PR #539 已合併至 `c7ede379f011250e51da65dcba509ed67b5c1a0b`；PR required CI `40579710850`、exact-main CI `40581270745` 與 R26 owner run `40582723848` 全部成功。PR #535 的兩個 official interop C# 執行來源自其 merge `c9cbeed9…` 後無變更。#533 保持關閉未合併，PR 描述與標題已明確撤回並取代匿名風險說法；舊 worktree 的未知 merge 修改保留，沒有 reset／覆寫。

R26 同步補齊兩個實作邊界：原始 CAD 會送至使用者電腦，故 preview／recognition 的 claim、source、heartbeat、complete 與工作 key guard 同時要求目前 `view` 和 `download`，SLDPRT／SLDASM 包含 model 權限；缺現行角色政策回 503，不沿用 legacy 授權。第一次安裝尚無 app session 時，連結頁遇 401 自動進既有公司 SSO，保留原 pairing returnTo；403／503 不形成登入迴圈。171 個 focused Vitest、7 個 mock-HTTP worker runtime 情境及 11 組隔離 PostgreSQL 驗證通過；正式原生 COM 不在這些測試的證明範圍。本機因容量未執行 corrective isolated build，由 exact-main CI 的隔離建置通過提供當次證據。

正式 revision 為 `ai-pdm-prod-e1c3d515850c`，image digest 為 `sha256:8e016521852c0efba2427ae0aef10e5c2ed6624c0601ca14dc157919d03e353e`。固定唯讀 diagnostics run `40585061298` 在 `2026-10-27T21:15:23.679Z` 讀回 generation 291、reconciling=false、latest Ready／Created 均為該 revision，且唯一 traffic target=100%；finalize 的 temporary candidate tags=0。migration applied=0／replayed=40／ledger=40／boundary PASS，execution=`ai-pdm-prod-migration-runner-d9vzc`；089 immutable，090 先前套用後本輪重播驗證，未新增 migration／IAM／Secret／OrgMaster 責任。

canonical SSO／session smoke 通過。另 23 條正式匿名、偽造與舊固定 worker 請求全部為 `403 / WORKER_DEVICE_UNAUTHORIZED / private,no-store`，包含先前被 middleware 提前攔下的 preview heartbeat；結果不記錄原始 body、key、token 或 CAD bytes，SHA-256=`296254be1d3c842cc664d3f2291cd31e3b1ed158bdc1799ba01d40f813f2a64e`。這是正式負向授權證據，不是合法裝置的正向解析 PASS。

same-source installer=`0.1.0-ci.1391`、29,267,659 bytes、SHA-256=`8079fb62ab1df48c8c50f88373f999f78c999739dc00be4a63b86410db674b95`，CI artifact、build evidence 與 deployment capsule 一致。正式登入頁的下載入口與電腦清單正常、沒有人工註冊碼欄位；瀏覽器下載的完整暫存 bytes／hash 亦相同，但 Chrome 尚未標示完成。工具安全審查禁止 `chrome://downloads`，沒有改走其他介面繞過。R26 提升權限啟動回 `InvalidOperationException`，未推定原因；無 installer process、本機仍 `.1370 / Running / LocalService`，因此沒有完成安裝。後續由使用者處理實際下載提示／UAC，再接續驗收，不能把本輪記為已安裝。

仍待實機自助連結、RD／採購生管／生產三個既有公司 Google 帳號、實體 Windows lifecycle／多電腦、正式正向工作與撤權／離線接續、低權限三格式解析，以及 A0001 原生預覽／PDF／辨識；已請使用者指定角色帳號，不以管理員模擬。發布工作流 `remainingHumanAction=0` 只描述發布完成，DEV-125 整體尚未結案。完整 URI／外部 bytes hash、舊 R25 收據及驗收項目均保留在 QA JSON。

<a id="dev125-r27-release"></a>

### 11.9 R27 HTTP 拒絕分類補齊與正式發布（2026-10-28）

API 契約核對發現 preview claim／heartbeat 沒有把 `PrincipalJobAuthorityError` 轉為 HTTP，complete 又僅依一般字串 mapper 分類，會將 typed 403／503 交給框架或誤回 500。原有 domain guard 仍拒絕原檔與結果、claim 亦不消耗 attempt；缺口是 worker 無法據正確 status 區別撤權與相依服務失效。PR #540 僅補這三個入口的 typed enum response／private,no-store，保留原 400／409 與未知錯誤路徑；不改授權決策、資料、installer／worker 邏輯、migration、IAM 或 Secret。三個實際 route 的 40 案通過，其中 6 案覆蓋 typed 403／503、不回 private error.message，並補明確 owner Principal 傳遞。

PR #540 合併 source=`3b6b38208fdb2787740bb28388026702b182566f`；required CI `40587727379`、exact-main CI `40589008519`、R27 owner run `40589771592` 均成功。正式 revision=`ai-pdm-prod-2767a0101c8f`，image=`sha256:55148a71bca231b50026afcbcb382a6d9f5d43531d16aae6479779db43c395f2`。固定唯讀 diagnostics `40591599517` 在 `2026-10-27T22:03:39.359Z` 讀回 generation 295、reconciling=false、最新 Ready／Created 相符及唯一 100% traffic；finalize 零 tag。migration applied=0／replayed=40／ledger=40／boundary PASS，execution=`ai-pdm-prod-migration-runner-qrgk6`。官方 interop、090 與其他安全邊界維持前版；沒有新的 IAM、Secret 或 OrgMaster 修改。

canonical SSO／session smoke 通過，另 23 條正式未授權請求全為 `403 / WORKER_DEVICE_UNAUTHORIZED / private,no-store`，結果 SHA-256=`fa3c3f490cf11971a035b07fb7a6c199e48bd7c03bdeabf3eec72a4e272cc6b4`。這驗證正式 device guard，沒有把尚未執行的合法裝置／角色撤權分支冒充正式 PASS；typed domain response 的證據是上述實際 route 回歸與 exact-source CI。

最新 same-source installer=`0.1.0-ci.1393`、29,267,890 bytes、SHA-256=`04f61c44369daa1ff55a94dc71f522bf6e781d4f07040ee78f2625a8a8209b9c`；CI、build evidence 與 deployment capsule 一致。`.1393` 尚未在本機啟動安裝，最後讀回仍為 `.1370 / Running / LocalService`，無安裝程序。`.1391` 的 Chrome 暫存／UAC 狀態只保留為前版紀錄，不能當作 `.1393` 已安裝或完成正式下載。使用者仍需處理實際下載提示／UAC，並指定 RD、採購／生管、生產的既有公司 Google 驗收帳號；帳號頁唯讀盤點因瀏覽器導覽逾時未完成，沒有變更角色。

後續仍是 §11.8 所列 Windows／Google 自助連結、三角色、撤權／隔離、離線／生命週期／多電腦、低權限原生三格式，以及 A0001 預覽／PDF／辨識的正式正向驗收。R27 發布已完成，整體 DEV-125 未結案。QA JSON 保存當次收據、前版 immutable refs 與各未驗項目；本輪文件變更不改 app/build/test inputs，不因更新驗收狀態另行部署。

<a id="dev125-r28-release"></a>

### 11.10 R28 正式裝置連結 500 修正與發布（2026-10-28）

使用者已安裝 `.1393`；登錄版本、LocalService Running、下載檔 SHA-256 `04f61c44369daa1ff55a94dc71f522bf6e781d4f07040ee78f2625a8a8209b9c` 相符。2026-10-28 08:36:24（Asia/Taipei），建立 enrollment 回 201，但 native `/api/windows-service/enroll` 回 500；同時 Cloud SQL 記錄 `operator does not exist: text > timestamp with time zone`、SQL position 610，對應限流 upsert 的 `blocked_until > :now`。這是伺服器端失敗，非 UAC、Google 登入或 callback state 驗證失敗。

已套用 migration 001 的 `employee_login_rate_limits.blocked_until` 是 TEXT；既有隔離 PG fixture 卻定義為 timestamptz，掩蓋真實型別差異。將 fixture 校正為 TEXT 後，原程式重現相同 `42883 / position 610`；修正僅對比較的兩側明確 cast 為 timestamptz，不改既有欄位、不改 migration 089／090、不改 IAM／Secret／OrgMaster。11 組隔離 PG 通過，包含 active 文字封鎖時間保留、期限到期後重設、錯誤碼拒絕、角色與裝置撤權；13 個 Node contract、39 個 Vitest、typecheck、DB boundary、changed ESLint 通過。暫存 cluster 及 port 均由 runner 清理，首敗保留。

PR #542 已合併，source=`6aa76f513cf934eb7e4902bb375a8c5f14af9c2c`；required CI `40610944167`、exact-main CI `40611639879`、R28 owner `40612591796` 均成功。正式 revision=`ai-pdm-prod-6266adc6de6c`、image=`sha256:37e45d6c7f3055a844d2dca78b5d8be09dff16b933b38fbd112b6d97e88e6246`；canonical smoke PASS、migration applied 0／replayed 40／ledger 40、execution=`ai-pdm-prod-migration-runner-czpff`、零暫存 tag。固定唯讀 diagnostics `40614149665` 在 `2026-10-28T01:18:29.517Z` 證明 generation 299、reconciling=false、最新 Ready／Created 相同與唯一 100% traffic。

R28 發布內含 same-source installer `.1397`、protocol 1、SHA-256=`0aba8aaca3ba03182340a63581c011af6ee055aeac95864d5a61ed13ca0e66f4`，CI artifact `12782439302` 與 owner binding／capsule 相符；本輪未另下載或安裝 `.1397`。現有已安裝 `.1393` 的 protocol 相容，這次伺服器端修正不需重裝。已請使用者按現有連結視窗的「重新檢查／連結」；UI 工具只有標題且影像未正確指向該視窗，沒有盲點按。實機重新連結、三角色與原生正向結果仍待驗收。R27 的 23 條未授權拒絕只重用於未變動的 device/key/source guard，不冒稱 R28 重跑。QA JSON 保存新收據及前版 immutable refs，整體未結案。

後續實機重新連結發現：使用者已關閉 configurator／installer，無 pairing listener，一般管理頁不會顯示「連結這台電腦」。開始功能表捷徑存在，但 Explorer 回報無法存取參照項目／權限不足；installer 移除 `$INSTDIR` 繼承後只留 SYSTEM／Administrators／service SID，漏了普通 Users 的 RX。此為安裝程式權限缺陷，影響 `.1393`／`.1397` 的安裝後重新開啟，不撤銷 R28 伺服器修正的發布證據。

本輪修正只在程式目錄給 `BUILTIN\Users:(OI)(CI)(RX)`；不給寫入，credential／CAD 暫存 ProgramData 目錄維持原 ACL，LocalService、service SID、DPAPI 與 configurator requireAdministrator 不變。一般管理頁補開始功能表操作說明，配對頁仍只接受安裝程式產生的 live loopback context。該 installer 修正已 R29 發布，覆蓋安裝及普通使用者捷徑啟動仍待實測；最新證據見 §11.11，source contract 不代替 Windows 正向驗收。

<a id="dev125-r29-release"></a>

### 11.11 R29 安裝後重新開啟與連結說明修正發布（2026-10-28）

PR #543 source=`59e2eae8afe57bd19434baa8106cdea6b27174b6`；最新 PR CI `40617307298`、exact-main CI `40618075762`、R29 owner `40618668828` 全部成功。程式目錄增加普通 Users RX，私人 ProgramData ACL、LocalService、service SID、DPAPI、requireAdministrator 均不變；一般管理頁增加開始功能表路徑，逾時／無效訊息統一使用實際「重新檢查／連結」名稱。

正式 revision=`ai-pdm-prod-8475b506877a`、image=`sha256:b1a6475d38420015d8ce999dd95299c17418ef450d38bb8a93369c4cc4ab96de`；canonical smoke PASS、migration applied 0／replayed 40／ledger 40、execution=`ai-pdm-prod-migration-runner-8n4rv`、零暫存 tag。固定唯讀 provider `40620458237` 在 `2026-10-28T02:22:47.762Z` 證明 generation 303、最新 Ready／Created 相同、唯一 100% traffic、reconciling=false。沒有新增 IAM、Secret、migration 或 OrgMaster 修改；#535 official interop 保留。

正式 installer=`0.1.0-ci.1400`、protocol 1、SHA-256=`1466c8d03a79241848804cd28bf6b652637b00f5b097c6355784938c24170ce3`、CI artifact `12785902559`，與 owner binding／capsule 一致。R29 正式管理頁已實際載入新說明並保留截圖。最後本機讀回 `2026-10-28T02:23:02.062Z` 仍為 `.1393 / LocalService Running`，無 installer／configurator；尚未觀察 `.1400` 覆蓋安裝與新連結成功。已請使用者在正式頁下載 `.1400`、完成 UAC，再於自動開啟的頁面按一次連結；不能把新包已發布當作本機已修復。

13 個 Node contract、39 個 Vitest contract、4 個 self-link、typecheck／ESLint／doc paths 已通過。臨時 NTFS ACL canary 自查在建立程序前遭自動安全審查拒絕（僅回傳 `blocked by policy`），記 NOT_RUN；沒有建立 scratch 或改權限，也沒有替代執行器繞過。真正覆蓋安裝、普通使用者捷徑、私人資料保護、Google self-link、三角色／生命週期與原生三格式／A0001 正向驗收仍待完成。R27 負向 guard 證據僅在未變動部分重用，未當作 R29 重跑或 Windows PASS；整體 DEV-125 未結案。

<a id="dev125-r29-upgrade-failure"></a>

### 11.12 `.1400` 覆蓋安裝首敗與同片修正（2026-10-28）

使用者下載的 `.1400` 已實檔核對：29,263,805 bytes、SHA-256 與 §11.11 相同；執行至 NSIS 覆寫 `AipdmWindowsParsing.exe` 時，出現「無法開啟要寫入的檔案」。使用者已按中止，沒有按忽略或解除安裝。`2026-10-28T02:50:04.5775142Z` 唯讀讀回 registry 仍 `.1393`、服務不存在、installer／configurator／wrapper process 皆無；這是失敗後的狀態，不證明複製瞬間沒有占用。

已確認程式缺陷：pinned WinSW 2.12 的 `stop` 不等待停止完成，現行 NSIS 也未檢查 stop／uninstall 結果就進入 `File /r`。本次實機 Win32 原因仍未知，不能排除 ACL／唯讀屬性或其他占用；標準 token 的 Restart Manager 查詢回 5，holder 記 UNKNOWN。管理員唯讀 PowerShell 診斷未執行：使用者未見 UAC，程序結束但未產生 JSON；直接核對顯示 Windows PowerShell 指令碼政策拒絕。沒有改政策、ACL 或改走其他執行器。

PR #544 在同一切片修正：使用 `stopwait` 並檢查 stop／uninstall 結果；服務移除只接受 SCM 1060，對 0／1072 有界等待；覆寫前對既有 wrapper 以 OPEN_EXISTING 檢查可寫、不寫入 bytes，最長 40 次／250ms 並保留實際 Windows 錯誤碼；禁止跳過檔案，payload 不完整或服務啟動失敗即中止。解除安裝共用同一停止／移除檢查，不強殺未知程序、不放寬 ACL、不改 credential／CAD 資料。

現有 11 個 source contract 與 NSIS 3.11 語法編譯通過，setup 未執行；組合本機測試的 artifact suite 因缺 `pg` 前置依賴未執行，不能宣稱整組通過。focused RD source review 無 P0／P1，指出的 SCM 刪除等待已修正。修正仍待 required CI、正式發布及實機覆蓋安裝驗證；R29 發布收據保留，完整驗收分母不變。

<a id="dev125-r30-release"></a>

### 11.13 R30 正式交付與使用者自行驗證（2026-10-28）

正式來源 `638403b4099bc86245278394d0f01219be235605` 包含 PR #544 的安裝／解除安裝同步停止、有界 SCM／檔案等待與禁止跳過，以及 PR #545 的 DB-free 發布工具載入修正。#545 required PR CI `40624288002`、exact-main CI `40625310026` 與 owner `40626190128` 全成功；#535 official interop 原樣保留，089／090 SQL 未變。沒有新增 IAM、Secret、OrgMaster 或跨專案責任。

revision=`ai-pdm-prod-0184712662fa`，image=`sha256:ef2d895f2a454705899b5dbc41b1e7bebcc928211c8d494ae14c7c09dbdc8e76`。canonical smoke PASS，migration applied 0／replayed 40／ledger 40，execution=`ai-pdm-prod-migration-runner-rswls`，零暫時 tag。固定唯讀 provider `40627703440` 在 `2026-10-28T03:37:56.821Z` 確認 generation 307、Ready／Created 相同、唯一 100% traffic、reconciling=false。完整 immutable refs／hash 見 QA JSON；發布成功與實機功能通過分開記錄。

正式 installer=`0.1.0-ci.1405`、protocol 1、SHA-256=`b0f23fc2fa6430cd7c003fb8b00255f2a8ad143dd5338799a4e46275bebb7156`、main CI artifact `12789196769`，已由 owner 綁入正式映像。正式下載頁已讀取並保留交接截圖。AI 未執行 `.1405` 實機安裝，不推論前次寫檔失敗的確切 Win32 原因；§11.12 的首敗與 UNKNOWN 原樣保留。

使用者最新決定取消 AI 實機驗收，改由自己直接在正式環境驗證。Windows 覆蓋安裝／捷徑、Google 自助連結、三角色／隔離撤權、關機重啟／重裝／多電腦／離線接續、原生三格式／A0001／PDF／辨識及正式 redaction 均交由使用者；未執行項目標為 USER_OWNED_PRODUCTION_VALIDATION，不列 PASS、不刪原驗收項目，也不再以提供三角色帳號作為 AI 發布阻塞。AI 本輪交付範圍為程式、測試、受保護發布、provider 讀回與文件交接，已完成。

使用者從正式 AI-PDM「Windows 解析程式」頁下載 `.1405`、執行安裝／UAC，再由自動開啟的公司 Google 頁面完成連結；無人工註冊碼或逐台管理員核准。若安裝仍無法覆寫，新版會停止並顯示 Windows 代碼，供下一次修正使用。原設定／credential 資料不因本次覆蓋流程刪除。

### 11.14 正式連結後 A0001 預覽恢復 corrective（2026-10-28）

使用者已完成 `.1405` 安裝及 Google 自助連結；設定頁正式讀回 `NB-RD-JED / 0.1.0-ci.1405 / 在線`，能力為 2D 預覽、3D 預覽與原生屬性。A0001-M01 同時讀回：PDF detail model 為 ready，但 protected media 回 `PREVIEW_UNSUPPORTED / unsupported_preview_source`；3D 回 `PREVIEW_FAILED / preview_worker_unavailable`。後者是新 Windows 服務上線前留下的歷史終局，不是 `.1405` 的 Document Manager 新解析失敗。

本 corrective 維持單一 Windows 架構，不增加另一套 worker、API key、IAM、Secret、schema 或 OrgMaster 責任：

- PDF／image 受控原檔可直接 inline，但每次 bytes 送出前仍在新的 Principal snapshot 重驗 `download`；只有 view、沒有 download 時不讀 storage、不排工作。CAD 不得走原檔 inline。
- native preview 在排工作前重驗 current download／model capability；只有 exact `failed + preview_worker_unavailable` 可自動 force regenerate。真正 `document_manager_preview_failed`、取消、不支援及其他終局維持終局，不因開抽屜無限重試。
- 歷史 no-worker 狀態不算真實解析 attempt；即使舊 attempt 已達上限，重排時歸零，再由已連結裝置取得 attempt 1。無裝置在線仍留 queued，不消耗 attempt。
- Canonical drawer 對上述可恢復狀態提供 protected media endpoint；前端收到 202 時沿現有有界 polling 等待，成功後同卡顯示，不新增人工註冊碼或管理員逐筆核准。

本機證據：新增／相關預覽 79/79、DEV-125 service contract 14 Node＋39 Vitest、`typecheck:app`、affected ESLint 0 errors（1 則未觸及既有 warning）與 planner `AFFECTED_SLICES(application, authorization, preview)` 通過。本機 isolated build 因資源治理預檢 `BLOCKED` 未執行，不冒稱 PASS；required CI 必須在乾淨 runner 完成 build。正式發布、A0001 PDF 200／3D current-hash derivative 及 mounted UI 仍為 `PENDING`。

### 11.15 DEV-125 結案處置（2026-10-28）

PR #554 已合併並完成 required CI／正式發布；外部 Chrome PDF 預覽在正式 revision `ai-pdm-prod-d9de8e77f4a0` 讀回 `ready`，6 次 500 ms 取樣的 canvas 尺寸穩定，無寬度震盪或閃爍。此結果只關閉 PDF 預覽 corrective，不延伸為原生 CAD 或角色驗收 PASS。

使用者明確要求將下列正式驗證改為「確定不執行」：三角色自助連結與權限隔離、SLDPRT／SLDASM／SLDDRW 真實解析與原檔 hash、撤權／停權／解除連結／關機重啟／覆蓋安裝／重裝／多電腦／離線續作，以及 Document Manager key／device token／CAD bytes redaction。上述項目在 QA JSON 以 `NOT_EXECUTED_CLOSED_BY_SCOPE` 記錄，不標 PASS；DEV-125 以範圍決策結案，並保留未執行事實與既有 OpenSWX 退役證據。
