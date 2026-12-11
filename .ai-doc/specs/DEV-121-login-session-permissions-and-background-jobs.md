# DEV-121 一次登入，一份權限

2026-12-11 定案。適用 AI-PDM 的互動操作與使用者發起的 Windows 背景工作。PR #669 已交付 PDM 正式端；跨系統普通改權、效能量測與正式設定探測各依下列證據追蹤。

<a id="shared-target-sso"></a>

## DEV-121 · Platform 單一目標 SSO 的 AI-PDM 驗收（2026-12-11）

受測目標為 `ai-pdm`。原正式樣本 15:36:11 從 PDM 發起至 `/api/auth/me` 回 200 共 16.24 秒；已驗證身分後的 authorize 4.21 秒，token 3.88 秒（含在 PDM 回呼 4.80 秒內）。Windows 裝置閒置時的查詢降載已有獨立證據。本段驗收由 PDM owner 自正常登入走到工作台。[Platform DEV-015 共用實作與 SQL 判準](../../../Jenfu-Platform/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#shared-target-sso)

- **成功路徑。** 在隔離環境從 PDM 正常入口經 `/api/auth/jenfu-sso/start` 登入，發碼與換碼間維持該人 PDM 授權有效且同版。回呼後同一瀏覽器的 `/api/auth/me` 回 200、顯示預期身分，回到原工作台並可讀一筆本人有權資料；核對登入只擷取一次 PDM 權限，之後讀取沿用該 session。
- **授權變動。** 每案用新登入與新 code；分別在發碼後撤回 PDM、停用資格、跨過到期時間、變更 PDM 有效授權版本，換碼均應拒絕且不成立新 PDM session。原已無資格者在發碼即拒絕。只改另一 App 的獨立授權，原 PDM code 仍可換碼並讀回工作台。測試對象是這次新登入，普通發布對既有 session 的行為沿原切片。
- **查詢與速度。** 留 PDM 與 Platform 候選版本，按本 client 核對 Platform 發碼 1 次目標資格、換碼 1 次同目標版本、全 App 清單查詢 0 次。改前後以同入口、帳號類型及相近負載，分既有 Portal session／經 Google；逐筆配對登入起點、authorize、token、PDM callback、帳號 API 及工作台可用。列各組樣本數、失敗率、p50／p95；樣本少列逐筆，端到端按實際起訖計時。16.24 秒用作單次基線，正式加速待改版後樣本。

**實際結果（2026-12-11 台北 23:58）**：[切流後正式 HTTP 10/10 收據](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/48819399843/artifacts/16541040040)（[GCS 同一收據](https://storage.cloud.google.com/jenfu-platform-prod-aipdm-release/receipts/canonical-readbacks/48819399843-1/74a4e27c114e75b396d759d0a718734e1e178073527d6a950727a942beeebc1b.json) · [執行紀錄](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/48819399843)）驗證 Platform `4ecfd0ff`／`jenfu-platform-prod-c155ce318d17` → PDM #670 `8f081267`／`ai-pdm-prod-b6543ba0fdc9`：正常 SSO、`/api/auth/me` 200、原料號工作台與預覽投影 200、登出後 401；PDM 未重發映像。隔離同庫配對分既有 Portal／合成重新登入各 3 筆，舊版 Platform `ab115aef` 為 0/3＋0/3（逾時計入分母），候選 `3206cf82` 為 3/3＋3/3，並保留 RAM 負載分組；1/1/0 是隔離查詢計數。正式改前後可比的是同 PDM 映像、相同 smoke helper／profile 與未更新身分來源的 HTTP 整鏈，沒有真人 Google UI 或同負載線上延遲分布證據，不宣稱真人登入加速或正式 p50／p95 改善。

<a id="performance-handoff"></a>

## 交付現況與後續驗收

| 項目 | 已有證據 | 下一個可驗收結果 |
| --- | --- | --- |
| PDM 登入與裝置空轉 | 合併來源 `781c85e28`，正式版本 `ai-pdm-prod-e52ea025cadf`；遷移 114、115 已套用，正式登入與 Windows 閒置報到通過。12/11 切流前後各十分鐘，兩支有效帳號／授權函式由 434／244 次降至 0／0 次，後段為台北時間 14:21–14:31。[發布](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/48725284021) · [遷移](../../output/dev121-pr669-production/AIPDM-DEV121-20261211-01/migration-suffix.verified.json) · [切流前](../../output/dev121-pr669-production/pre-traffic.json) · [切流後](../../output/dev121-pr669-production/post-traffic.json) | 沿用這次零回查結果。用相近裝置數、工作量與版本比較業務完成時間；預覽、辨識、組立各自以實際工作入列→領取→完工對時，空領取及 HTTP 200 個別計數。樣本不足時列實際筆數與耗時。 |
| 普通發布與立即終止 | PDM 已提供 `/api/internal/pdm-session-publication/v2` 及讀回；回執為 `ai-pdm.session-publication-receipt.v2`，`sessionsPreserved: true`。舊發送端繼續用 v1 時，仍會撤銷原登入。[接收端契約](https://github.com/jedchang0308-jenfu/AI-PDM/blob/781c85e28648d0683748a9584aecf993f0f0e9b3/src/lib/pdm-session-publication-contract.ts) | JENFU/DEV-015 轉送、ORGMASTER/DEV-057 發送端及本接收端用正常入口驗證。已有登入 A 與其工作保留原權限；新登入 B 使用發布後版本；帳號停用、明確終止與全域登出仍立即阻止相應登入和工作。發布中的新登入、取消、重送與回執遺失沿既有讀回程序驗收。 |
| 設定探測 | 取憑證、提交及原登入失效的拒絕已有同提交隔離證據；正式個人裝置端到端探測依使用者決定延後。[同版本測試](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/48722926410/job/149773473271) | 保留正式「未執行」。有合適的個人裝置、發起者登入及測試草稿時補驗；沿用既有共用派工與啟用中的金鑰設定。 |

Platform 的起訖為登入至首頁／OrgMaster 可操作。AI-PDM 提供服務版本、裝置與工作量及相符時間窗，由 Platform 比對共用 CPU、登入延遲及 503。兩支函式在十分鐘的 0／0 次只支持該窗口的空轉改善。

### 12/11 已量得的登入與領件時間

以台北時間 14:19:45 正式切流為界。AI-PDM 當天截至 17:00，前後各配對兩筆瀏覽器登入。登入回呼中位數由 5.90 秒降為 4.86 秒；從發起登入到帳號 API 成功，兩筆由 10.15、9.95 秒變為 9.90、16.24 秒，整段沒有一致縮短。後一筆有 11.04 秒發生在返回 AI-PDM 之前，已列入 Platform 交接。

在 14:08–14:18 與 14:21–14:31，各類領件 API 改前 57 筆、改後 59 筆。預覽 p95 由 965 降到 28 毫秒，辨識由 924 降到 15 毫秒，組立由 908 降到 20 毫秒。樣本包含空領取。入列到實際領取、領取到檔案完工均缺少可配對的正式工作；下一次有自然業務樣本時，再依同一工作識別與類型量測。[正式請求紀錄](https://console.cloud.google.com/logs/query;query=resource.labels.service_name%3D%22ai-pdm-prod%22;timeRange=2026-12-10T16%3A00%3A00Z%2F2026-12-11T09%3A00%3A00Z?project=jenfu-platform-prod)

## 使用者會看到什麼

AI-PDM 在登入成功時，把當下可用的頁面、操作、明確拒絕及公司／專案／資源類別範圍算好一次，存入該次登入的 `permission_snapshot`。之後開頁、呼叫 API 或交由解析機處理，都使用同一份結果。伺服器仍須把實際資源與快照中的範圍比對。登入、工作與裝置沿用現有 PostgreSQL 資料，整個流程只維護一份人的權限。

例如甲上午登入時可下載圖檔，下午管理者移除下載權。甲原本的頁面及同次登入發起的工作仍可下載；甲登出後，兩者都失效。甲下次登入採用新權限。新增權限、角色優先序更動、委派或角色的預定生效與到期也遵循同一規則。

| 事件 | 伺服器應有的行為 |
|---|---|
| 首次或回訪登入成功 | 由該模式的權威來源解析一次，在同一交易寫入身分、權限及其來源版本。登入失敗不得留下可用的半成品。 |
| 換頁、重新整理、同次登入續期、API 讀寫 | 讀 AI-PDM 工作階段並比對既有快照。續期沿用原快照和登出關聯。一般角色發布或角色到期不觸發重算、重登或替換快照。 |
| 本機登出、管理員明確終止登入、全域登出、工作階段自身到期 | 依既有作用範圍終止工作階段。PDM 單次登出只終止該次登入；全域登出終止其所涵蓋的登入。帳號停用屬身分停用，透過既有終止機制拒絕後續操作。正式有期限與本機持續登入分別沿用原生命週期。 |
| Windows 服務啟動、報到、空領取 | 只憑已登錄裝置、公司、當前執行個體及既有裝置狀態操作。沒有適用候選就回空結果；不讀人的帳號、角色或登入快照。裝置解除連結後，下次報到即拒絕。 |
| 領到使用者工作、取原檔、取金鑰、提交結果 | 伺服器從工作找回發起時的工作階段，用其快照比對本次動作及實際來源。個人裝置限原擁有者，公司解析機限公司派工範圍。裝置、租約、來源版本、工作狀態仍按當次操作核對。純進度與續租只查本地裝置和租約；有效租約本身不能取檔或提交。 |

## RD 實作交接

1. **統一登入與終止規則。** 沿用 [登入簽發](../../src/lib/jenfu-principal-handoff-session-service.ts)、[快照建立與範圍比對](../../src/lib/principal-session-permission-snapshot.ts)、[工作階段資料存取](../../src/lib/jenfu-principal-session-registry.ts) 及[登出入口](../../src/app/api/auth/logout/route.ts)。移除角色的 `nextBoundary`／`validUntil` 對工作階段期限的截短，並核對本機持續登入的 `authorization_valid_until`。保留來源登入本身的有效期限。既有完整快照依原簽發期限使用；舊登入已到期、缺快照或格式無法識別時要求重新登入。
2. **分開處理改權與登出。** 普通 OrgMaster 任用發布，以及 PDM 本地角色目錄、優先序或管理角色變更，只影響後續登入。核對[撤銷接收端](../../src/lib/pdm-session-revocation.ts)、[104 的角色退役觸發器](../../db/postgres/104_dev121_principal_session_revocation.sql)、[105 的管理操作期限](../../db/postgres/105_dev121_role_policy_session_guard.sql)及本機對應路徑。管理操作用登入時的管理資格，寫入時仍檢查資料版本與工作階段。涉及既有 SQL 一律新增向前遷移。Platform 全域登出、明確終止及在途寫入的順序控制繼續生效。
3. **將人員工作綁定到確切的登入。** 在建立預覽、辨識、組立及設定探測工作的交易中，由伺服器記下發起工作階段的不可用於登入的識別值，可沿用 registry 的 `session_id_hash`。個人與公司解析機共用[工作發起人驗證](../../src/lib/principal-job-authority.ts)。取檔、取金鑰、完成與重試均沿用原工作綁定；使用者另一次登入不能接管舊工作。登出已確認後，舊工作不得再交付受保護資料或提交寫入。已存在且缺少可靠關聯的舊工作保留原紀錄，提示從新登入重送；若已完成，沿用既有結果與防重送行為。
4. **壓低閒置成本。** 先改[裝置驗證](../../src/lib/windows-service-devices.ts)、[工作端驗證](../../src/lib/worker-service-auth.ts)及各領取端點，讓既有客戶端空轉即達到零人員查詢。再將[服務心跳](../../windows-service/service/service.mjs)與[各佇列輪詢](../../windows-service/service/worker.mjs)合併為每約 10 秒一次報到，沿用現有佇列按裝置範圍找候選。能力狀態隨報到或續租回報，金鑰就緒檢查移到實際需要時。新入口無工作也無待執行的裝置檢查時回 `204`；相容期間舊入口維持各自的回應格式。確認所有仍在使用的受支援裝置已切換後，再退役舊輪詢。

**跨系統依賴。** [既有 DEV-121 撤銷契約](DEV-121-target-authorization-boundary.md#pdm-session-revocation) 與 Platform、OrgMaster 約定發布前先撤銷 PDM 舊登入。新語意須由三方對齊普通發布的回執與新登入可見的版本；接收端不得回覆「已撤銷」卻保留舊登入。沿用 `JENFU/DEV-015#pdm-session-revocation`、`ORGMASTER/DEV-057#pdm-session-revocation` 對接。此相依只涉及普通發布與終止的交界，裝置空領取可獨立先改。其他人的審核候選資格、既有獨立系統工作及其他 App 的登入政策各循原契約。

## 實作結果與整合界面

- 遷移 114 保留既有登入快照，將普通發布與真正撤銷的回執分開。進行中的新登入須在發布確認前完成，或用新的登入證明重試。發布確認後簽發的登入須達到該人的最新發布版本。
- 遷移 115 保存簽發時的身分型別，將設定探測及啟用同意綁至確切的原登入。探測領取、取憑證、完成及啟用只讀 AI-PDM。交付憑證前後核對裝置及租約，提交時鎖定原登入，使登出確認後的提交被拒。遷移前缺乏綁定證據的工作須由新登入重送。
- 114、115 成對列入發布清單。驗證器分別核對 SQL 原檔與套用內容的摘要，接受既有完整的歷史清單，並拒絕只追加 114 的半套清單。
- OrgMaster 的普通任用發布須採用 `jenfu.pdm-session-publication.v2`，真正的帳號停用與登出繼續使用 v1 撤銷。上游仍使用 v1 的普通發布會終止舊登入。實際採用及正式 CPU、登入延遲改善須待跨系統發布後量測。

## 驗收

用可控制時鐘與權限發布的隔離 PostgreSQL，經正常登入、API 及工作端入口驗證。分別記錄每次登入的**完整權限解析次數**與登入後的**上游帳號／授權 SQL 次數**。一次解析可包含數個必要 SQL。上游計數涵蓋直接契約函式和經 PDM 包裝函式發出的讀取；按測試工作階段或裝置流量歸屬，將管理者測試發布獨立計數。

| 案例 | 通過條件 |
|---|---|
| 登入與日常操作 | 首次登入、回訪登入各解析 1 次。切頁、刷新、續期、允許與拒絕的 API 操作均回查 0 次，其他公司／專案的受限資源仍拒絕。 |
| 同一人兩次登入 | A 登入後增權、減權、發布角色優先序，並跨過授權生效及到期時刻。A 及其工作維持原結果；另一次登入 B 使用新結果。PDM 單獨登出 A 後，B 仍有效。 |
| 裝置閒置與領取 | 個人裝置、公司解析機各模擬一小時空佇列；含心跳、能力回報及各類空領取，上游帳號／授權讀取均為 0。已撤銷裝置無法報到。比較改前改後的請求數、佇列 SQL 耗時與新工作被領取的 p95。 |
| 工作全程 | 預覽、辨識、組立、設定探測走各自適用的領取、續租、取資料及完成路徑，上游回查 0 次。錯公司、錯來源範圍、錯裝置或過期租約均拒絕。 |
| 終止與在途工作 | 登出、管理員終止、帳號停用、全域登出或工作階段自身到期後，舊頁面、既有工作取檔／金鑰及提交均被拒絕。讓一次完成請求與登出交錯；登出確認後不得再提交。重試或重新登入不能復活舊工作。 |
| 相容與發布事件 | 缺快照的舊登入、缺登入綁定的排隊工作均有可操作的重登入／重送路徑。普通發布正常、取消或重送皆不撤銷既有登入；明確登出重送不復活登入。 |

效能背景來自 2026-12-11 台北時間 08:32–08:58。Platform 核對 AI-PDM 正式身分共呼叫有效帳號函式 682 次、有效授權函式 380 次，同時段共享 1 vCPU 資料庫曾達 100%。該數字涵蓋整個服務身分。切流後的正式觀測見[交付現況與後續驗收](#performance-handoff)；跨服務端到端延遲另按可比樣本衡量。

## 獨立正式 canonical 讀回

跨 App 切流後的正常登入驗收，沿既有受保護 `deploy-ai-pdm-independent-production.yml`，選 `executionMode=canonical_readback` 與現役已發布的 `releaseCapsuleRef`。同一 production environment、service-wide concurrency、verifier 與兩個既有 GitHub smoke Secret，不新增 IAM/Secret 或搬出憑證。原 prepare/build/migrate/candidate/activate/finalize/rollback jobs 在此模式不執行。

入口 `scripts/dev117-canonical-readback.mjs` 只接受已發布 intent 的固定 GCS ref，不接受 target、identity、SQL、command 或 stage override。先驗官方 main、required CI 與 clean source，再驗 active control=FINALIZED/RELEASED、published source 為執行來源祖先、同一 intent/terminal/canonical receipt、現役100% revision與不可變映像。已完成發布的舊 deadline 不授予任何新發布權限，也不阻止這次固定身分的唯讀驗收。

重用 `runAuthenticatedSmoke → runPrincipalEntrySmoke`：既有 Firebase refresh-token 身分 → Portal session → PDM start/authorize/callback → me200 → health-ready與part-workbench-preview200 → 未登入權限401 → PDM logout/me401 → Portal logout。只有 smoke Session lifecycle；不改業務資料、不build、不migration、不改流量或active control。完成後再次核對服務與control，漂移或部分成功不記PASS。

每次獨立產生 `receipts/canonical-readbacks/<run-id>-<attempt>/<hash>.json`（create-only）與Actions artifact `dev121-canonical-readback-<run-id>-<attempt>`。輸出綁發布source/image/revision、執行source、開始／完成時間與各HTTP結果；不包含token/cookie/身分body。既有canonical發布收據不覆寫。切流前的讀回仍只算改前，跨系統主控以確切Platform切流時間判讀改後樣本；這是正式HTTP smoke，不代替真人Google UI驗收。
