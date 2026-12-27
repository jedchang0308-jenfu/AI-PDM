# DEV-136｜圖料、審核與檔案同權驗收

2026-12-23 · [Platform DEV-026 分工與相依](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#sequence)／[共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#risk-based-acceptance)。規劃已核定，本任務實作與驗收待辦。

**責任**　AI-PDM 以原生工作台、附件服務及審核交易判權。承接 [DEV-121](DEV-121-login-session-permissions-and-background-jobs.md) 與 [DEV-134 AI 本人同權](DEV-134-platform-ai-native-connection.md)，不改同號工作台任務。

<a id="autonomy-p0"></a>

## P0　依操作縮減相依（待驗收）

依[共同架構原則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#architecture-principles)與[Platform 分工](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#autonomy-p0)執行。圖料、版本、鎖定及附件由本站判權。與 Platform 核對工作階段、委託和在途操作覆蓋，證明無關前仍需撤權回執。FMS 故障時仍能接收本人撤權。以 TEST-01 比對原生與 AI 同檔，登出後兩者拒絕、同人重登按需恢復、明確撤權後不可復權。驗後撤回最小指派並停用測試角色。

<a id="stg-prod-parity"></a>

### STG 與 PROD 功能等效（待落實）

依 [共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#stg-prod-parity)與 [Platform DEV-026](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#parity-p0)，本站兩個環境共用部署定義，分別注入環境參數，沿既有流程自動比對生效設定與產物。

附件驗收須使用非正式專用私有物件儲存，核對部署與回復後實際承接版本的儲存方式、物件版本及下載判權。保留 N1C 無附件基線，不能用它證明附件可用。若回退到執行個體本機儲存，停止附件驗收及相應發布。

12/27 STG a536abac 已驗 TEST-01 上傳新檔後，另一修訂經網頁與 MCP 讀回同一物件版本，均為 53 bytes，SHA-256 相符。舊檔 503 未據此排除。全域登出後同檔請求仍回 200，拒絕未通過。待 Platform 修復後，保留任用及 AI 連線，只登出真人，驗原生舊請求與 AI 都明確拒絕且無內容。再分開驗撤權並回收測試角色。

<a id="on-demand-ai"></a>
### 2026-12-26　圖料與附件按需驗收

依 [Platform DEV-023 按需判定](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-023-unified-ai-access.md#on-demand-ai) 及 [AI 與真人同進同出](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#ai-follows-human)。本輪為核定工作，未舉證項維持待驗。

待 Platform 共用換證及 OrgMaster 資格版本就緒，同一人隔日查詢可見圖料及附件須與原生一致。僅授權 ProJet 的外部工具不得列出本站或取得附件。

在隔離環境延遲讀取後撤權，舊請求不可回傳內容、縮圖或游標。審核結果失聯依原操作編號查回，不重送。本站短暫失效不得要求所有工具重登。

## P0 · 原生操作與隔離對照

先備合成圖料、草稿與已放行版、兩組可見範圍、可預覽但不可下載的檔案、送審與審核兩人。採拋棄式 PostgreSQL 及隔離附件，禁止使用正式圖檔、號碼或儲存桶。與 OrgMaster DEV-075 的員工、無任用、已撤權等人員配對後走 Platform 交接，再由原生工作台讀回。

| 原始操作 | 應通過 | 拒絕與無副作用 |
|---|---|---|
| 查料號、版次、矩陣 | 逐筆比對本人畫面、原生 API 與已啟用 AI 的 ID、版次和狀態。草稿與已放行結果分離 | 換人、跨範圍或無本站資格的外部人員不得從搜尋、直連、AI 和關聯欄位取得隱藏料號或識別資訊 |
| 預覽、原檔、技轉包 | 有權者能按核准版本讀回正確內容。重置後只保留基線物件 | 預覽權不能下載原檔，舊票證及換檔識別拒絕。不得洩漏名稱、路徑或其他版次的二進位內容 |
| 送審與決策 | 合法送審、另一位合格審核人決策、重開核對狀態與版本 | 自審、重送變更內容、過期版及撤權後沿用舊會話不得造成第二筆決策。拒絕後原狀態不變 |

外部未獲原生資格時只驗拒絕，不新增讀取能力。涉及 SSO、檔案身分或 AI 時，待相關服務和權限就緒後補非正式真人實際下載或拒絕證據。ProJet 邀請不能授予 PDM 存取權。

## P1–P2 · 自動化與發布

- P1 以原生讀寫及附件測試覆蓋改權、並行決策、回應遺失後查回及重新登入。比對 [DEV-117 發布契約](SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md) 的建置輸入、前端編譯設定、映像、儲存目標與權限版本。無法沿用 digest 時，分別補驗受影響的預覽、下載、簽發與相容讀回。
- P2 按讀取、寫入、審核和檔案能力交回站點版本、可見集合差異、拒絕及清理證據。未測的大檔、未接操作和外部限制維持原分母。影像排版調整與原檔權限變更須能選出不同測試。

## 固定測試帳號驗收（待驗）

依 [Platform 五帳號共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#fixed-test-accounts) 與 DEV-026 交接。P1 依 DEV-075 有效資格，以 TEST-01 核對指定版次及圖檔，TEST-03 僅看分享範圍，TEST-04 直接下載或送審拒絕，無新版本。 回報版本、環境、代號、成功與拒絕及回收結果。正式身分未證隔離不啟用。

## 2026-12-26 按需換證隔離驗收

本站 76df85f4e，Platform da00f868、OrgMaster 9d8fdfa3。dev026-local-regression.mjs 本站 82 項全數通過。AI-PDM 指定回歸涵蓋外部讀取、本人資格及撤權。另以拋棄式 PostgreSQL 執行 dev134-test-postgres.mjs，12 項通過，含單連線延遲查詢中撤權後拒絕內容及分頁、附件綁定與原操作查回，叢集及連接埠已回收。另組 16 通過，9 項需要私有比對紀錄而跳過。仍缺指定真人圖料、縮圖與附件逐筆對照。

### 讀取附件期間撤權

原生附件讀取期間等待撤權完成時，原本共用鎖使測試回 503。改由讀取階段先依本人權限取得分段，保留原生儲存稽核交易。交付階段重新核對連線、原生資格、授權版本、游標與分段，拒絕時不交付內容或新增游標。命令鎖與重送規則不變。

以 Platform da00f868、OrgMaster 9d8fdfa3 及本站本次程式，DEV023_LOST_FINAL_CHECK 啟用下，拋棄式 PostgreSQL 12/12。簽章 HTTP 配合合成原生回應，驗證首段、同人續讀一次、過期游標 409、讀取中撤權 401、無內容或新游標。另六檔 24/24，變更檔 lint 通過。初次型別檢查缺少 @jenfu/ui，以鎖檔核對本地套件補齊後 typecheck:app 通過。未用正式圖檔，真人與實際儲存服務仍待驗。

### 原生對照補驗與未通過範圍

Platform da00f868 同樹、OrgMaster 9d8fdfa3 與本次 AI-PDM，在全新本機叢集以合成主體執行。先完成 OrgMaster 應用管理資格發布及派送。9 項原生對照初次完整執行 3 過、6 敗。附件已成功讀完，但同一測試後續修改工作回 409，留下的草稿又阻擋後續測試。改讀目前版號仍為 409。一般員工缺少正常發布的 role-rd，相關測試未通過，不從資料庫補權。

將原本同一案例的讀取與修改分開，保留原斷言，共 10 項。新叢集單獨執行其中 4 項，原生大檔逐段組回、大小及摘要相符，匯出續讀和同窗 SSO 通過。多段上傳案例在取消工作時回 409，不能算整項通過。另 6 項未隨此組重跑。工作台更新及取消要求原生編輯證明，現有 AI 介面尚未傳遞，禁止略過鎖或以管理者代替一般員工。先保留 PR，不以此代替 STG 與正式驗收。

### 本人原生編輯鎖補驗

經核准，既有料件工作修改及取消命令於交易內使用本人原生取鎖入口，僅本次請求保有鎖證明。先前操作編號回執命中時不取鎖或重寫。保持原生版本檢查，其他分頁持鎖即拒絕，完成後按原持有人與世代釋放。無背景續期，未對 AI 公開租約或新增角色。

對應原生衝突的修改重播、過期版號、取消與大型上傳驗收已通過。隔離原生對照選跑 6 項全過，另 4 項未隨此組執行。含同人另一頁持鎖拒絕、原鎖不變、無拒絕操作回執，以及原生 CSV、大型附件及同窗 SSO。另五檔 33 項與 lint 通過。先前一般員工任用缺口及真人補驗仍保留。


## [角色單次發布與驗收](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#role-authority)

發布時在既有差異預覽核對既有角色增減與受影響範圍。沿用現行目錄與歷史查詢，舊任用不重寫。驗自訂角色直接指派、停用與復原、到期不復活，TEST-01 限時使用合成圖料，測後撤權並停用測試角色。普通改版保留既定登入快照，明確撤權須另驗真人及 AI 同步拒絕。

### STG 附件跨執行個體驗收

N1C smoke 維持無附件測試，未啟用服務的階段不需開啟儲存。共用服務的 full 計畫要求明確確認附件桶就緒，建立及 no-op 均核對實際計畫內的儲存方式、專案、桶及啟用值。未確認時拒絕建立，禁止退回本機儲存。此入口仍禁止 update 或 replace，不能用於修改現役流量。ai-pdm-stg 與 ai-pdm-prod 寫入必須啟用 GCS，讀寫 GCS 均核對各環境專屬專案及業務桶。歷史檔案指標維持原始來源，不重新指向另一個桶。共用 ai-pdm-stg 執行 DEV-136 時須明確設定 dev136_attachments=true，部署及回復均保留。僅用 jenfu-platform-nonprod 的私有 jenfu-platform-nonprod-aipdm-files，啟用統一存取與禁止公開。既有 dev010-stg-aipdm-runtime 只在此桶取得 storage.objects.create、storage.objects.get。不得改用正式、證據或財務桶。未就緒時停止附件驗收，不能以本機儲存替代。
TEST-01 限時使用合成草稿。上傳新檔後由不同執行個體經原生與 AI 讀回同一物件版本，比對長度與 SHA-256。撤權後兩端均不得交付內容，503 不算拒絕通過。保留舊指標及歷史，不覆寫舊檔或追認遺失內容。測後回收角色和入口。
