# DEV-132：研發提前領料號與正式圖料同批發布

正式圖面搭配用料草稿時，適用 [DEV-135 同案發行修訂](DEV-135-joint-release.md)。

Status: `Implementation Merged / Inactive Production Candidate Deployed / General Traffic Unchanged`
Date: 2026-12-02
Owner: Dev PM
Source ID: `DEV-PDM-RD-PART-NUMBER-BATCH-FORMAL-RELEASE-001`
Related DEV: `DEV-087`、`DEV-090`、`DEV-098`、`DEV-101`、`DEV-113`、`DEV-114`、`DEV-121`、`DEV-129`、`DEV-130`

## 1. 目的與交付邊界

**2026-12-15 補充，待實作**　[DEV-135-03](DEV-135-pdm-lifecycle-simplification.md#dev-135-03) 中的跨頁批次選取沿用本契約。每張圖與應同送的製造草稿料號為一案，各圖分開提交。預檢唯讀且不建立料號工作。送審當下重新核對同送對象、權限與確認內容，任一對象已有其他進行案即停止該圖。參考料號、已發行料號的其他變更稿及 BOM 不連帶發行。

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

**AC-132-24 操作範例**　假設 `A0001-M01` 已關聯 `A0001-P03`，同根號還有可選的 `A0001-P01` 與 `A0001-P02`。以下步驟在同一份工作草稿依序操作。

| 使用者操作 | 畫面應呈現的結果 |
|---|---|
| 開啟圖面，辨識結果唯一匹配 `A0001-P01` | 欄位帶入 `P01`，矩陣同時呈現 `P01` 與原有的 `P03`。 |
| 在辨識欄位把 `P01` 改為 `P02` | 輸入途中保留有效關聯。完整匹配後，目前列換為 `P02`，`P03` 仍在。查看來源仍可看到原始值 `A0001-P01`。 |
| 在矩陣點選 `P03`，再清空辨識欄位 | 點選時欄位立即顯示 `P03`。清空後草稿只剩 `P02`，料號主檔繼續保留。 |
| 切換到 2D 圖面，再按「儲存」並重新開啟工作 | 切頁保留剛才的修改。儲存成功後重開，矩陣僅顯示 `P02` 的關聯，辨識欄位維持人工清空的結果。 |

<a id="revision-recognition-part-values"></a>

### 6.2.1 辨識原文隨圖版保存，料號按需帶入（2026-12-02 定案）

**資料歸屬。** 辨識資訊的主體是圖號及其精確版次。例如研發圖 `A0007-M01` 的 0.1 版即使尚未領料號，也能完成辨識、保存並重新開啟查看。以圖版識別碼連回該次辨識及受控來源檔；同一欄位有不同來源或 CAD 組態時，分別保留原文及出處。重跑、進版、變更圖料關聯或修改料號工作後，既有圖版和已送審快照仍可按當時依據查閱。

**畫面與文字。** 圖版欄位直接顯示辨識到的原文，例如 `不鏽鋼SUS304`、`TBD`、`無`，不加解釋性前綴或狀態翻譯。展開明細可看來源檔、組態及各筆原文。PDM 不依文字內容推定待定、不適用、清除或觸發移交。人工修正、忽略或暫緩是使用者另作的決定，保留原始文字；忽略或暫緩的項目不隨本次確認帶入。無來源值時保留空白，既有料號值只有在人明確要求清除時才清除。

**從圖版帶入料號。**

1. 工程師可在建立並儲存製造關聯後，按需選擇欄位及時點帶入料號工作。關聯已存在即可重用該圖版的證據，無須重跑辨識。僅參考的關聯不列為寫入目標。唯一匹配料號時沿用 §6.2 同步選取；選取料號與確認帶入屬性是兩個不同動作。
2. 每個選定欄位先用一份共用值。來源一致時呈現該值；多個組態出現不同文字時，一併呈現來源，由人選共用值或指定個別差異。不得以先後順序或多數決選值。人選了 `TBD`，就照寫 `TBD`。
3. 同次帶入的每個料號預設採用共用值；只對有差異的「料號＋欄位」保存個別設定。取消個別設定即回到當次共用值。新增關聯不追溯套用先前帶入；後續料號工作上的修改也不回寫圖版原文。
4. 預覽及儲存共用後端判定。儲存時重驗來源版次、已存的製造關聯、可用料號工作、權限及工作版本。Draft 沿用既有草稿，Released 先入變更工作。工作欄位已被人工改成第三個值時，就地提供保留工作值或使用本次值；重新選擇後按現有移交交易一次套用。異動明細以實際成功的工作更新為準。審核快照引用同一次移交事件、目標與當時的關聯範圍。

**RD 交接。** 先核對候選選取、人工決定、工作更新與事件一致性，再接通研發草稿範圍。沿用 [辨識讀取庫](../../src/lib/repositories/drawing-recognition-async-repository.ts) 取得精確圖版來源、[料號範圍查詢](../../src/lib/repositories/drawing-recognition-part-work-handoff-async-repository.ts) 取得已存關聯、[移交模組](../../src/lib/drawing-recognition-part-work-handoff.ts) 產生預覽與寫入決策。[工作區面板](../../src/components/drawing-recognition-workspace-panel.tsx) 須在目標料號為零時仍能顯示原文，並把文字值與人工操作分開傳遞；[審核快照](../../src/lib/drawing-recognition-review-snapshot.ts) 讀取實際事件所存的關聯指紋。既有歷史紀錄按其可得證據呈現，缺少的來源不推補。

**AC-132-24 補充案例。** 由正常圖號工作區操作，以重開圖版、重開料號工作及讀回移交／審核紀錄判定。以下屬新增待驗情境，既有 25 項驗收分母維持原定。

| 情境 | 可判定結果 |
|---|---|
| 0.1 版、零料號，來源分別含 `不鏽鋼SUS304`、`TBD` | 辨識後重開，原文逐筆可見；建立 0.2 版後仍可查回 0.1 的來源。全程可不建立料號。 |
| A0007 的「展開」「彎折」同為 `不鏽鋼SUS304`，稍後關聯 A0007-P01 | 兩個來源都可查，選定共用值並確認後，P01 工作讀回相同文字；關聯前後無須重辨識。 |
| 三個製造料號 P01、P02、P03，共用 `SUS304`，僅 P03 指定 `SUS316` | 三筆工作依序讀回 304、304、316 對應的完整文字。預覽時取消 P03 個別設定即回到 `SUS304`；確認後再加 P04，P04 維持原值。 |
| 同欄位來源值不同；使用者選 `TBD` 或 `無` | 調換來源順序也保留全部原文。由人選定的文字原樣帶入。人工忽略、暫緩及未選的欄位不產生本次更新。 |
| 已編輯工作值與本次值不同，工程師選擇改回與正式基準相同的值 | 重新開啟工作可讀回所選值，更新筆數、異動明細、快照及關聯指紋相符。Released 料號照既有核准流程生效。 |
| 預覽後關聯或工作版本已變，或其中一筆目標無寫入權 | 當次移交不部分寫入，畫面指出需重讀或處理的目標；圖版原文仍可依原查閱權限讀取。 |

<a id="recognition-handoff-repairs"></a>

### 6.2.2 智慧辨識移交的六項修復與回歸驗收

以下六項均待修復及產品驗收，納入 AC-132-24。正式抽查確認的現象是 CAD 已有材質原文，但適用料號數為零。下列寫入與快照缺陷來自程式查核及隔離重播；現有證據不足以判定正式料號曾被錯寫。

| 優先度與缺陷 | RD 修復要求 | 回歸案例與通過條件 |
|---|---|---|
| 高 · 1. 已忽略、暫緩的候選仍進入寫入計畫 | 在 `deriveRecognitionPlan` 建立共用值及個別值前，套用最新人工決定；預覽及寫入共用此規則。四個移交欄位（材質、顏色、表面處理、版本備註）都要涵蓋。圖版繼續保留原文。 | 將兩筆有值候選分別設為忽略、暫緩，同批另選一筆有效候選。確認後只有所選值進入料號工作與異動明細；重開圖版仍可查到三筆來源。另選字面值 `TBD`、`無` 可原樣帶入，以區分文字與人工操作。 |
| 高 · 2. 同一料號同欄位的異值被最後一筆覆蓋 | 依料號與欄位收集全部候選，再處理共用值與個別設定。同值合併顯示並保留來源；異值交由人選，取消直接以 `overrides.set` 覆蓋前值的行為。 | 將同一料號的 `SUS304`、`SUS316` 以兩種相反順序送入，兩次皆顯示相同的兩個選項；未選時該欄不寫入，人選 316 後重開只見所選工作值。其他料號依其共用值或個別設定處理。 |
| 高 · 3. 工作值未更新，事件卻記載已變更 | 寫入計畫以目前工作值判斷差異。若目標值等於正式基準、仍異於工作值，須更新該工作。依同一交易的實際寫入結果產生更新筆數、前後值及證據連結；一致的欄位只記結果，不列入已變更明細。 | 正式值 304、工作值 316、本次選回 304：重開工作讀回 304，事件記一筆 316 → 304。工作原已是 304 時，更新數與異動明細均為零。任一寫入失敗時，整批工作與成功事件均不落地。 |
| 高 · 4. 已確認料號仍被第二次歸屬判定阻擋 | [可移交範圍](../../src/lib/repositories/drawing-recognition-part-work-handoff-async-repository.ts)納入可承接的研發草稿工作；[歸屬解析](../../src/lib/drawing-recognition-part-work-handoff-contract.ts)以伺服器重驗的製造關聯及人工指定的精確料號處理該候選。合併人工決定後才計算剩餘阻擋項目，保留版本與權限檢查。 | A0007-M01 兩筆來源只有「展開／彎折」和材質文字，均無完整料號字串。已存製造關聯為 A0007-P01 時，確認後兩個來源可追溯、P01 工作只更新一次。僅參考、關聯已移除或無權的目標皆不能寫；零料號仍可重開圖版讀原文。 |
| 中 · 5. 預覽顯示可帶入，工作值衝突卻無法在畫面處理 | [工作區面板](../../src/components/drawing-recognition-workspace-panel.tsx)在預覽時列出衝突料號、欄位、目前工作值與本次值。提供保留工作值／使用辨識值兩個選項，在移交請求傳遞每一欄的 `conflictResolution`；後端按最新工作版本重驗。 | 從正常圖號工作區分別操作兩個選項。保留時重開仍是原工作值；採用時僅該料號該欄更新。預覽後若他人再次修改工作，舊選擇不得覆蓋新值。須驗證畫面送出及料號讀回，直接傳參數給後端的測試只覆蓋其中一段。 |
| 中 · 6. 審核快照遺失當次移交的關聯範圍指紋 | [快照讀取](../../src/lib/drawing-recognition-review-snapshot.ts)按該次事件讀取 `target_fingerprints_json.relationScopeFingerprint`；[快照驗證](../../src/lib/drawing-recognition-review-projection.ts)拒絕把空字串視為有效指紋。既有已封存快照維持原樣；歷史資料缺乏依據時明示未記錄。 | 建立一筆僅在 `target_fingerprints_json` 保存指紋的事件，送審後逐值比對事件與快照。再改現行關聯，重開舊快照仍是原指紋。新快照的缺值或空指紋不能通過完整性檢查；舊紀錄仍可查閱，不能以現行關聯補造歷史。 |

修復順序：先收斂 1、2、3 的選值與寫入結果，再接通 4、5 的合法目標與人工操作，最後由 6 驗證移交至送審的證據鏈。驗收逐項記錄對應案例及實際結果；僅修好 A0007 的空白欄位不足以結束此切片。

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
- AC-132-24 的本機瀏覽器案例 `part-relation-sync` 已在 1440 與 390 像素寬度通過。實際工作區元件搭配測試 API，驗證直接帶入、雙向改號、組字及跨根號輸入保護、切頁保留草稿與原始來源。清空一筆再儲存、重開後，辨識欄位維持空白，矩陣仍保留另一筆料號。版本衝突後首次重讀回傳 503 時仍保有輸入，再次載入成功才放棄草稿。案例入口為 `scripts/qc-dev130-browser.mjs`。
- 隔離 PostgreSQL 以實際料號關聯與工作紀錄驗證同一交易寫入、權限不足、選取的關聯已移除、版本過期與相同請求重送。未通過驗證的交易不改矩陣，成功重送只推進一次工作版本。只清空目前選取、矩陣格無變更時也可持久化。此層由 `scripts/lib/dev132-formal-release-postgres.mjs` 驗證，測試直接呼叫 repository。
- 剩餘產品驗收包括真實 API 的辨識關聯儲存與回讀、送審與核准的跨物件權限與重送、已發布料號的編輯流程，以及桌面／窄版的完整發布操作。任務維持開發中。
- 審核檔案 API 的範例涵蓋只有圖面審核權、具備料號審核權，以及附件所屬類型與快照不符三種情境。審核元件以一張圖、三個草稿、兩個參考用對象驗證範圍計數。重複點擊只送一次；斷線或回覆缺少確認時，重試相同決策沿用原請求鍵，收到成功確認後才更新待審提示。快照基準失效時只提供退回。這部分以 API 測試及 jsdom 元件測試驗證。

### 已發布料號修改後何時生效（6B）

- 編輯者可在同一份變更工作修正品名、規格與備註。料號清單在儲存、送審及退回期間都顯示原核准值。重新送審並核准後，三個欄位一起生效。放棄下一次修改時，清單仍顯示上一次的核准值。
- 修改草稿根號的共用品名時，僅草稿與待補件料號跟著更名。同一請求若還想直接修改已發布料號的規格，整筆回滾，包括原先可更名的草稿料號。
- 隔離 PostgreSQL 案例 `scripts/lib/dev132-released-part-postgres.mjs` 使用不同的編輯者與審核者權限，經實際服務送審、退回、核准與取消，從料號清單查回結果。重送同一核准只留下單一核准快照。此處涵蓋一般欄位，附件增刪、預覽更換及完整瀏覽器發布流程仍待驗收。
- 已發布料號的附件移除併入同一份料號變更工作。管理頁標記「待核准移除」，審核者可查閱原附件並看到「核准後移除」。退回後仍可繼續修改其他欄位，核准才將附件移至已刪除區。
- 上述 PostgreSQL 案例已從送審快照查回附件與移除標記，並驗證退回、核准、重送，以及送審後附件名稱改變時整筆回滾。管理頁重開後的待移除狀態、審核頁只標記指定檔案，以 jsdom 元件測試驗證。AC-132-19 的附件新增、還原、自訂預覽及完整操作流程仍待完成。
- 還原已發布料號的附件也沿用同一份變更工作。管理頁在已刪除清單標記「待核准還原」。獲指派且具備附件讀取權限的審核者可在該工作查閱標記「核准後還原」的檔案。退回時附件繼續留在已刪除清單，核准後才重新出現在料號的有效附件清單。
- 隔離 PostgreSQL 驗證了退回、重送、核准及重複核准。若同一料號、版次及分類已有同名有效附件，或同一份工作另選了同名附件，系統會指出衝突。若衝突在送審後才發生，整次核准回滾，排除衝突後可繼續審核。路由測試驗證指定審核檔案的讀取範圍，元件測試驗證管理頁重開後的標記。AC-132-19 仍待完成附件新增、自訂與重設預覽及完整操作流程。
- 已發布料號上傳的新附件先歸入本次變更工作。負責人在附件管理頁看到「待核准新增」，審核者可在送審快照開啟「核准後新增」的原檔。退回後保留檔案，重送沿用原檔，取消工作會撤銷這次新增。核准後才把原附件移入料號的有效清單。
- 隔離 PostgreSQL 使用暫存檔案庫寫入實體檔案，驗證核准前後的兩份清單、同名衝突、退回重送、重複核准與取消工作。路由測試驗證待新增檔案的下載範圍，元件測試驗證上傳後重開仍顯示待核准。自訂與重設預覽、關聯寫入及桌面與窄版完整送審流程仍待驗收。
- 預覽上傳與恢復主要製造圖已接上 Principal 路由與同交易請求收據。已發布料號將預覽選擇存入目前工作，核准前沿用有效預覽；退回保留原檔與選擇，核准後一起套用。替換待審圖片會撤銷前一張待審圖片，避免同一份工作持續堆疊預覽。
- 預覽操作同時檢查有效設定版本與工作版本。過期操作、缺少管理權限與審核期間的變更會被拒絕。相同請求重送沿用收據；瀏覽器收到成功回覆後更新工作版本，並顯示「預覽圖待核准變更」或「主要製造圖待核准恢復」。審核頁標示核准後的預覽選擇。
- 本輪隔離 PostgreSQL 以實際 PNG 正規化與暫存檔案庫驗證預覽送審、退回、更換待審圖片、重送與核准，以及恢復主要製造圖時的設定版本衝突與回滾。路由與 jsdom 測試驗證兩個操作入口與待核准訊息，路由清冊檢查同步涵蓋新增的兩筆明確權限政策。關聯寫入與完整桌面／窄版發布流程仍待完成，DEV-132 維持開發中。
- 已發布料號從關聯矩陣儲存的修改，改為暫存在該料號目前工作。一般查閱與正式使用基準仍依有效關聯；編輯者的工作視圖顯示待核准關聯及數量，審核包固定本次提出的關聯。退回保留工作內容，核准才一起套用料號內容與關聯。
- 關聯工作保留原有效關聯作為基準。送審與核准都重新比對；審核期間原關聯變動時整次核准回滾。比對固定使用圖號與關聯類型，排除 PostgreSQL JSONB 欄位順序造成的誤判。舊直接新增、移除及整根號覆寫入口拒絕改寫已發布料號，使用者須走關聯工作送審。
- 隔離 PostgreSQL 案例涵蓋矩陣儲存與相同請求重送、有效清單維持原值、工作視圖顯示提案、退回重送、有效關聯變動後拒絕核准，以及核准後生效。路由測試驗證工作關聯的讀取權限。純解析對已發布料號的衍生欄位寫入與其他 writer 仍須完成檢查，桌面／窄版完整發布流程與選定切片檢查仍待完成。
- SLDASM 組立件推定的四個同步／非同步入口已限制主檔寫入範圍。Draft／NeedInfo 可依原邏輯推定為組立件；Released／Active 保留有效結構類型，回傳 evidence_only，解析不建立料號變更工作。已刪除的來源附件不作為推定依據。
- 十二項針對性測試覆蓋四個入口的草稿、已發布及終止狀態。隔離 PostgreSQL 使用可編輯研發圖的檔案綁定驗證受控料號保持原值且工作數不增加、草稿可推定，以及已刪除來源失效；樣本放在獨立交易中回滾。這是檔案綁定與主檔寫入邊界驗證。
- 既有無視窗瀏覽器入口以 1440 與 390 像素寬度通過八個 API 投影互動情境，包含研發／正式檔案提示、辨識料號與矩陣雙向同步、切頁重開及版本衝突復原。測試網址比對改為讀取 pathname，支援工作視圖的查詢參數。完整真實 API 發布操作與整體切片檢查仍待完成。
- 提交 `50b00d554` 的切片規劃結果為 FULL。既有 `run-production-slice-tests.mjs` 通過環境預檢及全部 32 組本機契約檢查，結果為 LOCAL／PASS，證據位於 `output/qa/dev132-assembly-boundary/production-slice-50b00d5540a8-24492-1796208425671.json`。此輪亦通過 TypeScript 檢查。應用程式建置、完整真實 API 發布操作及必要 provider CI 仍待完成。

### 2026-12-02 辨識移交修復與分層驗證

- 已先套用忽略／暫緩決定，再建立四個欄位的移交計畫。`TBD`、`無` 保持文字值。同一料號同欄位的異值保留為選項，不依來源順序覆寫；相同值保留全部候選 ID。
- 修正工作值與正式基準不同、但本次選值等於正式基準時被誤判為無需更新的問題。工作實際由 316 回到 304，異動連結記錄相同的前後值；已是 304 時零更新。既有工作的附件、預覽及關聯提案仍由 Part owner 保留，不被辨識欄位更新清掉。
- 合法範圍納入只有 `part_work` 的研發 Draft／NeedInfo。伺服器重驗已人工核對的候選 owner 必須在當前製造關聯中；組態名稱不必包含完整料號。畫面可在既有決策入口指定料號歸屬，選完重新讀取範圍；零製造料號仍直接顯示原文，重開不需領號。
- 畫面顯示工作值與本次值，提供「保留工作值／使用辨識值」。請求攜帶個別欄位決定與預覽時的工作指紋，後端重驗；其他人修改後，舊決定整批拒絕。修正同一 session 換請求鍵反覆移交的問題：完成請求仍可依原收據重送，新的修改改從「編輯辨識」建立 amendment，不覆寫原事件。
- 審核投影從當次事件的 `target_fingerprints_json` 讀取關聯指紋。現行關聯變動後仍讀回原值；既有封存快照不改寫。歷史缺值可讀、明示未記錄，新送審的空白／空白字元指紋不通過完整性檢查。

| 證據層 | 本輪實際結果與限制 |
|---|---|
| 聚焦 Vitest | 4 檔、27 案通過：規劃、正反 Principal 傳遞、HTTP 請求版本及既有面板權限。授權邊界使用測試替身，不能宣稱真實登入驗收。新增案例已接入既有 recognition CI 步驟。 |
| SQLite repository | `qc-dev-110-repository.mjs` 的 R01–R26 通過，含來源選值、316→304、零更新、故障回滾、Draft 範圍、工作漂移及事件指紋。使用獨立歷史 SQLite fixture；補齊 fixture mapping 及移除過期欄位，沒有放寬產品權限或資料約束。 |
| Native PostgreSQL | `qc-draft-numbering-delete-repository-postgres.mjs` 共 18 組通過，新增移交回復基準、無變更、版本漂移、晚期故障回滾及沒有 formal state 的 Draft。使用獨立叢集與測試權限快照；登入／token admission 不在此證據內。fixture 的 namespace move 改沿用遷移 062 原始 guard 定義，修正舊函式仍引用 public 的測試問題。 |
| Mounted browser | `qc-dev130-browser.mjs` 的辨識切片在 1440、390 寬各 7 案通過，共 14 案：保留／採用、異值選擇、工作漂移、零料號原文、指定歸屬、重開 amendment。實際元件送出的請求內容接到真實隔離 SQLite domain transaction，並讀回工作／事件；HTTP transport 與身分是 fixture，未宣稱 Next route＋真實 Principal 全鏈驗收。證據為 `output/playwright/dev130/result-handoff.json`，區域截圖 `recognition-*-390.png` 等。原有八個工作區案例另有既有適用證據。 |
| 自查 | 本輪 affected ESLint 與 db-boundary 通過。隔離建置首次發現 client 帶入 `node:crypto`，已把共用比較移到無伺服器依賴的純函式；後次編譯通過、型別檢查指出原文欄位缺型別，已補 `Observation.rawValue`。失敗建置均保住主資料並清理暫存，修正後完整建置另記結果。 |

**仍待完成。** 第 13 節維持原 25 項分母。上述局部證據不代替正常 Next API＋Principal 的完整圖料發布操作、受控舊圖版晚綁料號後的按需移交驗收、事件進入實際送審包的逐值比對，以及本切片必要 provider CI。主工作樹另有既有未提交修改，本輪未納入提交或發布。未操作正式環境、正式 migration、Secret、IAM 或流量。

- 提交 `763b24914` 完成上述修復。修正後 TypeScript、affected ESLint、db-boundary 及隔離建置通過；建置回報 `artifact=true; primary=true; cleanup=true`，主 SQLite 指紋仍為 `37eb1dba3d34a63bed3f68c96b5b1c311b4545722bb35d58e21ba352bff360d7`。此建置來源是當時工作副本，包含尚未提交的其他畫面調整，不作正式來源產物證明。
- 該提交依既有 planner 選定 FULL，全部 32 組本機契約檢查通過，證據為 `output/qa/dev132-recognition-handoff/production-slice-763b24914ddf-41000-1796215624276.json`。此為 LOCAL 證據，provider CI 與完整產品 API 驗收仍依前述缺口續辦。臨時 PostgreSQL、無視窗 Edge、loopback listener 及建置目錄均由各 runner 清理；建置容量租約已釋放。

### 2026-12-02 無料號研發的原文送審

- 發現 Drawing-only RD 已保存的原文會因送審 reader 只取已移交 session 而未進入審核包。現在沒有有效製造對應料號時，可把已完成擷取的 Part-domain 原文封存為 `session.evidenceOnly`；仍按精確圖版與來源讀取，不建立 Part、不記載假移交，也不把原文當成正式料號屬性。
- 新送審的 source-only 路徑須同時符合研發版、凍結矩陣沒有該圖的製造料號、沒有其他已確認卻未寫入的 Drawing-domain 欄位，以及可封存的辨識狀態。有製造對應料號或正式版不使用此例外；既有 handoff 的空指紋仍拒絕。原有封存包不改寫。
- 無料號畫面與 source-only 審核快照直接顯示原文，沒有「需指定料號」警告；工作區顯示「辨識原文已儲存」，隱藏沒有目標的移交按鈕。普通 Part-write 審核快照仍保留歸屬警示。
- SQLite R01–R27、native PostgreSQL 的 18 組（新增實際 Drawing-only 審核包子案例）、14 個辨識瀏覽器案例與 5 檔 74 個現行聚焦測試通過。TypeScript、affected ESLint、db-boundary 及隔離建置通過；建置 `artifact=true; primary=true; cleanup=true`，主資料指紋不變，容量租約已釋放。這些仍是本機／隔離證據，沒有把 API 身分替身記為真實 Principal 全鏈驗收。
- 延伸測試曾誤選 `output/dev-122/...` 的三份歷史程式副本，產生 52 個與現行程式不一致的舊案例失敗。保留原始失敗紀錄；依現行 CI 已採用的產物邊界，Vitest 預設排除根目錄 `output/**`，沒有更改現行斷言、刪除歷史檔或略過現行負向案例。後續 74 案皆來自現行來源。此修正不代表整個測試套件或正式環境已驗收。
- 此切片已提交為 `b9e6e455b`。依既有 planner 選定 FULL 後，32 組本機契約檢查全數通過（LOCAL／PASS）；證據為 `output/qa/dev132-source-evidence/production-slice-b9e6e455bd8d-29608-1796218200409.json`。原 25 項產品分母與尚待完成的真實 API／Principal、受控圖版晚綁料號移交及必要 provider CI 保持不變。

### 2026-12-02 受控來源的料號移交

- 適用料號改為本次移交的 `ownerAssignments`，預覽與儲存共用後端判定並重驗來源、製造關聯與工作版本。指定歸屬不再呼叫來源決策 API；候選原文、原始歸屬與來源圖版保持不變。
- 移交事件固定當次歸屬及料號狀態。審核欄位從該事件產生有效歸屬，仍保留原始候選；更改現行關聯不會改造當時的移交依據。缺少料號、狀態或對應目標的歸屬紀錄不能通過完整性檢查。
- 非送審快照、非失效工作的唯讀圖版可使用料號移交入口。來源欄位、重新辨識及圖版內容仍唯讀；料號工作另按原有權限、版本與工作狀態檢查。再次帶入建立 Part-work-only amendment，重用原證據，不覆寫前次事件；取消僅撤銷本次辨識編輯，原料號工作保持不變。
- 擴充原生測試至既有遷移 073／088 後，發現移交事件缺少 `actor_principal_id` 的實際缺陷。已由同交易驗證過的 Principal 寫入；SQLite 保留原結構。沒有放寬非空、外鍵、受控檔案或來源不可改寫的約束，亦未新增正式遷移。
- 現行聚焦測試 9 檔 80 案通過；另有原生 PostgreSQL 18 組通過，包含事件 Principal 讀回、受控來源晚綁、原始候選不變、移交歸屬快照、移除現行關聯後仍保留依據、後續編輯、重送及取消。辨識瀏覽器八種情境各於桌面／390 寬度執行，來源與移交交易使用隔離資料；HTTP transport／登入仍為 fixture，不能當作真實登入與 Next API 全鏈驗收。
- 新增 fixture 的原始失敗已保留在本機測試紀錄；來源改為在圖版核准前綁定，依正式欄位型別與允許值建立，不停用受控資料保護。原 25 項產品驗收分母不變；下一步仍須完成真實 API／Principal 操作與 required CI。
- 交付範圍更新：使用者已要求 DEV-132 完成後部署正式候選但不切流；其後另建獨立工作樹完成 DEV-133，僅地端交付。此授權不代表目前已完成產品驗收、部署或切流。
- 此切片提交 `d0a71a314d51e8dafb4747b051237e84174cebcb`；planner v4 選定 application／authorization／database／recognition 等受影響範圍，執行 planner、database、authorization 三組，結果 LOCAL／PASS，證據 `output/qa/dev132-controlled-evidence/production-slice-d0a71a314d51-16240-1796220158039.json`。另一次目前來源的隔離建置通過（artifact／primary／cleanup 均 true），主資料指紋維持 `37eb1dba3d34a63bed3f68c96b5b1c311b4545722bb35d58e21ba352bff360d7`；未提交的其他任務 app 修改仍包含在本機建置中，不能當作 exact clean-commit 發布產物。兩次建置的容量租約皆已釋放。

### 2026-12-02 實際登入、API 與工作區驗證

- 新增 opt-in 入口：`DEV132_API_ACCEPTANCE=1` 搭配既有 `qc-draft-numbering-delete-repository-postgres.mjs`。同一 runner 建立有獨立名稱及 marker 的一次性資料庫，再啟動專用 Next dev 與無視窗 Edge；不使用 1020／1021、正式資料、正式帳戶或上游系統。固定本機測試管理員經原有安裝器與登入 API 簽發 session，沒有替換 Principal guard 或 command transaction。
- 驗證通過：未登入建立拒絕、實際登入與核身、Drawing-only 建立後零 Part、相同 key 重送維持原工作、實際工作讀取、1440／390 寬度的真實工作區及提前領號；資料庫讀回僅一筆製造關聯。畫面可見品名改讀根號品名，工作區及新審核快照不再拿用途說明充當品名，舊快照不改寫。
- 移交辨識輸入明示為 fixture；其後 GET、預覽 POST、移交 POST、相同 key 重送、實際 Part work 讀回與事件 Principal 皆經真實 HTTP／登入驗證。預覽零事件，成功後材質為 SUS304，來源候選仍未被改寫歸屬，重送沿用原事件。這是本機簽署身分與實際路由證據，沒有宣稱正式使用者、跨系統任用或原生 CAD 擷取已驗收。
- 實際 API 找到並修正本機網址別名轉換的失效：領域路由已讀 POST body 後，驗證器再次用該 body 建立 Request，會拋 TypeError 並回 503。現在只在未消耗時獨立複製 body；已消耗時沿用方法與 header 驗證來源，不重送 body。兩種情況與偽造 Host 的回歸通過，暫時呼叫位置診斷已移除。與品名相關的三檔 60 案通過，affected ESLint 通過。
- 測試環境套用既有 073／088／091／109 與固定測試管理員遷移，從正式 SQL 還原 Principal、catalog、sandbox metadata 的 runtime ACL，並讀回確認 runtime 無權更新自己的帳戶、active catalog 或目標 metadata。保留實際非空、外鍵及受控資料 guard，不以放寬權限掩蓋失敗。`DEV132_API_ACCEPTANCE` 預設不開啟，不改既有 DEV-127 fixture 預設路徑。
- 本輪完整 runner 共 19 組通過；紀錄 `.tmp/dev132-api-acceptance-handoff.log`，畫面在 `output/playwright/dev132-api/`。每次測試的 Edge、Next 子程序與 port、建置暫存及 PostgreSQL 由 runner 清理，固定測試帳戶與隨機本機金鑰隨該次資料庫／profile 一起移除，容量租約已釋放。原 25 項分母不變，仍須收斂 exact-source CI 與部署候選驗證後才更新交付狀態。
- 精確提交 `39ad49398` 的乾淨工作樹建置及 FULL 32 組通過；API 畫面驗證初次遇到 Next dev 權限端點編譯 10.6 秒，超過產品既有 10 秒權限讀取期限，因此領號入口保持關閉。原始逾時保留於 `.tmp/dev132-clean-api.log`；runner 改在開啟畫面前，以真實登入請求完成權限端點編譯並確認建立／關聯權限。未拉長產品期限、預填前端權限、略過 API 或取消拒絕規則；該工作樹的 API 結果在重驗前仍為未通過。
- 額外乾淨 API 重驗被容量預檢阻擋後曾誤啟動，已立即中止並清除該次 cluster／profile／Next 暫存，未把中止記為通過。保留原成功 API 19 組證據；相關 Drawing／Part／辨識／驗證器程式與 `39ad49398` 相同，工作區唯一 CSS 差異只刪除未使用於此流程的 `.clean-home*` 規則。乾淨建置與 32 組證據另存 `output/qa/dev132-clean-source-39ad/`，沒有以容量問題略過 required CI。

### 2026-12-02 不切流候選交付邊界

- 依使用者新增目標，owner workflow 加入固定 `candidate_only`。來源、CI、capsule、WIF、migration 與候選驗證照原契約執行，停止於 decision，不執行 activate／canonical／finalize；不新增 IAM 或任意 stage／目標輸入。相同執行器也拒絕候選模式呼叫切流方法；若清理時候選已被切為 active，拒絕自行改流量。
- 權威契約見發布規格第 26.10 節。發布控制的四檔 114 案及額外 AI-PDM 精確 workflow 權限案例 1 案本機通過；包含完整候選前綴、activation stages 拒絕、inactive tag 清理、active drift 拒絕與既有 full／build-only 相容。原有負向 workflow mutation 首次因舊字串未命中而失敗，已改為針對現行條件實際變異，沒有刪除斷言。尚未執行正式候選部署或切流，PR #657 維持同一開發切片。

### 2026-12-02 用途提醒、相依修補與 CI 驗收接線

- 對照 AC-132-06 找到 BOM 草稿用途旁缺少非阻擋提醒。自動配對及人工選料保存發布狀態，工作 BOM 在同一授權讀取交易依同公司料號批次刷新狀態；Draft／NeedInfo 於原列顯示「料號尚未正式發布」，仍可選用途與儲存，沒有新增確認視窗。Released、排除列及未知歷史資料不誤標；無料號查看權時移除料號及其狀態，已封存審核 BOM 不隨現行狀態改寫。三檔 12 案通過；加入 Part 查看拒絕／現況刷新／來源不改寫後，共四檔 25 案通過，affected ESLint 與 app typecheck 通過。
- 必要 CI `46910778405` 在相依 audit 首敗：鎖檔的 websocket-driver 0.7.5 與 websocket-extensions 0.1.4 落入公告範圍。依 [上游修補紀錄](https://github.com/faye/websocket-driver-node/blob/main/CHANGELOG.md) 只更新鎖檔中這兩筆至 0.8.3／0.3.0，保留其餘套件與原 audit 門檻；修正後 audit 回報零漏洞。既有失敗紀錄保留於 `.tmp/dev132-provider-first-failure.log`。
- 同時發現既有本機 node_modules 的 websocket-driver 為 0.8.0，與原鎖檔 0.7.5 不同。先前乾淨追蹤檔建置只能證明當時來源與已安裝相依，不作新鎖檔的精確相依建置證明。必要 CI 使用 npm ci 安裝本次鎖檔並重新建置，不把舊本機證據升格為正式產物證明。
- 將既有 opt-in native／簽署 API／Edge 驗收接到必要 Production Slice QC 的 application＋database 範圍，使用 runner 已安裝的 PGBIN，在輸出記錄版本；每次新建獨立 cluster／profile，不使用 runner 的預設資料庫或正式環境。保存 log 與桌面／窄版截圖。既有本機 PostgreSQL 18 結果與 provider runner 版本分別記錄；新增 CI 尚待實際結果，不預記 PASS。此路徑不需要採用本機容量風險例外。
- CI `46913735367` 通過 audit 後，lint 指出領號元件 render 讀取 ref。改由 state 驅動原因欄位／取消入口，保留同步送出鎖與不確定結果的原請求鍵；沿用既有 workId key，在切換工作時重建元件，避免把另一張圖的領號意圖帶過去。新增回覆遺失後同 key／body 重送、確定拒絕後取消及無權限不顯示的元件回歸，兩檔 6 案通過，保留該次 CI 原始失敗。
- 候選流程健檢修正：prepare 封存原服務 control；成功 decision 為 CANDIDATE_READY，重驗原一般流量及 0% tag 後 CAS 還原原 serving head，避免後續發布被未完成 head 卡住。相同候選 capsule 即使改用 full mode，也因缺 GO 拒絕 activate；失敗清理保留原 serving head。原 37 案加上未知 CAS 回覆、外部 control／traffic 漂移及壞基準拒絕案例均保留；本輪聚焦四個候選測試通過，完整 affected gate 與 provider CI 另記實際結果。
- CI `46915500398` 另保留審核檔案 fixture 的兩項失敗：巢狀的實際完整性 reader 取得了只含 kind、缺 value 的 parser 替身，拋 TypeError。fixture 改提供帶 decision／matrix／workspace／manufacturing 雜湊的完整投影，不改產品 guard、404／200 斷言或 Part 審核權要求；原 47 案全數通過。CI 的 native／API 步驟在相依安裝成功後可獨立收集結果，其他 required case 失敗仍維持整個 job 失敗，不因繼續驗證改判通過。

- CI `46918996021`：隔離 PostgreSQL 必要檢查通過；Production Slice QC 保留附件測試替身與 API 安裝前置的失敗。native 步驟的 15 項前端／BOM 案例及 PostgreSQL 17.12 的 18 組交易案例通過，簽署 API 階段停在測試管理員安裝，尚未視為通過。
- 附件 fixture 補齊 verified Principal；新增僅附件管理權可列已刪除清單但不查工作提案、具工作查閱權時僅讀本人還原提案的正反案例，與審核檔案測試共 54 案通過。Hosted Windows 的 TEMP 曾呈現 8.3 別名，獨立叢集根目錄改由 realpath 建立，不放寬既有 no-alias guard；安裝失敗只輸出已去識別的錯誤分類，後續 CI 確認實際結果。
- 本機依 CI 原命令補查角色／權限及應用程式兩個步驟的 15 組，全部通過，結果 `.tmp/dev132-local-ci-results.json`；每組使用獨立資料／檔案目錄。此次 affected lint 通過；以上為 RD 地端證據，required provider CI 仍須通過，未操作正式 migration、候選部署或流量。
- 續查清理端仍以 TEMP 別名比對 canonical 子目錄，會在安全停止服務後誤報越界並保留暫存。已統一清理根目錄為 realpath。使用本任務空白目錄及實際 Windows junction 重現原比對拒絕，修正後僅允許原目錄內的子目錄；測試目錄已移除。未放寬相對路徑、非絕對及停止／port 釋放檢查。初次受 sandbox EPERM 阻擋，經工具核准的主機重播通過；原阻擋不記為產品失敗。
- Provider `46922249658` 已取得明確分類 `LOCAL_TEST_ADMIN_PROFILE_LINK_FORBIDDEN`，一般同步 realpath 仍保留 8.3 名稱。以實際 `C:/VIBECO~1/AI_PDM` 重現後，改用 `fs.realpathSync.native`，確認結果與安裝器 promises.realpath 相同；不修改安裝器保護。自動 run `46922373519` 獨立停在 initdb post-bootstrap 約 45 秒，未執行 API；其初始化期限單獨調整為 120 秒，其他 native 操作仍為 45 秒，錯誤保留系統分類，清理失敗另記而不蓋掉第一項錯誤。兩輪原始 log 均保留，後續 required CI 仍待通過。
- CI `46924474250` 的 native 18 組與實際登入／Drawing-only／1440、390 工作區操作均已進入並通過各斷言；後續辨識 GET 回 `RECOGNITION_FEATURE_DISABLED`，整體仍為失敗。已確認 fixture 只設辨識旗標、漏設工作台與生命週期相依，先前地端環境提供了隱含設定。runner 明確固定三個旗標，並呼叫產品既有 feature reader 在啟動前斷言完整相依，不修改產品預設或 feature gate。以空環境的實際 reader 驗證缺相依為 false、完整 fixture 為 true；required CI 待重驗。
- CI `46926717530` 在 PostgreSQL 17.12 的 native 18 組與簽署 API／Edge 工作區全 19 組通過，證據已下載 `.tmp/dev132-provider-api-26cf/`，完整 log `.tmp/dev132-provider-seventh-full.log`。地端明確 fixture 亦以 PostgreSQL 18 全 19 組通過，log `.tmp/dev132-api-explicit-features.log`；自己的 Next／PG ports、profile／輸出及容量租約已清理。這些沒有宣稱正式使用者或原生 CAD 擷取驗收。
- 同輪後段的 DEV-079 靜態契約有四個過期 oracle：仍要求舊 submitReady、relationDirty 接線、v2-only reader 及每次新建的決策 key。依 DEV-130 的送審後定位、DEV-132 v2／v3 相容及既有穩定重送契約修正，保留檔案／FFF／未儲存辨識阻擋、Principal-only route、不可變快照與同一決策同 key 的檢查，不刪除測項或改判舊失敗。修正後整份契約通過，審核決策／錯誤復原兩檔 24 案通過；後段 infrastructure／preview-recognition／shared-release 的 11 組原 CI 命令全部本機通過，結果 `.tmp/dev132-remaining-ci-results.json`。required job 仍因該輪原始失敗標為 failure；建置及下一次 CI 尚待完成。
- 本輪額外型別檢查指出審核檔案 fixture 的 workspace 缺 identity／payload／baselinePayload／recognition 等必要欄位。改為建立完整型別的 workspace 與 attachment，不使用 unknown／強制轉型避開檢查。原 47 項允許／拒絕斷言、affected lint 及完整 `typecheck:app` 通過，log `.tmp/dev132-typed-review-fixture.log`、`.tmp/dev132-current-typecheck.log`。沒有改動產品路由、完整性 guard 或缺權限時的 404。


## 15. 已合併與正式候選部署（2026-12-03）

本節更新第 14 節各時點的待辦，不改寫原始失敗或將較早的 pending 記錄當成目前狀態。PR [#657](https://github.com/jedchang0308-jenfu/AI-PDM/pull/657) 已合併，合併來源為 `a193a3e2d223837e82bc81d5d99f14881daf2ac5`。PR 精確來源與合併後 main 的兩項必要檢查均通過；合併後檢查為 [46933535969](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/46933535969)。保護規則維持 required PR、兩項 CI、零 bypass、不允許 force push／刪除。

- 發布 `AIPDM-DEV132-CAND-20261203-01` 的 [owner run 46934389828](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/46934389828) 成功，模式為 `candidate_only`。候選 revision 為 `ai-pdm-prod-3a5dae3141e3`，smoke PASS，決策為 `CANDIDATE_READY`；activate-readback 未執行。不是一般流量發布。
- 唯讀 [service-state run 46935475731](https://github.com/jedchang0308-jenfu/AI-PDM/actions/runs/46935475731) 於 UTC `2026-12-02T18:04:25.364Z` 實際確認：原 serving revision `ai-pdm-prod-c44b9ea703f9` 為 **100%**，候選為 **0%**，無 reconciling。此診斷沒有 runtime 或 database mutation。
- 候選通過後，原 serving control 已 CAS 還原且與執行前完全相同。原 head 仍為 `AIPDM-MAIN-20261201-OPT-01`，不是未完成候選 head。候選的通知、GCS writer 及 outbox consumer 均禁用；沒有變更 IAM 或 Secret／credential。
- migration admission PASS。native 結果為 **applied 0、replayed 51、ledger 51、boundary PASS**，本次沒有新增套用 migration；不以外層 disposition 名稱推論有 schema 變更。
- 不可變 capsule：`gs://jenfu-platform-prod-aipdm-release/receipts/releases/AIPDM-DEV132-CAND-20261203-01/release-intent.json`，SHA-256 `1d6f33c4fa2edbe1bfc79c1f1754541c96a44fdcd3b398ae83219c501f4b2229`。stage ref／hash、原 serving control 與唯讀 service-state 收據整理於主工作樹 `.tmp/dev132-delivery-checkpoint.json`。

第 13 節的 25 項驗收分母保留。Provider CI 已驗證精確鎖檔建置、native PostgreSQL 及實際簽署 Principal／API／Edge 範圍；隔離 API 使用的是合成辨識來源，沒有宣稱原生 CAD 擷取或正式真人全流程驗收。候選 smoke 也不等於所有業務情境正式驗收。一般流量切換不在本次範圍；日後若要切流，依既有 full owner 流程建立新的授權 capsule，不能重用 `CANDIDATE_READY` 作為 GO。

DEV-133 已另外建立 `codex/dev133-contextual-numbering` 工作樹，基於上述合併 SHA，僅做本機開發與驗證。DEV-133 的新改動沒有包含在本候選中。
