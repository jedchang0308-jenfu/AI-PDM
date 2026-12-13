# DEV-121 一次登入，一份權限

2026-12-11 定案。適用 AI-PDM 的互動操作與使用者發起的 Windows 背景工作。PR #669 已交付 PDM 正式端；跨系統普通改權、效能量測與正式設定探測各依下列證據追蹤。

<a id="workbench-and-worker-health"></a>

## DEV-121 · 工作台首次操作與背景工作（2026-12-13）

**P1 · AIPDM/DEV-121**　來源 ID [`JENFU/DEV-015#six-app-health`](../../../Jenfu-Platform/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#six-app-health)。依[共用量測與成長測試](../../../Jenfu-Platform/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#health-measurement)回填本站版本、樣本、失敗及未驗範圍。沿[相容、回復與退役條件](../../../Jenfu-Platform/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#health-retirement)獨立交付。本節為新一輪開發契約。

**已有成果。** 沿用下方[正式發布與領件紀錄](#performance-handoff)。12/11 改版後十分鐘的帳號／授權查詢 0／0 次只證明該窗口。16.24 秒的原始個案止於帳號 API，無法代表工作台就緒。Platform 已交付單一目標 SSO。下一步從目前版本量測完整工作台與非空工作，將登入和 Windows 流量分開歸因。

### 修改範圍

1. 從 `ai-pdm` 入口及有權的工作台深連結經 SSO 返回。以 [權限快照](../../src/lib/principal-session-permission-snapshot.ts) 在同一交易寫入 Session、身分、權限、來源版本。[/me 與頁面共用的權限投影](../../src/components/pdm-permission-provider.tsx)沿用原登入，切換頁面及續期不重算。身分確認後並行載入目前工作台必要資料，未開啟的預覽與其他模組延後。切換帳號、撤銷及登出清除舊畫面投影，後端仍逐次檢查實際公司、專案、資源與動作。
2. 將裝置報到、空領取、非空領取、取檔、提交分段計數。個人及公司裝置報到、空領取只查登錄、裝置狀態及有效執行個體，人的帳號／授權重查為 0。閒置時合併重複請求，保留必要心跳與租約。非空工作只沿工作綁定的發起者 Session 和快照，裝置擁有者不能取代發起者。比較降頻前後的入列到領取及完工時間，避免延長派工等待。
3. 普通改權沿本文件既有 v2 例外。先核實 OrgMaster 發送、Platform 轉送／讀回、PDM 接收三方版本。三方通過後驗登入 A 保留原權、登入 B 取得新權。v1 仍是撤銷。明確終止、停用、登出及 Session 到期後，舊工作再取檔及提交均拒絕。連線暫時失敗保留登入並提示重試，不能在權限未確認時交付檔案。
4. 本輪不改共用派工、v3 金鑰或重啟延後的正式設定探測。既有 114／115 成對與缺件拒絕須保留。發布工具精簡沿 DEV-117，保留 `db/postgres` 原路徑、配對核對與相容復原。舊發送端及恢復版本仍依賴 v1 時保留必要相容性，真正的 v1 撤銷不可移除。

### 可重現驗收

- 從 `src/lib/principal-session-permission-snapshot.test.ts`、`src/components/pdm-permission-provider.test.tsx` 與 `npm run qc:dev-121:first-login-postgres` 開始。再以隔離原生三站候選、兩個範圍不同的帳號及已登錄裝置跑[換碼拒絕矩陣](#shared-target-sso)。從登入至 `/api/auth/me` 200 再至工作台能開啟有權資料，查無權專案須拒絕。分測重開、跨站、Google、切頁、短暫斷線及換人。
- 預覽、辨識、組立各驗空領取及真實隔離工作。併發分頁與裝置閒置時無重複重算。解除裝置連結、工作逾期、撤銷與提交競態不能越權或重複完成。逐工作記匿名關聯、候領、完工、失敗與 SQL 數量。正式流量無工作時列缺樣，禁止把空領取的 API 耗時當成完工時間。
- 以主控 p50／p95 目標驗重開 1／2 秒、跨站 1.5／3 秒、切頁 300／800 ms。另交同窗裝置數、非空工作量、查詢與 503，供 Platform 對照 CPU。正式接收器、三方普通發布及效能三項獨立判定。

### 2026-12-13 本站候選與證據

[草稿 PR #673](https://github.com/jedchang0308-jenfu/AI-PDM/pull/673) 以 `10b691f2a` 為基底。初版 `c255a777c`，修正個人工作權限、側欄與量測入口後為 `34a645ecb`，耐久監測修正為 `381dbe512`。見[逐筆與分組數據](../qa/DEV-121-workbench-worker-health-2026-12-13.json)。只使用本站獨立合成資料，未操作正式設定探測、部署、流量、IAM、共用資料或雲端 migration。

**成效與限制。** 快照讀取和報到查詢下降。工作台開明細的三種旅程都還有超標樣本。無法據此判定全程達標或推算正式共用資料庫 CPU。時長用毫秒，以成功樣本排序取最接近的上順位，少於 20 筆列原值。Windows、PostgreSQL 18.4、Edge 158 無視窗、Next dev webpack，六站同機負載會變動。使用 DEV-121 同庫合成備份 `5bd98447…ff9e`，1 個 PDM 帳號與 1 個有權料號。現有 Platform 合成登入經原生 SSO，未走真人 Google。

| 各段獨立量測 | 基底 | 候選 |
|---|---|---|
| PG 登入簽發，兩邊各 24 次 | p50／p95 2322.131／2958.047 | 1515.610／2011.729 |
| PG 快照，兩邊各 100 次 | 3.490／4.106 | 2.197／2.590 |
| 個人裝置空報到，各 20 次 | 10.297／12.164，每次 7 SQL | 7.382／9.509，每次 3 SQL |
| 公司裝置空報到，各 20 次 | 9.055／12.529，每次 7 SQL | 6.235／7.860，每次 3 SQL |
| SSO 按鈕至明細可用 | 100142，另 15007、15013 逾時，失敗 2/3 | 17416、8476、6907，失敗 0/3 |
| 有效登入重開至明細 | 24273，前一步失敗 2 筆未執行 | 4353、2946、3241，失敗 0/3 |
| 編號搜尋切回料號並開明細 | 3951，前一步失敗 2 筆未執行 | 1858、525、593，失敗 0/3 |

- 前四列無失敗。基底首次冷啟另有一次登入方式載入逾時。基底包含登入按鈕準備時間且暖樣本上限 15 秒，候選先等按鈕顯示、暖樣本上限 60 秒。兩者都混有首次路由編譯，不計全程改善百分比。候選 9 段無 503，重開及切頁未查上游授權。切頁畫面出現為 366、290、320，實際點擊並讀回主明細才是表中終點。候選未另發初始權限或系列選單請求，補充明細另計。最後一輪斷線、恢復及跨分頁登出成功，3 秒無新 API，期間完成先前的 1 件讀取。
- 入口經 `/login?returnTo=%2Fparts`，通過 `/api/auth/me` 的登入與權限確認後才掛載受保護區域。點擊 A0121-P01 至附件區出現。列表保留 30 秒顯示快取，授權與工作命令每次仍由後端核對。舊端無 shell 時保留權限 API，相同來源分頁只傳登入摘要。背景讀取或網路錯誤不會重送寫入。
- 成長測試使用同一使用者和同一份有效權限。PDM Session 歷史 80→800 和本地帳號 1→5 分開還原，逐次在可序列化交易的儲存點內以 runtime 角色簽發並讀回比對後回滾。三組各 20/20。基準 p50／p95 1101.350／2205.997，歷史 800.380／1213.228，帳號 1507.857／2068.060。先前同機另有測試時，69→690 的 p95 為 1965.750→2199.557（+11.9%），未穩定達標。另一次帳號組與本站 A/B 寫入重疊，8 成功、12 筆序列化衝突，已加入獨占前檢與首敗回滾。以上只驗 PDM 表與簽發，跨站歷史版本、真實使用者規模與 10 人同時登入仍需主控協調。
- 兩類裝置各測三種空領取，每種各 2 次。報到、空領取與本輪非空預覽／辨識未觀察到直接上游人員授權 SQL。SQL 含交易控制。個人裝置的合成原檔 8192 bytes，預覽候領／完成 41.926／193.652，辨識 2147.559／2249.650（含 2050 等待）。兩筆成功且原檔相符。原登入登出後另兩筆都拒絕領件，撤銷裝置後兩站報到均拒絕。個別資源拒絕維持 403，暫時故障保持可重試。基底預覽 61.320／245.173，辨識基底在預定時間前詢問而失敗，不能比較。使用實際佇列、租約及檔案流程，回傳合成 PNG 和檔名讀取器結果。未改服務報到間隔，未量實機輪詢相位或原生 CAD。
- 組立以既有 DEV-129 可拋 PG、合成 ZIP 與模擬帳號及裝置准入跑兩位發起者。共用站正常候領／完成 9.196／41.561，暫停、拒絕舊租約並重領為 8.418／65.951，起點在 finalize 回傳，含個人裝置拒絕。組立授權模擬不能外推為原生身分驗收。
- 原 #669 的三站換碼拒絕矩陣沿用下節相同條件的結果。PDM 端 v2 預備、發布、取消、重放與 v1 真撤銷分開。本站可拋本機管理員改權 A 保留原權、B 取得新權。獨立合成 A 登出後帳號與權限各 401、工作 403，B 三項均 200。三方普通改權以主控同庫聯測為準，舊版 v1 相容與真正撤銷保留。未重做正式探測。
- 擴大測試首輪工作台失敗 32 項，恢復先前延後載入、過期清單與分批預覽行為後，22 檔 234 項通過。組立 11 通過、6 個需要額外素材或情境未跑。修正兩個舊 BOM 畫面定位。首輪 CI 在個人裝置資源拒絕 3 項失敗，縮小結案條件後相關 45 項通過。DB boundary、114／115 成對與缺件拒絕 3 項、DEV-021 本機身份 9 項、首次登入 10 項、快照 11 項與原登入工作 17 項各有隔離證據。首輪跨分頁測試把登出連結當按鈕導致逾時，修正後已驗帳號失效及資料列消失。
- 本機變更切片 120/120、`npm run typecheck:app`、單工 `npm run build:isolated` 146/146，產物、主資料庫不變與清理檢查通過。程式版 `34a645ecb` 的 [DEV-012 與 Production Slice QC](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/49120257247) 皆成功。後續提交以草稿 PR 對應版本的檢查為準。

**重現與耐久。** 從本站獨立樹執行，Node 24、PostgreSQL 18、無視窗 Edge。環境變數 `DEV121_SYNTHETIC_FIXTURE` 指向持有同一雜湊的既有合成 `output/qa/dev121-shared-target`，不得指向正式資料。主控匯入 [consumer](../../scripts/qc-dev121-session-consumer.mjs) 的 `openPdmConsumer({port,database,pgdir,identity})`，在專用進程使用自有 loopback PG。交入實際換碼 handoff，依序執行 `login(handoff)`、`snapshot()`、`api()`、`evaluate(ops)`、`job(ops)`，結束呼叫 `close()`。命令均以工作樹根為 cwd。

```powershell
node --experimental-transform-types --experimental-loader ./scripts/qc-dev121-session-loader.mjs $env:DEV121_CONSUMER_ENTRY
node scripts/qc-dev121-session-soak.mjs --smoke
```

上方兩行為獨立入口。`DEV121_CONSUMER_ENTRY` 是主控本機測試模組絕對路徑。本站 72 小時測試使用同一短測程式並固定原始碼，不與下方手動測試同時啟動。短測從 Git 固定副本建立可拋 PG、broker 和 Next，各 1 個。首輪缺 Node 計量，修正後 `381dbe512` 完成 76.155 秒，3 段操作、斷線恢復、跨分頁登出與埠釋放成功。真實耐久入口 `node scripts/qc-dev121-session-soak.mjs --72h`，每兩分鐘最多一輪，含 60 秒閒置，按 PID 每 15 秒留 RSS、heap、CPU 累計與池使用、等待。監控記錄於 `output/health121/72h-<commit前12碼>/status.jsonl`，`owner.json` 標示逐筆紀錄和到期時間。到期停止專用進程，或在該收據目錄建立 `stop` 檔要求停止。實際運行時依監測時序比對相同負載和暖機後回落，不能用短測推估。本站啟動申請因先前暫緩指示被自動核准審查拒絕，尚未啟動 72 小時。

手動分段量測需全新工作樹的 `.tmp/dev121-shared-target` 尚不存在，`PDM_DATA_DIR` 與 `PDM_REPOSITORY_DIR` 指到該工作樹的專用暫存目錄。先執行 `node scripts/qc-dev121-session-fixture.mjs init`，再由獨立終端執行 `node scripts/qc-dev121-session-fixture.mjs broker`。核對 `broker/binding.json` 就緒後關閉 broker 再逐一執行以下量測。禁止對非本站建立的資料庫執行。原生簽發使用合成換碼輸入，成長與工作使用相同入口的獨立選項。

```powershell
$driver = @('--experimental-transform-types','--experimental-loader','./scripts/qc-dev121-session-loader.mjs','scripts/qc-dev121-session-postgres.mjs')
node @driver
node @driver --growth --login
node @driver --jobs
$env:DEV121_MEASURE_ASSEMBLY = '1'
node scripts/qc-dev129-assembly-postgres.mjs
```

手動 broker 的停止路徑為本站 21322 的 `/__fixture/stop`，PG 停止前核對 `owner.json` 的 root、pgdir、port 和實際 PID。所有分段紀錄置於 `output/health121`，只保留匿名指標。原測試不變的 #669 歷史證據仍只涵蓋原窗口。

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
