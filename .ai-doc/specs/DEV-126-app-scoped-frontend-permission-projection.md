# DEV-126：AI-PDM 地端 SSO、單一前端權限來源與無感換頁

2026-12-11 權限快照增量見 [DEV-121 一次登入，一份權限](DEV-121-login-session-permissions-and-background-jobs.md)。本機續期沿用原快照，普通角色變更於新登入生效，人物停用與明確登出終止工作階段。下述原有候選與驗證紀錄適用其受測版本。

## DEV-126 本機持續登入增量（2026-12-10，候選）

沿 `JENFU/DEV-021#local-persistent-login`，AI-PDM owner native task 為 `AIPDM/DEV-126#local-principal-quick-login`。正常入口改由 `npm run dev:local` 管理：預設 `solo`，明確 `joint`；launcher 轉交原生 `scripts/local-host.mjs` 的 standalone/integrated 模式。僅在 owner 驗證 development、loopback origin、模式、keyring 與本機 `jenfu_local_*` PostgreSQL target 成功時簽發 Principal session v3：`expiresAt:null`、`persistence:local-unbounded`、`policyVersion:jenfu.local-session-policy.v1`。本機工作台收到首次可見且可信的指標或鍵盤操作後，透過 `/api/auth/me` 核對原登入標記與資格，續存有界 400 天 cookie；背景輪詢、重新整理及恢復查證均不續存；伺服器 session 無固定時間期限。正式 Google／其他 v2 session 仍使用原有限期限，central handoff v1 也只核發有限 session。

Joint parser 精確支援 central-test `jenfu.local-host-handoff.v1`（有限）與 v2（null source expiry），另支援 Google `jenfu.local-google-handoff.v1`。Google proof 只接受精確的 verified email、`google.com` 與 `secondFactor:null|totp`，保留 AAL1/AAL2；三種交接均保留一次性 code、issuer/audience/callback、PKCE、mapping、auth epoch、assignment 與最多 60 秒 assertion 驗證。登入 callback 使用已驗 integrated launcher 的 local DB，不做日常 upstream authorization introspection。

撤銷沿 PDM 原生 registry、Principal auth epoch、帳戶 lifecycle/profile version、登入人物版本、管理員停用與登出/切換人物檢查；只使用 local-only `114_dev021_local_unbounded_principal_sessions.sql` 與 `115_dev021_local_unbounded_application_administrator.sql`，前置 local `112`；由既有 `local:host:install-people` 在已驗 loopback target 依序安裝。不加入正式 manifest；bounded session 相容既有正式 schema。Platform 在 Google authorize/token exchange 會 fresh 核對 provider disabled、email 與 `tokensValidAfterTime`；PDM 不在一般業務請求查上游。Platform provider 撤銷在 PDM session 建立後的非同步傳播尚未由本 owner 證明，須納入共同撤銷驗收，不宣稱通過。

本候選 focused session/parser/launcher、targeted 固定入口 QC、process ownership 與 DB boundary 通過。Disposable PostgreSQL 18 原生 component 已驗 local114/115 實際安裝、700 天 session、公司範圍、人物停用、原生 policy manager／review／publish 及登出撤銷，中央 HTTP 完全停用；完整 log 為 `output/dev021-local-persistent-login/tests/persistent-native-postgres-r3.log`。首次 runner 缺 TS loader、fixture 遺漏 migrator role、過期 launcher QC oracle、stdout 混入人類 URL 及 bounded mock 缺 version 的失敗各自保留，修正後 targeted 檢查通過。兩次 task-owned PG ports 62988／53994 已釋放且臨時目錄移除。本輪不再本機 full build/typecheck；依主控排程重用後續 required CI 的 app 檢查。PR #666 保持 draft，required CI 與共同 solo/joint 正常讀寫／回訪／撤銷組合驗收尚未完成。結構化進度與 fixture 見 [`handoff.json`]（本機留存，版本未核 `../../output/dev021-local-persistent-login/handoff.json`）。

## DEV-021 本機雙入口候選（2026-12-03，開發中）

### 2026-12-04 真 Google 實鏈與獨立合成補測

Platform 獨占真人 Edge 的正常登入及 UI 證據，PDM 只讀自身 DB／版本化契約，不接收 cookie、token 或 storage-state。真 Google principal `local-dev021-google-suite` 已正常取得 v2 App admin、新建 A0066-M01、正常撤回及恢復，再以新 session 建立 A0067-M01。原生 snapshot 的 88 項能力 × drawing／part／model／transfer 決策重播各全允許、跨公司全拒絕，這是 service 層，不稱 UI 全矩陣。restore 新 grant=`5a5bf60a-10a8-4862-b0a8-81e8a6b1c430`，mapping／assignment=13、source=19；兩筆舊 session 保持撤銷，新 marker 僅一筆且 actor 對應同一 principal，否定 marker 零筆，A0065／A0066 原版本與 payload 保留。

R1 撤回逾期未發布，正常 reconcile 補 prepare 後以 cancelled 收尾；該時點舊 session 失效不算撤回成功。R2 正常新 command `b4c66406-cf00-4eda-bef0-92193550ca53` 在 04:43:24.396Z 撤銷新基準 session，prepare receipt `b7ac7d94-79d7-4e63-875f-5e21865d4e9c` 於 04:43:24.398Z；04:43:26Z DB 實際讀回舊 grant/source17 尚在且 pending1，published terminal `4fdeda81-0990-4328-bf12-8604cfcef025` 於 04:44:30.166Z，終態 grant空/source18/pending0。Platform 的舊 session／正常表單拒絕是終態後 HTTP 樣本，不冒稱 prepublish HTTP watcher。詳細收據為本工作樹 `.tmp/dev021-integration/google-r2-terminal-native-proof.json`、`google-restore-native-proof-1796360049627.json`、`google-restore-native-matrix.json`，真人 UI 收據由 Platform `output/dev021-pdm-verification/` 保存。

既有 worker19408 的同 hash preload 確實記到三次正常登入各一次 authority 入口；read/create/reload 兩窗各528／261筆local SQL，driver層上游SQL／HTTP均0。76個DB函式及11份App來源hash核對未漂移。nested PG計數未追溯到這些Google窗口，不從driver0推全SQL0。後續read/reload補窗因CUA無法確認Windows URL而安全停止，即使after差值0亦記 `WINDOW_NOT_EXECUTED/NOT_MEASURED`（`google-nested-supplement-closed-1796360746911.json`）；沒有換browser、接真人session或延長TTL。

為獨立補後端缺口，原PR新增 `scripts/dev021-integration/synthetic-http-window.mjs`，只用 Playwright request API 的新HTTP context，不啟動／附接browser，不讀真人state。固定合成selector `pdm-engineer` 對應 issuer=`urn:jenfu:local-principal-sandbox`、subject／Principal=`local-catalog-rd`、Employee=`employee-local-catalog-rd`；不要拿selector查canonical。既有任用為 `local-assignment-catalog-rd-ai-pdm-role-rd`，direct employee、role-rd、v7、workspace/company-jenfu，有 `numbering.create/workspace.view/workspace.update`，不需新App-admin grant。精確Portal profile及versioned reader證據為 `synthetic-engineer-selector-proof-1796362621422.json`、`synthetic-engineer-exact-target-1796362603549.json`；實際寫入前重新讀取revision，不把當時17當永久CAS。

同一task window依序執行（每步仍由主控單一排程）；auth觀察與計數彼此獨立，已有正常bootstrap／fixture可先observe，baseline／ordinary計數可在writer完全閉合後另開all短窗，未量前仍NOT_MEASURED：

```text
node scripts/dev021-integration/synthetic-http-window.mjs preflight <window-id>
node scripts/dev021-integration/synthetic-http-window.mjs baseline <window-id>
node scripts/dev021-integration/synthetic-http-window.mjs ordinary <window-id>
# 計數DONE後由Org還原PG none；Org確認writer空檔才執行下面的observe。
node scripts/dev021-integration/synthetic-http-window.mjs observe <window-id>
# observe單次等待Org writer-ready、即時舊intent、新登入拒絕、正常restore，再新登入/修改。
node scripts/dev021-integration/synthetic-http-window.mjs cleanup <window-id>
```

`preflight`／計數要求task PG53461為all、現役worker同hash hook-ready及76個函式definition hash相符。Org PG owner啟用及還原，無重啟、schema／任用／session修改或counter reset。`baseline`由正常Portal測試登入及產品PKCE發行新合成session，記實際nested v6一次；若已有自己的bootstrap session，先正常logout精確那一筆再量新合成登入。`ordinary`可正常POST建立自己marker並GET，已有bootstrap fixture則只正常PATCH該work、payload不變且版次+1，不修改A0065～A0067。HTTP／driver／nested before-after證據與實際動作均到齊才PASS；其他App登入／授權writer須短暫hold避免全DB函式統計污染。

`observe`參照原owner單次signal時序，不要求主控在55秒內手動轉送。它先以wx建立 `.tmp/dev021-integration/synthetic-http-<window-id>-plan.json`，綁observer PID／source SHA／工具hash、精確Principal／Employee／assignment及兩個新command UUID。Org writer讀plan、先完成可正常restore的前置，才在自己 `output/dev060-local-host/` 寫plan指定writer-ready檔；observe在收到綁定一致的 `phase=writer-ready` 前不簽code。接著未消耗code只留記憶體，55秒預算從authorize送出前開始；PDM寫plan.revokeTriggerFile（phase=revoke-ready），Org才正常撤回該assignment。observer即時驗舊session／舊intent拒絕；到期NOT_RUN、不放寬TTL。Org完成published/terminal/pending0後寫plan.orgRevokeClosedFile（phase=revoked），PDM再以versioned reader確認grants空及pending0，正常新登入須拒絕，才寫plan.revokeProbesFile（phase=revoke-probes-complete/result=PASS）。Org正常restore同一assignment後寫plan.orgRestoreClosedFile（phase=restored），PDM正常新合成登入、GET及PATCH自己work，再寫plan.completedFile。所有signal沿 `jenfu.dev021.pdm-owner-signal.v1`，必須與plan的runId、principalId、employeeId、assignmentId及兩個commandId逐項相符；Org只寫自己的signal路徑。失敗保留FAIL訊號，若已撤回仍須走正常restore收尾，不把cleanup當PASS。這段auth recovery不宣稱nested計數；量測窗與writer窗分開。私有狀態只接受工具固定window、明示合成issuer／principal及本機cookie，錯誤只輸出白名單code／counts。

這些合成結果只補後端／HTTP契約，不替代已完成的真人Google UI。工具聚焦自查38項通過，含拒絕外站redirect、Google來源／state、未知cookie、服務不可用不得充當授權拒絕、55秒期限、owner signal binding及既有planner。實際preflight在PG還原none時正確NOT_RUN且登入前停止。其後主控確認Grease計數窗已關並允許獨立人物baseline，沿已提交4abc5717f helper正常合成PKCE登入、permissions200、新建自己fixture201、work／session重讀200；window=`pdm-rd-http-20261204-r1`，work=`1c2c6cad-4cc3-4585-be97-faa279cd75dd`，marker=`DEV021_SYNTHETIC_PDM_RD_HTTP_20261204_R1`，版次1，收據 `synthetic-http-pdm-rd-http-20261204-r1-bootstrap-1796363613437.json`。未跑shared正控制、nested計數或改權，未簽舊intent；Grease角色writer仍優先。4abc5717f兩項required CI成功run47275770855，後續signal收斂須依新HEAD再讀回CI。全部PR合併及正式發布仍待主控綁定HEAD與既有必要gate。

合成首輪（HEAD `5584564fa`）已實際執行而非等待計數：READY 06:11:42Z，Org command `f8ff65cf-5f9a-4203-ae6b-7b59db4c28ec`／operation `c2552145-5677-4c57-a43d-4dea0e1cc640` 正常撤回回503/PDM_PUBLICATION_PENDING，observer於06:12:01Z記TimeoutError/FAIL，沒有有效舊intent拒絕樣本。原收據保留 `synthetic-http-pdm-rd-http-20261204-r1-observe-1796364721197.json`。Org正常reconcile的readback為404/282及86ms，POST 5052ms、後續readback 5013ms timeout；期限及production timeout均未修改。首輪06:11:48.779～06:12:02Z實際worker19408有56筆local SQL，沒有撤權read/apply函式；App log顯示receiver readback route編譯及連線aborted/ECONNRESET。這支持尚未進入撤權DB邏輯，因缺逐request關聯，不能斷言唯一失敗跳點或把它當caller拒絕。正常reconcile於06:16:54.582Z撤銷原合成session；06:19:37Z原role-rd仍有效且operation fence未清，不算撤回成功。停止fresh intent／新command，先閉合同一operation；nested仍NOT_MEASURED。

只補測具失敗checkpoint及 `observe <window-id> <attempt>` 可選參數：同一工具自建fixture／synthetic state可沿用，每次plan與全部signal採獨立attempt名稱及fresh command IDs，不覆寫首敗、不讀其他state。它不是重試授權或自動重送；仍需原operation收尾、fresh baseline與writer-ready，原55秒code預算不變。

R2配對未執行：observer於06:41:01Z結束（NOT_RUN_OWNER_SIGNAL_TIMEOUT），writer-ready於06:42:48Z才到，兩者path／phase／command相同但時序晚107秒；無code／role命令。R3對齊新plan後真READY為06:50:16.461～06:51:11.461Z，正常撤回command `fc08f6de-e17c-4fd4-8515-9700f140fb3b` 再回503/PDM_PUBLICATION_PENDING，observer保留NOT_RUN_OLD_INTENT_WINDOW_EXPIRED而未消耗到期code。原operation `7e7555eb-c04d-48a6-9354-5e8bafb2aafd` 已沿正常cancel收尾，terminal receipt `fd59caa4-81bb-48d2-be4d-58561a8e19f4` 於06:54:20.249Z；非正常撤權成功。此窗Portal readback8.2秒503，PDM重新編譯readback route並連線中止，1088筆local SQL但無receiver read/apply入口；DB等待快照無blocker。不把早先5秒預算問題視為所有失敗唯一原因。

最小本機修正：`next.config.mjs` 僅明示development＋兩個integrated模式＋loopback且無Cloud身分時採onDemandEntries的5分鐘保留／4筆最近入口buffer；其餘模式不加設定。已核安裝Next的60秒idle淘汰及buffer原始碼。正常launcher只在integrated啟動時對自己的固定POST/readback做一次匿名空body guard probe，原生handler須401/pdm_revocation_caller_invalid才印LOCAL_HOST_RECEIVER_READY；無授權資料查詢／ticker／中央依賴。standalone不做probe。啟動最多90秒，單次30秒，只有listen前ECONNREFUSED可重試；shutdown取消暖機並保留原子程序／lease release流程。observer另在writer-ready後、簽code前暖好Portal與PDM四個固定guard入口，code55秒與operation60秒不變。原生middleware不在這些路徑回該401，guard code與實際Next編譯log共同證明進入handler。12項HTTP／去敏、9項launcher／IPC及28項planner聚焦自查通過；真匿名probe含PDM readback3.827秒401。冷啟／idle後合法caller receipt readback與正常撤回／恢復實鏈仍待Platform單站正常重啟及Org窗口，未先記PASS。

7c8c55017的required CI run47285764511：DB lane成功，Slice QC在isolated build讀Next config時因builder不複製launcher helper而ERR_MODULE_NOT_FOUND；保留首敗，未跳gate。修正將同一純cache函式留在自足next.config，暖機helper僅供launcher，不擴改歷史隔離builder。新增真實copy-only config production import回歸，無scripts目錄仍成功且onDemandEntries未設定；本機10項launcher／IPC、12項HTTP／去敏及28項planner通過。此前同worker38776的75秒idle匿名handler實測（普通四入口後）38／21ms且receiver重新編譯0次，僅支持匿名handler與不變cache行為，不當合法caller receipt或新worker證據；收據 `receiver-idle-guard-1796367859137.json`。首筆額外GET的405測具預期錯誤保留 `receiver-idle-guard-1796367813241.json`，非產品授權失敗。Platform正常parent wrapper啟動／有效caller仍單獨核對。

### 共同隔離資料庫與正常圖號附件實鏈

主控續令的 PDM 整合窗口已備好分階段元件：本工作樹 `.tmp/dev021-integration/window-ready.json` 與原 `handoff.json.measurement` 提供 preload 絕對路徑、SHA-256、trace sink、精確 `private/integrated-window-env.json` 及正常 `scripts/local-host.mjs --integrated` 入口，由 Platform 唯一排程／重啟其自有 12020；本 owner 不自停 12020／12021／PG。現有 `pdm-admin` session 保留為舊 session，A0065-M01、work及附件既有證據沿用。`pdm-window.mjs` 支援 baseline、arm-grant、reject-grant、admin-allow、arm-withdraw、reject-withdraw、restored；arm 階段才即時產生未消耗 code，原子寫 watcher READY、55秒保守期限及測具 hashes，40/60秒真窗口內不改測具／放寬期限。代表寫入使用正常 guarded PATCH、原 payload 不變但 native rowVersion 加一；未取得真 v2 App admin snapshot及完整權限投影前不執行寫入。任用、先撤銷後發布及恢復由 OrgMaster／Platform owner 執行，PDM 元件不寫其他 core。

本機 measurement preload 固定為 `.tmp/dev021-integration/pdm-call-trace.mjs`，SHA-256 `52ab49021e31f315d3daeb2a3cf0ed26a4eb005320a6c9d538f980d78b21ed8c`。driver/fetch hook 只用於明式本機模式，輸出 counts／function names／hash，不輸出 SQL text、參數、token、cookie 或 code。真實低權限 pg.Client及loopback fetch probe已觀察2次local SQL、1次上游SQL、1次HTTP且敏感參數不落log；NODE_OPTIONS環境檔實際載入同hash也通過。這些是測具 positive control，不能代替正常 App 量測。每個真正 server worker listener PID 必須有同hash hook-ready，未載入、沒有positive control或未追蹤的null不可視為零。

只讀實際PG函式／view／trigger與source hash audit（`.tmp/dev021-integration/upstream-coverage.json`）找出66個PDM own functions中13個可能到上游，不能只憑頂層driver SQL判整體零查詢。共享PG原 `track_functions=none`；由provider在本次有界窗口啟all＋reload，本owner未改PG設定／權限或reset counter。同runtime角色、同實際v6 reader的positive control已在PG統計觀察到巢狀v6／v5各1次（`nested-positive-control.json`）。窗口將對76個own upstream-capable／Org／Platform函式做source-hash綁定before/after，正常App登入須實際看到effective reader一次；一般讀寫須driver HTTP／SQL零、巢狀delta零且local SQL大於零。統計reader的pg_stat_clear_snapshot只清本連線讀取快照，不reset全域counter。SQL inline不可逐個觀察的部分，以外層SECURITY DEFINER／PL函式、上游能力entrypoints及source reference graph交叉覆蓋；覆蓋不了即未驗，不從preload零值推論。

本輪選定整合本機callback使用local caller，先於GoogleAuth/gaxios分支返回，唯一該路徑broker HTTP使用global fetch；一般選定native session／permissions／drawing work讀寫／local repository附件路徑不走Google token transport。正式Google、device/service enrollment、cutover維運及中央命令receiver／reviewer bootstrap／publication readback不在「一般人員授權查詢零」這組測量中，不能混入或延伸其零值。本輪任用／代表寫入／真正worker的正常登入計數尚待Platform窗口，準備資料不記為整合驗收PASS。

窗口測具的可審核來源交付於 `scripts/dev021-integration/`；目前私有 staging artifact 與來源逐檔hash相同，preload位置/hash保持不變，不在真窗口中替換。原PDM瀏覽器cookie已自然到期，而native row仍未撤銷及保留效期；不把cookie到期401當成撤權PASS，也不改效期／重放過期cookie。baseline可在Platform排程下正常新登入建立撤權前session，原state/native資料保留。一次唯讀連線診斷的Playwright預設錯誤帶出測試Portal cookie；本owner已告知主控並提供既有private state的精確entry指標，中央owner負責只撤銷該Portal session並readback，非global logout或升epoch。新測具只輸出白名單錯誤分類／數值，不輸出message／stack／任意assertion值；兩項含cookie/header/callback敏感fixture的去敏回歸已加入原test:local-test-admin。原私有state及含敏感內容的錯誤不進Git；中央精確cleanup完成及正常新基準前不開writer。

2026-12-03 Windows 程序關閉增量：PDM owner script 依 Platform 現行 `shutdown:{channel:"ipc",message:"shutdown"}` 接受原始字串，只有啟動它時開出的 Node ChildProcess IPC channel 可傳入；沒有 HTTP 停止入口、port-to-PID 猜測或 stop file。控制器應直接啟 `scripts/local-host.mjs` 並帶 `stdio:["ignore",logFd,logFd,"ipc"]`，以該 ChildProcess handle `send("shutdown")`，等待實際 exit。父 IPC 斷線與互動 SIGINT／SIGTERM 沿同一清理流程；無關物件／字串忽略，重複 shutdown 不重送清理。

此能力僅適用更新後新啟動的 ChildProcess；既有 12021 舊 runtime 為主控驗收保留，未原地掛接或假稱支援新 IPC。主控更新自己的整合 entry 時，讀取 owner `handoff.json` 的 `shutdown` 欄位；12020 仍由主控依原 fingerprint 控制及在適當時機重啟，本 owner 不停止它。

Windows 的 `child.kill("SIGTERM")` 會直接終止目標，原 wrapper 因而不能保證 lease cleanup。新 `scripts/local-host-next.mjs` 只把私有 IPC 轉成該程序內 Next CLI 的既有 SIGTERM handler；Next 保留自身 worker 的停止／等待責任。wrapper 先等待 Next child exit，再用本次 acquire 回來的原 binding／consumer／lease release，等待完成後才關閉父 IPC 並結束。啟動期間的 stop 會避免再啟 Next；release 失敗會非零退出，不宣稱成功。未新增公開管理端口或跨程序廣域終止權。

focused 入口與 IPC 回歸涵蓋兩模式、無關／重複訊息、父斷線、acquire 中停止、Next handler 初始化中停止，以及 release 失敗；收據為 `.tmp/dev021-integration/ipc-tests-final.log`。另以 Windows 真實 Next 16.4.6 與自己安裝的 data-service 1.0.1、原 external PG53461，啟額外隨機埠 54663 實測：wrapper14552／CLI42808／server42276 共三個 exact process fingerprints 全退出；原 lease 移除、listener 釋放，shutdown 至退出1190ms；外部 PG 及其他保留 consumer 的 lease 不變。結果在 `.tmp/dev021-integration/ipc-real-receipt.json`、`ipc-real-smoke.log` 與 `ipc-smoke/runtime.log`。該 smoke runtime 已結束；原 12021、12020、資料與 session 均未停止或重建。先前圖號／附件／預覽證據沿用，中央 App admin 與撤銷整鏈由主控／OrgMaster 組合。

同輪發現中央 scenarios 已有 `pdm-admin`，故以正常 PDM 按鈕 → Portal 人員選擇 → PKCE 登入，native me 兩次200，但「App 系統管理員全權」預期未通過（3/5頁、20/51動作拒絕）。只讀自己 native snapshot 與既有 OrgMaster versioned readers 後確認，該 identity 對應 `local-catalog-pdm-admin`／`employee-local-catalog-pdm-admin`，有效任用其實是業務角色 `role-pdm-admin`／`pdm_admin`，catalog v7、assignmentVersion=3、sourceVersion=9，source_grant_id／admin_catalog_sha256／role_definition_hash 均 null。native snapshot 的 applicationAdministrator=null、canManageRolePolicy=false 與上游一致；這不是已驗到有效 App 系統管理員被錯誤降權。

中央精確待辦：由 OrgMaster owner 經既有任用流程提供 `application_system_admin(ai-pdm)` 的真實有效投影，stableRoleId=`role-application-system-admin`、global/null、sourceGrantId非空，catalogVersion=`ai-pdm.administration.2026-12-01.v2`、adminCatalogSha256及roleDefinitionHash均為 `cb5faa69f9adf0055f0ee9fb2dd72840a94823d18a802ff8f6b8654355e630e4`；沿正常先撤銷後發布，再新登入。PDM 不把原業務 `pdm_admin` 角色、人物標籤或前端 flag 自動升為 App 系統管理員。原失敗與只讀診斷保留於 `.tmp/dev021-integration/central-admin-receipt.json`、`central-admin-diagnostic.json`；`.tmp/dev021-integration/private/integrated-admin-browser-state.json` 保留這次正常登入 session，供主控觀察後續撤銷，不得輸出 cookie。本輪沒有改中央任用／投影或其他 core。

2026-12-03 本輪由主控接入 Portal `http://localhost:12000`、PDM 整合 `12020` 與單機 `12021`。兩模式同用 OrgMaster owner 管理的 disposable PostgreSQL `127.0.0.1:53461/jenfu_local_shared_daily`，已核對實際 data_directory 為 OrgMaster 工作樹 `.codex-tmp/dev021-pg`；未接日常 PG。PDM 使用原低權限 `local_pdm_runtime_d126_20261029`，只安裝自己的 local-only 111／112 及三名本機人員，保留既有 schema／catalog v7／資料。原本地附件 19 files／5,141,454 bytes 複製至本工作樹隔離 repository；既有 GCS placeholder 保留，未讀取正式雲端附件。

精確非秘密交接為本工作樹 `.tmp/dev021-integration/handoff.json`。兩模式 binding、環境檔與 relay 方向 token 交接位於同目錄 `private/`，不可將其內容放入 Git、log 或聊天。callback 固定 `http://localhost:12020/api/auth/jenfu-sso/callback`，兩模式 session key／issuer／cookie 分離，data/repository 共用本工作樹 `.tmp/dev021-integration/data`、`repository`。自有 data-service 1.0.1 安裝位置與 external binding 沿上方交接；PG 啟停責任仍由 OrgMaster owner 保留。

真實正常流程已通過（RD 自查，無視窗 Microsoft Edge）：

- 單機 `/login` 選「PDM 本機系統管理員」，正常「建新料件及編號」表單建立圖號 `A0065-M01`、研發版 0.1，POST `/api/numbering/records` 回 201。drawingId=`drawing-formal-376f566c-25a3-4a37-9647-1b3e4d32ae10`，workId=`3a7036cc-2ae5-4c85-9e3d-26e278ad22fd`。
- 正常「加入本版檔案」上傳 `DEV021-PDM-proof.pdf`（623 bytes）回 200；正常下載回 200，SHA-256=`8c80a31a42debcb0d7f08fb3e5652a830912ae91121cc2c0410801d37aeb9845`。bindingId=`13ac30b3-40f6-49c0-8959-6d4b4fae6ae3`。
- 整合 `/login` 的正常登入按鈕導向 Portal，選「中央測試研發」（`pdm-engineer`，沿既有 `local-catalog-rd` 任用），經一次 PKCE callback 回到同一工作頁，圖號／版次／檔案相同；下載 SHA-256 相同，native `/api/auth/me` 再讀兩次均 200。沒有複製別人的 cookie 作為正常登入證據，沒有變更中央任用。
- 正常登入「PDM 測試採購」，workspace 查看、PATCH 修改及 POST 送審均為 403 `permission_not_granted`；原資料與 rowVersion=2 不變。兩方向互用 cookie 均 401。正常登出 200，舊 cookie 重送 `/api/auth/me` 為 401。

可重現腳本與收據保留於 `.tmp/dev021-integration/`：`ui-login.mjs`、`ui-create.mjs`、`ui-upload.mjs`、`ui-central-read.mjs`、`ui-negative.mjs`；`create-receipt.json`、`attachment-receipt.json`、`integrated-read-receipt.json`、`negative-receipt.json`，畫面與各輪 log 位於 `ui/`。建立腳本會建立新的隔離資料，後續重播須用自己產出的 receipt；不要重播成正式業務資料。早期 UI runner 未等 hydration／上傳 ready 的 timeout 原 log 保留，當時無 POST，未列為產品 PASS。

真實入口另找到 launcher 未固定 shared schema search_path，導致首次 `/api/auth/me` 503、workbench 500。已在 `local-host.mjs` 明示 `DEV010_N2_DATABASE_BOUNDARY=required`，重啟僅本任務 12021；相同原 session 讀回全部恢復 200，再完成上方產品流程。新增 `scripts/local-host.node-test.mjs` 驗兩模式傳入 Next 的 schema boundary、獨立模式／origin／目錄，並清除舊 sandbox flag，已納入既有 `test:local-test-admin`。兩測試、28 項 planner、affected ESLint 與 diff check 通過；較早完整 build／guard／catalog／PG component 證據維持其原責任有效。

附件畫面複查另外發現新 launcher 直接呼叫 Next，未經 `dev:server` 的既有 predev 資產準備，因此有效 PDF（已用 PyMuPDF 獨立解析一頁文字）上下載成功但預覽顯示不可用。launcher 已在啟動 Next 前呼叫既有 `prepare-dev-082-ocr-assets.mjs`，失敗會沿原 finally 釋放 lease。入口回歸增加資產先備妥的斷言，兩模式均通過。實際資產生成後只重載原附件，未重建圖號或重送上傳；12021／12020 的 PDF 均 render-state=ready、page=1、pageCount=1、canvas=907×302、無 pageerror。證據為 `.tmp/dev021-integration/prepare-assets.log`、`entrypoint-assets-tests-r2.log`、`preview-receipt.json`、`ui/preview-standalone.png` 及 `ui/preview-integrated.png`。先前無預覽截圖保留為首敗，以上方新增證據校正，不改寫舊結果。

目前 12021 listener PID=`25368`，parent=`33620`，由本工作樹 `launch.mjs standalone → scripts/local-host.mjs → Next` 建立，log=`.tmp/dev021-integration/standalone-r2.log`，為主控後續聯測保留。12020 由 Platform 主控管理；不停止它或 PG53461。主控完成組合驗收後，須重查 PID／command／port 所有權，僅停止本 12021 程序樹，確認 lease 釋放，再決定是否移除本工作樹 `.tmp/dev021-integration`。不要把保留資料目錄當成可任意清理的日常資料。

本輪原生登入／讀寫／附件未遇到中央 reader ACL 缺口；未擴張其他 core 權限。中央反向撤銷整鏈、全部跨站撤權／發布順序、真人非正式 Google 核身與最終主控整體驗收仍由主控保留為未驗；中央測試登入不能代替真人 Google。正式發布、正式 migration／任用／業務資料寫入均未執行。DEV-126 仍為 IN_PROGRESS；本 PR 不合併。

### 正式與本機 App 管理員全權

2026-12-03 主控轉交使用者定案，正式與本機的 `application_system_admin(ai-pdm)` 均具本 App 的全部管理與業務操作權。PDM 基線已有固定定義 `ai-pdm.administration.2026-12-01.v2`，`allApplicationCapabilities=true`，SHA-256 `cb5faa69f9adf0055f0ee9fb2dd72840a94823d18a802ff8f6b8654355e630e4`。現行 typed V6 grant evaluator 與原生 session snapshot 已依這份 exact definition 提供全操作能力。本批重用相同語意及 hash，避免另造與 producer 不相容的同義定義。舊 v1 的有限權限相容與舊 session 不追認升權，中央須依正常撤銷／發布流程採用 v2。

本機人員改用同一固定 administration definition；local-only forward migration `112_dev021_local_application_administrator.sql` 將先前管理員測試人物的 legacy 業務角色更新為 App admin 並撤銷舊 session。新的 local session 同交易產生 App admin snapshot 及 issuer／subject／session-hash 綁定的原生 `role_policy_session_authority`，既有政策寫入 manager 鎖仍會驗 native account／session／catalog／期限。runtime 沒有測試任用的寫權，只有明確的 local-only admission function，普通人員不能藉偽造 UI 或 body claims 取得管理權。

正式審核候選補齊 static catalog 對有效 App admin 的接受及既有優先序，自審與同公司前提保留。操作涵蓋從權威 permission manifest 的 176 筆 permission entries 與 registry 的 86 筆操作合併為 88 個 distinct kind/code。typed grant evaluator 與 snapshot resolver 均驗全部 88 項允許、跨公司拒絕，另有普通／唯讀／別 App 管理員／平台超管沒有 PDM grant 時的拒絕。所有 API methods 仍由既有 authorization classifier 檢查，device／service 身分與業務完整性維持各自的前提。

本批 focused 15 files／220 tests 通過，包含 manifest／registry 全覆蓋、原生政策 guard 與審核候選。PostgreSQL component 增為四組，驗 App admin review／publish 與真正 native policy-manager 鎖，普通人 manager 拒絕及 session 停用／撤銷。證據在 `.tmp/dev021-full-admin-focused.log`、`.tmp/dev021-postgres-app-admin-r3.log` 及 `.tmp/dev021-admin-typecheck.log`。正式部署、正式任用寫入及真人操作仍待主控確認。

工作樹為 `C:/Users/user/.codex/worktrees/9027/AI_PDM`，分支為 `codex/dev021-pdm-local-host`，基線已快轉至 `3d00d496e`。已帶入原現役工作樹尚未提交的四檔一般請求修正，保留 DEV-015 原生快照 guard，日常請求不再呼叫中央 introspection。原工作樹的 UI、資料與其他修改由原 owner 保管。

現行正常命令為 `npm run dev:local`（預設 solo／1021）或 `npm run dev:local -- joint`（整合／1020）。兩模式讀取本工作樹私有 `.local-host.local.json`；`PDM_LOCAL_HOST_BINDING` 可指定私有絕對 JSON，隔離驗收可明示其他 loopback origins。solo 在本 App 選測試人物登入，joint 才接 Platform 1000。程序只啟目前 App；stop／status 用同一公開入口、明示相同模式，沿 App owner IPC／lease 收尾。`local:host` 是保留的底層工程入口，直接執行時不屬新版 managed owner。既存舊控制器只供原 runtime 退役，不再是 `dev:local` fallback。

私有 binding v1 包含 `version:1`、`databaseUrl`（本機低權限 runtime）、`dataDirectory`、`repositoryDirectory`、`origins:{standalone,integrated}`、`sessionKeys:{standalone,integrated}`（各自至少 32-byte base64url）、`platformOrigin` 與該 client 專用 `callerToken`。資料服務由 `dataServiceCli` 指向自有安裝工具的 cli.mjs，`dataServiceBinding` 指向 Platform §7.1 的 binding。啟動及停止分別 acquire/release 同 consumer 及 lease。外部管理 PG 可明式設 `dataServiceMode:"external"` 省略工具，啟停由外部管理者負責。

資料服務固定交付為本專案 `tools/local-dev/jenfu-local-data-service-1.0.1.tgz`，SHA-256 `527f48b9c89d409579a0886557b91f0d5054513c30d712e138a5076408635854`。可在目前 PDM 工作樹執行 `npm install --prefix .tmp/dev021-local-tools --no-save --offline --no-audit --no-fund ./tools/local-dev/jenfu-local-data-service-1.0.1.tgz`。binding 的 dataServiceCli 綁安裝後的絕對路徑 `.tmp/dev021-local-tools/node_modules/@jenfu/local-data-service/cli.mjs`，執行期間不讀取相鄰 Platform checkout。此安裝位置及 archive 都屬 PDM 自有交付。

1.0.1 installed-artifact lease 自查命令為 `node scripts/dev021-local-data-service.mjs`，需已安裝上述工具及 PostgreSQL 18。它啟 task-owned 隨機埠 PG，讓工具以 external mode 連用，實際 acquire 單機／整合兩個 lease、依序 release、確認先釋放保留資料服務及最後釋放仍保留外部 PG，再由測試 owner 關閉該叢集。結果通過，remaining demands=0，收據為 `.tmp/dev021-data-service-101-result.json`，完整 log 為 `.tmp/dev021-data-service-101.log`。本輪只刷新 lease 責任的證據，其餘產品檢查仍依上方來源重用。

單機人員由 `npm run local:host:install-people` 在明確的 `PDM_LOCAL_HOST_INSTALL_URL`（本機 postgres owner，資料庫名稱限 jenfu_local_*）安裝 local-only 111 及預建人員。App runtime 只有讀取人員、精確登入鎖定函式與原生工作階段權限。人員為本系統管理員、測試研發、測試採購，角色來自當前 PDM published catalog。角色／停用更新會遞增本地版本並在同一交易撤銷該人員工作階段。單機 issuer、帳戶、Employee 與兩模式 cookie 分開。一次登入生成正常權限快照，資源與公司判權共用產品邏輯。

整合 callback 為 `http://localhost:1020/api/auth/jenfu-sso/callback`，走產品 `/api/sso/authorize → /api/sso/token`。Google 與中央測試同樣一次使用 local caller token 交換，依回應版本讀取產品 v2 或 `jenfu.local-host-handoff.v1`。中央測試保留 Principal／Employee／mappingRevision／authEpoch，登入交易核對精確 assignmentVersion。權限／審核人投影及先撤銷後發布沿 DEV-015。

中央需提供該測試 Principal 的 typed identity、有效發布任用、mappingRevision、PDM runtime／migrator 原有精確 contract 權限，以及撤銷派送／本地審核人初載。主控需把本候選納入隔離 suite，並綁同一 PG 及 data/repository、獨立 session keys、caller token 與精確 callback。此切片不自行建立 OrgMaster 任用。

來源提交 `916a3fcf8d069a9795daaa1f2e26d81965a893ed`，draft [PR #660](https://github.com/jedchang0308-jenfu/AI-PDM/pull/660)。目前 focused unit 9 files／121 tests、TypeScript、47-file DB boundary、28 項 slice planner 及 345 API methods 授權分類通過，affected ESLint 零錯誤、三個登入導覽既有警告。收斂 source 的 isolated build 通過，artifact／primary invariant／cleanup 皆 true。真實隔離 PostgreSQL component 三組通過，含正常 native session 登入／重載／公司範圍、任用停用同交易撤銷與管理員登出。component 使用合成 PDM catalog 及既有測試表，中央 HTTP 完全停用；它只支持身分與判權機制。收據及完整 logs 在本工作樹 `.tmp/dev021-postgres-component-result.json`、`.tmp/dev021-postgres-r4.log`、`.tmp/dev021-focused-final.log`、`.tmp/dev021-typecheck-final.log`、`.tmp/dev021-build-source-converged.log`、`.tmp/dev021-db-boundary.log`、`.tmp/dev021-slice-plan-tests.log` 及 `.tmp/dev021-route-classification-r2.log`。

可重現 component 命令為 `node --experimental-transform-types --experimental-loader ./scripts/qc-ts-path-loader.mjs scripts/dev021-local-host-postgres.mjs`。它自行使用 PostgreSQL 18 的隨機空埠及 task-owned 空叢集，保留第一個失敗 log 後停止原叢集，正常完成會關閉 client、停止該 PG 並移除目錄。它不使用日常 1020／1021／51870。初次 runner 的 pg_ctl 管線等待已修正並回收資源，SQL SHARE 鎖權限首敗保留於 `.tmp/dev021-postgres.log`，修正後的 r2／r3／r4 結果維持獨立。

反向撤銷使用已複製的 Platform `contracts/local-host-handoff/v1/relay.mjs`，版本 `jenfu.local-host-relay.v1`，launcher 以私有 binding 的 `relayFile` 設定 `JENFU_LOCAL_HOST_RELAY_FILE` 並固定 `JENFU_LOCAL_HOST_MODE`。receiver 只接受 platform → ai-pdm 的已登錄精確路徑，需在 receiver file 各列 dispatch、readback 與需要時的 reviewer-bootstrap 路徑，並保存該方向 tokenHash。登入 callerToken 與 relay token 分開。現有 typed command、CAS、source readback、receipt 與 reviewer projection 不變。receiver regression 已驗正確 caller 回既有 receipt、錯誤 token／Host／path 先拒絕、Cloud Run 模式拒絕。launcher 同步開啟既有 reviewer authority 及 shared-work write flags。

後續 owner 邊界收斂另驗 DB owner 及 PDM schema owner 的實際連線拒絕，保留 runtime 無 owner／DDL 的規則。9 files／122 focused tests、TypeScript 與同一隔離 PG component 已通過，logs 為 `.tmp/dev021-focused-owner-boundary.log`、`.tmp/dev021-typecheck-owner-boundary.log`、`.tmp/dev021-postgres-owner-boundary.log`。這項增量維持既有 bundling、路由及 schema，來源精確 CI 依 PR 最新 head。

產品提交 `933f8a53b` 的 [CI 47076763021](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/47076763021) 兩項 required checks 通過。新增三項合成 SSO conformance 後，本機 10 files／125 tests 全部通過（`.tmp/dev021-focused-delivery.log`），TypeScript 與新增 test ESLint 通過。正常 SSO start／callback 各驗 Google 產品 v2 與中央測試 v1，一次 code 交換、相同私有 local caller、原資源恢復，以及錯誤 broker／Cloud Run 拒絕。兩種 `npm run local:host -- --check` 已在本工作樹讀回，使用 task-owned 12021／12020，指向同一隔離資料綁定。這些合成檢查不證明真人 Google 核身或實際圖號附件 journey。

早期候選尚未執行的圖號建版、附件上下載／另一模式讀回、無權修改與送審，已由本節上方「共同隔離資料庫與正常圖號附件實鏈」更新實際結果。其餘中央撤銷整鏈、真人 Google 與主控整體驗收仍未完成。此候選維持 IN_PROGRESS，跨專案整合驗收及主控確認前保留分支。工作樹、node_modules 與 `.tmp` 證據保留至主控完成組合驗收；早期 component 的臨時 PostgreSQL 已停止及移除，本輪 shared disposable PG 與保留 runtime 的所有權／清理條件依上方實鏈交接。

- 現行切片（2026-10-29）：§13的local Principal sandbox契約已進入實作；使用者已接受本次四工作樹建立容量風險，現於新的獨立writer開發。下列既有source／SSO結果為前階段；不延伸為新切片產品或發布PASS。

- 文件成熟度：Implemented and Locally Validated。
- 執行狀態：Source / Local Acceptance Complete / PR Review Pending；本機與模擬驗收已完成，未merge或發布。
- Native task：AIPDM/DEV-126#frontend-permission-projection。
- 跨專案主控：JENFU/DEV-021。
- 建立日期：2026-10-28（Asia/Taipei）。

人類已確認：目標採真實 non-production SSO 與 ADC impersonation，不新增永久 fake SSO；server 撤權立即生效，前端於下一次受保護操作收到 403 後失效 projection；non-production IAM 與真實外部 Chrome SSO journey 拆到另一個 session。本次只交付 source、local runner、deterministic SSO contract tests 與 permission projection。

## 1. 已查證問題與交付結果

AI-PDM 目前至少六個 consumer 直接呼叫 /api/numbering/permissions：

- src/components/sidebar-nav.tsx
- src/components/canonical-numbering-create-action.tsx
- src/components/canonical-pdm-workbench.tsx
- src/components/canonical-change-workspace.tsx
- src/components/canonical-part-attachment-manager.tsx
- src/components/transfer-package-workbench.tsx

其中 create action 使用 cache: no-store 並在 mount 時顯示「確認權限中…」。Root layout 雖持有 SidebarNav，page action／workbench 仍各自 fetch，因此換頁會重複等待，並可能把 dependency unavailable 誤投影成 action 消失。

前階段整合切片交付（本節 1020／12020 為 joint／隔離整合來源，非現行 solo 缺省）：

1. 整合 http://localhost:1020、可由該驗收 session 覆寫為 http://localhost:12020 的 task-owned local runtime。
2. 沿用 jenfu.sso-handoff.v2 的 Platform SSO callback與 AI-PDM app-local session。
3. Root app shell 唯一 PdmPermissionProvider；六個 consumer 不再 direct fetch 同一 projection。
4. Loading、ready、unauthenticated、unavailable 分流；route change 無重取、無反覆「確認權限中…」。
5. /api/numbering/permissions 與所有 mutation server authorization 保持安全權威。

## 2. 責任與範圍

### In scope

- Root provider、typed state、selector、in-flight dedupe、retry／invalidation 與 late-response guard。
- 六個已知 consumer 改接；實作時再以 rg 確認沒有新 direct consumer。
- Permission endpoint 的最小 versioned response contract，不改 permission evaluator 或 catalog ownership。
- Logout、換帳號、Principal/session stale、App permission mutation 及 server 403 的 snapshot invalidation。
- joint 1020／隔離整合12020 的 SSO config contract、focused tests 與三頁 permission-provider browser acceptance；原驗收時點的真實 SSO browser journey deferred，不代表現行 solo 必須走中央。

### Out of scope

- 修改 OrgMaster role assignment、Platform session protocol、資料庫 schema、IAM／Secret、正式資料或 production runtime。
- 把 OrgMaster／FMS／ProJED 權限帶入 AI-PDM，或建立跨 App frontend store。
- 將 client snapshot 當作 mutation authorization、背景自動重送 mutation、localStorage／sessionStorage capability。
- 重做全部 numbering／entitlement 模型或無關 UI。

## 3. Permission API contract

沿用 GET /api/numbering/permissions，既有 pages／actions key 與 canonical code arrays 不變，新增最小 version metadata：

~~~ts
type PdmPermissionProjectionV1 = {
  contractVersion: 'ai-pdm.frontend-permission-projection.v1'
  applicationId: 'ai-pdm'
  generatedAt: string
  pages: Record<NumberingPagePermissionCode, boolean>
  actions: Record<NumberingActionPermissionCode, boolean>
}
~~~

規則：

- Page／action code 只由 src/lib/numbering-permission-codes.ts 的 NUMBERING_PAGE_PERMISSION_CODES 與 NUMBERING_ACTION_PERMISSION_CODES 推導；provider／consumer 禁止複製第二份 code catalog。
- Endpoint 繼續驗證 Jenfu principal session、auth mode、Platform auth mode 與 entitlement enforce mode。
- 401 表示 unauthenticated；verified principal 的 permission false 仍回 200 projection；entitlement／principal dependency unavailable 回 503。
- 503／timeout／contract mismatch 不得轉成 ready + all false。
- Response 維持 private, no-store；第一切片只在 provider 記憶體保存。
- 不在 response 放 role、assignment、email、session token、cookie 或其他 App permission。

## 4. Provider contract

新增 src/components/pdm-permission-provider.tsx（若最新基線已有同責任 owner，合併而不平行新增），由 src/app/layout.tsx 包住 SidebarNav 與 main content。

Public API：

~~~ts
type PdmPermissionState =
  | { kind: 'loading' }
  | { kind: 'ready'; projection: PdmPermissionProjectionV1 }
  | { kind: 'unauthenticated' }
  | { kind: 'unavailable'; code?: string; retryable: boolean }

type PdmPermissionContextValue = {
  state: PdmPermissionState
  allowsPage(code: NumberingPagePermissionCode): boolean
  allowsAction(code: NumberingActionPermissionCode): boolean
  invalidate(reason: PdmPermissionInvalidationReason): void
  retry(): void
}
~~~

Provider 必須：

- Shell 首次只有一個 request；concurrent consumers 共用同一 in-flight promise。
- Route／page component mount 不觸發 refresh；只有明確 invalidation 或 retry 可建立下一個 request。
- Logout、換帳號、session 401、Principal stale、App 自己完成 role／permission 異動與 server 403 會清除 snapshot。
- 403 mutation 只 invalidation + 顯示訊息，不自動重送非冪等操作。
- Unmount／account switch 後，舊 request 的 late response 不得回寫。
- Loading 時保留 layout；未 ready 的 capability 不顯示成正常 denied。Create action 不再用「確認權限中…」取代 CTA。
- 無 provider 的 consumer 在 test／錯誤 integration 中 fail fast，不靜默自行 fetch。

## 5. Consumer 改接

| Consumer | 現況 | 目標 |
|---|---|---|
| sidebar-nav.tsx | 自行 fetch | 讀 allowsPage／allowsAction；logout／session failure 觸發 invalidation |
| canonical-numbering-create-action.tsx | mount + no-store fetch、顯示確認文字 | 讀 allowsAction(numbering.create)；loading 保持穩定占位 |
| canonical-pdm-workbench.tsx | 自行 fetch | 使用 provider action selectors |
| canonical-change-workspace.tsx | 自行 fetch | 使用 provider；mutation 403 invalidation |
| canonical-part-attachment-manager.tsx | 操作前自行 fetch | 顯示由 provider 決定；server mutation仍逐次授權 |
| transfer-package-workbench.tsx | 自行 fetch | 使用 provider；resource response 與 server guard 仍優先 |

完成改接後，src 內除 provider client 外不得再出現 fetch('/api/numbering/permissions') 或等價 direct fetch。Endpoint test 與 provider test 不受此 source rule 限制。

## 6. Local SSO 與 runtime isolation

下列為下一個 non-production activation session 的固定埠 profile；本次只完成 config contract 與 deterministic tests，不建立／修改 service identity 或 IAM：

~~~dotenv
PDM_PUBLIC_BASE_URL=http://localhost:1020
PDM_AUTH_MODE=firebase_bff
PDM_JENFU_PLATFORM_AUTH_MODE=on
PDM_JENFU_SSO_HANDOFF_MODE=on
PDM_JENFU_SSO_BROKER_ORIGIN=http://localhost:1000
JENFU_SSO_IMPERSONATE_SERVICE_ACCOUNT=<ai-pdm-nonprod-service-account>
~~~

未來 activation 使用 PDM 12020、Platform 12000 的 exact origin；不得在同一次 acceptance 混用 localhost 與 127.0.0.1。若指定 CLOUDSDK_CONFIG，必須是 absolute task-owned path；只可讀 ADC 並 impersonate 非正式 service account，禁止 service-account key file。本次以 injected service-token／handoff fixtures 驗證相同 callback code，不以 fixture 宣稱真實 SSO。

所有可寫 local runtime 必須使用本 worktree 下 task-owned PDM_DATA_DIR／PDM_REPOSITORY_DIR。不得 seed、清理或修復 primary data，也不得干擾已安裝的 DEV-125 Windows service。

現行 `npm run dev:local` 預設 solo／1021；整合須 `npm run dev:local -- joint`（1020）。以下較早 12020 驗證只代表其指定隔離來源；`scripts/start-localhost-3000.ps1`、`dev:server` 及 TestAdmin 是保留工程入口，不是日常 dispatcher。現行 origin、mode 與私有綁定須相符，不依舊預設 3000／1020 或啟動順序推導。

SSO callback 建立 AI-PDM local session 後，permission projection 不應依賴 Platform page 或 runtime 持續在線。

## 7. 預定程式修改面

| 檔案／模組 | 修改目的 |
|---|---|
| .env.example | PDM public base 1020、Platform 1000、local SSO／ADC 說明；不放真實 identity |
| package.json、scripts/start-localhost-3000.ps1、scripts/qc-local-dev-entrypoint.mjs | 1020 default、port override、PID／status ownership、check-only |
| src/app/layout.tsx | 掛載唯一 PdmPermissionProvider |
| src/components/pdm-permission-provider.tsx | state、fetch、shape validation、dedupe、invalidation、retry、late-response guard |
| src/lib/numbering-permission-codes.ts | 只補精確 literal type／projection type；canonical arrays 保持唯一 |
| src/app/api/numbering/permissions/route.ts | 回傳 contractVersion／applicationId，保留現有 evaluator與錯誤語意 |
| 六個已知 consumer | 移除 direct fetch，改讀 provider／selector |
| 受影響 logout／mutation client | 在 account switch、401／403 或權限異動成功後明確 invalidation |
| src/components/pdm-permission-provider.test.tsx | request dedupe、state、retry、switch、unmount、late response |
| src/app/api/numbering/permissions/principal-permissions.test.ts | v1 shape、allow／deny、401／503、no-store |
| 既有 consumer tests | loading stability、allow／deny、403 invalidation，不再 mock 六份 fetch |

若 baseline 已將 local port 改為 1020，保留已完成實作並只補缺少的 override／test；不得覆寫其他任務對 local runner 的安全改進。

## 8. 實作前置與順序

1. 讀本 repo node_modules/next/dist/docs/ 內與 root layout、Client Component、context provider 相關的本版本文件；不能以舊版 Next 慣例推定。
2. 先把本文件與 task index 做成文件 commit，fetch 後安全更新 branch；本文件建立時 branch 曾落後 origin/main 兩個 commit，實作時重新讀 live status。
3. 完成 1020 default／12020 override local runner；以 check-only 確認未知 port owner不會被停止。
4. 先建立 provider tests 與 versioned endpoint shape，再完成 provider。
5. 依表格逐一改接六個 consumer；每改一個就移除該處 direct fetch 與 duplicated loading/error state。
6. 加入 logout、account switch、403／permission mutation invalidation；證明 late response 無法污染新 session。
7. 以 deterministic principal A／B、injected service token 與 handoff fixture 驗證 callback、local session、logout／account switch；不得新增產品 fake-login bypass。
8. 執行 focused tests、typecheck、slice planner；planner 要求時才執行 build:isolated。
9. Browser 先用 12020，最後確認 1020 無未知 owner後跑 runner／permission UI；真實 Platform SSO happy path 留待下一個 activation session。

## 9. 驗收案例

### 9.1 本次 source／simulated acceptance

1. Injected service identity + deterministic handoff 建立 fixture A 的 AI-PDM local session，首次 shell 只有一個 permission request，不連線或變更 Cloud IAM。
2. 在 /parts、/numbering/drawings 與 /numbering/approvals（或當下三個有效受保護 route）連續切換，permission request count 不增加。
3. Sidebar、create action、workbench、attachment、transfer package 對同一 projection 不出現矛盾 allow／deny。
4. Loading→ready 無反覆「確認權限中…」或主要 CTA layout shift。
5. Denied capability 不顯示或停用相對 action；直接 mutation 仍由 server 回 403。
6. 401、200 denied、503／timeout／contract mismatch 有不同 state；503 不產生 all-false ready。
7. Stale snapshot 下 mutation 回 403，snapshot 失效且不自動重送。
8. Fixture A → B 後，不沿用 A 的 pages／actions；A 的 late response 不回寫。
9. Principal epoch stale fixture 使下一次 protected request fail closed。
10. Callback state、PKCE、audience、service identity、consumed code、account conflict negative cases保持既有 fail-closed 行為。
11. rg 驗證 production source 只剩 provider owner 呼叫 /api/numbering/permissions。

### 9.2 下一個 non-production activation session

真實 Firebase principal A／B、AI-PDM service identity 的 ADC impersonation、Platform 1000／12000 → AI-PDM 1020／12020 的外部 Chrome journey、global revoke 與 direct-entry／SSO capability equivalence 本次均為 `DEFERRED / NOT_RUN`。缺少 IAM 時由下一個 session 另行取得 exact project／authority，不回頭擴張本次 source scope。

## 10. RD 驗證與證據

文件建立回合沒有測試；2026-10-28 實作結果如下，後續仍須保留未完成項：

- 主線同步：已合併 `origin/main=6e06ea12a2a4552b5b563f942f87249270b0c4ce`，同步 commit `a1879fde1a3b27a2ab1ced965bafe460887d7f09`；同步前29個未提交檔案的內容雜湊全部保留。
- Provider／endpoint／consumer／SSO／Principal guard：最新完整組合13檔163項通過，包含saved transfer、change workspace與attachment manager的8項狀態一致性案例。Source checkpoint為`c8b040c8c8d551ff263211f31ef9790788c263b6`；測試範圍修正為`8ac490b06215bb073dd7dc1b8cf2c92962e0ec92`。
- `typecheck:app`、變更TS/TSX lint（0 error／3個既有warning）、local-entrypoint QC、DEV-079 contract、`audit:production`（0 vulnerabilities）與`git diff --check`通過。Planner為AFFECTED_SLICES；release-core／authorization／planner共305項已通過，沒有選取database／worker／infrastructure。
- 首次有效失敗保留：local-entrypoint 舊 workspace tsconfig 的3項檢查失敗；調整至實際 app／Next config後通過。另以回歸測試重現首次403沒有取代舊 in-flight projection，再修正為只合併 forbidden refresh，舊 late response不可恢復 grant。
- 最終isolated build已對`22df6d57e307d97e38adeb221fe684f905cce5e5`刷新並通過：artifact=true、primary database absent且invariant不變、暫存清理通過。163項App／SSO／Principal結果的App source inputs未變，沿原有效證據重用。
- 並行build曾讓Vitest把`.tmp`內複本一併選入，出現26檔326項中的12個Context錯配；第一個失敗保留於工具紀錄。將task-owned `.tmp`／`tmp`排除後，只執行原定13檔，163項通過；沒有排除產品source案例。曾在generated next-env差異存在時觸發FULL fallback，既有30個legacy script group加planner均通過；恢復自動產生的next-env差異後，最終planner回到AFFECTED_SLICES且沒有unknown paths。
- `http://localhost:12020` runner health：`/`=200、`/login`=200、`/api/auth/me`=401（正常未登入）。最終browser fixture重跑7/7通過，包含三頁換頁projection僅1次、loading尺寸、denied、401、503明確retry、transfer mutation403僅1次且projection重取。證據為`output/playwright/dev126/result.json`與同目錄7張截圖，綁source `8ac490b06215bb073dd7dc1b8cf2c92962e0ec92`及僅含Next自動產生metadata的dirty hash；該metadata已還原。不代表server guard／真實SSO。
- 1020原先有一般工作樹的PID27096，原先只讀CheckOnly確實拒絕且未停止它。2026-10-28使用者另行明確指示「停止後驗證新工作樹」，主控重新驗明原Next CLI33548／worker27096的來源與建立時間後才停止；沒有擴張為任意port owner termination。
- 本次工作樹以無Port override的入口實際啟動1020，health為200／200／401，data/repository位於`tmp/local-dev/1020/`。1020的7個browser案例全數通過（`output/playwright/dev126/1020/result.json`、7張截圖，source `22df6d57e`）；12020沿前列有效App UI結果。原server與兩次驗證程序現在都已停止，1020／12020已釋放；所有本任務capacity lease也已釋放，未啟停已安裝Windows service。
- 實測補正：共用node_modules時Next worker command解析為依賴實體路徑，舊predicate把自己的worker誤認foreign。加入npm `--prefix`、worktree/port與啟動PID建立時間證明、8層有界父鏈；後續審查再取消僅靠listener命令文字的shortcut，要求每個owner都通過recorded npm祖先、Node executable與完整固定命令列核對。PID重用／cycle／時間相等或倒置／路徑穿越／其他參數夾帶root均拒絕；1個Node測試內19個正反情境通過，已接入`qc:local-dev-entrypoint`。
- 最終啟動器實測：無Port override啟動1020，native npm PID35568／start token `134376670449967321`，連續兩次CheckOnly均回`healthy_existing`且保留同一證明，沒有重啟。首次嚴格命令列比對因Windows加在尾端的空格而拒絕，保留首敗並補positive regression；僅Trim命令列外圍空白後通過。實測程序已按fingerprint停止，1020釋放。此次follow-up只改launcher／regression，App source與前列瀏覽器、型別及isolated build inputs未變，重用原有效結果；最終required CI仍按PR exact head執行。
- 依賴先重用已比對的工作樹，該來源後來已不存在；目前 junction改接 `C:\VIBE CODING\.worktrees\d125-infra-20261027\AI_PDM\node_modules`，710個manifest與lock integrity零差異，未執行安裝。Junction 模式以已安裝Next版本支援的 `--webpack`啟動，避免Turbopack外部root限制。
- 已建立[PR #555](https://github.com/jedchang0308-jenfu/AI-PDM/pull/555)，沒有merge／release；required CI以該PR的provider狀態為準，本機結果不等於required CI通過。真實non-production IAM／ADC／外部Chrome SSO維持`DEFERRED / NOT_RUN`。

實作回合至少執行：

實作盤點補正：既有 qc:pdm-numbering-permission-guard-ui 仍透過已退休的 demo login／admin matrix 寫入測試，且會記錄 session cookie，不適用 Principal-only。沿原命令改成真實 App rendering + browser route fixtures，驗證三 route 只讀一次 projection、denied／401／503與 retry；server guard／SSO 拒絕由既有 Principal focused tests承接。沒有新增產品 fake-login path。Local runner／.env.example 在 slice planner 精確列入 application，其他未知路徑仍走 FULL fallback。

qc:local-dev-entrypoint 的型別範圍檢查以實際 daily typecheck 使用的 tsconfig.app.json 與 Next 使用的 tsconfig.next.json 為準；禁止包含非 App／臨時路徑，不再以舊 workspace tsconfig 的700個檔案上限判斷啟動契約。歷史 workspace include 不因本切片被改寫。

~~~powershell
npx vitest run src/app/api/numbering/permissions/principal-permissions.test.ts src/components/pdm-permission-provider.test.tsx src/components/canonical-numbering-create-action.test.tsx src/components/canonical-workspace-error-feedback.test.tsx
npm run typecheck:app
npm run qc:pdm-numbering-permission-guard-ui
node scripts/plan-production-slice.mjs
rg -n '/api/numbering/permissions' src --glob '!**/*.test.*'
git diff --check
~~~

若 slice planner 對實際 diff 選中 app/build input，再執行 npm run build:isolated；未選中不因文件要求重跑 full historical suite。

本次 Browser evidence 綁 exact commit、PDM URL、fixture、route sequence、permission request count、HTTP status、sanitized code／correlation ID 與必要截圖，只證明 local runner／projection。禁止記錄 cookie、token、ADC、密碼或驗證碼；真實 SSO browser evidence 留待下一個 activation session。

## 11. 完成與停止條件

完成條件：

- 1020 default／12020 override 由 task-owned runner 啟動，PDM_DATA_DIR／PDM_REPOSITORY_DIR 可追溯。
- 六個已知 consumer 全部改接，source 中只有 provider owner direct fetch endpoint。
- Provider／endpoint／consumer focused tests、typecheck 與 planner-selected gate 通過。
- Deterministic SSO contract、三 route request count、401／403／503、403 後失效、fixture switch 與 late response 都有實際結果。
- 真實 non-production IAM、ADC impersonation 與外部 Chrome SSO 明確為 `DEFERRED / NOT_RUN`，不列入本次 PASS。
- 本 repo diff／commit／PR 可獨立於 Platform／OrgMaster review。

遇到下列情況只停止受影響動作並記回本 DEV：

- consumer 綁定不同 company／workspace／resource scope，不能安全共用同一 projection。
- server authorization 不存在，或需修改 OrgMaster／Platform 才能讓 AI-PDM action真正安全。
- local runtime 將寫入 primary data，或 port／PID owner 無法驗證。
- 任何 non-production／production IAM、Secret、credential authority、下載 key file 或 production change；本次一律 deferred。
- 工作樹有未知且與本任務檔案重疊的修改。
- Planner 或 focused test 出現與本切片相關失敗；不得以 UI snapshot 繞過 required gate。

本地 RD PASS 不等於正式角色驗收、獨立 QC 或 production acceptance；發布仍走 AI-PDM protected PR、required CI 與現行 release gate。

## 12. P5 續授權 checkpoint（2026-10-28）

使用者已指示續做三 repo 審查合併及真實 non-production SSO，接受本次整鏈 10 GiB 容量風險，並完成 ADC 重新授權；前文 deferred 為上一階段快照，現行主控紀錄在 Platform DEV-021 §12。沒有正式發布／資料／IAM／Secret 操作。

實際使用 non-production Firebase A／B、獨立 AI-PDM service identity、localhost 12020 與 task-owned PostgreSQL 15432 真實 owner migrations。PDM 設為 `firebase_bff`、Platform auth／SSO `on`、`PDM_JENFU_ENTITLEMENT_MODE=enforce`，runtime 為非 owner／migrator。Portal 真實 SSO 已首次建立 A 的 PDM profile，`/me` 與 permission projection 200；RD create 為 true，review-decide／settings-admin 為 false。reload 加 `/numbering/search`、`/numbering/drawings`、`/parts` 實際換頁只有 1 次 permission request，無「確認權限中」。本節不宣稱這些空 fixture 頁面的完整業務資料功能通過。

Portal B 的兩個入口 no-access，直接 launch 404；Platform 全域登出後 PDM `/me` 與 projection 均 401。初次 503 分別源自測試設定仍為 legacy、隔離 company code 不符，以及缺少 active role-priority；已以 canonical source／既有預設資料補正，不放寬 guard 或角色。Next auth／SSO request URL logging 已排除，canary 未進 stdout／stderr。

launcher 已覆蓋雙棧所有 listener owner，20 個正反情境與 local-entrypoint QC 通過。PR 與 main 的衝突僅來自 DEV-125／126 文件入口，已保留兩者並同步 main。既有 session 直接開啟 App 與 Portal SSO 取得相同 pages／actions；錯誤 callback 返回登入頁且原 Principal 不變；兩個真實 service-identity／audience 負測均為 broker401。

Principal 撤權依使用者明確決定 `DEFERRED / NOT_RUN`，不以 app-grant withdrawal 或全域登出代替；缺少可走 OrgMaster lifecycle 的非正式 managed identity。其餘本輪 P5 已完成。任務 npm40056 樹、Chrome、另外兩 App 與 PG15432 已按指紋停止，12000／12010／12020／15432 全釋放；runtime registry／capacity lease／session 已結束，隔離資料與私密設定保留供後續、未入 Git。最新 exact-head CI／merge 依 PR #555 provider，之前成功 CI 不代表新增 head 已驗證，沒有 production 變更。

<a id="local-principal-quick-login"></a>

## 13. 既有整合 sandbox：Principal v2 quick login、v7九角色及隔離CRUD／reset（2026-10-29）

Native=`AIPDM/DEV-126#local-principal-quick-login`；來源=`JENFU/DEV-021#local-principal-sandbox`。共用session／版本join／local gate／發布A～J鏈由Platform DEV-021 spec §14維護；OrgMaster DEV-060供synthetic lifecycle fixture，FMS DEV-069獨立擁有財務capability。DEV-121既有已結案身分轉換不重開。

### 13.1 現況與實作責任

本節保留中央 sandbox 的工程契約與歷史驗收分母；中央 issuer／generation／handoff 前置條件只適用其整合／隔離入口，不要求現行 native solo 啟動或登入中央。日常 solo／joint 操作依本文開頭與 README。

2026-10-29來源盤點（歷史）：`local-quick-login-config.ts`只有Engineer、R&D Manager、Admin、Manufacturing、Procurement五個legacy demo帳號；`/api/auth/local-quick-login`呼叫`issueRegisteredLegacySessionCookieAsync`，且目前與`firebase_bff`互斥。這不符合本輪Principal v2目標。以下 2026-11-02 的 corrective slice 已取代這段歷史實作，但不改寫原始缺口證據。

新quick login選擇allowlisted synthetic scenario，經Platform唯一local issuer取得已登錄parent session及短效handoff，再由PDM驗證active Principal／Employee、published grant、company／scope、profile及epoch，交易登錄native session後回ack，才交付cookie。保留POST同源／CSRF及HttpOnly cookie；browser不得任意指定role／claims。既有route可延用但實作需移除此路徑對legacy cookie發行／User.role／email fallback的依賴，不能以固定Admin或補一個簽名跳過backing state。

Principal session權威為`src/lib/jenfu-principal-session.ts`的`jenfu.ai-pdm-session.v2`，registry為`src/lib/jenfu-principal-session-registry.ts`的`ai_pdm_core.principal_session_records`；`src/lib/platform-session-v2.ts`是另一套legacy User／UID BFF v2，不能混稱。沿`jenfu-principal-handoff-session-service.ts`既有typed admission、account lifecycle、canonical authEpoch、revokedBefore、Employee與profile／company、published grant檢查；local adapter換的是可信fixture來源，不移除檢查。

token的sessionId、principalId／employeeId、identityIssuer／subject、epochKind=principal、authEpoch、accountLifecycleVersion、profileVersion、companyId、times、assuranceLevel／secondFactor／policyHash，需與registry及current state一致。共用sandbox generation／fixture／catalog join由adapter與registry關聯保存；嚴格native claims parser不得塞入未知欄位或省略必要欄位。未登錄、撤銷、版本不符及中央unavailable的session不得進入受保護資料路徑。

2026-11-02 corrective slice 已合併 [PR #563](https://github.com/jedchang0308-jenfu/AI-PDM/pull/563)（merge `caf827a5798610fc8ee549bb00acccdf4a76711f`）。`/api/auth/local-quick-login` 現在只接受空 body，固定選取 allowlisted `active` scenario，經 Platform PKCE handoff 後由 PDM 驗證 Principal／Employee／published grant／company／scope／profile／epoch，再建立 native v2 session、registry record 與中央 readback；不再發行 legacy role／claims session，browser 也不能選任意 role 或 claims。合併後 main CI [#41376437991](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/41376437991) 通過；本地無依賴 subset 為 `27 pass / 1 skip`，完整本地套件檢查仍受 worktree 未安裝 `pg`／`tsc` 阻塞。這只關閉 quick-login 的 source／CI corrective slice，不等於 P126-B 的完整真PG負向矩陣或 P126-G release acceptance。

### 13.2 v7九角色契約

唯一角色定義沿`config/access-control/jenfu-role-catalog.v7.json`，catalogVersion=`ai-pdm.role-catalog.2026-10-10.v7`；本輪盤點raw file SHA256=`f64dfefe6855a85ede748066fa8754d306d99d7900b2ab2c2d4587a2541f1f84`。raw SHA僅綁定盤點bytes，catalogSha256／roleDefinitionHash仍沿原validator算法驗證，更新來源時重新綁定。

| stableRoleId | roleCode | 角色 |
|---|---|---|
| role-rd | rd | 研發人員 |
| role-rd-manager | rd_manager | 研發主管 |
| role-qa | qa | QA/QC |
| role-manufacturing | manufacturing | 生產人員 |
| role-production-planning | production_planning | 生管人員 |
| role-procurement | procurement | 採購 |
| role-external-specialist | external_specialist | 外部專員 |
| role-pdm-admin | pdm_admin | PDM管理員 |
| role-system-admin | system_admin | 系統管理員 |

OrgMaster同步相同版本定義，產生虛構任用；不同角色的permissions、scopeKinds、風險、subjectKind、direct grant及assurance政策全部沿v7。角色名稱不直接等於capability；每角色依catalog至少選一個允許及一個拒絕／越scope案例，沒有業務允許能力的角色不得為湊案例擴權。system_admin也不能省略明示grant、company或resource guard。synthetic assurance只證明本機策略測試，不代表Google MFA。

2026-10-30 人類範圍決策：使用者選擇「維持目前拒絕，project 搜尋列後續業務功能」。v7 外部專員雖有 project 範圍 `numbering.search` page 定義，現有搜尋 API 只做 company／workspace 授權與查詢；本輪不為取得 allow 證據新增 project 搜尋或放寬 guard。保留 R1 對此外部角色的實際拒絕，project-scoped allow 明確標為 `FOLLOW_UP_BUSINESS_SCOPE / NOT_IMPLEMENTED`，不計為本輪合併／發布阻擋，也不記 PASS。其餘角色與既有權限驗收要求不變。

後續業務功能：project 範圍編號搜尋。另行確認資料與 project 的權威關聯、server 端過濾、合法 direct assignment／有效期限與同公司／跨 project 拒絕案例後才實作；不能把現行 dynamic role-policy submission/share 路徑當成 v7 已支援的搜尋。本輪未修改角色目錄或業務授權。

### 13.3 資料與reset

使用task-owned隔離PostgreSQL及`PDM_DATA_DIR`／`PDM_REPOSITORY_DIR`，由PDM owner建立合法company、profile、role priority、published authority及圖號／料號fixture；保留runtime非owner與DB boundary。圖號／料號API成功讀取、合法空集合及實際CRUD均須驗證，不能只證明SSO／選單200。資料可由synthetic baseline或經去識別工作副本建立；不帶正式帳號任用、session、credential、通知或worker目的地。

一鍵reset按共用契約：核對sandbox／path／DB fingerprint→阻止寫入→中央撤銷與換generation→各owner還原自己baseline→校驗registry／authority／資料／檔案→開放登入。generation不在還原範圍，舊token在reset後必須仍拒絕；中途故障維持maintenance並依收據恢復，不能部分成功冒充完成。正常CRUD／刪除仍受domain invariant及scope控制，不碰primary資料。外部解析worker、雲端storage、通知全部停用或task-local模擬。

### 13.4 開發至發布的待辦

| 待辦 | 交付／依賴 | 完成條件 |
|---|---|---|
| P126-A 來源重綁 | 原DEV-126目錄目前供`codex/faster-workbench-navigation-20261029`使用，本輪HEAD=`b9c1e31d9`；先建／選專屬writer並安全收斂適用官方基線 | 保留效能任務與既有diff；共用profile／版本join及source可定位 |
| P126-B Principal quick login | Platform DEV-021 issuer＋OrgMaster DEV-060 fixtures；替換legacy發行路徑、完成native registry與ack；PR #563 已合併 | source corrective slice、required CI及固定`active` scenario已完成；真PG登錄readback、pending／缺record／錯epoch與wrong company／scope拒絕仍須以隔離環境逐案驗證 |
| P126-C 九角色與provider | v7原定義＋既有PdmPermissionProvider | 九角色allow／deny、無grant、hash／profile mismatch、帳號切換／late response；三頁純換頁新增permission request=0 |
| P126-D CRUD／reset | B、C及task-owned DB／repository | 圖號／料號讀取與合法CRUD、reset回baseline、舊session不復活、外部effect=0、失敗maintenance |
| P126-E PR／CI／地端交付 | 相關source收斂；一個active PR；PR #563 已合併並由 main CI #41376437991 重驗 | quick-login corrective slice 的 source／required CI／protected main merge 已完成；1020／12020 Chrome旅程、完整本地依賴驗證及跨專案交接仍沿原分母追蹤 |
| P126-F 真實鏈與發布準備 | 正式auth／data路徑受影響時完成真實非正式回歸；平台A～J的G／H | 正式與local issuer完全分隔、正式profile拒絕quick login／reset；舊正式SSO相容、回復baseline可用 |
| P126-G 發布／驗收／結案 | 沿現行app-owned release spec §26、planner及required provider gate | exact source／artifact／native receipt、served version、正常正式PDM權限／受影響資料及local拒絕；依原owner recovery；任務與主控回填 |

初期source檢查點（保留原範圍）：P126-A已建立獨立writer並核對官方基線；P126-B／C／D當時維持`IN_PROGRESS`。Source自查已加入local PostgreSQL canonical search path、DEV-090 043 local-only immutable source entry及僅綁定既有canonical row的baseline helper；owner tests`52/52`、Principal API／guard tests`44/44`、local sandbox tests`24/24`、authority/search-path tests`12 passed`、app TypeScript PASS。main另回報task-owned PG套用043／093收據並完成baseline authority readback：`canonical_only/dev090-v1/rowVersion=3/expectedCommit=local-dev`；auth/me、permissions、parts/drawings workbench API均200，Chrome圖號合法空集合、一般建檔201及搜尋讀回成功，三頁共用一次permission summary request。source／unit證據與main PG／Chrome證據分列，未代表正式驗收。未完成項目仍包括`external_specialist` expiry／sponsor／review覆蓋、完整allow／deny、global logout、reset orchestration及舊session撤銷、PR／required CI／release；DEV-090 static UI contract有兩項未解assertion，完整provider test另受共享`better-sqlite3` native binding缺失影響。任務分母持續至發布完成，不因局部PASS縮減；共用cluster狀態見Platform DEV-021 §14.14。

### 13.5 證據與結案

2026-10-30 最新增量：主控 [R7 真實timeout與reset恢復](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/5da4a38b4efaa04ba2cba2d4247ff74db6a207db/ai-doc/qa/evidence/DEV021-LOCAL-ACTUAL-FAILURE-RECOVERY-20261030-R7.json) 已驗真實Central row contention／client timeout、PDM callback安全303／native401；首次repository restore失敗後保持maintenance，以同reset ID恢復ready，四個明確舊cookie401、新正常SSO200，FMS業務摘要／草稿保留。[R8 lifecycle與UI](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/5da4a38b4efaa04ba2cba2d4247ff74db6a207db/ai-doc/qa/evidence/DEV021-LOCAL-LIFECYCLE-LOGOUT-20261030-R8.json) 已驗全域登出、切換帳號及OrgMaster synthetic停用／撤銷／撤grant的舊session失效和新登入／入口拒絕。[R9 native admission](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/5da4a38b4efaa04ba2cba2d4247ff74db6a207db/ai-doc/qa/evidence/DEV021-LOCAL-NATIVE-ADMISSION-20261030-R9.json) 已驗原cookie在binding pending時401、恢復原ack後200、移除該筆synthetic native record後401；runtime DELETE先被42501拒絕，負向fixture僅由已驗明隔離cluster管理身分建立，未擴runtime權限。原first failure保留；這些有界結果不代表完整P126或真實managed-identity／發布通過。外部專員project搜尋維持人類已決定的後續業務範圍。

最新 native／固定埠補驗：[pending R3](../qa/DEV126-LOCAL-PENDING-RESET-20261030-R3.json) 綁定 `792aa7ec5`；兩個required CI成功，fresh native112步已實際套用095。正常1000→1020 SSO後從同筆真實binding以CAS建立受控pending／NULL ack，四App離線後公開reset首次ready；PDM native registry0、該舊binding為registration_abandoned且兩個ack仍NULL。明確舊PDM cookie重播401，fresh正常SSO200；FMS207個business relation摘要前後一致、100TWD草稿正常UI可再讀回。1020圖號／料號／搜尋換頁permission request維持1。這是native state fixture，不是實際HTTP503注入；原source-only／rollback-only結論不改寫，較大P126分母維持。

2026-10-30 source review 找到 Central 503 後的 pending handshake 可永久阻擋 reset。forward-only local migration 095 加入 `registration_abandoned` terminal state，該狀態必須保留 NULL 中央 ack；不改 091，也不把放棄當作已登錄或已收到中央撤銷回執。只有 Platform 持久 new-generation fence、四 App 離線、exact owner／target／baseline 與 maintenance 前提皆成立的 reset，才在同一 restore 交易將 source generation 的 pending 放棄、已登錄者撤銷並清除 native session registry。rebind 仍拒絕未處理 pending；admission 仍只接受 `central_registered`。既有 `sourceBindingsRevoked` 相容欄位在此表示 native binding 均已失效，terminal 狀態與 ack 真值另外保留。

本次 source 檢查為 Node owner/reset 72 PASS／1 Windows symlink EPERM skip、TS session 12 PASS、app typecheck／affected lint／DB boundary PASS。095 已在 task-owned PostgreSQL 18 的原 091 結構執行並 rollback，兩條 v2 constraint 可成立且 rollback 後不存在；這只是 migration 相容性檢查，不是已套用或 pending reset 整鏈通過。完整新初始化、native pending 失敗後復原與 exact-head CI 仍待執行；較早 R1／R2 收據與首敗維持原來源。

日常虛構local、真實隔離PG、真實Google／Firebase／OrgMaster publication及正式provider／actor證據分列。原§12真實Principal lifecycle撤權待補保持原狀；本輪synthetic撤權不代填。發布責任沿`.ai-doc/specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md`現行§26及適用附則，不能使用sibling checkout／IAM／資料作發布輸入。

部署與受影響功能驗收皆有證據後才可標本切片RELEASED；必要cell未驗為DEPLOYED／ACCEPTANCE_PENDING。失敗保留首個有效結果，停止相依寫入，安全的獨立驗證繼續；unknown先readback，回復限自有traffic／tag／entry且不down migration。只清本任務已識別資源，使用者日常runtime可交接保留。主責DEV-021只有收到本native切片實際完成證據才可計入整合結案。
2026-10-30 增量：[canonical work R2](../qa/DEV126-LOCAL-CANONICAL-WORK-20261030-R2.json)（receipt `95d25525-a99e-4e57-a337-e7028aac53fa`）驗證既有Principal v2工作草稿路徑。active情境正常建立料號201；catalog-system-admin經正常Platform SSO建立change-work200、自動保存PATCH200，GET為rowVersion2且工作頁完整重載觀察到更新品名。runtime中斷後，Platform安全續啟同一隔離PG，原generation與已保存工作版本2保留；fresh SSO後由正常確認畫面取消200，該work讀回404，工作台與完整重載只剩原formal主檔、未核准草稿沒有覆寫正式品名。create／save／cancel各自綁定其實際idempotency key；初始讀取等待、selector／response-observation失敗保留，沒有因未知結果重送mutation。

這個有界CRUD旅程不用未遷移的root PATCH；其503 `principal_route_not_migrated`仍不記PASS。另九角色27項讀取與跨公司403見R1，reset／舊session失效／新登入及公開fresh native111步、五階段postnative／唯讀resume見主控DEV-021 R2／R4。這些補上對應子路徑，不代表全v7寫入矩陣、external project-scoped allow、所有lifecycle／drift／recover、固定埠、PR合併或真實非正式／production完成。P126-A～G與原managed-identity撤權DEFERRED分母維持。

<a id="local-test-super-admin"></a>

## 14. PDM 獨立本機測試超級管理員（2026-11-06）

使用者明確要求在權限功能施工期間，以 PDM 自有、全部 PDM 權限的測試帳戶一鍵登入，與 SSO 分開。本節新增獨立開發途徑；§13 的 SSO／Central session 契約及原驗收分母維持原範圍。

- 固定顯示名稱為「PDM 本機測試超級管理員」，固定 PDM profile／Principal／Employee，只存在受控隔離資料庫。登入、帳戶讀取、權限投影、政策管理及登出均不讀 Platform／OrgMaster 授權或呼叫其 HTTP 服務。
- `PDM_LOCAL_TEST_ADMIN=1`、development、已驗明的 loopback listener、既有隔離 runtime profile／DB marker／target generation 必須同時成立。沿用 sandbox 的路徑與資料隔離驗證，profile 只作本機設定來源；不需要啟動 Platform／OrgMaster。禁止 production／cloud marker、primary target、DB owner／migrator runtime。
- 獨立 identity issuer、派生簽章 key、token issuer／audience、cookie namespace；generation、fixture 或 target 改變即失效。只允許空 JSON POST，不接受自選角色、Principal 或 claims。既有帳戶停權不會被登入動作恢復。
- 全權只由已驗 token、PDM account／profile 及 native session registry 的 callback／snapshot 內可信身分啟動；不依角色文字、header 或 issuer 字串提權。全部 PDM page／action 回傳允許；公司邊界、資料外鍵、工作流狀態、CAS、idempotency 與必要欄位仍有效。未完成的業務功能及外部業務資料不會因此變成已實作。
- local-only `098` 建立固定帳戶函式，`099` 提供純 PDM policy lock／apply；兩者皆不加入 formal migration profile，不修改任何已套 migration。政策 mutation core 與正式路徑的 validation／CAS／receipt 相同，但使用本機 account／session 授權。

一次性安裝先選已有、完成 PDM schema 初始化的隔離 sandbox。由該隔離資料庫 owner 在程序環境提供 `JENFU_LOCAL_SANDBOX_ROOT` 與 `PDM_LOCAL_TEST_ADMIN_INSTALL_URL`；owner URL 必須匹配 profile 的本機 host／port／database，不能使用 primary。連線值不寫入文件或 Git。

```powershell
npm run local:test-admin:plan
npm run local:test-admin:install
powershell.exe -NoProfile -File scripts/start-localhost-3000.ps1 -TestAdmin -SandboxRoot <既有隔離 sandbox 絕對路徑> -Port 12020 -NoBrowser
```

日常標準入口現在為本 App `scripts/dev-local-entry.mjs`：預設 solo／1021，明示 joint／1020，經 `scripts/lib/dev-local-managed.mjs` 啟動 native host。兩模式讀取自己的私有 binding、沿既有共用業務資料與 lease，不再匯入相鄰 Platform source。前景終端機保持開啟；Ctrl+C 或同模式 `--stop` 透過原生 IPC 等待 Next 與 lease 收尾。既存背景控制器不受新控制通道接管，由原 owner 退役；Platform 全套清理由主控執行。

`--status` 的 `owner-running` 只表示程序存活，未實作 HTTP／登入 readiness。solo 的實際模式以 `/api/auth/mode` 的 `localHostStandalone:true`、`ssoHandoffEnabled:false` 核對，再沿原生人物登入、受保護讀取及登出撤銷驗證。較早日常控制器的選測／委派結果僅為該版工程證據，不作現行入口契約。現行 focused tests 為 `scripts/dev-local-entry.test.mjs` 與 `scripts/dev-local-managed.test.mjs`；其餘 authorization／application／release 選測責任沿原契約。


原 `.local/AI_PDM/test-admin-1020` 遮罩快照只屬歷史隔離工程模式，不能當成共用日常資料來源；上方直接 PowerShell 的 `-TestAdmin -SandboxRoot` 是目前保留的明示工程入口。舊 `dev:local:test-admin`／`dev:local:retained-test-admin`／`dev:local:check`／`dev:local:restart` npm 別名已不存在，不可照舊命令操作。此工程模式仍核對既有 profile 與專屬 PostgreSQL target，不得替換日常 runtime。

埠必須與 profile origin 相符，可用 1020 或 12020；既有非本模式或非本工作樹程序不會被替換。安裝僅接受兩個固定 source，source hash 與本機 receipt 原子提交；未知結果先 fresh readback，不重放 DDL。登入頁顯示「以測試超級管理員登入」，不要求帳密或轉向 SSO。

驗證入口為 `npm run test:local-test-admin`。本機已有依賴的針對性驗證、鎖定依賴 CI、純 PDM PostgreSQL component、真人 UI 與持續地端安裝分開記錄；啟用證據以實際登入及本機隔離目標 readback 為準。本途徑不能作正式 SSO／角色授權通過證據，也不授予正式發布或正式資料寫入。

<a id="daily-local-test-binding"></a>

## 1020 日常地端測試接入（2026-11-16）

沿 `JENFU/DEV-021#daily-local-test-binding`，由本次 Platform Codex session 主控四系統整合。AI-PDM 負責辨識原 1020 有效資料來源，及啟動後實際採用的 PostgreSQL、`PDM_DATA_DIR` 與 `PDM_REPOSITORY_DIR`。

- 現行以 `scripts/local-host.mjs` 解析的私有 binding 與 child 有效環境為檢查點，核對 mode、origin、PostgreSQL、data 和 repository。舊 `scripts/start-localhost-3000.ps1`／TestAdmin profile 只供保留工程模式，不作日常 fallback，也不因埠或啟動順序改變資料來源。
- 日常資料根目錄固定為 `C:\VIBE CODING\.local\jenfu-shared-daily`。AI-PDM 的 PostgreSQL schema／runtime role 維持 owner 邊界，檔案固定在 `profile\data` 與 `profile\repository`。共用資料來源沿主控已驗綁定；App 私有 binding 保存已核對的同一 target 及各自模式設定，不在每次啟動重新推導或改寫。DEV-128 仍行使既有來源／遮罩契約；本切片只使用許可的地端測試資料。
- 切換與後續重啟驗證使用標記的測試附件，從正常 SSO 上傳並重開讀回同一檔案，核對 `jenfu_local_shared_daily` 的 metadata、檔案內容與實際 repository 路徑。缺失／漂移的綁定應在寫入前停止。2026-11-16 在舊日常綁定取得的附件讀回結果保留為歷史證據；共用名稱切換後的實際版本與讀回結果由 `JENFU/DEV-021#daily-local-test-binding` 統一記錄。訪客 API 維持 `401`。

## 日常地端請求精簡（2026-12-03）

使用者決議：地端資料可拋棄；額外保護只保留防止影響正式資源，或驗證正式環境同等機制者。這不是取消 Session／權限驗證，也不變更正式環境。

- 已登入的日常 sandbox 請求改用 `getLocalSandboxPrincipalRequestRuntime`：僅核對 development／非雲端環境、沒有正式登入設定、loopback request／mutation origin、已綁定的本機 PostgreSQL database／runtime role／實際 server address。這些是防止測試身分及操作誤入正式環境的邊界。
- 從日常請求移除 OS listener 探查、測試樣本檔讀取及 hash、reset target／generation／fingerprint、Central registration binding readback 與每次 Platform introspection。Platform 暫時無法使用不再單獨阻擋已登入的日常操作。
- 後續仍走與正式相同的 `withVerifiedJenfuPrincipalRequest`：簽章、期限、原生 Session 撤銷／帳號狀態、登入權限快照或既有授權判斷均保留；不因地端模式而直接授予權限。
- 完整 loader 與跨系統 admission helper 留在初始登入、明確的合約測試及可繞過原生授權的 TestAdmin 專用入口；日常入口不以這些專項條件重複攔截每次請求。專項 helper PASS 不代表日常 API 仍逐次執行 Central introspection；只改動 sandbox Central 的狀態不再是日常 API 的撤權來源，撤權以 PDM 原生 Session 狀態為準。
- 不停機、不切換日常資料來源、不修改資料或憑證、不新增模式開關。驗證以兩種 listener mode、缺少 fixture 仍可載入日常 runtime、錯誤 DB／role／非 loopback／正式環境拒絕，以及共用 Session allow／deny／撤權回歸為準。真人 UI 與正式環境驗收另記，不以替身測試宣稱完成。
- 地端權限等待使用 server layout 判定的 development sandbox 布林值，不新增環境開關：10 秒後只顯示「載入較久，仍在處理」及取消入口，保留同一在途請求；3 分鐘為整體等待上限，包含暫時性 HTTP 失敗後的既有有限重試。到最終期限不再自動重送，須人工重新載入。取消、登出、換帳號與 policy store 更換均中止請求及計時器，晚到回覆不能恢復權限；未取得有效投影前不開放操作。正式環境保留原本等待策略，資料庫及 SQL／lock 逾時均不改。
- 本次 1020 實機診斷仍為 `NOT_PASSED`：曾成功核發 Session，但 API／頁面持續逾時，搜尋未完成、看圖及 Platform 故障後的正向存取驗證阻塞；見 `output/playwright/local-sandbox-simplification/verification-summary.json`。等待介面修改不追認該次驗證為通過，也不宣稱已修復 API 停滯。

<a id="daily-fluency-text-recovery"></a>

## 日常清單返回與文字復原（2026-11-22）

本切片只改善前端等待與文字遺失，不含發布、正式資料／雲端資源異動或離線同步。

- 沿用 `PdmPermissionProvider` 的 shell 記憶體快取與既有身分／權限 invalidation。圖號與料號清單以完整 URL（含查詢、篩選及 cursor）隔離；30 秒內直接重用，30 秒至 5 分鐘先顯示舊資料並更新。最多 12 筆，不持久保存清單／權限。快取不保留 actions 或 command token；開啟詳細資料及業務命令仍取得當次伺服器 authority。
- 503／斷線只在同 scope、同 URL 且未滿 5 分鐘時保留清單並提示更新失敗。讀取與失敗不延長期限；401／403、登出、換帳號、權限失效仍清空。generation 拒絕失效前啟動的晚到回覆。首頁身分查詢、圖片快取及矩陣既有自動儲存機制保留，不重建。
- 本機草稿僅含建立編號的文字與表單選項、料號矩陣六個可編輯文字欄位（品名、規格、材質、顏色、表面處理、變體備註）、圖號工作判定備註。附件、CAD bytes、辨識結果、正式編號配置、發布／送審命令及憑證不進本機草稿。
- 草稿使用 `localStorage`，以已驗身分的 Principal／公司／PDM profile 與精確入口／record 隔離。初次身分尚未確認時不寫入；已有輸入會提示稍候。最多 20 個 slot、每筆 JSON 100,000 字元、7 天有效；滿額／quota／停用 storage 時保留可編輯畫面並提示未受保護，不為新草稿刪除仍有效的舊內容。過期 slot 可在下次寫入時清除。
- 重開後先讀伺服器，再提供「恢復草稿／捨棄草稿」；不自動套回。既有工作比對 record 與 rowVersion；伺服器版本不同時保留文字供人工比對，不提供套用按鈕。新增編號沒有既存資料版本；既有根號追加另比對新讀取的 policy 語意（不把暫估下一號當版本），正式配置仍由 POST 確認。恢復不沿用 command token、舊權限或 Idempotency-Key。
- 料號恢復後沿用原本 800 ms 自動儲存與 If-Match，明示將自動儲存；成功回覆與 savedFields 相符才移除本機副本。圖號備註與建立表單仍須原本的明確儲存／提交。伺服器未確認前不顯示正式成功。身分失效同步停止待送矩陣儲存並拒絕晚到回覆。
- 同一筆草稿在其他分頁被更新時，以 revision 比對拒絕覆寫或刪除較新副本，恢復按鈕也重新讀回。這是本機防遺失機制，不提供跨裝置同步、附件離線處理或業務寫入重播。

2026-11-25 組立包局部拒絕修正：圖號主資料與組立包 metadata 採發布矩陣的查看能力及已驗證範圍，不以角色名稱或建立者追加限制；編輯、送審、核准與下載分別檢查自己的能力，詳見 [DEV-121 圖號授權決策](DEV-121-target-authorization-boundary.md#role-matrix-shared-review)。多角色能力採聯集，登入快照保存同 scope 的所有候選並以存在 allow 判定，不讓排列較前的關閉候選覆蓋其他角色的允許；快照保留既有結構版 v1 並新增 `resolutionVersion=2`，應用只接受新解析標記，既有工作階段須重新登入後才能使用新語意，資料庫既有 v1 管理契約不變。未綁可信 `projectCode` 的圖號視為同公司共用，綁定後才要求公司／全域或相同專案 scope；其他資源不隨之擴權。一般資源 403 仍清空業務／預覽快取並刷新權限投影，但保留同一 Session 的已確認與在途身分查詢，不等同換帳號或會話失效，不清掉編輯畫面與未儲存文字；401、登出、換帳號及明確權限變更仍同步停止編輯。組立包 401／403 停止背景重查，403 在該區顯示拒絕原因。回歸涵蓋任意自訂角色、多角色順序、未綁／已綁專案、同範圍他人圖號與檔案、各動作分離、公司／範圍外拒絕，以及組立包拒絕後仍可編輯儲存、不輪詢、會話失效仍關閉。

驗證入口：`node scripts/qc-daily-fluency-browser.mjs`（主機環境、獨立無視窗 Edge、任務自有 Next runtime／資料路徑，所有 API 為合成 fixture）；`--baseline` 使用本任務建立的 `.tmp/daily-fluency-baseline` 原始 source copy。結果在 `output/playwright/daily-fluency/`，不是正式效能或真實使用者授權驗收。此已知 UI runner 分類為 application；未知腳本仍走 FULL，既有 required CI 不變。
