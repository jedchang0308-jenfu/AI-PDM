# AI-PDM 開發任務

查功能用[文件地圖](documentation_map.md)。下表連到各次受測版本的結果、缺口及原始證據。舊編號沿用[原任務索引](../.ai-doc/dev_task.md#任務索引)，同號依業務名稱區分。後續進度只更新該任務的現況欄，既有證據留在原紀錄。

## 圖料、審核與用料

| 任務 | 結果與未驗範圍 |
|---|---|
| <a id="dev-137"></a>DEV-137 圖面預覽、辨識與進版 | [本機隔離 33/33](../.ai-doc/specs/DEV-137-drawing-workspace-simplification.md#local-acceptance)，未發布。[原始情境與修正](../.ai-doc/specs/DEV-137-drawing-workspace-simplification.md#checks) · [版本、測試及限制](../.ai-doc/specs/DEV-137-drawing-workspace-simplification.md#rd-results) |
| <a id="acceptance-dev-136"></a>DEV-136 圖料及附件同權 | [跨實例、中央撤銷與在途拒絕](../.ai-doc/specs/DEV-136-product-data-acceptance.md#autonomy-p0) · [附件取件與持鎖補驗](../.ai-doc/specs/DEV-136-product-data-acceptance.md#on-demand-ai)。隔離選跑未涵蓋真人登出。[原任務與歷史](../.ai-doc/dev_task.md#acceptance-dev-136) |
| DEV-135 流程精簡 | [1021 主流程、隔離建置與缺口](../.ai-doc/specs/DEV-135-pdm-lifecycle-simplification.md#dev135-evidence) · [發布前核對](../.ai-doc/specs/DEV-135-pdm-lifecycle-simplification.md#發布前核對)。[同案正式發行](../.ai-doc/specs/DEV-135-joint-release.md)的正式驗收另見[原任務](../.ai-doc/dev_task.md#dev-135-pdm-lifecycle) |
| DEV-134 共用編輯、儲存及返回 | [三工作台接線與交付狀態](../.ai-doc/dev_task.md#dev-134-shared-workbench-edit-save-return) · [C01～C07 各驗三個工作台](../.ai-doc/specs/DEV-134-shared-workbench-edit-save-return.md#4-驗收) |
| DEV-133 共用領號 | [三入口本機自動驗證與真人首次使用待驗](../.ai-doc/dev_task.md#dev-133-contextual-drawing-part-numbering) |
| DEV-132 提前領料號 | [原 25 項驗收與實測界線](../.ai-doc/specs/DEV-132-rd-part-number-batch-formal-release.md#13-固定驗收範圍25-項) · [PR #657 合併及候選 0% 讀回](../.ai-doc/dev_task.md#dev-132-rd-part-number-batch-formal-release)。該次未切一般流量 |
| DEV-130 PNG 預覽與正式檔門檻 | [本機自查與未發布範圍](../.ai-doc/dev_task.md#dev-130-png-preview-optional-pdf-formal-file-gate) |
| DEV-129 組立包上傳 | [09～12 傳輸與復原結果](../.ai-doc/specs/DEV-129-assembly-package-cad-bom-draft.md#recovery-results) · [U08、U09 與原案缺口](../.ai-doc/dev_task.md#dev-129-assembly-package-cad-bom-draft) · [原始案例](../.ai-doc/specs/DEV-129-assembly-package-cad-bom-draft.md#6-驗收) |
| DEV-129 獨立用料 BOM | [01～08 及 B01～B14 含補充情境](../.ai-doc/specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#dev-129-08) · [整合結果與未覆蓋組合](../.ai-doc/dev_task.md#dev-129-bom-results) · [首次儲存與重開](../.ai-doc/specs/SPEC-PDM-BOM-STAGED-REVIEW-RELEASE-001.md#組立入口首次儲存) |

## 解析、權限與平台接入

| 任務 | 結果與未驗範圍 |
|---|---|
| DEV-134 本人同權 AI 接入 | [Platform DEV-023 接線及原生分母](../.ai-doc/dev_task.md#dev-134-platform-ai-native-connection) · [隔離驗證及真人待驗項](../.ai-doc/specs/DEV-134-platform-ai-native-connection.md#驗證與尚待驗項) |
| DEV-131 共用 Windows 解析機 | [公司共用派工結案證據](../.ai-doc/specs/DEV-131-shared-windows-cad-parser.md#結案決議) · [本機 1021 後續修復](../.ai-doc/specs/DEV-131-shared-windows-cad-parser.md) |
| DEV-128 遮罩資料 | [匯入測試與正式來源、1020 切換條件](../.ai-doc/dev_task.md#dev-128-masked-local-production-snapshot) |
| DEV-127 管理員 | [本機 v2 與正式定義、換發及真人驗收缺口](../.ai-doc/dev_task.md#dev-127-platform-super-admin-pdm-consumer) · [分項證據](../.ai-doc/qa/DEV-127-platform-super-admin-verification-status.md) |
| DEV-126 前端權限 | [本機、整鏈與發布分項結果](../.ai-doc/dev_task.md#dev-126-frontend-permission-projection) |
| DEV-125、124、122 解析服務與舊缺陷 | [結案、取消修復及移交範圍](../.ai-doc/dev_task.md#legacy-handoff) · [原 7 問題／29 組](../.ai-doc/specs/DEV-122-self-use-acceptance.v1.json) · [Windows 與 CAD 未驗項](../.ai-doc/dev_task.md#dev-125-windows-service) |
| DEV-123 角色權限 | [管理生命週期與 20 個業務操作的個別結果、阻塞及取消範圍](../.ai-doc/dev_task.md#dev-123-role-permission-editor) |
| DEV-121 工作階段 | [撤銷與既有登入](../.ai-doc/dev_task.md#pdm-session-revocation) · [共用待審與舊案相容](../.ai-doc/dev_task.md#role-matrix-shared-review) · [工作台及背景工作實測](../.ai-doc/specs/DEV-121-login-session-permissions-and-background-jobs.md#workbench-health-results) |
| DEV-121 管理與研發 | [最高管理能力](../.ai-doc/dev_task.md#dev-121-system-admin-follow-up) · [研發能力](../.ai-doc/dev_task.md#dev-121-rd-capabilities) · [首次開通](../.ai-doc/dev_task.md#dev-121-authorized-first-login) |

## 其他任務與證據

[派工規則](../.ai-doc/dev_task.md#派工規則) · [未完成關卡](../.ai-doc/dev_task.md#pending-gates) · [外部阻塞與暫緩](../.ai-doc/dev_task.md#parked-scope) · [已完成任務及證據](../.ai-doc/dev_task.md#completed-results) · [歷史索引](archived/README.md)

[驗證設計與結果](qa/README.md) · [查證紀錄](qc/README.md) · [發布及復原](release/README.md) · [相容入口的維護範圍](specs/README.md#相容路徑)
