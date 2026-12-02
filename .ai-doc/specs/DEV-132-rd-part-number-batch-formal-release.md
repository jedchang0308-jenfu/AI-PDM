# DEV-132：研發提前領料號與正式圖料同批發布

Status: `UI Baseline Approved / Implementation In Progress / Not Released`
Date: 2026-12-02
Owner: Dev PM
Source ID: `DEV-PDM-RD-PART-NUMBER-BATCH-FORMAL-RELEASE-001`
Related DEV: `DEV-087`、`DEV-090`、`DEV-098`、`DEV-101`、`DEV-113`、`DEV-114`、`DEV-121`、`DEV-129`、`DEV-130`

## 1. 目的與交付邊界

研發以圖號及版次管理設計，不強迫每次設計嘗試先建立料號。需要填入 CAD、研發 BOM 或試製單據時，可提前領取正常料號，保留草稿並反覆沿用。正式圖面發布時，才確認料號與精確圖版的使用基準；同一張圖的製造關聯草稿料號全部納入同批審核。已發布料號的任何業務內容修改，核准前不得改寫既有正式內容。

本任務包含研發獨立建圖、提前領號、正式圖料一次送審與核准。第 13 節保留完整驗收分母，第 14 節記錄已取得的產品證據與剩餘工作。

## 2. 已確認的人類決策

| 題號 | 最終選擇 | 必須實現的行為 |
| --- | --- | --- |
| 前置方向 | 研發免強制料號；正式版須完成對應 | 研發建立、修改、送審及核准不以有無料號作為門檻；正式版送審前須至少有一個有效製造對應料號。 |
| 1 | A | 提前領正常料號，狀態 Draft；首次發布沿用同一編碼，不設另一套研發暫號。 |
| 2 | A＋用途僅警示 | 草稿可用於研發 BOM、試製採購／領料。超出允許用途時警示、允許繼續，不做用途硬阻擋。 |
| 3 | A | 同一筆草稿可持續修改、留用；暫停／未採用不自動作廢、不過期，不回收轉配其他物料。 |
| 4 | A | 從圖號工作區領號時，自動與目前圖號建立製造依據關聯，可從現有矩陣調整。 |
| 5 | B | 正式圖面送審時，所有以該圖為製造依據的 Draft 料號全數納入，不增加逐一勾選流程；參考關聯不納入。 |
| 6 | B（取代先前 A） | 已發布料號的所有業務內容修改都須重新審核，包括品名、文字勘誤及備註，不因影響較小而直接生效。 |

效率原則：能自動帶入的內容沿用現有資料；用途或一般完整性提醒不新增確認視窗。用途警示不放寬公司範圍、帳號權限、唯一編碼、正式送審必要集合或交易一致性。

## 3. 現況與目標差異

以下為文件編寫時本機分支的程式事實，沒有對正式環境即時查證：

| 現行入口／契約 | 已核實現況 | 本任務目標 |
| --- | --- | --- |
| `src/lib/canonical-numbering-create-contract.ts` | 新根號的製造件選項為 `drawing_part`；只有 existing_root 提供 drawing-only 型別。 | 新研發根號也能只建圖號，不製造空白 Part 來滿足舊驗證。 |
| `src/lib/drawing-change-impact.ts`、`src/lib/drawing-revision-work.ts` | 現行進版按 predecessor 判斷 FFF，並從 live 關聯計算料號集合。 | 無已發布受影響料號的純研發，不因空集合強制建立 FFF 或料號；涉及已發布物料時保留影響判定。 |
| `src/lib/pdm-review-package-contract.ts`、`src/lib/pdm-review-package.ts` | envelope 有多個 target，但 decisionBasis 仍以 primary work 為核心；其他對象通常是 context_only。 | 明確保存全部 submitted Draft Part 的核准基準；context_only 不得被順帶發布。 |
| `src/lib/repositories/drawing-revision-work-async-repository.ts` | 圖號正式化更新圖版、檔案及 FFF 替代關係，沒有把關聯 Part 全部首次發布。 | 正式圖版與本次 Draft Part 首次發布在同一業務交易內生效。 |
| `src/lib/repositories/part-change-work-async-repository.ts` | Part 有 first_release、核准前後快照及 Released 寫入邏輯。 | 重用 domain 驗證及正式化責任；批次流程不繞過 Part owner。 |
| `src/lib/repositories/relation-formal-authority-async-repository.ts` | `drawing_part_links` 是目前關聯權威，主要製造關聯最多一個；矩陣儲存立即生效。 | 保留工程關聯操作；另保存核准的精確圖版使用基準，不能以 live 關聯漂移改寫已發布基準。 |
| `src/lib/part-number-matrix-workspace.ts`、附件／預覽維護入口 | 不同內容有各自 writer，部分維護可即時生效。 | 逐 writer 接上 Draft／Released 分界，避免側門改寫已發布業務內容。 |
| `src/lib/pdm-part-preview.ts` | auto 預覽優先 ready 量產來源，其次 active RD ready；不是正式使用基準。 | 明確區分預覽來源與發布基準；顯示研發預覽不代表料號或該圖版已發布。 |

## 4. 範圍

### 4.1 本期包含

- 新研發圖號可獨立建立；研發沒有料號時的建立、檔案、辨識、研發審核及查閱流程。
- 圖號工作區提前領正常料號、自動製造關聯及原子／防重送處理。
- 智慧辨識料號候選與圖料關聯共用選取及已確認歸屬，保留來源證據。
- 草稿直接編輯與長期留用；不因未採用自動作廢或配置給別件物料。
- 正式送審範圍解析、全部製造關聯 Draft Part 的快照、鎖定、核准、退回及發布基準。
- 已發布料號全部業務內容的待審修改與舊正式內容保留。
- 工作台、共用編輯／審核 renderer、提示、相容性及必要正反驗收。

### 4.2 本期不包含

- ERP／採購／庫存系統串接、實際下單／領料；不得聲稱 PDM 已記錄尚未串接的外部使用。
- 新的暫號系統、號碼回收池、自動作廢、外部憑證／IAM 擴權。
- 自動建立整個 CAD 組立的所有子件料號；DEV-129 BOM 仍依原契約辨識與人工確認。
- 正式資料批次回填、歷史審核包改寫、既有未核准草稿自動改成 Released。
- 本次文件工作不授權 migration、產品實作、正式發布或正式資料修復。

## 5. 業務流程與狀態

```mermaid
flowchart TD
  A[只建立研發圖號] --> B[編輯及研發版送審]
  B --> A
  A --> C[需要時提前領正常料號]
  C --> D[Part Draft 與目前圖號自動製造關聯]
  D --> B
  B --> E[透過進版建立正式版工作，沿用相同編輯流程]
  E --> F[解析全部製造關聯與 Draft Part 範圍]
  F --> G[凍結圖版與料號內容後同批送審]
  G -->|退回| E
  G -->|核准| H[正式圖版與本批新料號一起生效]
  H --> I[發布後修改先存工作草稿]
  I --> J[重新審核後更新正式料號內容]
```

- 圖號研發版核准只建立／更新該研發分支的可用版，不自動發布 Part。
- Part 沿用既有 Draft／Released 狀態及 work／review 處理責任，不為本任務新增「已領號」「試製核准」等平行主狀態。
- 有已發布 Part 再改圖：保留原料號、正式版與使用基準；研發過程照常評估 FFF。相容可沿用，confirmed 不相容沿用既有新料號及替代關係契約。
- Draft 改名、調整規格或暫停研發仍是同一 Part identity 的延續；領過號碼不會因時間到或關聯刪除而再配置給另一個 identity。
- 手動刪除／作廢的現有維護責任仍按原契約處理；本工作流不提供「刪後回收再配號」捷徑，不授權清理既有資料。

## 6. 提前領號與用途提醒

### 6.1 領號

- 入口在 Drawing 全頁工作區的既有「圖料關聯」，重用建立編號流程；Part 工作台的獨立建立入口繼續存在。
- 最少輸入沿用公司／根號、品名及製購類型等既有 identity 必要資料；根號與品名可由圖號 context 帶入。材質、表面處理等未知規格可稍後補，不為提前領號增加完整正式規格門檻。
- 領號前可看見將建立的物件與目前圖號；一次提交建立一個 Part Draft 及一條 manufacturing_basis 關係。雙擊、逾時後同 key 重送只能得到原結果；任一寫入失敗不得留下半個命令效果。
- 領號時不改寫 CAD 檔、不自動產生外部採購／領料紀錄、不更換使用者指定公司或根號。
- 選用既有已發布 Part 與「領新料號」是不同動作；既有 Part 不配置新號，也不因關聯研發圖而重新首次發布。

### 6.2 智慧辨識料號與圖料關聯共用選取（2026-12-02 修訂）

- 智慧辨識的「料號」與圖料關聯共用同一份工作草稿及 identity 解析／選取邏輯，不顯示「連結料號」按鈕，也不要求再按一次確認。原始候選文字及來源證據另行保存，人工修正不覆蓋原證據；辨識重跑也不得覆蓋已有人工修正。
- 辨識結果唯一匹配到可操作的同公司／同根號既有料號時，直接帶入該筆草稿關聯；人工輸入／選用完整有效料號後，辨識欄位與矩陣立即雙向同步，不切換分頁、不移動輸入焦點。選取矩陣另一列時，辨識欄位同步顯示該列料號；領號後也直接帶入新號。
- 修改目前列的料號代表替換該列關聯目標，不是更名料號主檔，也不因每次更正累加關聯；其他列不變。目標已在矩陣時合併到既有列，避免重複。清空欄位同步移除該筆工作草稿關聯，保留其他列及料號主檔；有多個料號時僅更新使用者正在操作的那一列，不默認第一筆。
- 雙向同步即時反映工作草稿；持久化仍重用既有儲存／relation owner 與其權限、版本及關聯驗證，不在每個按鍵啟動獨立寫入，也不因點選查看而變更快照。寫入失敗保留待存內容並就地回報，不虛報已儲存；非同步匹配結果須綁定最新輸入與目前列，過期結果不得覆寫後續輸入。
- 找不到、多筆衝突或超出可用範圍時，在欄位就地指出原因，轉由同一選取器處理；不自動建立料號、不照辨識文字指定編碼。需要新料號時仍走「領取料號」及既有配置規則，保留原候選文字作證據。
- 未完成輸入、輸入法組字或匹配尚在處理中，不刪掉原有效關聯或搶走焦點；無法解析的內容留在欄位並就地回報，不能默默當成已套用。移除關聯後重驗屬性歸屬，原候選證據仍保留；正式送審仍須符合必要關聯及完整基準。
- 連結本身不把辨識屬性寫入 Released 料號；屬性仍沿用辨識確認及 Draft／Released 工作／審核分界。送審快照保存當時的候選、證據、確認歸屬與關聯基準；審核面唯讀，不啟動 live 連結。

### 6.3 非阻擋提醒

PDM 已存在的引用、匯出或用途選擇入口，若使用未發布料號作正式用途，於物件／動作旁顯示「料號尚未正式發布」；允許繼續、不新增逐次確認彈窗，也不把狀態假改為 Released。試製內容如有圖版欄位，保存使用者指定的精確圖版，不能暗用最新版。

沒有外部串接時，介面只能說明本系統可知狀態；不得捏造外部試製使用紀錄。用途提醒不授予原本沒有的讀寫權限。

## 7. 正式送審集合與發布語意

### 7.1 送審時計算集合

在同一送審交易內，依目前圖號、同公司／同根號及直接 `primary_manufacturing` 關聯解析集合：

| 料號情況 | 本次處理 |
| --- | --- |
| Draft 且直接以本圖為製造依據 | 全數 submitted，首次發布；不提供任意縮小子集的 checkbox。 |
| Released 且內容未修改 | context_only，沿用既有狀態，保存本次核准的圖版使用基準。 |
| Released 有待審修改 | 不得隨圖號審核偷偷生效；保留原正式內容，沿 Part 自身變更審核。 |
| 只有 reference 關聯 | context_only，不參與本次首次發布。 |
| 其他公司／根號、無效或不存在 identity | 不得納入或用前端 payload 補造。 |

正式送審前至少有一個有效製造對應料號，不能用僅參考關聯滿足此條件。DEV-130 的正式版原檔＋3D＋PDF＋DWG 門檻繼續放在送審交易；工作可先建立、編輯。草稿用途非阻擋提醒不取消正式發行的這兩項必要集合。

資料不完整的一般提醒與無法確定物料 identity／權限／核准基準須分開。不得新增無損失依據的必填欄位；無法確認來源、送審後內容被改寫或跨公司等情形，不能用「僅警示」強行發布。

### 7.2 送審、核准、退回

- 保留既有 package target／cell／bytes 上限；超限不得靜默截斷自動納入集合或擅自改成子集成功，須清楚回報範圍問題。
- 一張正式圖面對應一個批次審核事件，包含圖號 work 及本批所有 Draft Part 的首次發布基準；不為每個 Part 另外開單、排隊核准。
- Draft 有 current work 時，必須凍結送審者確認的 work payload；不能只發布舊 master 而漏掉畫面修改。沒有 work 時可從當前 Draft 建立首次發布基準。
- 已有其他 pending review 的 Part 不得被搶用、改 owner 或默默排除。回報受影響料號，保留準備內容，由既有工作／審核流程解決後重送；不新增跨單鎖定繞過。
- 送審後新增、移除或改動製造關聯，不自動改寫既有批次快照，也不偷偷改變發布數量。核准重驗完整命令基準及集合 fingerprint；不一致時保留資料、要求重新確認／送審。
- 核准在同一 AI-PDM 業務 DB transaction 中，先驗完整批次，再寫圖版、Draft→Released、Part 核准 before／after、使用基準與 terminal receipt。任一必要步驟失敗，整批回復原正式狀態，不允許部分成功後宣稱全部完成。
- 退回一次解鎖本批擁有的工作與首次發布暫態，保留圖檔、料號 identity、已領編碼與使用者內容；不刪料號、不改既有 Released 資料，也不解除其他審核的鎖。
- 冪等重送重用同一 command key／payload；結果不確定先讀回，不能重領號、重建整批審核或重複發布。

### 7.3 精確使用基準

每次正式發布保留公司、Drawing identity／revision ID、Part identity 集合、核准內容 hash、發布用途、時間、actor／review cycle 等可追溯事實。使用者查料號時能打開當次指定圖版；新的 RD work、live 關聯或 preview 變動不能改寫舊基準。

`drawing_part_links` 繼續描述目前工程關聯，不充當某次正式發布的完整歷史。精確圖版／料號基準沿原發布紀錄追加保存，不另造一套主物料身分。替代關係不等於舊料號已作廢或庫存已處置。

## 8. 已發布料號修改：6B

- Draft 編輯直接更新同一草稿；已發布 Part 的所有可管理業務欄位、品名、規格、文字勘誤與備註，先寫 current work，通過 Part 審核後才更新正式值。
- 需盤點屬性、附件清單、自訂預覽設定及關聯等全部 writer。凡改變已發布料號的正式業務內容／使用基準，均不得以維護頁或舊 API 直接生效；改以工作暫存、核准後套用。這是對現有即時維護契約的目標修訂，不可只修正主表欄位而保留繞過入口。
- 純快取刷新、預覽衍生檔重建、解析進度或權限／稽核 metadata 並非料號業務內容更正，不需要另開料號變更單。
- 工程關聯可供研發調整，但已發布的使用基準維持原值，新的正式關聯需在相應 Drawing 發行或 Part 變更審核中確認；不新增獨立 Relation 審核頁。
- 編輯者可繼續儲存草稿，其他正常查閱／匯出入口維持原正式內容；若顯示待審值，必須清楚在編輯／審核 context 內，不得混入目前可用值。
- 多次欄位修改共用一個 current work／一次送審；不每改一格就開一張審核。退回保留修改，取消依既有 lifecycle 清理工作，不改正式資料。

## 9. UI 對應

沿用 `CanonicalDrawingChangeWorkspace`、`CanonicalReviewPackageWorkspace`、`CanonicalReviewTargetWorkspace`、Part 矩陣編輯器及 `CanonicalRelationMatrixSection`／`RelationMatrixTable`。不新增另一套圖料工作台或內容 renderer。

### 9.1 同一流程，必要步驟依版次決定（2026-12-02 修訂）

- 研發版與正式版具有相同操作順序：建立／開啟工作 → 準備圖檔及關聯 → 儲存／送審 → 唯讀審核 → 核准生效。不能把正式版做成另一個獨立 wizard 或僅正式版才有的頁籤。
- 同樣固定 `3D 模型｜2D 圖面｜圖料關聯` 三個分頁，內容位置、欄位操作、選物件、儲存、錯誤定位與返回規則一致。頁首以真實目標版次／處理狀態識別工作，不以另一套模式重排內容。
- 使用同一 requirements／submission controller：研發版要求兩類原檔，料號、PDF、DWG 選配；正式版要求四類檔案及有效製造料號，並自動納入全部製造關聯 Draft Part。差異是本次必須完成哪些步驟及核准效果，不是兩套操作邏輯。
- 正式版統一從既有「進版」功能選擇目標並建立新的 work；編輯工作區底部不另設「建立正式版」入口，不把已核准 RD revision 原地改名為正式版。進版後仍是相同三分頁，正式版可先編輯，要求只在送審邊界檢查。
- 底部沿用現有 `WorkbenchDeleteAction` 的紅框「刪除」按鈕及範圍對話框，維持「儲存／刪除／送審」排列；不藏到省略選單，也不改成沒有範圍確認的「捨棄修改」。可選範圍、權限、影響預覽、不可復原提示及編號結果繼續由既有 lifecycle 契約決定，本提案不新增刪除或號碼回收權限。
- 主動作名稱固定為 `儲存`、`送審`、`核准`、`退回`。禁止僅用 disabled 送審讓人猜原因；執行送審時以相同流程定位第一個缺漏、保留輸入並顯示最短原因，server 同樣重驗。
- 人類可見名稱不使用「同批審核」或「批次審核」。入口沿用 `審核工作台`；清單／圖料區用 `核准範圍` 說明待核准物件。有首次發布料號時主按鈕可精確寫 `核准圖面及 N 個料號`；其餘使用 `核准`。批次是後端交易／快照語意，不必成為另一個 UI 模組。
- 正式送審前就能在圖料關聯看到完整發布集合；審核畫面沿用相同內容位置與唯讀快照，只有具審核資格者出現核准／退回操作。不能等到審核時才揭露發布範圍。
- 無料號 RD 不顯示警告；缺料號的正式送審就地定位到同一矩陣入口。不要以新增說明卡或常駐步驟條解釋流程差異。

### 9.2 各狀態的呈現

| 情境 | 顯示與操作 |
| --- | --- |
| 純研發 | 3D／2D／圖料關聯保持原位置；無料號不出現缺漏紅框。圖料關聯提供「領取料號」與既有選用入口。研發送審不連動發布 Part。 |
| 領號成功 | 矩陣立即出現新料號及製造關係，顯示 Draft／草稿；保留原工作與捲動，不把人送離編輯頁。 |
| 智慧辨識料號 | 唯一有效匹配直接帶入，人工修改後欄位與矩陣即時雙向同步，不顯示連結確認按鈕。只替換目前列、其他列不變；未匹配／衝突就地處理，原證據保留，不自動領號或寫入正式屬性。 |
| 正式版編輯（同一工作區） | 沿既有圖料關聯列出所有直接製造關聯、哪些為首次發布、哪些沿用。檔案不足或沒有有效製造料號時，就地指出原因。 |
| 審核工作台內頁 | 同一快照工作視圖切換 Drawing／Part；Draft 的 submitted 標記與發布數量一致。以「核准範圍」呈現；按鈕可用「核准圖面及 N 個料號」，N 只計本次首次發布，不計參考／未修改 Released。 |
| 發布結果 | 圖號工作台保持同分支一列、目前可用版與進行中版並列；Part 工作台顯示 Released 與精確適用圖版。待審數由 server 更新，不以瀏覽器自行扣數推測。 |
| 已發布 Part 編輯 | 進頁建立／讀取 existing current work；所有欄位同一審核規則，操作列儲存／送審。查閱面仍開原正式資料。 |
| 用途提醒 | 在受影響料號或使用動作旁簡短警示，可繼續；不新增說明卡、教學彈窗或第二個狀態權威。 |

最新精簡互動示意為 `output/design/rd-part-release/quiet-ui/proposal.html`；2026-12-02 使用者回覆「同意此版，請寫進開發文件」，確認上一輪即時雙向同步修訂後的設計。第 6.2、9.1～9.3 節為定案 UI 契約，六項業務選擇仍以第 2 節為準。示意中的模擬資料、自動填值及測試操作不構成新的產品規則或產品驗收證據。

<a id="approved-ui-baseline"></a>

### 9.3 已確認 UI 基準與實作交接（2026-12-02）

本次確認沿用來源修訂 `27762999f` 已記錄的互動規則，不開另一份提案、不新增 DEV。RD 依下表及第 6.2 節實作，不再要求使用者重選已定案項目。

| 定案項目 | 必須保留的行為／結構 |
| --- | --- |
| 工作區骨架 | 全頁工作區涵蓋原左側導覽；左側為主要內容，右側為目前物件欄位／檔案／辨識。頁首左側為返回與 `3D 模型｜2D 圖面｜圖料關聯`，右側為品名、圖號與版次。 |
| 研發／正式一致 | 固定相同三分頁、元件及儲存／送審流程，只由目標版次決定必要步驟。正式版只由既有「進版」建立，不增加「正式發行準備」分頁或編輯頁底部的「建立正式版」。 |
| 料號欄位共用 | 料號編輯與圖料關聯重用同一欄位 renderer、驗證及工作模型；同一筆料號在兩處操作應讀寫同一工作資料，不能複製成各自持久化的表單。審核以相同 renderer 的唯讀模式呈現。 |
| 辨識立即雙向同步 | 唯一有效的既有料號直接帶入；人工修改、矩陣選用與領號後立即雙向同步，不加「連結料號」確認。替換／合併目前列，保留其他列與來源證據；工作草稿同步不等於正式值已發布。 |
| 編輯操作列 | 沿用現有 `儲存／刪除／送審` 順序、紅框刪除鈕及範圍確認；不改藏到更多選單。料號內容仍按 Draft／Released 分界處理，並沿用未儲存離開保護。 |
| 審核與範圍 | 使用 `審核工作台`、`核准範圍`、`核准圖面及 N 個料號`；送審前即能看見完整範圍。審核讀凍結快照，顯示核准／退回，不開另一套可編輯資料。 |
| 介面降噪 | 以選取列、欄位狀態及就地回饋表達操作結果；不新增常駐教學、步驟條、摘要卡或沒有獨立狀態／互動的外框。研發無料號不警告，草稿超出用途僅警示。 |

- **可由 RD 決定**：元件抽取、精確 DTO／schema、匹配與防競態實作、token／間距及窄版調整；須保留以上資訊順序、動作位置、同源資料與第 6.2 節語意。工程設計凍結依第 10、12 節執行，不把 UI 同意誤記為 schema／API 已完成。
- **需回送的變更**：要改已確認的領號／審核效果、增加阻擋、改為第二次連結確認、取消雙向同步，或更動正式資料／外部系統責任時，只釐清受影響部分；不因工程細節要求重做整輪產品選擇。
- **示意與證據邊界**：`output/design/rd-part-release/quiet-ui/` 是本機示意，未隨 Git 追蹤；接手時以本文件可獨立讀取的表格與互動契約為準。展示情境下拉選單不是產品分頁；示意中尚未接預檢的永久刪除選項不能替代實際 lifecycle 權限。初版 `output/design/rd-part-release/proposal.html` 僅留歷史參考，不得覆蓋本節。23 項原型檢查只證明模擬互動，產品驗收仍為第 13 節的 25 項條件。

## 10. 工程交接與相容性

### 10.1 修改責任與入口

| 責任 | 首要程式／契約 |
| --- | --- |
| 純 Drawing 建立、提前 Part 領號及關聯 | `src/lib/canonical-numbering-create-contract.ts`、`src/components/canonical-numbering-create-form.tsx`、既有建立編號 API／owner、relation-formal-authority repository |
| RD optional Part／FFF 分界 | `src/lib/drawing-change-impact.ts`、`src/lib/drawing-revision-work.ts`、`drawing-revision-work-async-repository.ts` |
| 辨識料號與關聯選取 | `drawing-recognition-workspace-panel.tsx`、`canonical-drawing-change-workspace.tsx` 及既有 relation owner；共用 identity 選取、歸屬重驗與 readonly snapshot，不新增識別文字直接建號 writer |
| 批次 submitted target、basis、讀檔 | `src/lib/pdm-review-package-contract.ts`、`src/lib/pdm-review-package.ts`、`src/lib/pdm-principal-review-target.ts`、review-request／target／decision／review_package file APIs |
| Part 工作與發布 | `src/lib/part-change-work.ts`、`src/lib/part-number-matrix-workspace.ts`、`src/lib/repositories/part-change-work-async-repository.ts` 及全部正式料號 mutation routes |
| UI 及工作台 | 上節 shared renderers、`canonical-pdm-workbench.tsx`、`canonical-workbench-drawer.tsx`、Part matrix、sidebar pending count |

### 10.2 API 與資料要求

- 既有建立與 decision owner 仍是單一入口；不得從 browser 逐筆呼叫多個首次發布命令來模擬原子批次。精確 endpoint／DTO 欄位由 RD 在工程設計凍結並新增契約測試，本文件不虛構已存在的 API。
- 新批次 envelope 必須能為每個 submitted target 保存自己的 payload、work row version、lifecycle basis 及 scope fingerprint。單一 primary `decisionBasis.hash` 不能代替其他 submitted Part 的核准基準。
- 使用新的版本化 batch evidence；新 reader 同時讀取既有 v1／v2 與新格式，舊 pending request 維持原 scope，不把 context_only Part 升成 submitted，不重寫 snapshot hash。所有寫入 revision 支援後，才可啟用新 writer。
- 新增持久化發布基準／pending 內容所需 schema 時，只能用新的 forward-only migration，限 `ai_pdm_core`／`ai_pdm_contract`；migration 編號由實作時最新索引配置，不修改已套用檔案。
- 對不存在 Part 的 RD，放寬 create／list／preview／recognition／review projector 的舊隱含假設；禁止建立 dummy Part、假料號、跨公司補資料或 browser join 修補。
- 不大量回填歷史。舊資料無精確 Part 圖版發布紀錄時，顯示可辨識的來源／未記錄狀態，不猜成「已核准最新版」。

### 10.3 權限與防競態

- 提前領號同時驗現有建立 Part 與修改該根號關聯的授權；不得因有 Drawing edit 就自行提升其他能力。
- 批次審核者須具備本次圖版發行及每個 submitted Part 首次發布的既有能力與資源範圍。共用待審不代表所有 Part 資料可見或任何人能核准。
- Snapshot read、file membership、company／root boundary、session revoke 與 server command guard 維持原契約；用途警示不替代或放寬這些檢查。
- 固定鎖定順序、唯一編碼、root／pair constraint、row-version／集合 fingerprint、防重送與 terminal receipt 必須涵蓋完整 batch。衝突保留使用者工作，不能靜默跳過某個 Part。

## 11. 直接契約修訂

| 既有契約 | 本任務的精確替代／保留 |
| --- | --- |
| [圖料工作台資料流](SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md) | 正式發布的 Draft 製造料號改為全部納入，不再套用舊版可任意縮小子集的選項；domain ownership、不可變快照與原子發布保留。 |
| [DEV-101 審核快照](SPEC-PDM-APPROVAL-CANONICAL-REVIEW-WORKSPACE-001-snapshot-package-and-shared-renderers.md) | 新正式批次可有多 submitted targets；原 primary-only writer 限制只留給相容舊請求。不得複製 JSX 或改讀 live 正式化。 |
| [DEV-090 關聯權威](SPEC-PDM-INLINE-RELATION-MATRIX-001-direct-formal-edit.md) | 工程矩陣與現有元件保留；live 關聯不能改寫已發布使用基準，正式內容更新受 6B 審核約束。 |
| [辨識候選與正式化](SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md)、[DEV-110 屬性帶入料號工作](SPEC-PDM-RECOGNITION-COMMON-VALUE-EXCEPTIONS-001-upstream-part-work-handoff.md) | 第 6.2 節取代料號候選仍需另按連結確認的目標流程：唯一 exact 可用既有 identity 直接同步關聯工作草稿，不建立 identity、不改寫正式屬性。候選證據、共用值／例外與既有屬性 handoff 保留；新增關聯經 owner 持久化後才重建 eligible scope，不得把尚未儲存的 UI 料號文字當成伺服器屬性寫入授權。 |
| [既有 lifecycle 刪除／作廢](SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md) | 保留稽核與合法 lifecycle 責任；本流程草稿持續留用，不新增自動作廢／回收，也不利用永久刪除實現轉配編號。 |
| [DEV-130 檔案門檻](DEV-130-png-preview-optional-pdf-formal-file-gate.md) | 研發兩類原檔、正式四類必備、送審 gate 位置及不自動轉 PDF 均保留。 |
| [DEV-098 圖號版次分支](SPEC-PDM-DRAWING-REVISION-BRANCH-LIFECYCLE-001-unified-revision-and-branch-flow.md) | branch／revision 唯一 authority、精確版次及既有可用版保持，沒有料號時不另建平行版次狀態。 |

本文件是上述變更的目標契約；只在 DEV-132 受測來源與新 writer 啟用後才成為產品行為。歷史 evidence 與舊任務完成紀錄保留，不因文件新規則被改記為失敗或本任務 PASS。

## 12. 實作順序與完成判定

1. **工程設計凍結**：逐 writer 與 schema 對照，確定 batch DTO、基準保存、鎖定順序及舊 reader／writer 相容矩陣；沿用第 9.3 節已同意的 UI，不需要再問六項產品選擇。涉及未授權外部系統或正式回填才回送受影響部分。
2. **建立與草稿路徑**：Drawing-only、提前正常領號、自動關聯、空 Part／FFF、Draft 留用及用途警示。
3. **批次與正式變更路徑**：同批 snapshot／review／formalize／return、精確發布基準及 6B 全部 writer。此切片必須端到端一起收斂，不先開 writer 只交 UI。
4. **驗證與發布準備**：依實際變更由 `scripts/plan-production-slice.mjs` 選 gate，補聚焦 component／API／native PostgreSQL／正常 UI 證據；產品實作與正式發布各待後續授權。

程式 review、文件、合成測試及本機 build 不等於產品或正式驗收。不得用完成第 1／2 切片就宣稱六項全部完成。

## 13. 固定驗收範圍（25 項）

| ID | 案例／預期結果 |
| --- | --- |
| AC-132-01 | 新根號只建立 Drawing，沒有 dummy Part；正常進入研發工作區。 |
| AC-132-02 | 無 Part 的 RD 建立、改圖、送審、核准皆成功；無缺料號警告。 |
| AC-132-03 | 提前領號入口一次建立正常 Part Draft 與製造關係；CAD／研發 BOM 可引用該號碼。 |
| AC-132-04 | 雙擊、同 key 重送、回應遺失後讀回不重複領號或關聯；中途故障零半成品。 |
| AC-132-05 | 草稿長期保留、修改及移除關聯後仍維持原 identity／編碼，不自動回收或過期。 |
| AC-132-06 | 試製使用可繼續；超出允許用途有警示但可繼續，狀態仍為 Draft。 |
| AC-132-07 | 純 RD 無已發布受影響 Part 不被空 FFF gate 卡住；已發布物料進版仍保留相容性與替代判定。 |
| AC-132-08 | 正式工作可先編輯；缺製造對應料號或只有 reference 時，正式送審拒絕並保留工作。 |
| AC-132-09 | 正式送審保留 DEV-130 原檔＋3D＋PDF＋DWG 規則；研發缺 PDF／DWG 不警告。 |
| AC-132-10 | 一 Drawing＋三個直接製造 Draft Part 全數 submitted；一個 reference 及未修改 Released 為 context_only。 |
| AC-132-11 | 審核 UI 列出完整批次，核准按鈕的 N 與真正首次發布數一致，不需逐一勾選。 |
| AC-132-12 | 每個 Draft current work 的最新確認內容進入自己的不可變 basis，不漏用舊 master。 |
| AC-132-13 | 送審後 Part payload／work version 或製造集合改變，舊快照不被覆寫，核准零正式寫入並要求重新確認。 |
| AC-132-14 | Part 已在其他 pending review 時不搶鎖／改 owner／靜默排除；原工作可恢復。 |
| AC-132-15 | 正常核准同交易生效圖版、全部 submitted Part、使用基準及核准紀錄；已發布未修改者不重發行。 |
| AC-132-16 | 注入第二個 Part 正式化失敗時全批回滾；同 key 重試不重複發布／核准紀錄。 |
| AC-132-17 | 退回保留所有檔案、Part 編碼及工作內容，解鎖僅限本批，正式資料不變。 |
| AC-132-18 | Released Part 品名／備註／規格任一更正皆先存 work；查閱面核准前維持舊值。 |
| AC-132-19 | 已發布料號附件、預覽及關聯的正式內容改寫無即時生效側門；純解析／cache 不製造料號審核單。 |
| AC-132-20 | Part 多次編輯共用一個 current work；退回保留修改，核准後一次套用正式值。 |
| AC-132-21 | 原正式圖版與發布基準在新 RD／live relation／preview 變化期間仍可精確查閱。 |
| AC-132-22 | 舊 v1／v2 pending request 仍依原 single-target scope 決策，context Part 不被新規則自動發布。 |
| AC-132-23 | 缺 Part 建立／關聯修改／任一 submitted target 發布權限、跨公司／根號與撤銷 session 的正反案例，拒絕時零業務寫入。 |
| AC-132-24 | 研發／正式共用三分頁與儲存／送審，僅必要步驟不同；正式版只由進版建立，底部沿用現有刪除按鈕與範圍確認，可見名稱使用審核／核准範圍。料號編輯與圖料關聯共用欄位 renderer／工作模型，審核唯讀；辨識唯一有效匹配直接帶入，人工修正與矩陣立即雙向同步，無第二次連結確認；驗證替換／合併目前列、保留其他列、清空、連續輸入及焦點／組字、過期匹配回應、無匹配／衝突／跨範圍、領號後帶入及原始來源保留，審核快照不連動。從清單→領號→RD 審核→進版→正式送審→審核頁→圖號／料號查閱，桌面與窄版返回及鍵盤操作可用。 |
| AC-132-25 | Native PostgreSQL 並發／唯一約束／snapshot／transaction 驗證，且選定切片、必要 CI 與 db-boundary 按變更通過；記錄來源、身份、資料及清理結果。 |

驗證資料以 task-owned 隔離環境中的 A0054 型態案例為主，不直接改目前 A0054 業務資料。API／資料層使用真實 owner command；UI 可使用可追溯 fixture，但不能替代實際登入與原生交易證據。正式驗收未執行者須明列，不以 UI 示意或前一任務測試 PASS 代替。

## 14. 本次文件自查與下一步

- 已將最終 1A、2A＋非阻擋警示、3A、4A、5B、6B 寫入同一契約；5A／6A 不作為現行決策。
- 2026-12-02 使用者明確同意本版 UI；定案結構、共用元件與即時雙向同步已納入第 6.2、9.1～9.3 節及直接辨識契約。原型檢查證據仍適用，本輪純文件整理未重跑原型或產品測試。
- 已對照建立型別、Part／Drawing formalize、single-primary review package、live relation 及 Part 工作入口，列出相容與來源差異。
- 已驗證文件鏈接、25 項驗收編號、直接索引及 diff；2026-12-02 修訂後的精簡示意以 `output/design/rd-part-release/quiet-ui/check.mjs` 通過 23 項原型互動檢查，包含刪除範圍、入口收斂、辨識直接帶入與立即雙向同步、替換／合併目前列、連續輸入／組字及來源保留。此為模擬資料／動作，不是產品 API、權限或交易驗收；未執行產品測試、DB migration 或正式發布。

### 2026-12-02 研發建圖與送審入口實作

- 圖號工作台可只建立研發製造圖。建立結果包含本次產生的圖面及工作 ID，可直接開啟 0.1 工作區。圖料關聯可預覽新料號，再由既有建號交易建立 Draft 與目前圖面的製造依據關聯。
- 隔離 PostgreSQL 實測涵蓋零料號建圖、0.1 工作可編輯、領號重送、錯誤工作／圖號與寫入失敗回滾。研發進版保留 Draft 關聯，只有已發布物料需要 FFF。舊送審工作沿用原範圍。測試入口為 `scripts/qc-draft-numbering-delete-repository-postgres.mjs`。
- 正式送審沿用四檔檢查，並在同一交易檢查直接製造料號。測試已驗證只有參考關聯會拒絕並保留工作。桌面與窄版使用同一「送審」按鈕，缺 PDF／DWG 時可定位應補檔的位置。該畫面使用實際元件與測試 API 投影。
- 待完成的跨層驗收包含正式圖料核准的逐對象基準、核准／退回及整批回滾、已發布料號變更入口、辨識與關聯共用草稿，以及完整瀏覽器操作。以上局部通過不計為 25 項全數通過。

### 2026-12-02 正式圖料審核快照

- 新格式記錄直接製造料號全集。每個首次發布料號帶有獨立工作 ID、工作版本、草稿內容與主檔基準。快照測試使用三個 Draft、一個 Released 與一個參考料號，查驗遺漏、重複、參考料號混入及版本遭更動均會被拒絕。舊格式的工作仍保有原送審範圍。
- 隔離 PostgreSQL 測試已確認送審準備讀取最新 Part 工作。已在審核中的工作會阻擋整次準備；讀取其他負責人的草稿須有對應權限。原工作負責人與獨立送審意圖均保留。
- 正式圖面送審已接入新版審核包。審核時顯示「核准範圍」，主按鈕的料號數量只包含這次首次發布的料號。核准後，料號明細的「製造依據圖版」連到核准當時的精確圖版。
- 隔離 PostgreSQL 驗證使用一張正式圖及三個草稿料號。刻意讓第二個料號發布失敗後，圖版、三個料號、使用基準及核准紀錄皆完整回滾，同一筆審核仍可處理。排除故障後再次核准，取得一張正式圖、三個已發布料號及一筆使用基準。測試也驗證退回後沿用原料號工作，以及改變現行關聯後仍可查到原核准圖版。案例位於 `scripts/lib/dev132-formal-release-postgres.mjs`。
- 剩餘產品驗收包括從實際送審與核准 API 驗證跨物件權限及重送結果，以及用瀏覽器驗證辨識欄位與矩陣雙向同步、已發布料號的編輯流程及桌面／窄版操作。任務維持開發中。
- 審核檔案 API 的範例涵蓋只有圖面審核權、具備料號審核權，以及附件所屬類型與快照不符三種情境。審核元件以一張圖、三個草稿、兩個參考用對象驗證範圍計數。重複點擊只送一次；斷線或回覆缺少確認時，重試相同決策沿用原請求鍵，收到成功確認後才更新待審提示。快照基準失效時只提供退回。這部分以 API 測試及 jsdom 元件測試驗證。
