# DEV-121：AI-PDM Principal-only 身分／授權整合（現行契約）

## 與 OrgMaster 使用者管理共用資格（2026-12-08，實作中）

帳號的 Employee 關係及有效角色由 OrgMaster DEV-057 共用 evaluator 決定；PDM 沿原 scoped identity／Session authority 契約消費，不另以姓名、Email、舊 UID 或另一份員工 reservation 推導資格。原 `principal_id`、`pdm_user_id`、帳戶狀態、權限及業務資料保留；同 Principal／Employee 的正常重登入沿既有帳戶讀回，不建立替代 UUID，關係衝突維持拒絕。

113 提供只讀 `ai_pdm_contract.read_principal_login_state_v1(text)`：`ACTIVE`／`DISABLED`／`ABSENT`／`CONFLICT`。OrgMaster 只讀最小資格 metadata，不讀 PDM core。`ABSENT` 僅代表尚未建帳，仍須正常角色及原生 first-login 授權；有 cutover marker 卻沒有一致帳戶時為衝突。`JenfuPrincipalAccountRepository` 使用相同投影判定本機停用，不再另外重算停用條件。

同一資格事實只有一個可寫權威，同一資格只使用一套有效判定。PDM-only 停用保留現有 owner 生命週期語意，中央有效角色不能自動恢復被停用帳號；不是再維護一份中央員工／角色指派。角色能力及資料範圍執行、唯讀適配與 Session 快照保留，正常請求不重算中央資格。

先部署 PDM 113 與本 consumer，才可切換 [OrgMaster #336](https://github.com/jedchang0308-jenfu/OrgMaster/pull/336) 的 090；尚未正式發布。系統端隔離證據與 Han 本人正式登入分開。撤權維持現有 prepare／published 屏障與 Session 失效；本切片不改成每日查上游，原角色範圍及最早時效界線仍須成立。

113 已加入 owner profile 第 53 筆與精確 source／applied SQL proof，原 52 筆不變。跨 owner 隔離 PostgreSQL 入口由 OrgMaster `npm run test:dev-057:unified-pdm:postgres` 持有，明確指定本 checkout；49 項通過包含實際 `ensure_principal_session_account_v2` 重播、共用停用／到期／離職判定、原生 Session 撤銷及最終 profile／UUID／看板資料不變。其 provider 證明為合成，不能當作正式驗收。

<a id="pdm-session-revocation"></a>

## 登入期間重用權限與工作階段撤銷

2026-12-11 後續開發依[一次登入，一份權限](DEV-121-login-session-permissions-and-background-jobs.md)。該增量調整下述普通授權發布撤銷舊登入、角色到期截短快照及背景服務逐次驗權的行為。以下為已交付基線；新語意待實作及三方契約對接。

主控為 Jenfu-Platform 專案的 session，跨系統流程與整合驗收以 `JENFU/DEV-015#pdm-session-revocation` 為準。OrgMaster 授權發布由 `ORGMASTER/DEV-057#pdm-session-revocation` 負責。[跨系統契約](../../../Jenfu-Platform/ai-doc/specs/DEV-015-authentication-authorization-boundary-refactor.md#pdm-session-revocation)

- 沿用 PDM SSO 登入與 session registry。在登入交易中計算一次有效能力、拒絕及公司／專案範圍，與 Principal、來源版本和有效期同交易保存。有效期取來源 session、PDM 現有上限及會影響快照的下一個時間邊界的最早值（含預定生效與到期）；到期重登。前端讀同一份投影。
- 正常請求驗證本應用的憑證，只用一次 PDM 自有工作階段讀取取得有效性及快照。每日切頁及既有業務命令不用查上游或重算角色。資源範圍併入資料讀寫。草稿版本、引用、刪除範圍與編號重用、審核狀態／指派與禁止自審仍由原子業務操作保證，省去等價的獨立預查。
- 以現有 registry 與撤銷交易為基礎，提供 Platform 專用的受驗證服務命令。現有人類管理撤銷入口依其原權限運作。以事件 ID、內容摘要、範圍和順序綁定回執。在同一交易撤銷舊 session、持久化禁止簽發狀態；即使目前零 session，也要封住同時間登入。登入建立與撤銷共用本地的順序控制。若舊授權已入場的寫入可能在撤銷確認後才提交，將本地工作階段判定與寫入交易綁在同一順序控制內，先完成或拒絕，撤銷確認後舊請求不得再提交。
- 只釋放已確認發布、且登入可讀到對應來源版本的事件。重送回原結果；較舊事件及取消不得解除較新的登入阻擋，或者復活已撤銷的 session。PDM 本地角色能力套用是另一個有效權限來源，其發布須在同一 PDM 交易封住舊快照並切換版本，並與跨系統的登入阻擋相容。
- 最初切換前，證明前述撤銷路徑能涵蓋已進範圍的權限來源，並使啟用前的舊 session 重新建立；確認回復版本可識別已撤銷的 session。管理授權、附件交付及背景服務的獨立條件依現有契約驗證，不能把功能快照當作物件或服務身分。

### PDM 候選與啟用條件

- Migration 104 安裝回執、Principal 簽發屏障及選用的 session 權限快照。原有 `revoked_at` 同步保存撤銷，且從已撤銷狀態回寫時會被拒絕。SQL 簽發屏障對仍使用原始 registry INSERT 的版本也有效。
- Platform 端點與寫入屏障由 `PDM_SESSION_REVOCATION_ENABLED=1` 啟用。設定 `PDM_SESSION_REVOCATION_AUDIENCE` 為 PDM 精確 HTTPS origin，以及 `PDM_SESSION_REVOCATION_PLATFORM_SUBJECT`、`PDM_SESSION_REVOCATION_PLATFORM_EMAIL` 為實際派送 workload。發布讀回依 OrgMaster 的 `read_ai_pdm_session_publication_v1`。取消只接受已驗身分的 Platform 隨 OrgMaster 終止送達，並核對 PDM 既有操作與綁定。
- `PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED=1` 還需撤銷旗標與 OrgMaster `read_ai_pdm_session_authority_v1`。啟用時無快照的既有 session 會被拒絕並要求重登。啟用或回復前查證服務、入口及寫入 revision，撤銷啟用期間回復目標仍須支援寫入屏障。
- 全域登出接收 `global_prepare`、`global_logout`、`global_cancelled`。準備先撤銷基線世代及更早的 session、排空其在途寫入、封鎖新登入；回執提交後 Platform 才可推進 epoch。PDM 核對正式中央 epoch 與撤銷時間，並以 prepare 綁定操作、Principal 與基線。取消須見中央基線確已漂移。每筆終態只解除自己的屏障，剩餘全域操作或 OrgMaster 發布仍可封鎖登入。未知回應先用同事件讀回，已撤銷的 session 保持撤銷。
- Migration 105 在既有單一次登入授權讀取中，由 native login reader 記錄精確 Principal、session hash、issuer／subject 與有效時間邊界。直接 Principal 的全域 `application_system_admin` 管理指派或 privileged 人類帳戶的直接全域 `system_admin` 才能取得管理資格。角色政策草稿與原生發布使用本地 registry、管理資格紀錄與 catalog／帳戶／session 鎖，等待後與最終寫入時重驗期限。政策退役與撤銷仍在既有交易更新 session。相容模式仍沿原生 v2 查中央管理權。
- Migration 106 保存依 OrgMaster DEV-057 版本化區間建立的候選投影。原有 Platform OIDC 身分使用 `POST /api/internal/pdm-session-revocation/v1/reviewer-bootstrap` 重新初載，或由第一個 OrgMaster prepare 觸發初載。接收版啟用 `PDM_SESSION_REVIEWER_AUTHORITY_ENABLED=1` 並保持權限快照關閉。快照啟用前須在 OrgMaster 發布控制開啟後重建，owner release 核對回復版也支援投影，快照候選 readiness 要求已有初載紀錄。OrgMaster prepare 持久封鎖被影響候選與在途指派，同一終態交易依精確事件／來源更新；取消只解除同 operation 封鎖。送審在當前交易以 PostgreSQL 時間挑區間，並鎖住選中候選直到提交。審核者可以從未登入，仍須已開通、同公司、具案件所需能力且非案件擁有者；審核決定另行驗證其本身會話。


<a id="role-matrix-shared-review"></a>

### 單一角色與能力矩陣及共用待審

本節定義 AI-PDM 共用待審的業務與驗收契約。沿用 `AIPDM/DEV-121#role-matrix-shared-review`。本節的新案規則於共用待審啟用後取代上文的自動指派及案件擁有者排除規則。存量已指派案件沿用原規則結案。

#### 授權來源與使用方式

- 沿用現有「角色與能力」及 `/api/settings/access/role-policies/workspace`。矩陣橫軸是角色，縱軸是圖號、料號、模型／BOM、技轉及 PDM 管理等作業，格內配置檢視、編輯、送審、核准、帳號與政策管理等動作。PDM 維護發布版能力，OrgMaster 提供本人的角色指派、公司／專案範圍及有效期。
- UI、API 和資料查詢以相同的業務能力代碼對應矩陣。沿用既有能力及舊代碼映射，從同一份發布版在登入時計算有效多角色的能力聯集及適用範圍，保存到既有工作階段。每個業務動作獨立判定；任一未撤銷、未過期且範圍相符的角色授予該動作即允許，其他角色的未授予／明示關閉不覆蓋這個允許。現階段沒有獨立的強制禁止機制；角色政策管理沿用原生簽發的管理資格。
- 正常請求一次本地讀取確認工作階段有效並取得快照。UI 使用投影決定可見動作，API 使用伺服器讀回的快照判定授權。資料層把同一判定的公司／專案範圍與案件條件併入查詢或寫入。圖號送審等入口若在路由與服務各檢查同一能力，合併判定並在同一交易傳遞已驗證的動作與範圍，涵蓋跨擁有者操作所需的限制。
- 登出、到期、全域登出與撤權使工作階段失效。使用者下次登入才重新計算。沿用既有跨系統順序：OrgMaster 準備異動，Platform 通知 PDM，PDM 結束舊會話並處理在途寫入後回執，OrgMaster 發布新權限，PDM 確認新版本後恢復登入。

2026-11-25 圖號授權決策：正常 Principal 的圖號資料、清單動作、組立包、工作檔案與辨識操作，只依發布矩陣中各自的查看、編輯、送審、核准及下載能力和已驗證範圍判定，不再依建立者或寫死的角色名稱追加限制；建立者／負責人保留供追蹤與稽核。工作檔案上傳／移除及組立背景處理同樣採各自能力，並保留來源、租約、撤權、版本、業務狀態與原子寫入條件。現行 canonical 圖號工作沒有可靠的 `projectCode` 時，視為同公司共用：通過公司邊界後，任一有效角色的圖號動作能力均可使用，不以 project scope 排除。日後圖號具備伺服器可信的 `projectCode` 時才啟用專案隔離，global／同公司 workspace 或相同 project 的允許候選任一成立即可；不同 project 仍拒絕。這個未綁定共用規則僅適用圖號，不擴張料號等其他資源或非 Principal 相容路徑。

```mermaid
flowchart TB
    A["PDM 角色與能力矩陣"] --> C["登入時計算一次"]
    B["OrgMaster 本人角色指派、範圍與有效期"] --> C
    C --> D[("PDM 工作階段及權限快照")]
    D --> E["UI 顯示可用動作"]
    D --> F["API 判定動作與範圍"]
    F --> G["資料查詢／原子寫入"]
    G --> H["圖號、料號、技轉、帳號管理"]
    G --> I["共用待審清單"]
    J["登出、到期或撤權"] --> K["工作階段失效"]
    K -. "下一次登入" .-> C
```

#### 共用待審的範圍與行為

| 步驟 | 新案行為 |
| --- | --- |
| 送審 | 圖號版次、料號變更、圖號研發版作廢、技轉包使用送審者的快照，檢查目前案件與附件，沿用既有送審內容快照及交易建立一筆待審單。省去候選查詢、逐人資格評估、排序及指派。暫時沒有具資格者時，待審單照常建立。 |
| 查看待審 | 審核者透過現有審核工作台與待審數發現新案。待審數與清單取同一份本人可審案件集合。明細、比較與附件採用相同的資格及資源範圍。案件類型及適用的模型、發行等條件由伺服器從案件與審核快照取得。 |
| 我的送審 | 在同一審核工作台提供「我的送審」篩選，跨四類追蹤本人實際送出的案件，顯示案號、類型、送審時間、目前進度及已產生的結果。依伺服器記錄的送審者身分與本人可讀的公司／專案範圍過濾。原案件明細與附件沿既有讀取規則，核准與退回仍由案件的審核權控制。 |
| 決策 | 具該案權限者可直接核准或退回，包含案件擁有者。沿用各類案件核准後的業務效果。在同一交易確認工作階段有效，並依公司、案件狀態、版本與送審內容基準提交原子轉移。保留既有重送語意及稽核，記錄實際決策者。 |

實作入口包括 `DrawingRevisionWorkService` 的版次與研發版作廢送審、`PartChangeWorkService` 的料號送審，以及 `transfer-package-phase1d.ts` 的技轉送審。同步更新 `/api/approvals/inbox`、`/api/pdm/review-requests/[requestId]` 下的明細／比較／決策、`/api/pdm/file-assets/[fileAssetId]` 的審核檔案上下文，以及現有技轉審核入口。改用共同資格判斷時，仍依各業務動作驗證檢視、送審、審核及發行所需的能力。

「我的送審」沿用既有送審與決策紀錄，補足四類新案需要的送審者與結果讀回，讓案件完成後仍能追蹤。替他人操作時以實際送審者為準。舊案有可核實的送審者記錄時依同一條件顯示。新案提醒限於工作台及待審數。

#### 資料相容、切換與回復

1. 沿用現有兩種審核資料儲存與業務狀態。前三類在 `pdm_work_review_requests` 使用 `reviewer_user_id`，技轉在 `approval_platform_requests` 的 payload 保存指派。新增可辨識的共用待審表示，以 forward-only migration 處理所需的資料契約變更，保留舊案原始指派與稽核資料。
2. 先使所有必要讀取與決策入口能處理新舊案。Migration 107 增加欄位，Migration 108 更新審核參照檢查及送審證據保護。正式相容候選將 `PDM_SHARED_WORK_REVIEW_WRITE_ENABLED` 固定為 `0`。由既有 owner release 開啟寫入前，核對快照已啟用、前一個已就緒的 revision 支援相容讀取，並以新案驗收。關閉此旗標會停止新案共用寫入，新舊案的讀取與決策繼續適用。已產生共用案後，回復路徑須維持這些案件可見、可處理，並保留既有撤權屏障。
3. 舊案清空且相容回復需求解除後，移除退役的指定人判斷。退役 reviewer 資格投影前，查核 `GET /api/settings/access/role-capabilities` 持有人數、啟動 readiness、bootstrap 與撤權接收流程的呼叫情形。仍需的持有人統計由管理查詢向授權來源取得。投影完成退役時，同步收斂其初始化、更新與健康檢查，跨系統契約由各 owner 處理。

#### 驗收

| 情境 | 通過條件 |
| --- | --- |
| 本機回歸與四類正常入口 | 以 1020 的 A0001-M01 重走送審，或在隔離 PostgreSQL 重建相同前置狀態。四類都走正常入口建立待審並完成核准或退回。每次首次／回訪 SSO 各計算本人權限一次。代表性切頁、送審、待審與決策各只讀一次 PDM 工作階段，角色重算、授權上游查詢及查其他候選人均為 0。 |
| 權限與範圍 | 只有送審權者可建待審，但無法核准。有案件審核權的擁有者可以核准。跨公司／專案或缺相關能力者，無法從清單、件數、直接網址、附件或決策讀取／處理該案。對有額外發行前提的案件驗證缺該能力時的拒絕。 |
| 發現與追蹤 | 合格審核者在工作台看到新案，待審數與套用相同條件的案件清單一致。只有送審權者可在「我的送審」跨四類追蹤本人案件與結果，仍無法核准或讀取審核專用附件。驗證替他人送審時依實際送審者列入，以及另一人送出的案件和範圍外資料不出現在此檢視。 |
| 狀態與並行 | 待審版本過期會拒絕。兩位有權者同時決策時只有一筆生效，重送不重複寫入。舊已指派案件照原規則完成。 |
| 撤權及切換 | 撤權後的舊工作階段不能完成後續請求或受撤權屏障阻擋的寫入。先撤舊會話再發布權限的既有整合行為持續成立。切換及回復後已寫入的共用待審案件仍可由合格者處理。 |

<a id="architecture-final"></a>

2026-10-03 已核准原生「候選安全中止後續發」修正：普通 Principal-only 候選的 PRE_ACTIVATION_ABORTED 不偽裝 RELEASED，也不重用 terminal capsule；已封存 PRE_ACTIVATION_ABORTED 的未過期 capsule 在正常 stage 的 provider mutation 前拒絕，rollback 收束保留。routine producer 由已封存 failed intent 唯一引用的完整 RELEASED Principal anchor，核對原生 source/build/migration/entry/rollback/control 與實際 Build／Registry；兩份 authority 凍結相同 basis。prepare（含 cached replay）以既有 own GCS／Run 權限重讀封存鏈、已過期 failed-run lease、無切流／無 tag、復原入口、100% Principal retained revision 與 fresh service UID，basis 不一致即拒絕。首次轉換的 manual-zero／maintenance recovery 路徑及正式來源、CI、CAS 規則保持有效。此修正只接受 failed intent 直接引用完整 RELEASED anchor；若後續候選再中止而其直接 baseline 也是 aborted intent，仍 fail closed，不遞迴猜選或沿用未核准 carry-forward。此修正的本機/mock PASS 不替代 Production L4。

## 唯一施工入口

此前Principal-only身分／授權出口及歷史判定保持。2026-10-06最高管理能力／typed caller／PostgreSQL只讀角色能力批次已完成protected release與affected Production驗收，依[本批owner closure](../qa/DEV-121-admin-capabilities-v6-production-closure-2026-10-06.json)與[現行任務](../dev_task.md#dev-121-system-admin-follow-up)認列；原local checkpoint未發布／NOT_RUN保留當時狀態，不改成正式PASS。只結本批既有子項；一般業務與其他owner義務不因本批完成。

文件角色：CURRENT_CONTRACT。本地 `AIPDM/DEV-121#target-authorization`／`#principal-consumer-impact`，來源 `JENFU/DEV-015`，producer `ORGMASTER/DEV-057#identity-grants`；沿原任務。架構已定案，程式／整合／正式完成度另依本輪身分／授權證據。

2026-10-03 人類已收斂本輪為 Principal-only identity/auth integration。出口是既有用途的 verified actor、唯一 published grants、scope／撤權、reviewer／owner、command／receipt／worker provenance 與安全發布／回復一致；一般 canonical lifecycle、首次發行 UI、Drawing master lifecycle 同步及附件／工作流功能整理由 [DEV-122 集中問題列表](DEV-122-ai-pdm-internal-function-issues.md) 延後。已完成 local 修正與原 FAIL 證據保留，不回退、不算 auth 邊界 PASS；新 077 不隨本輪發布。安全／可靠發布具有直接因果的修正仍在本 DEV，不能移去延期。

[HISTORY_ONLY原文快照](DEV-121-target-authorization-boundary-history-2026-10-03.md)保留Rxx施工、舊bridge／cohort／双軌、AAL2強制與local ACL歷史，不能繼續按它實作。當前續點只維護於 [DEV-121任務](../dev_task.md#dev-121-current-contract)，跨owner流程階段及根因只在 [JENFU既有盤點](../../../Jenfu-Platform/ai-doc/qa/DEV-015-principal-only-authorization-inventory-2026-09-29.md)；不把規格頂部快照當新發布狀態。

<a id="rd-capabilities"></a>

## RD 圖號能力修正（2026-10-10，CURRENT）

人類明確確認 RD 應能查看與編輯圖號、料號及送審，不能核准。沿用 `AIPDM/DEV-121#rd-capabilities`，不新增主 DEV。AI-PDM 定義角色能力；OrgMaster 發布人員的角色指派與有效期，仍是唯一指派來源。2026-10-11人類圈選相容修改／發布待辦並指示繼續完成，已授權OrgMaster v7 reader/artifact/tests及own protected Production發布。其最新候選驗證在既有憑證v9的Platform session exchange收到401／auth_token_invalid，正式舊版100%維持；人類已另行明確授權own既有發布憑證重新驗證及版本續接；原生v9→v10完成，但候選smoke版本尚未更新，既有事故訂閱缺失使numeric-only plan拒絕create。獨立恢復原訂閱的protected計畫已準備並等待明確資源範圍確認，不從憑證或跨專案開發授權推定其他資源動作。

已證實：正常圖號 workbench 的 GET/list/detail 要求 `page:numbering.drawings.view`，v6 RD 缺少此項，雖有 active typed identity 與有效 RD grant 仍拒絕。料號要求 `page:numbering.search`，RD 原有。圖／料 work 的 `numbering.workspace.create/view/update`、圖號 draft 的 `numbering.draft.update` 及送審 `numbering.candidate.review.submit` 原本已存在；核准 route 要求 `action:approval.request.decide`，RD 沒有，不能將 approval request/batch create 當成 decision 能力。

最小來源變更：保留不可變 v6，新增 `config/access-control/jenfu-role-catalog.v7.json`（`ai-pdm.role-catalog.2026-10-10.v7`，SHA `4d624b16a58299a78bc3bac4b7f39f261ec2ba34ae604f06ed7cdb7a078e01f9`）。只有 RD 增加精確 `page:numbering.drawings.view`；其 31 個既有 permission 與其他八個角色、身分／scope／推薦／委派 metadata 均不變。核准、發行、管理、未知能力仍不能從 RD 推定。consumer 精確 pin v7；不接受 stale v6 producer，不做 page/action fallback、帳號特判或本地角色複製。

新增 forward-only `085_dev121_principal_role_catalog_v7.sql`，owner profile order35；raw SHA `308fad28b4abfe1bc2106b79c1f410fad2cf2f6c2a0b3559517362f4ba6e7cba`，既有 owner compiler 去除 BEGIN/COMMIT 後 applied SHA `80e7085085a3bf8d220917a4790224b52a54cc2af788a0775d7aaedd629ce65b`。沿用081的精確 baseline/full-row、publication CAS、single-active、原子 transaction、replay/readback guard。只在 own schema 發布 catalog，不重寫任何 OrgMaster assignment、既有 migration 或應用帳戶。來源/archive驗證精確加入085，同時保留083/084的釘選；085沿081維護窗口 writer fence，不能與單筆歷史 cleanup operationRef 捆成同一 intent。

發布先後與阻擋：OrgMaster reader 必須先支援相同 immutable v7 artifact，保留v5/v6與所有 exact metadata/hash/tamper guards，再於AI-PDM受保護 owner 流程的完整維護窗口發布085與v7 consumer。一般 prepare 消費 optional recovery binding，fence bytes/live quiescence 在pending migration前由runner驗證；本輪新增原生producer與聚焦驗證，但actual source-bound recovery/fence及維護readiness仍未取得。發布操作者須在 paid build 前確認同source的既有完整 recovery/fence 取得流程；不得假造收據或等到build後才發現缺proof。v6 binary在v7 publication後會fail closed，回復目標為既有無DB maintenance revision，不能降migration或將舊binary假裝相容。B35 program-only policy保留closed34/deferred084/read-only33，明確拒絕35-entry v7 package；不以program-only receipt宣稱085已發布。

驗收：合成有效 RD grant＋v6 重現 drawing denial；v7 同assignment允許drawing/search、edit/submit，核准HTTP403且無writer/receipt副作用；其他roles不變，錯kind/unknown/scope/identity/expiry/撤權拒絕。task-owned disposable PG驗 compiled085 baseline漂移rollback、兩個並行publication、精確replay、完整九roles及tampered metadata/role拒絕，所有runtime/port收尾。正式登入與編輯結果另驗，不以本地PASS替代兩fixture或本人驗證。證據入口：[本機驗證](../qa/DEV-121-rd-capabilities-v7-local-2026-10-10.md)。

### RD v7 ordinary daily worker evidence（2026-10-11）

完整35-entry／085維護發布沿用DEV-122普通daily流程，不能把B35 READY retained例外當成停寫證據。既有reuse producer驗完整current source lock/archive、原始worker executable manifest、既有resource plan、fresh READY provider與security後，另發布V2 `build_only/REUSE_VERIFIED` descriptor，僅綁current association，不攜歷史bootstrap／preflight／pause或憑證。它不執行worker build、資源bootstrap或任何lifecycle。

原生pause `DAILY_DB_VERIFIED` 與bootstrap `DAILY_REFRESH`保持封閉輸入、normal actor、既有數字憑證、empty claim、source-bound排空與有限selftest。成功bootstrap由實際new receipts產出普通full descriptor；重新驗完整evidence、PAUSED、all-terminal及actual selftest template後create-only封存，CLI輸出immutable ref。cached replay驗同一input及來源；evidence、來源、Scheduler或Job漂移不得發布。

Descriptor publication是已完成bootstrap之後的獨立evidence checkpoint；未知寫入保持已證selftest/PAUSED並回報失敗，不重做bootstrap或恢復prior template。same URI存在時透過原生wire bytes/hash/generation驗證adopt，零POST；未知readback不得宣稱成功。真正bootstrap失敗仍沿原有recovery保持PAUSED。ordinary prepare/candidate/finalize/activation與Principal fence、085 guard不變。

此generic修正不新增資源、Secret版本、IAM或角色規則。正式操作依人類原始same-project/owner-release授權及actual source/provider receipts；local fixture不作Production權威。

<a id="authorized-first-login"></a>

## 已授權首次登入自動建立 PDM 帳戶（2026-10-08，CURRENT）

人類已確認新的業務規則：OrgMaster 已發布且生效的 AI-PDM role／grant 就是使用 PDM 的開通授權，不再要求 PDM 管理員另行建立應用帳戶，也不要求員工提供 Principal ID。正常順序固定為：Platform 已驗證 handoff → OrgMaster active typed Principal 與 authEpoch／revokedBefore 核對 → 讀取同一 Principal／Employee 的單一有效 v4 publication 與現行 AI-PDM role catalog → 若本地 `principal_accounts` 缺少才執行 owner-private 原子建立 → 重新讀回 active account／profile → 建立 Principal session。無 grant、失效 grant、inactive identity、Employee／Principal 衝突或依賴失敗均不得寫入帳戶或 session。

`083_dev121_authorized_first_login_account.sql` 只建立 AI-PDM 自有的 `users` profile、`principal_accounts` 唯一關聯、append-only provision operation 與 one-way cutover marker；不建立或複製本地角色指派。函式固定 application／company，Principal、Employee、account type、mapping version 及 publication 必須重新符合 OrgMaster published contract，顯示用 email 只能來自已驗 Platform handoff且不寫入唯一 email 欄位。既有 suspended／expired／offboarded／`system_role_enabled=false` 帳戶只讀回，不能被本流程修改或恢復；既有 Principal 關聯不一致、已存在但無完整關聯的 cutover 或 profile 缺失均 fail closed。Email／名稱相似的歷史 profile 不作關聯、更新或刪除依據。

來源 `published_at` 必須以 PostgreSQL UTC 六位微秒文字讀取；重用既有 `canonicalPrincipalSourceTimestamp` 驗證並保留原文送入首次登入函式，不經 JavaScript Date 正規化、截斷或放寬精確比對。三位毫秒只等價六位且末三位為 000；無效日曆與已損失精度的 Date 物件拒絕。

建立、operation receipt 與 cutover 在同一交易提交；Principal 唯一鍵、transaction advisory lock 與 SERIALIZABLE retry 保證重試／並行只留下單一完整帳戶。任何後段失敗回滾全部寫入。現行 Firebase email verified、issuer／subject、authEpoch、Principal revokedBefore、account lifecycle、session barrier 與 published-grant request-time enforcement維持。

<a id="unlinked-profile-cleanup"></a>

## 未關聯歷史 profile 的 generic 清理能力（2026-10-10，RD Implementation Ready）

沿用 AIPDM/DEV-121，這是對先前清理方案的 intentional replacement。公開來源只包含可重用程式、synthetic tests 與本契約；實際 Production 目標、操作者處置、私有 input、刪除前快照及執行 readback 分開保存在 owner 私有位置，不提交 Git 或公開 CI／PR。歷史 profile 的名稱與 Email 不構成已驗證身分、關聯或歸屬依據，清理也不證明首次登入問題已修復。

`084_dev121_unlinked_legacy_profile_cleanup.sql` 只安裝 migrator-only INVOKER 函式及固定 v2 snapshot guard；不含操作目標、不自行刪資料、不改 065／083 或 OrgMaster 授權。Runtime／PUBLIC 不得執行清理函式。既有 owner workflow 保留唯一 capsule，runner 保留既有四個參數；optional `unlinkedProfileCleanupRef` 只能是本 owner 私有 migration-bundle 子 prefix 的 exact URI／generation／SHA。私有 payload 是單一 bounded profile／company、UUID operation、owner、sourceRevision 與 reviewed 084 source hash；拒絕額外 key、SQL、schema／table、列表或 command override。

Source lock 保留無操作綁定的原 migration manifest；producer 從同一 protected source／profile／SQL 重算基線並驗證私有物件，才產生帶 ref 的 bundle manifest。prepare／build／migrate 及 runner 重新核對 bytes、generation、source、migration hash 與 capsule／bundle join；依賴失敗或漂移不得送出 Job。既有 bucket prefix 權限須 provider 回讀，不新增 IAM／資源。runner 可執行的 DB 函式固定，實際參數只從驗證後私有 payload 取得，DB 失敗訊息不輸出 target 或 snapshot。

首次 084 的 operation 和 ledger insert 共用既有 migration transaction；已套用 084 的重試在原 migration advisory lane 內另開短交易。每次最多 DELETE 一筆，完整 prior-row snapshot／UTC 微秒文字／hash 與 DELETE 同交易；v2 snapshot append-only。same target replay 必須吻合公司、operation、source／input hash、snapshot shape/hash 及目標已不存在；復原資料、receipt 竄改、異公司或異操作均 fail closed。無目標且無 receipt 僅回 ABSENT，不能據此認列刪除。

執行前核對 migrator、READ COMMITTED、schema／table／column／RLS／owner／catalog、065 guard hash、所有實際 FK 及已知 scalar／JSON encoded 業務引用，並以 task-owned transaction／table locks 防並行漂移。存在 Principal 關聯、cutover、lifecycle operation、password、引用或未知 schema／guard 時拒絕；不 cascade、不刪 child、不自動建立／恢復帳戶。標準私有 migration receipt 只含 ref/hash/generation、DELETED／REPLAYED／ABSENT、audit ID 與 prior hash，完整快照仍在 native audit。snapshot 供既有 owner 人工審查恢復路徑使用，不自動復原、不執行 down migration。

固定驗收：純安裝零 DELETE；單筆完整 snapshot/delete；重試與並行一致；transaction late failure 全回滾；參數／來源／generation／hash 不符、FK／scalar／JSON／跨 schema metadata 引用、schema／guard／receipt 漂移、PUBLIC/runtime 呼叫均拒絕且零副作用；公開新增內容不含實際 Production target／人員／處置／provider payload。聚焦 PG、runner／producer／owner proof 回歸及六項 release-adapter gates 通過後，走 protected source／CI／image rotation／owner migration；私有 target readback 與本人正常登入分開驗收。

<a id="system-admin-capability-batch"></a>

## 最高管理能力及 typed caller 修正（2026-10-05／RD Implementation Ready）

本批使用者已明確決定「Jed 為最高權限，權限全開」。安全主體、角色／scope owner 與 Principal-only 不變；只修復已核實最高管理角色的應用能力完整性、caller 的 permission kind、及角色能力讀取在正式 PostgreSQL 的失效機制。AI-PDM DEV-122 的一般業務修正與既有 dirty source 保留，不移入這一批；不新增主任務、第二個授權來源、通用能力編輯器或中央業務服務。

**已確認因果與尚待讀回。** 正常 Principal SSO 後，Jed 的 `action:settings.admin_matrix` 為 true，但 `page:settings.admin_matrix` 為 false；圖號 workbench 因 `page:numbering.drawings.view` 拒絕。v5 角色目錄聯集 66 個 kind/code，system_admin 允許 60 個；缺 `action:handoff.published.view`、`action:numbering.workspace.view` 及 `page:numbering.drawings.view`／`numbering.request`／`numbering.search`／`numbering.tasks`。這六項是已確認缺口，不直接等同完整正常入口分母。角色能力 GET 的 400 已讀回為 `UNSUPPORTED_DB_PROVIDER`：display snapshot 的 get/save 用 SQLite-only `getDb()`；service 的 catch 又呼叫同一 get，使 fallback 例外逸出。真實 PostgreSQL 新增驗證另確認 INSERT 仍用 SQLite 的問號 bind；本批改為兩種 provider 都支援的命名參數，不修改共用 SQL adapter。另有 v2 snapshot validator 要求 `mutationAllowed=true`，但 Principal-only current source 實際為 false，會拒絕合法只讀 cache。正式 readback 見 root 受控輸出 `Jenfu-Platform/output/dev-012/inputs/dev121-admin-capability-readback-cause-20261005.json`；這些是目前症狀與根因，不是修正 PASS。獨立 QC 另確認 HTTP source reader 沒有 OrgMaster session，會被 producer auth middleware 拒絕；因此正常讀取改用下述現有已發布 PostgreSQL 契約，不透過補 cookie 或假冒治理來源解決。

### 固定能力與 Principal 指派

- AI-PDM 的能力身份一律是 `(permissionKind, permissionCode)`。以現行 route/method map、實際 Principal evaluator／owner command、正常 page/nav caller 與共用依賴建立受控 active capability 清單；逐項有 caller／kind／用途證據。保留但沒有正常 caller 的歷史常數、已退休／明確不支援 route 不因同名就自動增權；未知用途須查明，不能猜映射或宣告退役。分母檢查同時比較實際入口與目錄，不能只證明 catalog 聯集。
- 建立新的 immutable `config/access-control/jenfu-role-catalog.v6.json`，version `ai-pdm.role-catalog.2026-10-05.v6`。system_admin 對上述每個有效 kind/code 都明確 `allowed=true`；其餘八角色的能力、stableRoleId、code、subject、risk、scope、委派與推薦規則不變。保持九角色與既有 canonical role/catalog hashing，重新產生本批確切 hash；v5 檔案、hash、已套用 SQL 保留。不在 runtime 使用 wildcard、未知 code 自動 allow、email／UID／Jed 特判或 role bypass。
- 發布前唯讀核對 `orgmaster_contract.v_ai_pdm_principal_effective_grants_v4` 與 typed active account：Jed exact Principal `principal-firebase-b71682bf0d7cc5596b48dfad991e4096`／Employee `employee-shijie` 已有效 `role-system-admin`／`system_admin`、subject principal、targetPrincipalId 同 actor、direct、global/null、無 delegation，版本／有效期一致。settings action allow 只能證明該能力，不能替代此 formal grant readback。未核實或缺指派不得改 email 綁定或自動啟用，也不移除禁止自我指派規則。
- 全能力不取消 same-snapshot Principal／Employee／profile active、company/resource、owner/reviewer、有效角色／scope、委派、撤權、session、CAS、禁止自審／自我指派及稽核條件。角色順序僅供穩定歸因，不作 deny 覆蓋；同範圍任一角色允許即形成有效能力。system_admin 不傳播至同 Employee 的另一 Principal。未知／新增能力須日後顯式納入新版本，不從已授權全開推導永久自動擴權。

### Typed caller 與已發布 PostgreSQL 顯示契約

- 重用 `numbering-permission-codes.ts`，將 nav requirement 改為 typed kind/code，讀 `/api/numbering/permissions` 對應的 pages/actions；settings nav 使用既有 `action:settings.admin_matrix`，drawing workbench 保持 `page:numbering.drawings.view`。現行 `/approvals` 的 PrincipalApprovalInbox 與 inbox badge 使用 `action:approval.inbox.view`，舊 approvals URL 仍按既有轉址契約，不為 false `page:numbering.approvals` 新造平行能力。保留實際 API 的同 kind/code guard，不把 page/action 全域互換。permission response 及清單須涵蓋正常 nav 所需 action；歷史常數的移除／保留按 caller 證據記錄。
- 正常 GET `/api/settings/access/role-capabilities` 使用只讀 `ai-pdm.role-capability-workspace.v4`。以既有 `withPrincipalCompanyRead` 驗證同一 Principal／session／company／`action:settings.admin_matrix`，在同一 PostgreSQL transaction snapshot 讀取 `ai_pdm_contract.v_application_role_catalog_v1` 及 `orgmaster_contract.v_ai_pdm_principal_effective_grants_v4`。不呼叫缺少 OrgMaster session 的 HTTP role workspace、不轉送 cookie、不偽造 draft／governance revision，也不再依賴顯示快取作正常讀取。native published catalog 的版本、hash、九角色仍精確核對；錯誤回 redacted correlated 503。
- v4 顯示九角色的已發布能力，持有人統計僅為目前公司內、active AI-PDM profile 且有有效 global／該 workspace grant 的 distinct Principal 數。workspace key 重用既有 resolveJenfuWorkspaceScopeKey，company-jenfu 的 current／company-jenfu 為同一 scope；SQL 一併篩選且 COUNT DISTINCT，不能重算另一套 scope 或雙算。只以 principal_id／employee_id 的精確領域關聯限定公司，不回傳個人識別或混入 project-only holders；project 指派仍到 OrgMaster 查看。view 明列 `holderScope=current_company_workspace`、transaction sourceDataAt、`mutationAllowed=false`；既有 role selector／刷新／錯誤重試仍可操作。API 不修改指派、能力或 database，未知角色 404。
- 原 v2/v3 HTTP workspace／056 display snapshot 只保留歷史用途、資料及回歸證據；本批已完成的 async／named bind／timestamp／只讀 cache 修正不撤回，但不能作 v4 正常入口驗收。正常頁面只顯示已發布能力與上述 scoped holder counts；職位建議／草稿採用及特權指派編輯一律由 OrgMaster 管理。AI-PDM source 管能力，不新增 code-level permission 編輯器或另一個授權來源。

### 版本升級、受控停用與回復

OrgMaster 目前精確 pin v5 artifact/version/hash；其 reader 若未先更新，v6 publication 會使治理讀取 `EXTERNAL_CATALOG_STALE`。先在 ORGMASTER/DEV-057 既有子任務加入兩份已核准 immutable v5/v6 artifact 的精確 reader 支援：只接受當前 active producer rows 對應的一份完全相同 artifact，核對所有角色／hash／值，未知 version、混合 rows、tamper 仍拒絕；不合併兩版 grant，也不以舊版作 request fallback。source 跟 active catalog 選擇一致，database 讀回是目前能力版本的事實。這項責任涵蓋 `server/aiPdmRoleCatalogRepository.ts`、`src/governance/aiPdmCatalog.ts` 與 `server/aiPdmRoleCapabilityStore.ts` 的正常 server caller：不能只放寬 registry reader 而仍回傳 bundled v5 workspace。用本次 active artifact 的純 metadata 轉換傳給既有治理／role workspace 流程，不增加 process-global mutable catalog；frontend 顯示服從當前 server readback。原 v3 及本批 v5 的歷史 assignment role snapshot，只能與當前 stableRoleId／roleCode／subject／scope 等未變角色語義核對來源合法性，不提供舊 permission list；不重寫已發布版本或以歷史artifact授權。

AI-PDM 新 SQL 使用 `db/postgres/081_dev121_principal_role_catalog_v6.sql`：remote main 已占用 079／080（DEV-122），writer 的歷史 dirty 077 不是可用號碼。081 按既有 070 的 owner publication／CAS／transaction 模式精確核對 v5 baseline、插入 v6 九角色、retire v5 並原子推進 active pointer；unexpected baseline 或 v6 replay tamper 整個 transaction rollback。精確相同 replay 不新增 publication、entries 或權限。原 v3/v4/v5 history 保留，僅本 owner schema／versioned view；056 不改、dirty 077 不納入；079／080 已在現行官方來源／既有 owner profile，DEV-122 正式 R03 證據記錄 ledger 30。發布仍須 fresh readback 核對已套用 079／080 的 exact bytes，不將本批變成 DEV-122 DDL 發布；本批只在既有受保護 profile suffix 加入已審查 081（order 31）。

OrgMaster grant v4 使用 stableRoleId＋roleCode＋active catalog 的 subject/scope/delegation 判定；assignment 的 catalogVersion 是原指派 publication provenance，不等於當前 active capability catalog。升版不重寫歷史 assignment／published policy，不因 provenance v5 就重建 grant；以 native PG producer→consumer readback 證明升版前後相同 exact direct/global holder 與其他角色scope/撤權仍有效。新 assignment 仍綁當前精確 catalog；不要為此移除 catalog 的 stale/tamper 檢查。

採已授權的短停用視窗：先完成 OrgMaster v5/v6 reader 的 protected-source owner release 並讀回 v5 治理成功，再走 AI-PDM owner `prepare→build→migrate(081)→candidate→entrypoint→verify→decision→activate→canonical→finalize`。新版 AI-PDM Principal evaluator／role workspace 精確 pin v6，依相同 SQL snapshot 的 active catalog核對；無須再新增 AI-PDM v5/v6 runtime 雙版本或一輪僅相容發布。081 生效到新版切流間，舊 v5 binary 因 hash/version mismatch 會 fail closed 503；該窗口不得宣告入口可用或以舊版成功當 v6 驗證。窗口前讀回 current traffic、無其他 owner mutation、仍可用的 DB-free Principal-only maintenance recovery 與精確 source/image/ledger，按既有停用／回復規則限制流量。候選或驗證失敗依原生 owner 流程收束至已驗 maintenance revision，不 route 舊 v5 catalog consumer、不改 DB pointer 或 down migration、不恢復 UID 路徑；v6 publication 保留供修正後重發。三系統不因本批重開身分轉換；Platform source／traffic／資料不需要變更。

### 本批 QA／QC 出口（既有 P01／P03–P09）

1. 靜態與 unit：凍結 actual active caller 分母；所有 capability 在 v6 system_admin 明確 allow、其他八角色未變；typed nav／badge／API一致；未知code、wrongkind與 retired caller 不新增allow；role/hash/canonicalJSON完整，必要 source QC／boundary/typecheck 沿既有流程。
2. 真實 disposable PG：081 v5→v6、exact replay、tampered baseline／entry rollback、歷史保留；實際 OrgMaster v4→AI-PDM evaluator 的 exact Principal grant、allow/deny、company/resource/scope、撤權／expiry及非targetPrincipal；v4 正常 native read 的 assignment／revocation／workspace-scope 四階段及合法 current alias、current-company holder counts、未知角色及 zero HTTP RPC；歷史 056 async save/load v2/v3／timestamp／tamper 另記其原層級，不替代 v4。沿用既有 PostgreSQL harness與native owner migrations，不拿 mock 或 SQLite PASS代替。
3. 正式 candidate／L4：正常 Jed Platform→AI-PDM SSO後圖號 workbench查詢 200及 settings v4 published role workspace 200 current；既有 disposable 測試 Principal 的低角色deny、跨公司／資源deny、撤權／過期與local/global logout及復原；same Principal命令／receipt／audit關聯與禁止自審回歸依既有可用caller驗證。以使用者原失敗畫面的刷新／對應 hard-reload UI證據確認錯誤已消失；API成功不替代原畫面。OrgMaster native active v6讀回／v4 grants、AI-PDM100%newrevision、0tags、owner finalized及Principal-only recovery/cleanup均可追溯，未驗不能PASS。

本批只改共同根因及上述依賴，互相依賴的產品／測試／必要文件集中一批 PR（各 owner 各一批），保留 protected branch及必需CI。既有結案與DEV-122結果保留原ID／層級／取代關係；本批正式結果另記，不以文件定案、localPASS或角色code顯示判定完成。
### 正式角色能力頁的 admission 修正（2026-10-06，現行續點）

AI-PDM R3 的 Principal API／v6 已正式正常，但正常 `/settings/workflow` 先被 production slice 導向「未開放」，設定中心自身 limited navigation 又隱藏 workflow。此 caller 可用性缺口屬 ADMIN02／ADMIN04，不能以 direct API200代替原畫面；也不是 OrgMaster grant 缺失。只允許 active official-numbering-draft 的 exact只讀 workflow頁，讓 server-state limited設定同時顯示這一頁；未知slice、integration/system及workflow其他子路徑維持原限制。只讀 RoleCapabilitySettings 仍經 action:settings.admin_matrix 的 verified Principal/company PostgreSQL API，沒有編輯或舊ACL入口；不開放retired mutation。共用 limited-area policy 收斂三處UI判斷，不修改角色／scope／Employee／schema／Secret。

先證明 middleware/clientStatus 的 exact path 與實際 limited SettingsScreen 掛載回歸；已有 API／PG／catalog及Org22e81證據保留。與必要文件同一PR，合併protected main後普通AI owner修正發布；Production畫面、snapshot及清理未通過前，ADMIN04／05仍未完成。

## 責任與唯一授權接口

`principal_id` 是唯一安全主體。Platform負責verified provider登入、SSO、session／撤銷；OrgMaster發布Principal、Employee狀態、角色、scope與委派。AI-PDM統一解析verified actor、讀grant，判斷自己的capability、company／resource、owner／reviewer及業務狀態。OrgMaster不需要逐一對接AI-PDM API或worker用途。

唯一正常角色來源為 [OrgMaster principal-effective-grants v4](../../contracts/orgmaster-ai-pdm-principal-effective-grants/v4/contract-manifest.json)，對應 [OrgMaster現行producer契約](../../../OrgMaster/ai-doc/specs/DEV-057-identity-and-grant-contract-boundary.md#architecture-final)。AI-PDM本地能力定義用 [本批 immutable role catalog v6](../../config/access-control/jenfu-role-catalog.v6.json)（發布前正式基線 v5 保留）與[route/method permission map](../../config/access-control/jenfu-route-permission-map.v2.json)，同snapshot核對正式publication version/hash及stable role定義；缺失／漂移不是「沒指派」，503拒絕。

所有登入、SSR／middleware、API、業務命令、reviewer selector、下載、背景與audit均抵達同一verified Principal／owner evaluator。沒有 `legacy_compatible`、`legacy_authority`、逐人marker、principal-keyed本機ACL或UID／email／`pdm_user_id`授權fallback；不可從sessionUser.role、display role、command參數或Platform可見性補grant。history pair是provider核實資料，PDM profile id是業務關聯，不可用它重建／覆寫principal或產生 `pdm:<id>`。

<a id="principal-implementation-contract"></a>

## 身分、profile及session

exact provider pair／Principal／Employee／account type先核對active typed producer，結果恰一筆；Employee可有多Principal、多alias屬同Principal仍須同Employee/type及一致grant集合。未知歸屬、class、source version、profile／company或多義mapping拒絕，不猜測email配對。

`principal_accounts`是application association／lifecycle，不是第二個Principal註冊處；同一company/profile/Principal唯一關聯，version/CAS受控。`pdm_user_id`、歷史users/UID與外鍵保留，舊role/membership/system-role mirror不授權。原停用、未核實者維持suspended；一次核對／轉換不等於enable。

完整核實的 account owner row 若為 `suspended`／`expired`／`offboarded` 或 `system_role_enabled=false`，屬已知不具登入資格，不是依賴不可用；typed producer 成功讀取但無 active pair 而回既有 `principal_not_active` 亦同：共享 API／命令 guard 以 401 `auth_session_invalid` 拒絕現有 session，正常 SSO 回既有 `principal_not_active` 且不建立 target session。缺少／畸形 account 或 profile association、無效版本／barrier、查詢失敗、歧義及 producer contract mismatch 仍 fail closed，不能降為已知停用；先驗整筆 metadata，再分類 account 停用，不能先用 revoked registry 短路而掩蓋依賴異常。既有 owner lifecycle command 同交易推進版本與 invalid-before 並撤銷 registry；重新啟用不復活舊 session，也不快取先前 allow。

管理員手動建立 profile 仍沿既有 account-management exact provision command，create-only輸入已發布target Principal/pair/Employee/type、expected source revision、已驗actor、server-bound company、operation id；accountEnabled省略false，初始沒有複製grant／delegation。正常 callback 的缺帳戶分支則只依本節 `authorized-first-login`：有效 published grant 是啟用授權，無需第二次管理員開通；兩條路徑都不複製 grant／delegation。停用／profile變版使現有session失效，且首次登入不得恢復。runtime只授受控函式，不直接改安全state，不用GUC/marker繞過fence。候選 publishedAt 以 UTC 六位微秒文字保留，禁止經 JavaScript Date 截斷；請求只接受有效 Gregorian UTC 日曆的三位或六位小數，原字串保留於 frozen command／input hash。三位毫秒僅等價六位且末三位為 000，不降低 native exact source CAS。新寫入與同操作重播由既有 owner 函式在目前 actor／permission 核對後先查 exact receipt，再對未成功操作驗 source；不在 receipt 前重查 target publication 阻擋已提交操作核對。

正常認證只用Platform handoff v2。token固定header／signature/keyId/type/schema／app/audience，verified pair、principalId、employeeId、sessionId、principal epoch、lifecycle/profile version、company、原authentication time、issued/expiry及assurance facts/policy hash依既有owner parser核對。target session上限為既有8小時及sourceSessionExpiresAt最小值，不取短assertion expiry；token refresh不延長來源或改寫authentication time。cookie/credential不進command/receipt。

人類及管理員使用真實AAL1；AAL2只由可辨識provider TOTP fact表達，假AAL2仍拒絕。沒有逐人pilot、MFA豁免或email/domain推導；當前resolver policy hash變更使舊session重新登入。Google／GitHub／Cloud／Workspace MFA不變。

Jed同一Principal可依OrgMaster已發布rd／rd_manager／pdm_admin及scope完成日常工作；system_admin仍exact target Principal／direct／global，不是業務bypass，不傳播至同Employee其他Principal，不可委派或自審。

<a id="principal-decision-snapshot"></a>

## 統一決策、scope與交易

固定proof／signature可在snapshot前解析；可變session row、revocation、Platform principal state、typed producer、PDM account lifecycle/profile、OrgMaster grant v4、active catalog、delegation／公司與資源資料，在同一短REPEATABLE READ READ ONLY snapshot、同client與decision time讀取。缺state不當epoch0；任何依賴失敗不開旁路global connection或fallback。業務mutation在owner pinned write transaction內再驗同一proof／current state，至少既有RR或SERIALIZABLE強度，保留鎖與row version/CAS；retry須新transaction重新驗證，不復用舊allow。

company從可信session/profile／server resource確立；workspace `current`／`company-jenfu`只以owner固定映射解析，project scope從server resource解析，URL/body不是範圍證據。多角色採能力聯集，角色順序不讓關閉候選覆蓋另一角色的允許；delegation有效期／sponsor／資源predicate保持。有入口指派仍可能缺業務grant，不能借相似permission或猜測擴權。圖號缺可信project scope時套用本節的同公司共用語意；其他資源仍不得把project-only grant推升為workspace grant。

route清單須與實際method、typed discriminator、exact permissionCode、SSR/middleware及共用依賴一致。每個必要能力對應allow、deny及scope證據；25個歷史缺碼按現行v5用途逐項確認，必要工作不能全部封閉後宣稱完成。未知用途須釐清，明確退役入口須可觀察403/410、caller清理及無正常舊路徑。

跨owner只用明列versioned contract，無cross-core FK/DML。外部HTTP／物件I/O／streaming不在長SQL交易；讀取與物件傳輸分階段，提交前重驗current authorization、resource版本與來源fingerprint。401表示session失效；403明確缺grant/scope；409 operation/source/CAS衝突；503依賴不可用或歧義，不能將503當預期deny。

## 命令、審批、outbox及重播

verified Principal從HTTP入口貫穿factory、業務mutation、receipt、outbox、audit；profile只補業務識別，不能覆寫principal。human缺actor拒絕，不能用system/server_internal fallback。同company/profile/principal關聯由owner約束核對；歷史receipt不重寫、不補造過去身份。

命令在同一owner transaction執行當前authorization、業務CAS、Principal-bound receipt與outbox。新actor envelope含actorKind/Principal/company/version；receipt另綁command/schema、canonical input hash、idempotency/effect key。相同key異actor或payload409，不回他人result；省略idempotencyPayload須hash完整command，不略過檢查。outbox碰撞不能靜默DO NOTHING後commit；失敗同交易rollback。

成功receipt replay先驗目前actor及結果存取權，再核對原actor/input；只回保存結果，不重做mutation/enqueue。已成功操作不能因target後來停用或publication更新而重新執行；未成功operation才驗當前target/source並寫入。unknown commit outcome先readback原operation／原input；序列化retry每次重驗actor，同ID異hash拒絕。

圖／料工作使用既有canonical workbench契約及immutable review package；正式anchor存在不等於Released。null歷史part外鍵可按source snapshot契約接受，不能用缺舊UID當安全拒絕原因。選reviewer須當前active Principal＋published審批能力＋資源scope、不同Principal與server狀態；既有會實際發布 production revision／pointer 的核准，還須在同一 published evaluator 及 owner transaction 驗 `numbering.publish`，不能借審批能力擴權。這個 authorization 修正獨立於 DEV-122 的新發行 intent／master lifecycle，不讀舊users.role／membership selector授權。零適格reviewer是明確業務結果，不能改用system_admin或自審；submit/detail/decision均須可操作且持久化结果一致。

<a id="principal-transfer-action-registration"></a>

技轉審批及action registration沿既有producer/consumer contract與實際caller，在same snapshot驗能力、package/version、reviewer、scope及業務state；不得為驗證刪除／重建既有工作或人工改Released。本輪 F06/P06 驗證既有可用技轉 caller 的 Principal／scope／reviewer／receipt，不能用新生命周期發行功能填充授權測試前提；首次發行與 canonical/master 同步缺口記 DEV-122，並保留原未完成事實。

## 背景及檔案授權（AI-PDM 既有用途）

workload actor與human actor分型；僅server註冊的worker identity可帶精確purpose/capability/company，claim/lease/holder/source hash及完成均驗證。2D preview／Document Manager與其他原生用途在AI-PDM內部worker契約設定，不靠OrgMaster人類角色增權。事件保留original initiator Principal，不把machine當人類或由profile重建principal。

已提交技術job可按既有契約在人類logout後完成；結果採用仍重驗current human capability／scope／業務state。outbox只對實際存在的consumer驗證delivery／retry／idempotency，不把mock稱live或為統一新增中央publisher。指定Windows正式主機驗證已由人類取消，不據此取消實際工作／用途邊界，也不宣稱主機部署PASS。

既有檔案用途按可信 company/resource/purpose、exact generation／hash 及既有下載條件授權，無 public／release-bucket／UID fallback。Principal 與 workload actor 的邊界、initiator、scope、撤權、receipt 與 exact object access 屬本 DEV；附件持久化、UI／採用及一般生命周期功能整理記 DEV-122。已執行 storage apply 的 provider-format validator／immutable claim／effective IAM readback 具有可靠發布因果，仍由本 DEV 收束；資源 PASS 不等於 runtime 啟用或 live bytes PASS，既有 US$10/月初期目標（非硬上限）與原 data/resource 限制保持。

### Released submission 分享邊界（DEV-121，2026-10-04）

內部分享清單／建立／撤銷使用既有 published `submission.share`，在 verified Principal、company resource、command receipt、outbox 與 tenant audit 同一授權流程中核對。建立只允許同 company 的 Released submission 且已有 release package；撤銷須將 share id 綁定 URL submission id。profile id 僅作既有領域外鍵，audit 的 `securityPrincipalId`、command receipt 與 outbox 綁定 verified Principal；bearer token 原文只在首次建立的 HTTP response 返回，receipt／outbox 不保存 token。

公開 share metadata／package 的 opaque token 僅選擇 share row，不再是授權主體。兩個 GET 都要求已驗證 Principal 及 published `submission.view`，同 snapshot 核對同 company、active／expiry／revoke 狀態、Released submission 與 package；package 下載沿既有 bytes/checksum 驗證及 Principal storage audit，另記 share id。這不發布新的外部角色或能力。

供應商回覆 POST 保留 route，並在 Principal session 驗證後回 `503 supplier_reply_policy_unavailable`／`DEFERRED_DEV122_POLICY_NOT_RETIRED`；目前 role catalog／controlled contract 沒有已發布的 supplier reply capability、recipient actor 或外部身分契約，因此不接受 token-only 回覆、不寫 response／audit，也不宣告功能已退役。後續是否允許外部供應商回覆及其可回覆對象仍待既有業務 owner 明確定義與發布權限，不能借用 `submission.share` 或 `submission.review` 擴權。

### Settings Secret probe 的發起者與執行者（DEV-121／P07–P08，2026-10-04）

正常設定中心的 draft／test／activate／revoke 四個 POST 共用 `settings.secret.manage` 的既有 Principal command ingress 與 command-time grant／company 檢查，不以 legacy display Admin 或 profile 重新決定權限。Secret reference 維持既有 application-wide integration config；company 欄位保存操作者與 queue 來源，並非新設租戶 Secret 服務。資料改動、canonical receipt／outbox、lifecycle event 與 human audit 使用同一交易；provider I/O 在交易外，先驗 current Principal／permission 與 replay，再寫 provider，最後重新核對並提交。Secret value 不進 command／receipt／outbox／audit；commit 失敗的 provider version 保持未引用，不自動啟用或刪除。

新 `078_dev121_settings_probe_principal_provenance.sql` 直接保存 queue 的 `company_id`、`initiator_principal_id`、`initiator_profile_version`、固定 `settings_secret_probe` purpose；composite account FK 與 immutable trigger 保護綁定。`created_by` 保留 PDM profile 領域外鍵，不可用它或 reference creator 反查安全身分。歷史缺 typed actor 的 pending／running job 保持原狀且不 claim／heartbeat／讀 credential／complete，不猜回填；需合法新工作時由正常 human command 另提交，不靜默改寫舊 job。077 一般 canonical lifecycle 未套用、保留 DEV-122 延後，不隨這次 source bundle 發布；native owner manifest 精確 076→078，而非改動已套用 migration。

四個 probe worker caller 維持 server-verified technical workload／purpose／capability；holder 與 60 秒 lease 檢查一致，provider read 後回傳前再次驗證 lease/reference，不能把 credential 回給前任 holder。完成結果同一 transaction 保存 original queue initiator、company 與 technical executor 到 test run／lifecycle event／audit，`tested_by` 是 queue profile，不能錯用 draft creator；revoked／retired reference 不因晚到 passed callback 復活。原已提交技術工作在 human logout 後按既有契約完成，不冒充人類 session。

驗證按層標示：unit/mock、actual PostgreSQL transaction／native 078／consumer、owner CI、Production workload 都分別記錄。此修正尚未發布或完成 L4；既有 R67 Preview／Recognition 穩定鏈可按 source-byte 適用範圍沿用，不能代替新 probe 的 Production allow／deny／initiator 稽核證據。078 標示 `new-version`：nullable 欄位保留既有 Principal-only revision 的讀取與不改 actor 的歷史 UPDATE，但新 INSERT 必須由 Principal-aware writer 提供完整 typed actor；部署短窗內舊 enqueue 缺欄位會 fail closed，不能宣稱全面向後相容。回復舊版會恢復本次已知 probe actor 缺口，而且舊 enqueue 仍被新 trigger 拒絕；不能把本批證據投射回舊版，回復／停用選擇沿現有 owner 契約核對，不新增雙軌授權或發布關卡。

## 交付順序與恢復

沿既有共同根因與 F01–F10 的身分／授權觀察，先真實 disposable PG 的 OrgMaster v4 指派／撤權／scope 整鏈，隨安全修正驗證，再核對既有技轉／背景 caller 及三系統登入／登出。正常API/命令/workers/caller inventory與共用依賴需一起收束；已不必要的legacy caller刪除，不為準備退役路徑加新功能。SQLite/sync 整併、工具整併、一般美化及 DEV-122 的生命周期／附件功能留後續；不能把這些延期項計作 shared grant 整合失敗或假定已驗收。

正式前先讀回active/suspended/unverified帳號、sessions/codes、背景寫入、排程及current revisions，確證舊binary writer不可再寫。對已核實需要繼續使用者做source-bound一次性owner forward-only轉換及readback，unknown歸屬維持停用；歷史users/UID/FK/receipts保留。applied migration不改，精確ledger與新ordinal由owner profile及fresh source binding核對。

完成授權整合候選、必要 PG／跨 owner 身分與授權驗證、Principal-only recovery 後，沿 owner-native 流程發布。首次共同主體轉換或本次存在實際共享啟用依賴時，才協調同一受控停用視窗及 producer→consumer 啟用順序；共享契約已生效且未變的 AI-PDM 安全修正，以本 owner 發布、必要 consumer 回歸、Production L4／回復完成，不重開共同轉換，也不要求未变 sibling 重發。machine source/image/plan/receipt 綁定更新不是新的人類架構決策；保留正式來源保護及必需 CI。切後只能恢復 Principal-only 已驗版本或停用，不能舊 UID 授權版本。共同 grant 邊界失敗沿既有8次門檻通知重新估算，先取得新證據再修正，無因果更新不盲重試；一般業務／工具失敗不加算。

## 固定驗收（沿原P01–P09與共同F01–F10）

| ID | 現行可觀察結果 |
| --- | --- |
| P01 | Portal 可見但無業務 grant 拒絕；合法 role/scope 經既有 caller 可得到正確 allow 與保存結果，內部功能另列實際未完成狀態 |
| P02 | mapping／assignment／catalog／epoch各自來源版本核對，不跨namespace誤比 |
| P03 | OrgMaster唯一grant v4／current account／resource同snapshot；指派、撤權、scope及race整鏈 |
| P04 | 缺/歧義profile、class/company、badversion、無verifiedactor、假AAL2與偽造owner拒絕，無fallback |
| P05 | 正式缺/未知mode拒絕；可信workspace/project/resource與跨company負向一致 |
| P06 | route/method/SSR、permissioncode、rolepriority、reviewer、命令、receipt/outbox/audit及worker initiator一致 |
| P07 | 原authTime、source/target TTL、AAL1合法allow、policyhash、撤權/expiry/local/global logout及重新登入 |
| P08 | 一次轉換preflight、DBwriterfence、unknownoutcome/readback、idempotent replay、Principal-only recovery及cleanup |
| P09 | 每項既有必要能力有用途、角色 allow/deny/scope 或明確退役；正常入口、actor／receipt／object 授權按實際層級認列，DEV-122 功能延期不冒稱 PASS |

[JENFU主責驗收與F01–F10](../../../Jenfu-Platform/ai-doc/specs/DEV-015-authentication-authorization-boundary-refactor.md#architecture-final)包含登入、指派、查詢、建立、審批、下載、背景、登出與回復；DEV-118/C01/C02與DEV-014原分母保持各自結論。每項進度只按本機／整合／正式證據標記；operator讀回不是service修復，合成session不是real-provider，部分帳號成功不是三系統結案。

AI-PDM DEV-121 可依自己的 Principal consumer 正常入口安全、正式 owner release／L4／recovery 出口獨立結案；DEV-122 的一般功能延期不阻擋此出口。`JENFU/DEV-015` 彙整三 owner 的 joint 身分與授權整合結果；任何一個 owner 的 PASS 只證明自己的範圍，不推定 joint PASS，也不替其他 owner 結案。AI-PDM 結案仍須自己的實際正式證據，不能由文件收斂或本機 PASS 代替。

<a id="platform-smoke-credential-authority"></a>

### Platform 唯一核身與 smoke credential issuance（2026-11-09 current amendment）

Platform 是跨 owner smoke 的唯一人類核身與 smoke credential issuance authority。人類只需透過 Platform 正常入口完成一次新鮮 AAL1 核身；有效 AAL2 照常接受。各 owner 消費既有 immutable multi-owner identity/readback receipt `jenfu.dev012.firebase-identity-readback.v1`，依其 source、owner/application、Principal／Employee、assurance、有效性與 provider readback 綁定驗證並同步，不另建 receipt schema。AI-PDM 不再要求人類在 loopback 頁面或 AI-PDM producer 重新輸入 Firebase 密碼，也不自行另開一次人類核身流程。此核身與 receipt 不改變張仕杰／JFS0005 的權威中文姓名。

AI-PDM 仍負責其 owner-specific 資源與 readback：既有 numeric refresh-token Secret `aipdm-prod-smoke-firebase-refresh-token`、production GitHub environment secret、兩個既有 candidate-smoke Workflow 的 Secret-version binding，以及 AI-PDM 自有 `receipts/credential-reauth/` immutable owner receipt。AI-PDM owner operation 以 Platform receipt 驗證同一份核發結果後，核對 GitHub environment secret 對應同一 credential，並核對兩個 Workflow 綁定（source-controlled Terraform addresses `google_workflows_workflow.candidate_smoke[0]` 與 `google_workflows_workflow.candidate_smoke_v2[0]`）；兩者須先讀回同一個 before numeric version，再由同一 owner operation 一致更新至同一 target numeric version。任何不一致或不完整 readback 都 fail closed。AI-PDM owner receipt 記錄 source／Platform receipt reference／精確版本與資源 readback，不保存密碼、token、cookie 或 Secret payload。沿用現有 AI-PDM owner resource 權限，不增加 IAM、不新增業務權限；Platform receipt 證明核身與 issuance/readback，不取代 DEV-127 的 app-admin 授權、業務權限判斷或同一人跨環境 UI 接受。

本節是目標契約更新，不代表本 repo producer 已實作或驗收新路徑；本輪只改文件。現有 `scripts/dev121-smoke-credential-reauth.mjs`／其測試仍須後續 source slice 才能依此契約改用 Platform receipt 並移除 loopback 密碼輸入。

歷史證據（非現行執行指令）：舊 producer 曾要求操作者輸入既有帳號密碼，使用 `--previous-version N --new-version N+1` 逐一確認 Secret latest、新增版本與 GitHub secret readback，並寫入 AI-PDM 自有 release bucket 的 `receipts/credential-reauth/`。R79（2026-10-04T02:38:30.564665Z）Platform POST 回 401，02:38:38.744832Z 決策碼為 `auth_token_invalid` 後以 `PRE_ACTIVATION_ABORTED` 安全中止，traffic 保持 R78；v5 `auth_time` 早於或等於 Jed global logout 2026-10-04T00:19:50.680Z 是有證據支持的因果推論，current database `revokedBefore` 未直接讀回，根因仍未定論。R79 後本機動態 5→6 producer tests 19/19 PASS，尚未經 official required CI、clean-source owner release 或 Production smoke 驗證。該歷史 producer 的資料不宣稱全專案 user count、global auth config 或 first-principal bootstrap。

## 歷史引用入口（非施工指令）

<a id="principal-consumer-impact"></a>

歷史段落：[principal-consumer-impact](DEV-121-target-authorization-boundary-history-2026-10-03.md#principal-consumer-impact)；查明舊決策或證據時才讀取。

<a id="principal-review-20260924"></a>

歷史段落：[principal-review-20260924](DEV-121-target-authorization-boundary-history-2026-10-03.md#principal-review-20260924)；查明舊決策或證據時才讀取。

<a id="principal-owner-command-amendment"></a>

歷史段落：[principal-owner-command-amendment](DEV-121-target-authorization-boundary-history-2026-10-03.md#principal-owner-command-amendment)；查明舊決策或證據時才讀取。

## RD v7 停寫證據 producer（2026-10-11，source implementation；Production 尚未驗證）

沿用同 DEV-121#rd-capabilities。新增 app-owned `dev-121:fence:operator -- --check` / `--acquire`，從 clean official protected main 與同 source 的 Ready DB-free recovery receipt取得身分，再讀回服務、active revision timeout、唯一舊 revision 100%／零 tag。check 無 mutation；acquire 先保存 create-only submission，再以 fresh etag 的 scaling-only PATCH 停寫。其餘服務欄位及 scaling 子欄位保留，operation／settled readback、provider updateTime＋active request timeout＋30秒的 drain 必須通過；producer proof 仍由既有 migration fence consumer驗證。真實 serving timeout為60秒，recovery範本不得縮成15秒，故保留已驗 baseline timeout且核對 active revision上限；未知或超過60秒拒絕。

HTTP fence並不單獨證明所有DB writer／排程已停止。SQL前沿原 runner的same-connection writer census；正式 acquisition前仍須按原維護契約核對固定Job／排程及無其他owner操作。不得跳過該guard或用本地 fixture作正式證據。producer不新增IAM、Job、schema或Secret，不改固定B35 program-only34/effective33，也不綁指定歷史 cleanup operation。

Unknown PATCH先讀回且不重送。Immutable POST未知也只讀回一次，只有bytes／hash／generation吻合才續行；submission存在而終態未證實則停止。Acquisition失敗只在UID、模板、traffic及所有非scaling欄位仍符合baseline時，用fresh etag復原原scaling；drift不自動PATCH。Proof成功後維持MANUAL0交給原owner capsule及其成功activation；既有pre-activation owner failure可能繼續MANUAL0，只可用已驗continuation／maintenance修正，不能承諾自動重開舊v6 runtime或down migration。

Recovery operator另外沿用readGitAuthority拒絕dirty／wrong ref，paid build前讀back active timeout，並先封存 source-bound build-submission；部分/未知提交沒有final recovery receipt時停止，不自動重複POST。有效同source final recovery receipt仍按原live readback重用。新的operator檔與測試需一起受protected-source CI審查；本節是source契約，不是正式停寫／migration／RD驗收PASS。

最後readback分類補修：exclusive submission的未知POST後若讀到另一claim的hash／immutable conflict，統一拒絕為PRIOR_SUBMISSION_REQUIRES_READBACK，未執行Service PATCH或SQL writer；普通fence receipt仍保留原bytes／URI／SHA／generation guard。


<a id="failed-daily-continuation"></a>

## FAILED DAILY 發布接續契約（2026-10-12，沿用 DEV-121#rd-capabilities）

本節限定原 ordinary DAILY_REFRESH 自我測試及 recovery execution 均已完成、stdout 證據讀回失敗、prior normal Job 已恢復且 Scheduler 維持 PAUSED 的 corrective cycle。沿用既有人類 AI-PDM Production owner release 授權，不授權新資源、IAM、Secret、帳戶、資料或 OrgMaster／Platform 來源修改；B35 closed34/effective33 不是 ordinary full35 的別名。

新的 ordinary reuse／pause／bootstrap input 可使用 closed failedDailyContinuation，只有 bootstrapInputRef、recoveryRequiredRef、priorRecoveryRef 三個 immutable own-bucket refs。原 input、原 deadline、finite request／terminal、recovery receipt、source 與 provider evidence 保持原樣；舊 attempt 必須過期且未產成功 bootstrap／preflight。只有指定 stdout-not-unique 失敗、exact prior restore、PAUSED／queue retained 合法，已記錄多筆 marker 的歧義拒絕。初查筆數未保留時不能改稱零筆；接續要重新核对 exact successful execution 及 scoped 唯一 isolation marker。

Worker recipe、完整 executable inputs、profile、resource plan、template、numeric credentials 均須以 source bytes 和封存原圖核對相等。PAUSED failed baseline 是新的 provider readback，不是 READY，不聲稱 quiescence 或 DB admission，不用舊 READY etag／generation 代替現在狀態。Producer 雙讀回目前 normal Job、PAUSED Scheduler、Secret metadata、IAM 及固定 execution inventory，核對現行 RELEASED serving app 與 retained prior READY worker 的不同 source binding。consumer 解析 immutable provider body，不能接受僅自述 hash。任何 source、policy、metadata、身分、active／unknown execution、額外 execution 或 serving drift 在 lifecycle write 前拒絕。

新的 pause 執行一個 request-bound normal drain，以新的完成時間維持原 freshness gate；舊成功 normal recovery 不宣稱本次 fresh empty。新的 bootstrap 以 create-only intent 核對 guarded normal-to-selftest PATCH，沿用既有 successful selftest execution 的 isolation-only proof，不另送 selftest run。後續 full descriptor 綁定新的 source／association／pause／bootstrap／preflight 與原 finite proof。已成功 activation 的圖作未來歷史 origin 時只核對封存圖；live PAUSED guard 只在本次 producer 和 mutation boundaries 使用。

相同 immutable input replay 與未知提交先讀回並核對 bytes／hash／generation／provider state，不重送 PATCH、run 或 object POST。失敗保留 recovery-required 與既有 owner recovery 路徑；不手動 resume，不跳過 actual drain、selftest isolation、own static recovery、MANUAL0 fence、writer census、085 或 owner activation gates。

本節為 source implementation contract，Production 接續與兩個 RD fixture 驗收尚未完成。詳細 Production input／body／receipt／log 保存在 private bucket 及私下本地 output，不進 public repo；部分本地 output 目前是 untracked，並非 ignored，必須 explicit-path stage，不能 blanket add。先前文件中 ignored output 的概括描述不適用目前這些路徑。

## Sealed source media read continuation（2026-10-12）

DEV-121 corrective owner cycle僅重讀同一經metadata驗證的numeric generation來源檔，最多兩次media GET，單次60秒且不越過原context／absolute deadline。metadata單次；只有明確的request timeout或指定transport reset可重讀，必須丟棄partial bytes、cancel原reader並對新完整內容驗size／CRC／SHA及256MiB。HTTP拒絕、內容不符、未知error及整體期限耗盡立即拒絕。原context／depth與source／graph guards不變，domain拒絕維持原message並提供同code。此規則不產生build／release／DB admission／quiescence權限，不改發布順序或identity／revocation／role規則；完成舊artifact不等於本次source-bound receipt已產生。

### MANUAL0 scaling mode boundary (2026-10-12)

The fence operator sends exactly the MANUAL0 mode/count, not automatic min/max values that the provider omits in manual mode. The durable submission retains the complete original automatic baseline for exact recovery. No normalization may waive a nonzero manual count, UID/etag/generation, traffic/template drift, source authority, monotonic drain or fence hash. This correction does not authorize migration or activation without their existing guards. Generic local evidence: [MANUAL0 readback correction](../qa/DEV-121-manual-fence-readback-local-2026-10-12.md); Production wire evidence remains private.


### Completed FAILED DAILY checkpoint handoff（2026-10-12）

僅 ordinary FAILED DAILY reuse input 可額外攜 completedFailedDailyCheckpointRef，值為 immutable own-bucket full descriptor；沒有原三-ref failedDailyContinuation、PAUSED_APP_REPAIR、FIRST 或 program-only 路徑不得使用。resource readback 必須攜同一 ref，association 的 immutable request/input 綁定它，不重寫既有收據或增加 caller 指定 execution allowlist。

Consumer 沿 opaque context 的 transition、depth／cycle／hash guards 解析 native readWorkerDescriptor 與 readWorkerFullEvidence。checkpoint 必須為完整 REUSE_VERIFIED／FAILED DAILY 圖，綁相同 original failure、prior READY activation、worker executable manifest、image、numeric credentials、來源 archive／request／resource proof。native full join 逐項證明 normal drain request window、模板、actor、successful terminal、marker 與時間鏈；只有它推導的唯一 drain 才加到精確 execution 集合。累積 checkpoint 必須逐層驗證，舊 ref 不能代替較新完成圖、不可接受重複或未知執行。

新 association 前目前 normal Job、PAUSED Scheduler、IAM、Secret metadata 及完整 execution inventory 雙讀回相符；每份封存 provider inventory 對 checkpoint execution 的 successful terminal、template 與時間投影也必須精確相符。歷史 replay 用 immutable captured bodies，不詢問已改變的現在狀態。checkpoint 的完成時間必須早於本次觀察；它不供目前 DB admission，也不免除下一次 source 的 fresh drain／preflight／bootstrap／full descriptor。保留原 selftest isolation-only reuse、零額外 selftest run 和所有 release／migration／traffic gates。

### Finite operation and incomplete FAILED DAILY pause history（2026-10-12）

原生 finite request 的 source／archive／actor／Job／template／baseline／30秒 upper window／原 deadline 不變。有 immutable native operation latch 時，先證其 requestRef／hash 與固定 own operation scope；native POST 的 typed Execution metadata 與實際 execution 的 name／UID／creator／createTime／template 精確相符後，使用直接 operation binding 取代獨立 client/provider clock 的 lower-bound 比較。成功 execution 與 receipt replay仍要求 terminal／template／original deadline，完整 operation body與verified latch留在immutable receipt。舊未封存metadata／name-only路径不取得新權限，仍以原嚴格時間窗核對；不接受 caller指定execution allowlist。

只有 ordinary failed v1 reuse可帶partialFailedDailyPauseInputRef；保持原三-ref failedDailyContinuation與completedFailedDailyCheckpointRef語義。此ref指向原 sealed incomplete DAILY_DB_VERIFIED pause input，consumer用 opaque context核對原descriptor／association／completed ancestor／recipe／prior activation／request baseline／原window與deadline及固定suffix operation latch。完整 operation done/success與精確provider execution readback只證明歷史已知工作，不是completed pause、READY、fresh proof或DB admission。其raw GET bodies在既有resource proof封存，歷史驗證完整replay、零新live請求。禁止補造舊finite或paused PASS、延長原deadline、重送舊run、把partial混成full checkpoint。

下一source仍要double PAUSED normal Job／IAM／numeric Secret metadata／exact all-terminal inventory，再執行唯一fresh normal drain、原isolation-only proof及native完整preflight/bootstrap/full descriptor。每個繼承partial execution另保留精確successful execution/template/time投影並在每份provider inventory核對。未知／額外／active／篡改／source衝突／cycle／hash conflict／depth超限在publication或lifecycle effect前拒絕；不新增Secret、IAM、schema或cleanup authority。

Pause producer 在最後的無active execution讀回完成後只捕捉一次quiescenceCompletedAt，並同時用於paused receipt的observedAt；避免argument evaluation的兩次取時反序。所有execution／marker／terminal／proof／quiescence／paused／bootstrap時間守門保持不變。


### DEV-121 partial pause envelope transition accounting — 2026-10-12

A sealed partial pause input and its descriptor are metadata envelopes of the same source binding. Both remain in the same opaque evidence root and full ancestor/hash registry with transition=false. The resolver still validates the descriptor source/profile and exact association source/archive/profile/plan equality, source lock, original artifact and provider evidence. Real worker associations and serving-source capsules retain true transitions and the depth ceiling remains eight. No context reset, ancestry removal or ninth association admission is permitted. A descriptor may be read and source-checked before rejection at its association edge; no provider lifecycle mutation follows that refusal.

Before a failed-mode association is published, resource proof must replay under the exact future association URI and hash of its immutable LF-terminated canonical wire bytes, consuming its true source transition in the current root. This validation uses the same child ancestry as the later consumer and must not mint a different root or publish association authority after depth refusal. Sealed supporting bodies may already exist, but no association or dependent descriptor may attest a rejected graph.

The full producer regression supplies four declared outer source edges and the real sealed partial-history graph: prepublication validation and published-association resolution must complete without lifecycle writes; the producer retains its live read-only security/current-resource observations. The independent sealed consumer replay must make no new provider read. A fifth true outer edge must reject at the unchanged guard before association authority publication. Standalone metadata remainder and descriptor ancestor-cycle checks remain required. Synthetic padding is a budget boundary test and does not claim to reconstruct the complete Production ref path. Production acceptance remains a separate native source-bound release gate.


### Immutable operation inputs and receipt replay — 2026-10-12

Reuse only hash-pinned immutable receipt bytes inside the existing opaque observation. Validate the ref and bucket/prefix on every call, retain all ancestry/hash/cycle/depth/schema/source joins, and return independently parsed data and metadata copies. Private adapter memo identities are not serialized authority. A closed root or new observation cannot borrow the old bytes; rejected bytes/JSON do not enter the memo. Do not memoize mutable named objects or live provider, IAM, Secret or source archive generation/CRC observations.

Fixed-commit Git blobs may be reused only after each path/revision scope check, with independent Buffer results. HEAD, dirty state, tree and canonical archive verification remain fresh. Completed builds retain their original source/digest/provenance; no cache is release authority. Partial publication followed by expiry remains incomplete and must be read back before any next attempt; never extend an expired input or manufacture missing receipts.

The retry current-check excludes the private admittedFailed runtime graph, matching the first-publication exclusion. All durable failure/source/baseline references, current provider checks and consumer validations remain mandatory. This corrective cycle grants no additional account, schema, credential, IAM, cleanup, external-effect or sibling-project authority.

Observation rejection diagnostics may record numeric clock readings and fixed reason flags only. The nonfinite, wall regression, wall expiry, monotonic regression and monotonic expiry predicates, ten-minute limit, permanent root closure and memo/admission clearing remain unchanged. Diagnostic evidence never renews an expired operation or grants release authority.

### Native worker receipt consumer scope — 2026-10-12

The native worker owner must reuse the existing hash-pinned receipt read adapter inside its already-bounded opaque observation. This reuses bytes, not a validation result: all semantic graph traversals, source/actor joins, cycle/hash/depth and expiry checks remain mandatory. New worker observations reauthenticate bytes; provider requests and live state reads remain fresh. Public worker guard methods must enter that scope. This does not establish a cache across the whole owner stage or reset/extend an observation or intent deadline. Existing repair-stage-basis reads keep their separate observations. Retain original failed attempts and recover availability through the exact existing fence baseline before a source corrective release.


### Completed checkpoint envelope source-transition accounting — 2026-10-12

A completed full descriptor is a metadata envelope of its resolved worker association, like the full descriptor in readOrigin. Traverse it with transition=false while retaining its node in the same opaque root's ancestry/hash registry. readWorkerDescriptor, exact association source/archive/profile/plan equality and admitted source lock remain mandatory; the actual association still uses transition=true. Serving-source capsules, true associations, prepublication prospective association, eight-transition ceiling, historyDepth, source admission and all clock/deadline guards remain unchanged. This is not a checkpoint-cut, context reset or trust in a PASS label: every historical layer and execution is reconstructed.

The genuine cumulative regression exercises the native producer, independent sealed consumer, fresh drain and complete bootstrap for eight actual association transitions. A ninth real association refuses before association/dependent-descriptor authority or lifecycle effects. Latest full checkpoint carries inherited partial history without reintroducing stale partial input; missing/unknown executions, source/archive/lock mismatch, metadata ancestor cycle and same-URI hash conflict remain refusals. Remaining-budget padding cases now use four/five producer outer edges and five/six metadata outer edges; the earlier three/four and four/five denominators are historical to the old extra checkpoint-envelope count. Production history replay is private, read-only support and never current release/migration admission.


### Synthetic worker graph clock isolation — 2026-10-13

The worker-artifact-reuse synthetic tests may use a context-owned advancing monotonic-derived wall clock to isolate graph assertions from host wall corrections. Their transport clock must use the same fixture time and expiry waits must advance normally. This does not cover independent wall regression/expiry; dedicated owner-proof and owner-release tests must retain native strict clock-fault injection and context/no-side-effect assertions. No Production clock, predicate, observation limit or release admission changes are permitted by this test-only correction.

<a id="native-history-basis-v1"></a>

## Native history evidence basis v1 — 2026-10-13

Status: HUMAN_APPROVED_DIRECTION / CONTRACT_INDEPENDENT_QC_PASS (P0=0/P1=0) / IMPLEMENTED_CANDIDATE / LOCAL_OWNER_QC_PASS / PROTECTED_RELEASE_PENDING / NOT_DEPLOYED. This is the prospective replacement for the decision-required proposal in the existing finite-operation QA record, under AI-PDM DEV-121#rd-capabilities. The human explicitly approved completing this contract and safety verification, then continuing the existing protected release. It grants no additional project, resource, account, Secret, IAM, notification or Production-data cleanup scope.

### Problem and explicit trust boundary

The current failed DAILY history has a real eight-transition predecessor path. Adding the intended current association produces a ninth transition and must still fail under the existing unqualified traversal. Metadata accounting and immutable-byte memo cannot remove a real source edge. v1 introduces one explicit, native-qualified cut: the complete predecessor qualification path remains at most eight transitions, and the current path after consuming its qualified frontier remains at most eight. These are two separately checked paths in the SAME opaque observation, not a claim that the old whole-ancestry bound is unchanged. There is no ancestor/root reset, new clock, raised legacy ceiling, forged PASS or renewed historical deadline. v1 cannot qualify a history containing another native basis.

### Closed artifact and fixed native qualification

A new immutable `aipdm.openswx-history-basis.v1` contains only: owner/target/schema/purpose, issuer source-lock and source-archive refs, a hash of the reviewed native qualifier executable closure, predecessor reuse-input and native reuse-request refs, predecessor failed-resource-readback ref, predecessor current-manifest and security-readback refs, derived historical-facts hash, complete derived semantic-closure hash, and qualification observation times. It is a proposed input, never a bearer authorization. The original objects remain immutable and available. Its predecessor must be an expired ordinary FAILED DAILY v1 input with a completed full checkpoint and optional original partial pause; repair, program-only, FIRST, unclosed/active writer and basis-of-basis inputs refuse. The raw sealed resource proof is mandatory; a caller-supplied execution list or facts object is not accepted.

The predecessor request URI is derived from its original receiptId and exact input-ref SHA using the existing native attempt prefix. Its strict schema, request.inputRef, source/archive/actor/prior bindings must match that exact predecessor input. The resource/current-manifest/security refs must be verified under the same immutable attempt prefix and source binding. The original native ordering is preserved: resource observation completes before the producer saves its request; all recorded observation/request times must satisfy the native validators and remain within the original attempt deadline. No newly invented request-before-observation requirement, timestamp rewrite or deadline extension is permitted. A native attempt that sealed its request and complete raw proof but did not publish an association may qualify from those original objects; an invented association, guessed name or merely similar same-source failure cannot bind the attempt.

The fixed native qualifier reuses the existing readOrigin, failed continuation, completed checkpoint, partial pause/restore, failed resource collector replay, source-lock/archive, recipe/manifest and security validators. At root depth zero, before entering the new association/capsule ancestry, it fully replays that predecessor and its captured provider bodies. It authenticates the predecessor source/tree/archive and exact profile/plan/image/build/provenance/SBOM/numeric credential identities, request/operation/terminal timing, every known execution and restoration pair. Legacy historical deadlines may be read as history but must be expired; they are never extended. The legacy source reader retains its current nine-source maximum; issuer-source qualification is a separately fixed current-source reader, not a way to admit arbitrary historical revisions.

Issuer qualification requires the same clean, reviewed official protected source freeze used by the owner release, an authenticated exact source archive and the native qualifier executable-input hashes from that source. Every consumer observation repeats native predecessor qualification and compares both derived hashes and every explicit binding. A hash, PASS, actor string, source lock alone or caller callback does not mint qualification. Historical security evidence is replayed for artifact provenance; it does not replace current vulnerability policy/readback.

### Observation-private capability and semantic closure

The same opaque root limits cumulative immutable-byte memo entries to 512 MiB, in addition to the 4096-row semantic closure and unchanged 256 MiB archive limit. Identical memo keys consume the budget once; another URI/generation key consumes its actual buffer size. Exceeding the budget permanently closes and clears the root before storing/copying the excess bytes. It cannot evict history and retry, enlarge the budget, or mint another root inside the observation. Peak process RSS also includes archive parsing and caller fixture/provider buffers and must be recorded separately.


Only the fixed native qualification pipeline may install a capability in an evidence root's private WeakMap-backed state. It binds the exact basis URI/SHA, issuer, predecessor input/resource/manifests/security, target/profile/plan/image/original failure/prior activation, checkpoint and partial refs, derived execution/restore facts, and the actually traversed semantic closure. A successor source that encounters an immutable completed v4 checkpoint whose basis belongs to the checkpoint source may re-run that same fixed native qualifier in a clean isolated capability/memo state. Only after the hash-pinned checkpoint descriptor has been re-read and matched byte-for-byte, including its exact historical source revision, may the successor's fixed reader create a reader scoped to that checkpoint revision. Historical executable reads use that exact historical reader. The issuer archive comparison must first assert the successor current checkout through the successor reader, then read only the exact checkpoint revision through the historical reader's scoped immutable-archive method; it must never call the historical reader's current-checkout archive closure or let that reader assert current HEAD. The isolated state inherits the active successor root's original wall start, monotonic start, expiry and last-wall watermark; it never receives a fresh ten-minute window. It may then graft only the opaque verified capability into the successor's existing root after joining every closure object against the successor root's URI/SHA registry and active ancestors. The successor source never becomes the old basis issuer. Memo/closure/archive limits and native source checks remain unchanged; the isolated state is closed and cleared after the graft and cannot export mutable graph state. No public setter, caller-provided validator, serialized handle or already-verified-facts API is permitted. No mutable internal graph/context/callee is serialized as facts.

Closure collection happens on every semantic descent/leaf/source/archive admission, including memo hits, fixed named-object readbacks and authenticated archive generation/CRC; it is not the set of physical GETs or a caller ref list. It includes exact ref hashes and source-file hashes read by native validators, has a finite 4,096-entry ceiling, and is deterministically sorted. Qualification cannot include the proposed basis itself, a prospective new association, or any native-basis descriptor/association/input. The original root URI-to-SHA registry remains common to both paths. Every capability use checks its closure against active ancestors to reject cross-cut cycles and checks all frontier/input/profile/image/recipe/failure bindings. All lookups recheck the original strict wall/monotonic ten-minute clock and closed-root state. Returned historical projections are independent copies. New roots, expired/closed roots and incomplete/failed qualification have no capability.

Only the completed-checkpoint and optional partial-pause historical projections can be consumed at this cut. The consumer starts from its independently validated original failed continuation and merges the exact native-derived historical execution/template/restore projection. It never imports a serialized admittedFailed graph, graphContext, DB-admission proof, fresh quiescence or current permissions. The original failed continuation and artifact origin remain independently validated normally.

### Producer/consumer and entrypoint binding

Ordinary reuse input v3, request v3, association v3 and descriptor v4 explicitly carry the same `historyBasisRef`; old v1 ordinary and v2 repair contracts remain unchanged. v4 is ordinary FAILED DAILY only. The closed validators reject orphaned or mismatched basis refs and all repair/program-only/FIRST uses. Full bootstrap publication propagates the ref through the same-source descriptor; it may not silently downgrade to an old descriptor. Historical resource proofs keep their original schemas; the current association/request/input/descriptor binding supplies the basis identity, not a self-authorizing flag in the provider proof.

Top-level native artifact reuse, bootstrap pause/bootstrap operations, worker owner scoped operations and AI-PDM owner observation discover an explicit current-source basis at root depth zero and run the fixed qualification BEFORE descending into current-source evidence. The only nested discovery exception is an exact completed v4 checkpoint reached through a validated FAILED DAILY association: its immutable descriptor supplies the old basis ref and issuer source, the fixed qualifier runs in a separate clean root, and the verified closure is joined back before the checkpoint becomes active ancestry. Any other nested discovery, missing capability, issuer substitution, closure/ancestor overlap or URI/hash conflict fails closed. readWorkerDescriptor/readWorkerFullEvidence/resolveWorkerArtifact, completed and partial readers, readOrigin, failed full joins and owner source observations all preserve this binding. Fixed discovery reads only the submitted intent/input/descriptor and its exact association/request; it performs no generic graph search, root promotion or caller-driven ancestor skip. Tests must cover each real public ingress, including successor producer output resolved in a later independent root.

Publication uses the existing own-bucket create-only JSON protocol, exact canonical wire hash and unknown-outcome readback fence. Basis qualification/publication performs no Job/Scheduler/service/Secret/IAM/database/traffic mutation and submits no image build. A subsequent new association must still validate its exact prospective URI/wire hash before authority publication. Retry with identical immutable inputs reads back the same basis/association and never repeats unknown POST or historical runs. A new source attempt may reuse valid immutable images only after current executable equality and provider security checks; changed release-tool inputs retain the existing tool-image rotation gate.

### Current checks and acceptance

Current source freeze, actor/identity, absolute intent deadline, Job templates/ETag/generation, PAUSED Scheduler, enabled numeric Secret metadata, exact IAM, current vulnerability policy and complete all-terminal execution inventory are still checked at their existing boundaries, including double captures. The new pause still needs one fresh normal drain, existing selftest isolation proof and complete native bootstrap/preflight/full-descriptor join. Writer fence/census, migration 085, candidate, rollback, canonical traffic and finalization gates are unchanged. A historical execution/restore is never current DB admission.

Required synthetic RED: a mixed real worker/serving predecessor passes at eight but the unqualified prospective ninth association refuses before authority/lifecycle effects. GREEN: independently replayed v1 basis permits only the intended next source through native producer, separate sealed consumer, fresh drain and complete bootstrap/owner ingress. A second GREEN must carry the completed v4 checkpoint into a successor source, publish its descriptor, and resolve that descriptor from a later independent root without changing the old issuer or causing a lifecycle mutation. It must prove that the successor current reader directly rejects the historical executable, the exact checkpoint revision opens exactly one historical reader only after descriptor-byte validation, historical `assertCurrentFrozen` cannot replace the successor current checkout assertion, the historical current-checkout archive closure is never called, the exact historical immutable archive is used, and expiration of the outer observation during that handoff stops the isolated replay under the original deadline. Descriptor mismatch must refuse before creating a historical reader. Refusals cover forged/serialized/caller-supplied capability; wrong issuer/source/archive/executable closure/image/profile/plan/credential; omitted/unknown execution; corrupt/incomplete restore or live old writer; incomplete closure, closure limit, cross-cut cycle/hash conflict, stale current IAM/Secret/inventory, strict wall/monotonic expiry, unauthorized nested qualification, basis-of-basis, orphaned refs, unauthorized mode and unknown publication outcomes. Unqualified ninth paths retain refusal.

Before protected source publication run affected synthetic/producer/consumer/owner-proof regressions, independent final-byte QC, continuous/native QC, abort regression, DB boundary, application typecheck and isolated build. Actual fixed read-only predecessor replay must fit the unchanged ten-minute qualification observation and original legacy source/depth guards before a paid release attempt. The partial positive attempt5 lasted 441,897 ms across multiple native roots before refusing the downstream restore reader; this is aggregate synthetic-test time, not a single qualification measurement or efficiency PASS. Final ingress and Production timing remain unverified. Migration/deploy/traffic, the two RD test accounts, Dani/Peter human-reported normal login/reload, delayed Google completion, browser policy synchronization and the FK-blocked historical parent remain separately reported.

#### Exact v1 wire and native projection contract

All objects below use exact key sets; unknown/missing keys refuse. A ref is exactly `{uri,sha256}` under the existing own-bucket immutable policy. Nullability is explicit, not an omitted field. Basis keys are: `schemaVersion,ownerApplicationId,purpose,target,qualificationInputRef,issuerSourceLockRef,issuerSourceObjectRef,qualifierSourceTreeSha256,predecessorInputRef,predecessorRequestRef,predecessorResourceReadbackRef,predecessorCurrentManifestRef,predecessorSecurityReadbackRef,historicalFactsSha256,semanticClosureSha256,observationStartedAt,observationCompletedAt`. Fixed constants: schema `aipdm.openswx-history-basis.v1`, owner `ai-pdm`, purpose `QUALIFIED_FAILED_DAILY_HISTORY`; target is exactly `{projectId,location,jobId}` and matches the fixed worker profile. `qualifierSourceTreeSha256` is the full reviewed issuer Git tree manifest hash, covering the native qualifier and its complete executable closure rather than a caller-selected path subset. The actual qualifier's checked-in executable bytes must agree with the issuer freeze/archive; source-tree hash alone is not proof of execution or predecessor validity.

Semantic closure is a canonical sorted/deduplicated array of two closed row variants: object `{kind:'object',uri,sha256,generation,crc32c,sourceRevision}` (last three are exact authenticated metadata or null where that object reader does not supply them), and source blob `{kind:'source_blob',sourceRevision,path,sha256}`. A repeated identical row deduplicates; conflicting hashes or incompatible non-null metadata for one identity refuse. Repeated object rows merge null-to-authenticated metadata monotonically; sorting/hashing happens after this deterministic merge, independent of read order. Rows come from the native traversal, including named objects and memo hits, never from the basis input. Total unique rows are at most 4096. Sorting is by canonical row bytes, and the closure hash is SHA256 of canonical JSON. Original source/archive generation/CRC checks remain mandatory independently of the summary rows.

Historical facts have exactly `target,frontier,history`. Target is exactly `projectId,location,jobId,readerServiceAccount,schedulerId,dispatchServiceAccount,workerProfileSha256,resourcePlanHash,image,numericCredentials`; numericCredentials has exactly `token,registry`. Frontier has exactly `priorActivationRef,failedDailyContinuation,completedCheckpointRef,partialPauseInputRef`; failedDailyContinuation keeps its original closed three-ref shape and partialPauseInputRef is ref or null. History has exactly `expectedExecutionNames,completedExecutions,partialExecutions,completedCheckpointObservedAt,currentTemplateMode,currentJobRestorationRef,partialRequestRef,partialOperationRef,partialDeadlineAt`. Optional historical values are null; mode is NORMAL or SELFTEST. Execution projection keys are exactly `name,uid,creator,createTime,completionTime,succeededCount,templateSha256,bodySha256`; uid/creator may be null only when the existing authenticated native historical execution did not carry them. The exact full sealed execution body and existing mandatory terminal/source/template/time guards remain validated; bodySha256 binds every field, including fields not represented in the display projection. Execution arrays and expected names are sorted by canonical execution name, without duplicates.

The serialized basis contains only these facts/closure hashes, not the arrays themselves. qualificationInputRef binds the exact original producer input, allowing every consumer to repeat the identical fixed replay and derive the same closure; that original qualification deadline is historical only in later observations. Consumers recompute them from the entire original native graph. Only a same-root capability retains independently copied native `expectedExecutionNames,completedCheckpointExecutions,completedCheckpointObservedAt,completedCheckpointRef,currentTemplateMode,currentJobRestoration,partialPauseExecutions,partialPause` projections. This is a fixed allowlist assembled field by field; it is not a spread/clone of admittedFailed with selected fields deleted. Restoration and partial request rows remain their fully native-validated immutable rows. No graphContext, function/callee, current actor claim, live permissions, DB admission or quiescence field may enter the capability projection.

The fixed native producer entry is `scripts/dev122-openswx-history-basis.mjs --input-ref=<own URI> --input-sha256=<exact SHA256>`, backed by the fixed domain qualifier in worker-artifact-reuse and private evidence-root capability storage in owner-release-proof. The closed producer input is `schemaVersion,receiptId,sourceLockRef,currentSourceObjectRef,deadlineAt,predecessorInputRef,predecessorRequestRef,predecessorResourceReadbackRef,predecessorCurrentManifestRef,predecessorSecurityReadbackRef`, schema `aipdm.openswx-history-basis-input.v1`. Its new deadline is at most ten minutes and applies only to this qualification operation. Basis URI is exactly `${workerProfile.receiptRoot}/${receiptId}-${inputRef.sha256.slice(0,16)}-history-basis.json`; the original predecessor attempt root is independently derived by the legacy native rule. No user-selected output URI or alternative validator callback is accepted.

Fixed root discovery inventory: `executeWorkerArtifactReuse`; `executeOpenSwxBootstrap` for ordinary DAILY pause/bootstrap/activate; `createOpenSwxOwnerRelease` scoped callbacks through `resolve`; and `readAiPdmReleaseObservation`/`readAiPdmObservationInputs` before current capsule traversal. For descriptor inputs discovery reads its explicit historyBasisRef plus exact workerBuildRef/request/input join; for capsule inputs it reads only the exact openswxWorkerRef, then that same fixed descriptor chain. The direct public `readWorkerFullEvidence`/`resolveWorkerArtifact` ingress may qualify only when already at root depth zero; at nested depth it must consume an existing same-root capability. Re-entry at root after qualification reuses the same in-memory capability only after all explicit bindings and original clock are rechecked. PAUSED repair/program-only/resource/FIRST entrypoints reject a basis. DAILY pause/bootstrap inputs use closed v2 schemas with historyBasisRef and failedDailyContinuation mandatory, bound exactly to v4 descriptor/association/input; activate derives the binding from the exact sealed capsule descriptor. Old v1 stage inputs remain byte-compatible and may not carry orphaned basis refs.

<a id="native-bootstrap-source-reader-handoff"></a>
## Native bootstrap source-reader handoff — 2026-10-13

The bootstrap, prerequisite and continuous-owner CLIs must pass the complete native `createWorkerGitReader` capability through its lazy source adapter after the first existing `createGitSourceIdentity` admission succeeds. Freeze/current source, historical origin/path/depth admission, Git tree identities and canonical raw archives remain the native methods, with no caller hook or normalization. Historical readers do not bypass current checkout checks. The three CLIs and synthetic real-Git regression use the same native adapter; importing that adapter must not execute a provider operation. Native history-basis and worker reuse success are separate from a fresh pause/drain, full35 bootstrap, protected owner migration/traffic and two-account RD UI acceptance. Preserve unknown submissions and read back immutable results before a new source-bound attempt.

<a id="owner-repair-classification-fast-path"></a>

## Owner repair classification fast-path — 2026-10-14

R23 proved that the ordinary DAILY owner prepare had already completed native history validation before the stage executor opened a second evidence observation solely to decide whether the descriptor was a paused-application repair. Calling the full worker resolver for that predicate replayed the same qualified history and reached the unchanged ten-minute observation limit. The release failed in prepare before build, migration, candidate, traffic or finalize; recovery may restore only the previously captured service scaling baseline.

The stage executor may classify repair state only by invoking the existing authenticated descriptor reader. That reader must still verify the exact AI-PDM full protected workflow, frozen source-bound worker profile, own bucket/prefix and immutable descriptor ref/hash, strict descriptor schema, source revision and execution-purpose match. Classification returns only descriptor ref, schema version, purpose and the result of the existing closed `isPausedAppRepair` predicate. It is not an authorization result, history projection, current-state result or reusable release evidence.

A descriptor classified non-repair may skip only the separate repair-stage-basis branch; the ordinary owner prepare and all of its native history, source, depth, clock, hash/cycle, current provider and release checks remain unchanged. A descriptor classified repair must execute the original full resolver inside the repair observation, then prove the resolved descriptor is still a paused repair and its canonical ref is identical to the classification ref before any repair evidence or lifecycle action. Classification disagreement fails closed. Repair history, migration bundle, current deployment, service, Job/Scheduler, IAM, Secret, inventory, database, traffic and recovery checks are unchanged.

Acceptance requires a synthetic ordinary v4 DAILY descriptor with a history basis to classify non-repair after exactly one authenticated descriptor read and without traversing history, plus a v2 paused repair descriptor to classify repair. Existing repair positive/refusal suites, complete continuous/native QC, abort, database boundary, typecheck and isolated build remain mandatory. Local PASS does not authorize Production; required protected source CI and a fresh source-bound release attempt are separate.


## DEV-024 staging first-login role priority prerequisite - 2026-12-11

ERP pilot 共用測試站的 Jed 原生 PDM 管理任命已發布。真實 SSO 的 Platform authorize／token 通過後，先因 runtime 缺少快照開關而走舊 v4 首次登入；補齊既有 receiver → native reviewer bootstrap → snapshot 流程後，再於 session catalog lock 遭拒。第一個快照候選的 readiness503、原生 bootstrap Job 最低記憶體驗證失敗及後續修正均保留於既有任務收據；未改 readiness、未偽造登入、未新增授權。

Owner READ ONLY execution `erp-pdm-catalog-owner-read-1211-ec2b-q5fpx` 確認 active catalog 為 v7／九角色，role_priority_versions 完全空白。runtime 讀 owner publication 表的42501保留為正常隔離，沒有擴權。新增 `scripts/lib/dev024-staging-role-priority-owner.mjs`，只接受 jenfu_stg、PG17.10、指定環境 marker、實際 staging AI-PDM migrator SESSION_USER 與 exact v7 catalog/hash。只在空表新增一筆測試基線，不新增或修改 users、任命、roles、permissions、catalog 或既有 priority；遇任何其他 active／retired policy 均拒絕。沿用既有預設順序，把已退役 document_admin 的位置對齊目前 published production_planning；九角色集合精確等於 v7。這是本次共享測試基線，不呼叫或放寬 DEV-126 local-only bootstrap。

Plan 使用 READ ONLY；apply 使用 serializable、advisory lock、exact-source guards 與 readback，unknown 結果先獨立讀回。同筆 exact replay為PRESENT且inserted0。這是既有表的owner設定初始化，沒有DDL、migration重寫、runtime owner權限或正式操作。Operator source 與既有3c7db41應用映像分開記錄，不因這個工具宣稱應用已重建。

10項來源守門通過；隔離原生 PG17.10 execution `erp-pdm-priority-qc-1211-ec2b-mjllv` 11/11 PASS，operator SHA `13f2722a53d5cebc0273e517aa99800431be89fc1fcfaa1334b95c5871cf7b86`。測試先重現實際session catalog lock false，驗證唯讀無寫入、錯誤DB／marker／runtime身分、catalog漂移、既有歷史政策拒絕、owner建立、重播、獨立讀回、原lock轉true與無關fixture保留；無VPC／Secret、不連持久DB。持久套用及真人SSO另行驗收，不由來源／隔離PASS推論完成。
