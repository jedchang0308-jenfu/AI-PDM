# DEV-121 一次登入，一份權限

## DEV-025 發布驗證身分一致性（Platform #417）

候選站及正式站沿用同次 Platform 登入回應的 user.principalId、user.employeeId，與 AI-PDM /api/auth/me 的 session 逐一比對。缺漏、空值或不符時停止業務探測並清理本次工作階段，驗證收據不含身分值。保留料號工作台、匿名拒絕及撤銷驗證，不依賴一般員工編號或短期 RD 診斷設定。

## 2026-12-21 背景工作重送與續租（DEV-121／DEV-129）

原案 A0053-M01 研發版 0.1，選擇版本 2，組態「預設」，blocked 且結果為空。正式診斷合併了登入、權限及來源失效，無法由該文字推定登出。原樣重送也會被空結果的組態驗證擋下。

1. P0 保留組立包與原始上傳者。新解析工作的發起者取自此次已驗證請求，沿用現行登入快照。自動續跑仍綁原工作；明確重送建立新選擇版本，拒絕跨公司、無權、失效來源和舊版本。既有工作只沿原有可信關聯。主檔綁定、取檔、預覽、BOM 投影及回寫使用同一工作身分。保留人工更正依據，空結果可重用同主檔已保存組態，拒絕自行新增未知組態。
2. P1 預覽、辨識、組立純心跳只驗裝置、派工範圍、當期租約及來源有效性，沿用設定探測的分工。驗每次純續租人員授權查詢為零。撤銷後舊工作仍不得取檔、取金鑰或提交。僅重用同交易已鎖定資料，跨外部服務保留複驗。排除無效組立候選。
3. P1 統一重送入口及操作中狀態。區分原工作登入失效、權限不足、來源過期、暫時故障。衝突先讀回，不自動重發。驗證雙擊、換人、舊租約、裝置撤銷、來源變更與重送後的人工 BOM。

沿既有隔離 PostgreSQL、產品切片 CI 與正式發布流程。正式驗收以同一組立包確認新版派送、Windows 結果、結構列與既有主檔及人工資料。若缺參照，分開記錄解析與完整性。異常時停止後續變更，依發布流程回復流量，保留相容新增欄位，禁止回寫歷史授權。

2026-12-11 定案。適用 AI-PDM 的互動操作與使用者發起的 Windows 背景工作。PR #669 已交付 PDM 正式端；跨系統普通改權、效能量測與正式設定探測各依下列證據追蹤。

<a id="workbench-and-worker-health"></a>

## DEV-121 · 工作台首次操作與背景工作（2026-12-13）

**P1 · AIPDM/DEV-121**　來源 ID [`JENFU/DEV-015#six-app-health`](../../../Jenfu-Platform/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#six-app-health)。依[共用量測與成長測試](../../../Jenfu-Platform/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#health-measurement)回填本站版本、樣本、失敗及未驗範圍。沿[相容、回復與退役條件](../../../Jenfu-Platform/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#health-retirement)獨立交付。本節為新一輪開發契約。

**已有成果。** 沿用下方[正式發布與領件紀錄](#performance-handoff)。12/11 改版後十分鐘的帳號／授權查詢 0／0 次只證明該窗口。16.24 秒的原始個案止於帳號 API，無法代表工作台就緒。Platform 已交付單一目標 SSO。本輪分開量測工作台與 Windows 工作，另見[6 小時耐久與三站 v2 聯測結果](#workbench-health-results)。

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
- 成長測試使用同一使用者和同一份有效權限。PDM Session 歷史 80→800 和本地帳號 1→5 分開還原，逐次在可序列化交易的儲存點內以 runtime 角色簽發並讀回比對後回滾。三組各 20/20。基準 p50／p95 1101.350／2205.997，歷史 800.380／1213.228，帳號 1507.857／2068.060。先前同機另有測試時，69→690 的 p95 為 1965.750→2199.557（+11.9%），未穩定達標。另一次帳號組與本站 A/B 寫入重疊，8 成功、12 筆序列化衝突，已加入獨占前檢與首敗回滾。以上只驗 PDM 表與簽發，跨站歷史版本、真實使用者規模及十人併發 SSO 由主控統籌。下方補驗本機十人併發。
- 兩類裝置各測三種空領取，每種各 2 次。報到、空領取與本輪非空預覽／辨識未觀察到直接上游人員授權 SQL。SQL 含交易控制。個人裝置的合成原檔 8192 bytes，預覽候領／完成 41.926／193.652，辨識 2147.559／2249.650（含 2050 等待）。兩筆成功且原檔相符。原登入登出後另兩筆都拒絕領件，撤銷裝置後兩站報到均拒絕。個別資源拒絕維持 403，暫時故障保持可重試。基底預覽 61.320／245.173，辨識基底在預定時間前詢問而失敗，不能比較。使用實際佇列、租約及檔案流程，回傳合成 PNG 和檔名讀取器結果。未改服務報到間隔，未量實機輪詢相位或原生 CAD。
- 組立以既有 DEV-129 可拋 PG、合成 ZIP 與模擬帳號及裝置准入跑兩位發起者。共用站正常候領／完成 9.196／41.561，暫停、拒絕舊租約並重領為 8.418／65.951，起點在 finalize 回傳，含個人裝置拒絕。組立授權模擬不能外推為原生身分驗收。
- 原 #669 的三站換碼拒絕矩陣沿用下節相同條件的結果。PDM 端 v2 預備、發布、取消、重放與 v1 真撤銷分開。本站可拋本機管理員改權 A 保留原權、B 取得新權。獨立合成 A 登出後帳號與權限各 401、工作 403，B 三項均 200。三方普通改權見下方主控同庫聯測，舊版 v1 相容與真正撤銷保留。未重做正式探測。
- 擴大測試首輪工作台失敗 32 項，恢復先前延後載入、過期清單與分批預覽行為後，22 檔 234 項通過。組立當時 11 項通過、6 個專用情境未跑，後續見[組立回歸補驗](#assembly-regression)。修正兩個舊 BOM 畫面定位。首輪 CI 在個人裝置資源拒絕 3 項失敗，縮小結案條件後相關 45 項通過。DB boundary、114／115 成對與缺件拒絕 3 項、DEV-021 本機身份 9 項、首次登入 10 項、快照 11 項與原登入工作 17 項各有隔離證據。首輪跨分頁測試把登出連結當按鈕導致逾時，修正後已驗帳號失效及資料列消失。
- 本機變更切片 120/120、`npm run typecheck:app`、單工 `npm run build:isolated` 146/146，產物、主資料庫不變與清理檢查通過。程式版 `34a645ecb` 的 [DEV-012 與 Production Slice QC](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/49120257247) 皆成功。後續提交以草稿 PR 對應版本的檢查為準。

**重現與耐久。** 從本站獨立樹執行，Node 24、PostgreSQL 18、無視窗 Edge。環境變數 `DEV121_SYNTHETIC_FIXTURE` 指向持有同一雜湊的既有合成 `output/qa/dev121-shared-target`，不得指向正式資料。主控匯入 [consumer](../../scripts/qc-dev121-session-consumer.mjs) 的 `openPdmConsumer({port,database,pgdir,identity})`，在專用進程使用自有 loopback PG。交入實際換碼 handoff，依序執行 `login(handoff)`、`snapshot()`、`api()`、`evaluate(ops)`、`job(ops)`，結束呼叫 `close()`。命令均以工作樹根為 cwd。

```powershell
node --experimental-transform-types --experimental-loader ./scripts/qc-dev121-session-loader.mjs $env:DEV121_CONSUMER_ENTRY
node scripts/qc-dev121-session-soak.mjs --smoke
```

上方兩行為獨立入口。`DEV121_CONSUMER_ENTRY` 是主控本機測試模組絕對路徑。`login` 的回傳物件提供 `revokeOther(otherLogin)`，僅接受同一 consumer 的登入並只傳回 HTTP 狀態碼。`--smoke` 是原開發版快速檢查。建置版驗收見下方。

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

### 2026-12-13 建置版配對、權限及耐久

**來源**　[建置版逐筆紀錄與主控收據雜湊](../qa/DEV-121-compiled-workbench-2026-12-13.json)。基底 `10b691f2a`、產品 `093f9df07`，工具 `c3ab548ce`。兩組取同一份舊版 PG18 合成備份，分開還原。用單工 Next 16.4.6 webpack 建置，Edge 158 無視窗，同一測機依序執行。每次新瀏覽器 context，既有 Platform 合成登入，按 Google 登入按鈕至料號明細可操作，重開同網址和切頁同以明細為終點。Playwright 每步上限 30 秒，首輪獨列，之後 20 次取最近上順位。兩組各 63 段成功、0 失敗、0 個觀察到的 503。每輪登出後確認 401。未經真人 Google 或 Portal 首頁。兩組的 TLS 僅限 loopback，Google 服務身分由測試提供，建置設定將該套件外部化以免存取雲端。不可當成發布產物。

| 毫秒 | 原版首輪 | 候選首輪 | 原版暖 p50／p95 | 候選暖 p50／p95 | 候選達標情況 |
|---|---:|---:|---:|---:|---|
| SSO 至明細 | 5555 | 12476 | 3530／5045 | 4373／6594 | 超過 1500／3000 |
| 重開至明細 | 387 | 1135 | 294／426 | 385／730 | 符合 1000／2000 |
| 切頁至明細 | 145 | 232 | 154／196 | 157／207 | 符合 300／800 |

- 三組全程均未證實改善。候選另開程序採樣，主機可用記憶體 416–1238 MiB，基底沒有同窗主機計量。實際 SSO 耗時集中在發出 `/me` 前（原 3223／4706，候選 4006／6212）。候選 authorize 完成 1253／1854，callback 完成 3952／6153，內含 token 1014／1816，不疊加。帳號請求本身 44／63→20／30，收到回應至操作完成 255／316→376／568。重開前、中、後三段各為 61／77、16／27、306／628。切頁未發帳號請求。切回工作台使用尚有效的列表，明細仍向伺服器重讀。
- PG 依頂層語句統計。兩組各 21 次登入，身分、員工顯示名稱、簽發來源各讀 21 次，候選總時間 14592、14928、7690 ms，基底 13947、13376、5721 ms。主快照讀取各 294 次共 239→116 ms。切頁 SQL 中位數 29→25，重開 54→58，SSO 70→75，故不宣稱總讀取量下降。主明細與延後區塊分流，SQL 依操作期間計數，延後區塊可能在終點後回應。重開、切頁均無直接上游授權查詢。舊版 OrgMaster 身分判斷及顯示姓名來源不同，不能以已登入人的工作區授權代替身分唯一性檢查。
- 第一筆預檢未綁定建置版工作台契約，清單 503，34808 ms 逾時。兩組只在拋棄式 PG 上確認既有模式與 schema 後綁定相同的 `91de3a65…` 契約。基底 21 輪結束後關閉代理時重複送標頭，原始紀錄保留。已核對 PG PID 和資料目錄，停止專用叢集、確認埠釋放並清理。代理已改成識別關閉中的回應，候選正常結束與清理。
- 本機 v3 另用 DEV-021 可拋 PG、合成目錄及十個不同身分，5 管理員、5 研發，以 Promise.allSettled 同時直接呼叫本機 POST handler。10/10 回傳 200，無 503 或逾時，批次至解析請求 597 ms。讀回同一身分與角色，研發超出範圍的操作和工作拒絕，終止一人後其餘 9 人仍有效。此組未走 Platform SSO。另有 75 項登入、精度、callback 和畫面自動測試通過。

**三站隔離聯測**　主控 `pdm-trio-34` 共 13 組，Platform `203e9346`、OrgMaster `ebfc2970` 加未提交的隔離發送器 `96b265e0…`、PDM `e13bbb12`。持有 Platform root 的合成身分先移除 PDM 管理員，以本機模擬 RD 加上 QA 的來源寫入，跑真實兩階段交易、轉送、接收與簽發。準備期間拒絕插入新登入，遺失回應讀回未重派，取消可重登。保留 v1 相容和不符拒絕。原登入 A 仍無 QA 報表與審核權，審核工作 403。新登入 B 報表、後端、審核工作皆允許。登出 A 只終止 A，後續 B 也可單獨登出。第 33 次測具查錯前端代碼，改查後端及工作，前端只核對報表。

主控 `pdm-reauth-42` 核對 `/api/account/sessions/[sessionId]/revoke`，C 終止自己回 HTTP 409，C 終止 D 回 200，C 與 E 仍有效。全域登出後 Portal 回 401，PDM 兩份登入的帳號和權限都回 401，原工作回 403。第 38 次首次發現撤銷後 77 ms 的新交接仍被判為 `STALE_HANDOFF`，測具末尾另有清理代號錯誤。第 42 次修正後，v2/v3 簽章仍只接受整秒，工作和登入紀錄須精確相符。新 epoch 在撤銷後 58 ms 仍同秒，簽發服務拒絕並回傳錯誤代碼 `HANDOFF_REAUTH_REQUIRED`。HTTP 409 僅指前述自行終止測項。登入頁保留目的地，由使用者重新驗證取得新證明，不重送舊 code。1392 ms 後新證明成功，舊登入維持失效。未改 migration 114、115、簽章或時間。Luna 核對收據中的 PDM 來源雜湊 15/15 相符，實際產品已提交至 `093f9df07`。

主控 `pdm-pg114-40`、`pdm-pg115-41` 同為 Platform `57e17176`、OrgMaster `286fe7ff`、PDM `e13bbb12` 加收據中的已核對變更。只切換 OrgMaster 合成 PG 114→115，暖機後各 20/20。授權及換碼 564.77／740→221.28／306.18 ms，簽發與發起者驗證 460.95／619.61→178.53／255.31 ms，連同帳號、權限、工作驗證合計 1021.88／1370.89→424.65／563.39 ms。這是後端量測。本站建置版配對沿用 57bd 舊版 broker 與原始備份，6 小時環境另按相同雜湊套用 OrgMaster 097–101、103–104、108–115 共 15 份已確認的合成測試輸入，仍使用原有合成 broker。這些是 OrgMaster 測試輸入，與 PDM 114／115 成對契約分開。未切換正式發送端、接收器或部署設定。

<a id="workbench-health-results"></a>

### 2026-12-14 三站普通改權與 6 小時耐久讀回

**三站普通改權**　主控 `pdm-owner-116-43` 使用 Platform `b7316a92`、OrgMaster `97581c5` 和 AI-PDM `96b257f6`。Luna 複核 14/14 項通過，退出碼 0，來源未變，收據內 14 份 PDM 檔案的雜湊均相符。各端已關閉，專用 PG、連接埠和暫存目錄已清理。

- OrgMaster 116 已套用至拋棄式 PG，核對執行身分可寫入。產品發送端預設仍用 v1，僅在本機明確選用 v2。授權寫入由合成測具模擬，實際執行意圖建立、兩階段交易與傳輸。OrgMaster client 透過同程序的回環 fetch 轉接器呼叫 Platform handler，再經回環 HTTP 轉送至 PDM。此組只涵蓋隔離後端，未經瀏覽器、真人身分或正式網路。
- 準備及終態失去回應時由讀回確認，準備階段未重派。待決期間拒絕新登入，既有 A 保留研發快照。取消後可重新登入。加入 QA 後新登入 B 取得報表與審核權，A 仍無權。終止 A 不影響 B。另驗呼叫者和版本不符、缺少讀回或提交來源時拒絕，以及舊發送端 v1 相容。
- 主控證據根目錄為 Jenfu-Platform 的 `output/dev-015/six-health/`。下列 SHA-256 對應各子目錄的 `result.json`。先前第 33、38 次失敗和舊庫配對數值均保留。

| 收據 | SHA-256 |
|---|---|
| `pdm-owner-116-43` | `756fc6d39cb2374b0e8aedb3de673e805bb03a7913e79d1d593bc143a183e61b` |
| `pdm-reauth-42` | `b927d25c72d4a56173c922c6fb1b9e66f486c40a6a1cb45b779f814106d12e92` |

**一次 6 小時驗收**　依 2026-12-13 使用者決定，連續 6 小時取代原 72 小時。先前 72 小時申請遭自動核准審查拒絕，未啟動。原開發版 76.155 秒短測保留。工具只支援短測或 6 小時。建置版搭配 OrgMaster 115 預檢一輪 2068／359／148 ms，確認離線、恢復、跨分頁登出與清理成功。

- 台北時間 2026-12-13 23:04:29.114 開始，原訂 12-14 05:04:29.114 截止，05:04:29.412 實際完成，經過 21,600,298 ms。產品 `093f9df072c514b9f537b88580c5778e0d68e79e`，建置輸入 SHA-256 `5fe5f8b331820ee63407d418a6cc91532bcf192318bcd367ee66afab7db244fc`，工具 `c3ab548ce3571bf0ecd299dc10b9449abbd7f762`。主管 PID 38360，TLS 21321、21322。Next PID 41432，21323，broker 啟動器 15692，內部 21324。Edge 驅動 41596，PG PID 41736，52768。退出碼 0，05:04:34.230 記錄收尾完成。Luna 已確認程序、埠與本輪暫存目錄清理。
- 沿用上方建置版與同一合成身分、料號、broker，套用 OrgMaster 至 115。每兩分鐘一輪，同一 Next 程序，每輪新開無視窗 Edge context 後關閉。180 輪、540 段操作均成功，操作紀錄中 2,967 筆 API 回應無 5xx。按登入、重開或切回工作台開始計時，至指定料號列出現記為可見，點開後等附件區塊出現記為明細可操作。首輪獨列，暖樣本採最近上順位，單位為 ms。

| 旅程 | 首輪明細 | 暖樣本成功／嘗試 | 可見 p50／p95 | 明細 p50／p95 | 明細目標 p50／p95 |
|---|---:|---:|---:|---:|---:|
| 合成 SSO | 1815 | 179／179 | 624／805 | 750／929 | 1500／3000 |
| 已登入重開 | 288 | 179／179 | 152／259 | 254／343 | 1000／2000 |
| 切回工作台 | 132 | 179／179 | 59／73 | 126／149 | 300／800 |

三段暖樣本均符合本站目標。舊庫配對的候選 SSO 4373／6594 ms 仍超標。兩次測試的資料庫契約、採樣期間和同機負載不同，無法歸因於 PDM 程式改動。此結果僅支持單一合成資料的本機觀察，未涵蓋真人登入、正式 CPU 或六站同時負載。

**閒置與資源**　每輪明細後閒置 60 秒。180 段閒置期間此分頁新發 API 共 0 次，已有 54 筆回應在閒置期間完成。按取樣窗口計 75 次 SQL，其中 3 次涉及 Session 登錄，直接上游契約查詢 0 次。模擬瀏覽器離線、復線後讀回同一身分，以及另一分頁登出後清空工作台並回 401，各 180/180 成功。

- 每 15 秒取樣 Next，單一 PID 共 1,440 筆。首末 CPU 累計差 196.296 秒。依位元組除以 1,048,576 換算，RSS 60.4→127.9 MiB，峰值 166.2 MiB。已用 heap 8.5→74.2 MiB，峰值 84.6 MiB。程序觀察到最多一個連線池、3 條連線、等待 0，另有 1,370 筆 PG 取樣，連線峰值 4、鎖等待 0。
- 每輪取閒置結束前最近一次取樣，間隔均在 15 秒內。排除首輪後按每 30 輪分組，第 1 小時 29 筆，其餘每小時各 30 筆。六組 heap 中位數依序為 80.1、80.2、78.6、79.9、78.7、80.0 MiB，RSS 為 161.8、141.8、144.2、145.3、129.5、130.4 MiB。相同階段未見持續上升。
- [伺服器連線](../../src/lib/db-async-provider.ts)依固定資料庫設定重用，未依每次登入新增索引。[工作台清單](../../src/lib/pdm-workbench-cache.ts)上限 12 筆，[圖片](../../src/lib/pdm-preview-image-cache.ts)與 [PDF](../../src/lib/pdm-protected-pdf-cache.ts)預設分別為 32 與 128 MiB。[分頁端的權限與預覽資料](../../src/components/pdm-permission-provider.tsx)登出或卸載時清除，未計入 Next 的 heap。現有取樣沒有可歸因於應用層無界快取的證據。未做保留物件分析，也未測同一分頁長時間累積不同料號。

**紀錄與重現**　本站獨立樹下 `output/health121/6h-093f9df072c5/` 保留 `owner.json` 和下列原始紀錄。逐輪檔已從 `.tmp/6h-093f9df072c5/output/health121/` 移至收據目錄。原執行限制為專用空間 3 GiB、剩餘保留 5 GiB。

| 檔案 | SHA-256 |
|---|---|
| `browser-1797174268633.jsonl` | `e363196005e6978dc071d669c911415fd2712dc2e622bec6cc6a963187bf1609` |
| `run.jsonl` | `f0d01de03a245ee5f08208605b3f9b16b5e0f5cdd5a995791c588f824f8d28bb` |
| `processes.jsonl` | `4f0849dcd97c8e2685f0d188c8caffe00571c2a175d31ffc24d2137352a9b061` |
| `status.jsonl` | `f727786382285fec34eec6e23b395b2f5e162aa8c543c69fc1a96555cb1ac50c` |
| `pdm-query-events.jsonl` | `b263c610cc294d4a849843f8fe09cd76e526270ba6ffed48aadf1761bea8012c` |

本輪已完成，勿重送。以下保留獨立短測入口。沿用已存在的 `.tmp/dev121-built-<commit前12碼>/built.json` 與目標建置。全新獨立環境才需要執行 `node scripts/qc-dev121-session-build.mjs <完整產品 SHA>`。在根目錄設定 `DEV121_SYNTHETIC_FIXTURE`，以及唯讀的 `DEV121_ORG_115_REPO`（含 OrgMaster `286fe7ff` 的 checkout）。不設後者為舊版 PG 配對。此次實際耐久命令為 `node scripts/qc-dev121-session-pair.mjs 093f9df072c514b9f537b88580c5778e0d68e79e --6h`。

```powershell
node scripts/qc-dev121-session-pair.mjs 093f9df072c514b9f537b88580c5778e0d68e79e --smoke
node scripts/qc-dev121-session-pair.mjs 093f9df072c514b9f537b88580c5778e0d68e79e 21
node --experimental-transform-types --experimental-loader ./scripts/qc-dev121-session-loader.mjs scripts/dev021-local-host-postgres.mjs --dev121-concurrent
```

<a id="assembly-regression"></a>

### 2026-12-14 組立回歸補驗

**驗收範圍**　原有 17 案保留。12 月 13 日的 `output/health121/assembly3.log` 記錄 11 項通過、6 項略過。這次只補驗其中 5 項，沿用原 11 項的歷史證據。Luna 在兩個版本各自定向執行，每次報告 `1 passed | 16 skipped (17)`。表中秒數為單一測試耗時，無同版一次通過 16 項的紀錄。第 17 項 LIVE 仍未驗。

| 版本 | 案例 | 秒 | Luna 驗證結果 |
|---|---|---:|---|
| `1bea758a3` | CREATE | 6.03 | 由 BOM 進入新增料號表單，實際配號、建立命令收據與一筆 outbox 記錄。回到原組態及節點，採用後重載仍綁定。 |
| `1bea758a3` | SUBMIT | 7.26 | 缺 2D 主檔回 422。換包後解析未完成回 409，未建立送審單。解析後送審 200，核對 v2 審核包與凍結版。一般操作人員查審核包回 404，指定審核者可讀且下載與原 ZIP 一致。 |
| `36d7d47f4` | HIERARCHY | 3.90 | 標準組態左／右用量 3／2，維修 4／6。顯示左右兩個缺檔父件，選取右父件後切到階層表仍保留選取。另一位編輯者寫入 4，舊版 PATCH 回 409，畫面保留輸入 5，資料庫仍為 4。更正為 3 回 200。唯讀頁無編輯欄，PATCH 回 403，兩筆用量不變。 |
| `36d7d47f4` | BROWSER | 2.77 | 從本版檔案控制項選取一次 ZIP，核對一次建立、分段傳輸、同包 finalize 202、佇列狀態及下載。資料庫位移、大小與檔案雜湊相符。 |
| `36d7d47f4` | COMPARE | 0.944 | 原生 v3 記錄兩個 A0033 實例，CAD 料號與圖號都空白。先核對檔名建議並明確採用。用量 2 手動改為 3，同用量換包仍為 3，來源改變後為 4。還原 3 後，凍結快照仍為 4。 |

**差異與首敗**　`1bea758a3` 至 `36d7d47f4` 僅修改[組立測試](../../src/lib/drawing-assembly-package.postgres.test.ts)及[瀏覽器測具](../../scripts/qc-dev129-assembly-browser.mjs)。CREATE、SUBMIT 測試本體和各自使用的送審瀏覽器測具均未變。保留以下首敗及修正時的額外失敗。

- HIERARCHY 初次在第一筆用量已寫入後找不到「草稿組態」。改由工具列的「目前編輯的 SOLIDWORKS 組態」操作。原合成 v2 沒有完整圖檔樹，循畫面「重新解析組立包」再領取同一 ZIP 的工作。僅此人工案例將每個 EA 螺栓模擬成一個 v3 實例，缺檔在圖檔結構按實例定位，再回用料 BOM 核對草稿。
- BROWSER 初次只讀取面板，12 秒等不到選檔器。補上工作台的組立關聯區及 `DrawingWorkspaceUpload`。開發自查曾在成功後等待已清除的「已完成」提示逾時，改以收件回應、同包下載連結與 SHA-256 核對。
- COMPARE 原先直接尋找已綁定的 `A0033-P01`，在舊測試第 743 行找不到。現行規則只以檔名給出建議，測試改走與「確認採用」相同的草稿寫入，重新讀回後再編輯。原始 ZIP 與原生解析 JSON 均未改寫。

**請求與身分界線**　[隔離入口](../../scripts/qc-dev129-assembly-postgres.mjs)每次建立可拋 PostgreSQL，單工執行。介面案例用無視窗 Edge，COMPARE 直接呼叫服務。登入准入、角色、審核者和裝置由測具提供。使用既有原生結果或標明的合成結果，未啟動真實 CAD、Windows 解析服務或正式設定探測。這些案例不驗證真人 SSO、實機解析或正式服務。LIVE 未取得額外授權，未使用密鑰。

- HIERARCHY 在重新解析排隊時讀取 BOM 有一次 404，完成後由測具重載再讀為 200。[工作台](../../src/components/assembly-bom-workspace.tsx)輪詢組立摘要，[草稿](../../src/components/drawing-assembly-bom-draft.tsx)依網址、組態及定位設定重新讀取。保留「原頁等待後能否自動恢復」為未驗範圍。衝突、唯讀與資料庫回讀均在草稿可見後驗證。
- SUBMIT 的 8 次 GET 503 均來自測具明確排除的頁籤圖示、辨識工作階段及檔案資產路徑。2D 樣本僅驗主檔要求。不得據此判定排除路徑可用性或正式錯誤率。

**來源及證據**　唯讀素材位於原 AI_PDM 的 `output/qa/`。CREATE 沿用 `dev129-bom-native-with-drawing` 的 before 素材，SUBMIT 用 after ZIP 與既有 v2 解析收據，HIERARCHY 和 BROWSER 用同目錄 `ujoint-learn-workspace.zip`。COMPARE 用 `dev129-dual-quantity-final-v3` 的 before、unchanged、after ZIP 及各自的原生 JSON，前後 ZIP 與原 `result.json` 一致。COMPARE 秒數及結果採 Luna 定向執行回報。其餘收據在獨立工作樹 `.tmp/dev121-assembly-six/`，包含各介面請求紀錄及 `hierarchy/failed-submit.json`。僅在文件記錄去識別結果，不提交原檔。

| 核對檔案 | SHA-256 |
|---|---|
| `create/receipt.json` | `28913d6966e65760104c02eec0a84c22d9636d4ed815fe7d93f94e6c7f138675` |
| `submit/receipt.json` | `bfc4109c308d23cd362f0d1f51a922dd2a9c272ebf19d0b6f58366dc8c13c3e4` |
| `luna-hierarchy/receipt.json` | `72070ae8acb8854845df1d1b3c4bea65000284675603bb4e562d28d7af9b7c12` |
| `luna-browser/received.zip` 與原 UJoint ZIP | `d67ad291d1572204db650af83ac5009799f2c653da68bf8369ea549dd510b892` |

<a id="split-owner-recovery"></a>

### 2026-12-14 · 配額切換前的發布恢復

來源 #674 `7930eabde50cdf0442acbb74aa285769c95a510f`。[03 建置](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/49263253171) 於台北 18:26:14 完成 Cloud Build。[03 完整發布](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/49271071523) 於 19:01:33–19:07:30 因快取模式不符回 RELEASE_EVIDENCE_MODEL_INVALID，封存 PRE_ACTIVATION_ABORTED / NOT_APPLIED。現役 `ai-pdm-prod-b6543ba0fdc9` 代次 533 仍 100%，單例、池 8。未進入維護、未遷移、未切流。

04 原生 routine-authority 首敗 DEV121_PREACTIVATION_CONTINUATION_INVALID。原判斷把建置完成時間放進後一次失敗作業的時間窗。[修正契約 §26.13](SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md#dev121-split-owner) 保留兩次不同作業及封存來源。核發前 GET 重播到第一個寫入點停止，未產生新正式憑據。受保護執行身分與正式切換仍待實際驗證。隔離回歸入口為 `node --test scripts/dev121-principal-owner-recovery.test.mjs` 與 release-control slice。

03 的映像和 04 的 source-lock、runtime-config、infra-reuse 維持歷史證據。04 已綁定舊來源且尚無發布 intent，不得覆寫。主控 QC、合併和必要 CI 通過後以全新編號直接走 full_release。依既有指紋決定建置，重新核准共同容量及舊版排空後才可上 6，禁止直接把 8 當成可用回復容量。

<a id="seven-site-pool"></a>

### 2026-12-14 · 七站共用 PostgreSQL，AI-PDM 配額 6

[候選程式 8cabac3c7](https://github.com/jedchang0308-jenfu/AI-PDM/commit/8cabac3c7b0e6617fc26d53b9569a051ffb17623) · [去識別讀回、逐筆登入與負載結果](../qa/DEV-121-seven-site-pool-2026-12-14.json) · [發布限制](SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md#dev121-serving-capacity)。依 Jenfu-Platform #304 `a5faa931` 的 DEV-012 及 `scripts/lib/dev038-six-system-capacity-admission.mjs` 七站分配。本站限一個可連線版本、一個 instance，所有應用程序合計最多 6。不得挪用維運或他站配額。

**正式尚未生效。** 台北 11:01:16 唯讀盤點 `ai-pdm-prod`，generation／observedGeneration 533，152 份修訂中僅 `ai-pdm-prod-b6543ba0fdc9` 活躍，最新且承接 100%，無標籤。服務模板及修訂均為 `cloud_sql_postgres`、池 8，單實例、並行 20，代理上限 24。兩個映像完整 digest 見收據。這些是設定，未讀正式 PG 連線、CPU 或延遲。未變更服務、執行 Job、呼叫正式業務或發布。

**候選連線來源。** V3 固定環境 `PDM_CLOUD_SQL_POOL_MAX=6`，模板、程式預設和代理 `--max-connections=6` 同步。單一 standalone Node 的路由、工作發起人驗證和領件服務共用程序內的 pg.Pool。正式服務遇到新設定或舊池尚在關閉時拒絕開第二池。Windows 端經 HTTP 領件，無獨立 PG client。代理限制同一實例對外的連線，不能限制另一修訂。歷史 V1／V2 及獨立測具不作本次部署輸入。維運 migration runner 為單任務、並行 1，平時一個 Client，負向驗證可短暫另開一個，須另計維運額度。讀回 326 筆執行中無在跑者。此盤點僅含本站可見來源與服務，未核實站外未登錄 client。

**本機開發自查。** 先測 `4382bec49` 再測 `8cabac3c7`，各用新 PG18 和同一量測腳本。5 個測試管理員、5 個工程師同時從空池進原生登入 handler。接著兩種並行度各 5 批，同交易驗登入快照、圖號操作和工作權限。以下為每次操作的 p50／p95／p99 毫秒，取排序上順位。10 筆的 p95 和 p99 都等於最大值。

| 本機項目 | 每版樣本 | 原池 8 | 候選池 6 |
| --- | ---: | ---: | ---: |
| 冷池登入 | 10 | 511／582／582 | 466／620／620 |
| 10 路驗權 | 50 | 30.84／46.48／51.80 | 22.12／66.48／66.61 |
| 20 路驗權 | 100 | 42.17／64.35／91.70 | 40.24／62.66／66.95 |

- 應用池事件峰值與各批末 PG runtime 身分連線觀測最大值同為 8→6。兩版最大排隊 19 筆，每批結束等待 0、全部歸還。各 20 筆刻意除零均回滾，後續 20 筆查詢全過，關池後 PG 剩 0。測試叢集目錄已移除，62767、62042 已釋放。
- 各 10 筆登入全為 200，503 為 0。驗權及復原批次無非預期失敗，未見逾時、死鎖或持續占用。Node 含測具 CPU 合計 1124→968 ms，未含資料庫。單輪短測有快有慢，無法外推長期洩漏、整站 CPU 或正式流量。先前 6 小時結果維持原版本。
- V3 樣板與發布驗證 28 過，變更檔 ESLint 通過。首輪 Vitest 13 檔 152 過、3 敗，含 SSO、權限、圖料號、BOM、工作台導覽與上傳元件。3 例均屬 [DEV-129 統一入口](DEV-129-assembly-package-cad-bom-draft.md) 的資料夾選擇器。現行元件從 `c89896b40` 起移除該欄位，測試要求選資料夾、保留路徑、拒絕無效路徑。元件和測試與 main 相同，保留三項失敗，尚待 DEV-129 釐清。過往 ZIP 驗證不涵蓋此路徑。
- 首次直接用 Node 執行舊 N1C 套件缺 Next loader，換用專案 loader 後因舊套件仍引用已在 `274d7ea27` 移除的 `isValidSmokeCommandAuthority` 而未執行。現役連線池檔補驗 N1C 限 2、拒絕 6，該檔另跑 10/10。未恢復舊權限入口。首敗分見本樹 `.tmp/7site-{vitest,node,n1}/check.log`，量測見 `.tmp/7site-{original8,candidate6}/probe.log`。
- 未做新配額下的多人實際瀏覽器、代理、正式身分、實機 CAD、跨站穩態與尖峰或修訂回復。主控另排獨立驗證。冷池指首次使用應用池，非 Cloud Run 冷開機。

**獨立複驗。** 固定產品 `8cabac3c7b0e6617fc26d53b9569a051ffb17623`，Node 24、本機 PG18、空白測試環境，不帶既有 PG 或 PDM 連線設定。先在自有樹設專用 `TEMP`、`TMP`、`PDM_DATA_DIR` 和 `PDM_REPOSITORY_DIR`。依序執行，僅最後兩行需要既有合成素材和建置資源。

```powershell
node --experimental-transform-types --experimental-loader ./scripts/qc-dev121-session-loader.mjs scripts/dev021-local-host-postgres.mjs --dev121-concurrent --capacity
node --test --test-concurrency=1 scripts/dev117-ai-pdm-continuous-release.test.mjs
node node_modules/vitest/vitest.mjs run --pool=threads --maxWorkers=1 --no-cache src/lib/db-async-runtime.test.ts
node scripts/qc-dev121-session-build.mjs 8cabac3c7b0e6617fc26d53b9569a051ffb17623
node scripts/qc-dev121-session-pair.mjs 8cabac3c7b0e6617fc26d53b9569a051ffb17623 --smoke
```

比對 `capacity.max/peak/pgPeak` 均為 6、`rollbacks=20`、`capacity-drained.remaining=0`。瀏覽器短測沿用上節 `DEV121_SYNTHETIC_FIXTURE` 和 `DEV121_ORG_115_REPO` 雜湊鎖定的合成來源及 21321–21324，限無視窗。已有同版有效建置時略過建置。此入口覆蓋單一合成 SSO、圖面工作台與恢復，另由前述十人入口施加並行負載。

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
