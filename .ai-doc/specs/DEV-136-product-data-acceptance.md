# DEV-136｜圖料、審核與檔案同權驗收

**責任**　AI-PDM 以原生工作台、附件服務及審核交易判權。承接 [DEV-121](DEV-121-login-session-permissions-and-background-jobs.md) 與 [DEV-134 AI 本人同權](DEV-134-platform-ai-native-connection.md)，不改同號工作台任務。

<a id="autonomy-p0"></a>

## 本站工作與驗收

**附件判權**　原生檔案、預覽及 AI 的每段讀取由 [readPermissions](../../src/lib/jenfu-principal-session-registry.ts) 同時驗原登入（`CENTRAL_LOGIN_SQL`、`portal`）、帳號與有效快照，再按資源和版次分別判預覽、下載權。背景領件走 [requirePrincipalJobPermissions](../../src/lib/principal-job-authority.ts)，帶原發起人的工作階段，不借執行身分。舊網址也須回到本站判權。

TEST-01 限時最小任用，驗內建與自訂角色可編輯且升級不覆寫。依 [Platform 原案例](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-023-unified-ai-access.md#logout-parity) 驗同一合成附件。測後撤銷任用並停用測試角色。

[七站分工與順序](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#autonomy-p0) · [共同規則與授權決策](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#operating-decisions)

<a id="stg-prod-parity"></a>

<a id="on-demand-ai"></a>

| 核對項目 | 本站條件 |
| --- | --- |
| 環境 | 部署與回復均核對中央撤權開關、接收身分、私有物件儲存、物件版本及下載權限。N1C 無附件基線不涵蓋下載。回退至執行個體本機儲存時停止受影響驗收與發布。FMS 故障仍須接收撤權，未符合 DEV-015 免等條件前保留必要回執。 |
| 續用與拒絕 | 同人重登後以原連線向 Platform 換證，依 OrgMaster 現行資格核對可見集合，當次驗完即可。只有看板權不得列出本站或下載。撤權後在途讀取不可交付內容、縮圖或游標。審核結果失聯查原編號。本站故障不要求其他工具重登。 |
| 身分 | 依 DEV-075 有效資格，以 TEST-01 核對指定版次及圖檔，TEST-03 僅看分享範圍，TEST-04 直接下載或送審拒絕，無新版本。 |
| 原生權限 | 發布時在既有差異預覽核對既有角色增減、版本及受影響人數。沿用現行目錄與歷史查詢，舊任用不重寫。驗自訂角色直接指派、停用與復原、到期不復活，TEST-01 限時使用合成圖料，測後撤權並停用測試角色。實際改權須先驗受影響者全域登出，原生及 AI 舊請求皆拒絕，無關人員不中斷。 |

[原始登出失敗](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#parity-p0)與 [TEST-01 補驗](https://github.com/jedchang0308-jenfu/AI-PDM/pull/736#issuecomment-8137010977)依版本分開。重登先分辨換證、一次性交接、任用查詢與檔案交付。建連 503 時查耗時及等待原因，不清同意、不補授角色。保留原連線，讀回同版同摘要才算恢復，再分開驗明確撤權。

### 原生操作與隔離對照

AI-PDM 依受測版初始化拋棄式 PostgreSQL 與隔離附件儲存，以同一物件及版次對照原生與已啟用的 AI 下載。備妥合成圖料、草稿與已放行版、兩組可見範圍、可預覽但不可下載的檔案、送審與審核兩人。禁止使用正式圖檔、號碼或儲存桶。與 OrgMaster DEV-075 的員工、無任用、已撤權等人員配對後走 Platform 交接，再由原生工作台讀回。

| 原始操作 | 應通過 | 拒絕與無副作用 |
|---|---|---|
| 查料號、版次、矩陣 | 逐筆比對本人畫面、原生 API 與已啟用 AI 的 ID、版次和狀態。草稿與已放行結果分離 | 換人、跨範圍或無本站資格的外部人員不得從搜尋、直連、AI 和關聯欄位取得隱藏料號或識別資訊 |
| 預覽、原檔、技轉包 | 有權者能按核准版本讀回正確內容。重置後只保留基線物件 | 預覽權不能下載原檔，舊票證及換檔識別拒絕。不得洩漏名稱、路徑或其他版次的二進位內容 |
| 送審與決策 | 合法送審、另一位合格審核人決策、重開核對狀態與版本 | 自審、重送變更內容、過期版及撤權後沿用舊會話不得造成第二筆決策。拒絕後原狀態不變 |

外部未獲原生資格時只驗拒絕，不新增讀取能力。涉及 SSO、檔案身分或 AI 時，待相關服務和權限就緒後補非正式真人實際下載或拒絕證據。ProJet 邀請不能授予 PDM 存取權。

### 自動化與發布

- P1 以原生讀寫及附件測試覆蓋改權、並行決策、回應遺失後查回及重新登入。比對 [DEV-117 發布契約](SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md) 的建置輸入、前端編譯設定、映像、儲存目標與權限版本。無法沿用 digest 時，分別補驗受影響的預覽、下載、簽發與相容讀回。
- P2 按讀取、寫入、審核和檔案能力交回站點版本、可見集合差異、拒絕及清理證據。未測的大檔、未接操作和外部限制維持原分母。影像排版調整與原檔權限變更須能選出不同測試。

### STG 附件跨執行個體驗收

N1C smoke 維持無附件測試，未啟用服務的階段不需開啟儲存。共用服務的 full 計畫要求明確確認附件桶就緒，建立及 no-op 均核對實際計畫內的儲存方式、專案、桶及啟用值。未確認時拒絕建立，禁止退回本機儲存。此入口仍禁止 update 或 replace，不能用於修改現役流量。ai-pdm-stg 與 ai-pdm-prod 寫入必須啟用 GCS，讀寫 GCS 均核對各環境專屬專案及業務桶。歷史檔案指標維持原始來源，不重新指向另一個桶。共用 ai-pdm-stg 執行 DEV-136 時須明確設定 dev136_attachments=true，部署及回復均保留。僅用 jenfu-platform-nonprod 的私有 jenfu-platform-nonprod-aipdm-files，啟用統一存取與禁止公開。既有 dev010-stg-aipdm-runtime 只在此桶取得 storage.objects.create、storage.objects.get。不得改用正式、證據或財務桶。未就緒時停止附件驗收，不能以本機儲存替代。
TEST-01 限時使用合成草稿。上傳新檔後由不同執行個體經原生與 AI 讀回同一物件版本，比對長度與 SHA-256。撤權後兩端均不得交付內容，503 不算拒絕通過。保留舊指標及歷史，不覆寫舊檔或追認遺失內容。測後回收角色和入口。

### 在途撤權與編輯鎖

原生檔案由 `src/app/api/pdm/file-assets/[fileAssetId]/route.ts` 的 `principalFileRead` 核對資源。[AI 附件](../../src/lib/ai-app-service.ts) 經 `withAiReadSession` 讀取、`dispatchNative` 取分段，保留原儲存稽核，取檔期間不占交付鎖。交付前在短交易重驗原登入、連線、授權版本、物件版次及分段游標。撤權或失聯時停止後續交付，不發內容、縮圖或新游標。另驗讀取中撤權及權限縮減，逾時不算撤權通過。

經核准，既有料件工作修改及取消命令於交易內使用本人原生取鎖入口，僅本次請求保有鎖證明。先前操作編號回執命中時不取鎖或重寫。保持原生版本檢查，其他分頁持鎖即拒絕，完成後按原持有人與世代釋放。無背景續期，未對 AI 公開租約或新增角色。

原生對照曾遇分段讀取 503，補驗涵蓋分段重組、同人跨頁持鎖拒絕、過期版號、取消及重送。隔離選跑不涵蓋真人登出。[原測試版本與收據](https://github.com/jedchang0308-jenfu/AI-PDM/blob/ad77c115058000cbd573d564c2290d3d347ee826/.ai-doc/specs/DEV-136-product-data-acceptance.md)
