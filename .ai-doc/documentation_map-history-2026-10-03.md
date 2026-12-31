# HISTORY_ONLY：documentation_map.md 整理前原文

文件角色：HISTORY_ONLY；保存至2026-10-03文件CA的原文，不是現行施工或派工入口。原文中的「現行／唯一／下一步」僅代表當輪。

取代關係：本輪請讀[documentation_map.md現行入口](documentation_map.md)。正常Principal-only架構與驗收依各owner現行契約；只有核對原決策或證據才讀下文。

下方原文payload逐byte保留，SHA-256 `5886224e643e6ffd69ba56831758f5df102d34453510eb71ae104ce37e774857`；相對引用與anchor保持原目錄語意。已套用migration、receipt及凍結發布產物未被本次整理改寫。

<!-- BEGIN PRESERVED ORIGINAL BYTES -->
## R73 唯一現行續點（2026-10-03；本機修正通過，未發布）

PR197 已合併 main c3b90abf8bfa4fcb0f3a8905f8c6356e14a4c4c5；R72 owner build-only 37092842311 與新映像 native inspection 均 SUCCESS。附件儲存第一次真實 saved plan 在 apply 前拒絕：Terraform 1.14.5 / Google 7.45.0 將已讀取的兩個 data source 放在 prior_state，resource_changes 只有三個 managed create；舊合成 fixture 未覆蓋此格式。失敗 binary/journal 保留，沒有建立 bucket、套用 IAM、migration、candidate 或切流。

本批已在 storage 專屬 validator 分開驗證完整 configuration、data readback、managed changes 與完成後 state；通用 gate、完整地址、精確 owner、四項 provenance inputs 與不可變 saved-plan/apply claim 不變。versioning 明寫 false；僅首次 create 的未設定 website／computed deleted 可延至完整 state/provider readback 確認，identity／permission／binding／retention 仍須已知且精確。100 個 storage 案例、owner continuous 測試、abort 6 案與 DB boundary 已通過；獨立差異審查未發現 P0/P1；唯一 P2 完成旗標已補強。clean-lock typecheck/build 由本批 PR 必需 CI 收斂。唯一下一步：一個 PR及必需CI → fresh owner package/build → own saved plan/apply/provider/effective IAM → full-release → F01–F10。R69 infra與Secret v2核對後沿用；Windows host確認仍取消，正常provider與必要業務驗收不縮減。

證據由既有 DEV-121 QA businessStorageActualPlan20261003R73 與 JENFU/DEV-015 output/dev-012/inputs/dev121-r72-business-storage-plan 追溯。下方各輪僅為歷史讀點，不是有效執行佇列。

---

## R71 歷史續點（2026-10-03；候選修正，未發布）

PR196 已由 required CI37089857221 通過並合併 main 290c84a4965edd686c321ce02cc915049df160a1；R69 APP_INFRA_B 已套用專用 workload Secret/accessor，R70 Secret version2 已 ENABLED 且使用三個獨立 technical actors。R70 build-only run37090907394 FAILURE，app build成功但完整 native inventory 在 /home/nonroot 因 root cap-drop=ALL 缺少 DAC 讀取能力而 EACCES；migration/candidate/traffic 均未執行。不是 R66 vDSO 或應用授權錯誤。

本批僅給 offline、read-only、無 host mount 的 inventory 加 DAC_READ_SEARCH；保留完整掃描、EACCES fail-closed、正式 image USER 及後續 nonroot loader probes。固定已建 ef86… image 的 focused Cloud Build13765e18-f8c5-448f-885a-d97cb12581bc SUCCESS，570 ELF 及 Node/sharp/SQLite loader 指紋均符合兩項既有 GCC policy。這是修正的真實診斷證據，不代替新 source owner scan 或 L4；原 HIGH 留存。 聚焦43案、完整owner127案、abort6案及DB boundary通過；受影響clean-lock CI、source merge與正式發布仍待。

下一步：同批修正/回歸/既有文件一個 PR與必需CI → fresh source-bound infra reuse/capsule → build-only → own business-storage saved plan/apply/effective IAM → full-release → F01–F10 Production L4。R69 infra與Secret v2可核對後沿用，無須再次建立。Jed現行Platform→OrgMaster/AI-PDM正常入口已成功，但附件/審批/背景等正式業務尚未完成。正式Windows host確認仍取消，功能驗收不縮減，grant counter7/8不變。下方R68及更早全部是歷史讀點。

來源證據：JENFU/DEV-015 output/dev-012/inputs/dev121-r70-owner-failed-readback.json、dev121-r70-native-inspection-build.json、dev121-r71-native-inspection-build.json、dev121-r71-inspection-check.json；本owner既有 GCC QA 的 inventoryReadAccess20261003R71。診斷log SHA256 f8ff6823b5f76696231ff947811d7ed923210f8af6f2ba021a0d65f832cb0e28。

---

R68 同批發布接縫修正（PR196）：首次 CI run37089382001 的 Production Slice QC 在 npm audit 發現 `@fastify/busboy` 3.2.0 的兩項 HIGH；僅將 transitive lock 升至 3.2.2，production audit 0 finding，不放寬 gate。原 owner workflow新增固定 `executionMode=build_only/full_release`（預設 full），前者只完成原 prepare/build 並成功結束，不執行 migration、candidate、rollback或terminal。依同一未過期 capsule 完成 business-storage saved plan/apply/effective IAM 後，再以 full_release 續行；prepare/build驗hash重用，cached prepare仍重新讀六個前提、期限及live baseline，任何漂移在migration前拒絕。已通過原owner suite125案及continuation負例；此補批乾淨安裝、build及跨PG必需CI仍待。沒有新增人類核准或發布身分。
## R68 歷史續點（2026-10-03，PR195已合併，R67本機整鏈證據保留）

R68 GCC續點（2026-10-03）：Jed gcloud登入已確認恢復；固定a417…映像的R65A disassembly／overflow probes、R66b成功子步驟與R66c實際Node／sharp／SQLite loader證據已核對。R66b整體FAILURE完整保留，R66c SUCCESS補足vDSO處理；僅關閉基線調查，不把舊artifact或本機測例當作新候選發布證據。同一owner consumer新增CVE-2026-95619專屬hash-bound評估，每個候選重新核對完整native與loader fingerprint；原CVE-2026-102010政策不变，原始HIGH保留，其他HIGH／CRITICAL與任何證據漂移仍拒絕。runtime template拒絕loader-control environment／Secret binding，既有revision readback核對command／args／volumeMounts。本機owner QC（含abort／DB boundary／typecheck／isolated build）已通過、primary SQLite不變且暫存已清理；immutable assessment及六份原始證據已create-only發布並hash讀回。protected PR／CI、新owner package與每個新artifact的實際inspection、workload Secret、business storage apply與Production L4仍待；不新增人工核准、主任務或正式Windows host確認。證據由JENFU/DEV-015 `output/dev-012/inputs/dev015-r68-loader-baseline.json`與本owner既有GCC QA的`alignedNewApplicability20261003R68`追溯。

唯一有效施工方向沿 [DEV-121 現行交付](specs/DEV-121-target-authorization-boundary.md)：既有Cloud SQL＋永久own GCS檔案儲存，Principal-only人類initiator與server-bound workload。R67本批workload整合完成（本機，未發布）：PNG capability先前能要求PDF種類的共同缺口已修正，種類在DB前按server actor能力拒絕；實際HTTP拒絕後job仍queued/unlocked，再由native PNG worker完成。更新後actual Org001–029／AI076／PG18.4整鏈、附件command/replay／receipt/outbox／worker／fresh-process下載再次通過；lint、typecheck、新候選隔離build／主SQLite不變與OS清理通過。Luna唯讀復審無阻擋。session及storage仍為合成Principal/task-local，不能作provider或Production證據。grant counter維持7／8。證據沿JENFU/DEV-015 `dev015-r67-workload-completion-checkpoint.json`；PR195已合併 protected main a712e03427529541d7084b6c716695bacbe95c28；此source merge不升級R67本機整鏈的合成session／task-local storage證據層級。R66成果保留歷史。

正式Secret數字版本／ENABLED readback、GCC閉包、storage apply/effective IAM與normal-provider／Production functional L4仍待。正式Windows worker host確認／驗證已由人類於2026-10-03取消，從本輪及發布前置清單移除；不表示已選定或部署常駐host，也不宣稱PASS。R67既有Principal／claim／scope／command／outbox與背景工作功能驗收不變；本機worker證據仍限定其實際層級。費用已接受，US$10/月非硬上限。下方舊輪次、逐人過渡及bridge步驟只保留歷史，不作執行指令。

**R63 歷史同批儲存來源契約（未推送／未發布）：** 正式附件用量費用已於2026-10-03獲人類接受，每月US$10為目標、非硬上限。V3 profile／strict validator／runtime template 回歸固定own GCS四個binding，拒絕local／legacy project／release或sibling bucket／缺欄／credential fallback；與R62完整附件流程沿同分支集中交付。既有continuous tests／QC／abort／db boundary／typecheck／isolated build已通過，primary invariant與cleanup通過；尚無actual bucket/apply/IAM或Production L4證據。沿既有QA businessStorageRuntimeBinding及business-storage README R63續接，舊費用pending記述保留為歷史。

**F08 R62 歷史同批本機整合（未推送／未發布）：** 正常Principal附件POST＋相同key/content重播→單一receipt/outbox/job→真實native worker→heartbeat ready→新Vitest進程正常preview metadata／原檔與derivative下載hash讀回通過。owner驗證receipt v2 actor binding、Principal/company、固定correlation、result/aggregate及content hash；actual Org001–029／AI076／PG18.4，personal與privileged業務角色都通過。R60 metadata TEXT解析錯誤與R61／R62結果分別留證，不更改授權政策或共同grant counter7／8。task PG／port／TEMP／runtime／lease已清理；仍是合成session/task-local storage，正常provider／正式GCS／完整候選與Production L4未完成。PR193已合併main4100aa606748ce56a7456efcaa813267265ba71b且必需CI37035196644 SUCCESS；R62修正沿同分支集中，不另開小PR。QA沿用nativeAttachmentReadback；下方舊current敘述僅為歷史。

**DEV-121/F08 R59 歷史本機整合（未發布）：** 實際附件 POST201 → Principal command → enqueue → 原生 Windows Shell worker → PNG hash／尺寸／company／initiator／job succeeded 讀回及完成後來源403，在 actual Org001–029＋AI076 PostgreSQL18.4 下通過 personal／privileged 業務角色。修正共用 part／drawing source lookup 的未定型 NULL 參數，CAST AS TEXT 保持公司scope，不擴權；opt-in worker 計數誤差與程式缺陷分開留證。task-local repository／合成registered session／synthetic service token不代替provider、正式GCS及Production L4；private receipt／outbox明確讀回和restart durability仍待補。本輪PG／port／TEMP／runtime／lease已清理，counter7／8。F02 R55已由PR192合併main8498725dcc661edb110d66308ece898c063d0570，必需CI37032256877 SUCCESS。完整證據見既有QA的nativeAttachmentComposition；下方較舊source待送審或候選敘述保留為歷史。

**DEV-121/F02 R55 歷史本機整合（未發布）：** 正常 candidate GET → exact published provider pair → account POST → 真實 v4 grant／active catalog／serializable owner command → commit201／replay200／Principal、Employee、pdm_user_id、公司及單一 receipt 讀回已通過；新 profile 保持 suspended。actual Org001–029／AI076／PG18.4 整鏈24cases成功，既有技轉流程保留。修正 provision service 把具型別撤權拒絕包成503的問題，沿既有 allowlisted HTTP taxonomy 回應；未知錯誤仍503，不擴權。合成session／測試receipt owner讀回／多alias精確選取與隔離Origin的測試誤差已排除；native runtime、port、TEMP、leases均清理。counter7／8，正常Google與Production L4仍未通過；完整證據沿用既有 `.ai-doc/qa/DEV-121-principal-profile-command-postgres-2026-10-02.json` routeComposition，source尚待送審。下方較舊候選／待驗狀態保留為歷史。

DEV-121/F02 native profile command evidence：`.ai-doc/qa/DEV-121-principal-profile-command-postgres-2026-10-02.json`，含actual producer／consumer source hashes、commit/replay/readback及cleanup；不作Production證據。

DEV-121/F02 現行 account command修正：`db/postgres/076_dev121_principal_account_command_grants_v4.sql`；owner profile order27，actual producer native probe在 `scripts/qc-dev-121-numbering-owner-grant-postgres.mjs`；不新增主任務。前後證據由 JENFU/DEV-015 R48 checkpoint追溯。

# AI_PDM Documentation Map

**DEV-121/F08 R42 歷史候選：** 同一 owner-local 儲存入口新增 immutable plan receipt 與 same-binary apply／state／output／provider readback。忽略可修改的本機摘要，重新讀回 own release bucket 的 hash/generation-bound 收據、當前 protected source／owner inputs、固定backend與frozen檔案；apply前先以固定own receipt URI建立write-once remote claim，只有首次publisher可執行，複製本機目录不能重跑；unknown outcome採GET-only reconciliation並保留永久claim。輸出仍releaseAuthority=false、effectiveInheritedIamVerified=false，不代替正式業務驗收。費用仍待決定且本輪未init/plan/apply；R41 plan-only措辭只保留當時歷史狀態。實作限制：[業務儲存 README](../infra/google-cloud/dev-121-business-storage/README.md)。

## DEV-121 R30 現行交付（2026-10-02，本機及真實 PostgreSQL 整合通過，未發布）

現行施工以 [DEV-121 R30 契約](specs/DEV-121-target-authorization-boundary.md) 的背景來源續修首段為準；holder-only source HTTP與兩個正常preview worker已本機修正，PG/HTTP獨立worker續批7案已通過並清理，尚待native extraction與live GCS。PR183已合併main46587ce7045d，a27854ecb兩項required CI與完整build通過，未發布；專用業務儲存root/profile與actual plan-content checker已準備，22項純JSON負例與targeted lint/fmt通過；owner真實bindings/readback/費用仍待，未init/plan/apply，詳見契約首段；下方 R20 及更早讀點保留歷史，不是另一套待執行佇列。Jed 管理 Principal 須能依已發布 rd／rd_manager／pdm_admin 與公司／資源範圍完成日常 PDM 工作，不增加管理員 bypass。

整批附件候選涵蓋正常清單、上傳、canonical 下載、刪除／還原／重播、preview 命令與背景完成契約。正常下載已修正 page／action 分類不一致；命令以 verified Principal 授權，owner bytes 與稽核先於檔案交付。完整 OrgMaster producer→AI-PDM disposable PostgreSQL 已驗證指派／撤權／scope 及實際附件 HTTP 操作，仍使用 synthetic session；隔離 build 與受影響回歸通過，既有 CI job 納入測例，不新增人工 gate。

正式仍 R26 ai-pdm-prod-e31f277922df。R29 已合併但 owner run 在無執行步驟時取消；舊 capsule 不重用。尚待 durable 業務儲存費用決策及 live provider、實際 preview/background、必要技轉審批、三系統登入／登出／回復與 Production L4。私有 GCS adapter 預設停用，不以 mock 或本機 PASS 宣稱上線完成。跨專案證據：JENFU / DEV-015 / F08–F09，`output/dev-012/inputs/dev015-r30-attachment-principal-read-local.json` 的 normalDownloadAuditBatch、candidateSourceReadinessBatch；失敗、修正、runtime 清理證據均保留。



**DEV-121 現行發布可靠性子項：R20 provider traffic 行序修正（2026-10-01）。** 沿用 JENFU/DEV-015、ORGMASTER/DEV-057、AIPDM/DEV-121，不新增主任務。三 owner Principal-only activate 改依精確 revision／tag 配對，不依 provider 陣列順序；維持列數／比例／UID／recovery 拒絕條件。三 owner 18 項聚焦測試及獨立唯讀審查通過，protected PR／required CI／新 capsule 與正式業務 L4 待完成。共同根因及真實唯讀因果證據由 JENFU/DEV-015 inventory R20、`dev121-r19-traffic-order-diagnostic.json` 追溯；歷史 R19 capsule 不重跑，人類 AAL1／Principal-only 政策不變。

## 現行施工（2026-10-01 人類 AAL1／Principal-only）

R18 發布可靠性增量：AAL1 runtime #172 已合併 main e702f857，runner image rotation receipt 已透過 JENFU #83 原生 finalize-only 恢復，沒有再次 apply。074/application candidate/切流/L4 仍未執行。目前 active control 是已建立 candidate、完成清理且仍 MANUAL 0 的 PRE_ACTIVATION_ABORTED；本 owner 新增專用 continuation verifier，串接 sealed terminal→rollback→candidate→deployment/migration、source lock、control、GitHub run、獨立 ready revision 與原流量讀回。routine-authority 與 prepare 共用；不偽稱 RELEASED/ROLLED_BACK，不覆寫 control，不啟用旧流量。原 maintenance ROLLED_BACK helper 語義不變。純記憶體聚焦 23 tests 與真實 provider 唯讀 verifier 通過，唯讀證據 JENFU/DEV-015 output/dev-012/inputs/dev121-r18-abort-verifier-readonly.json（不是 release authority）。required CI 執行 native owner tests 與 qc:dev-117:continuous（含 isolated build／primary invariant／cleanup），不在工作站新增高成長 build。


取消人類與管理員強制第二因子／AAL2，單因子如實 AAL1；不採逐人 pilot、不使用 UID/email/profile/local ACL fallback。Google／GitHub／Cloud 管理 MFA 不變。OrgMaster 發布 typed Principal/grant，Platform 管登入/session，AI-PDM 判斷能力與資源權限；已停用與未核實帳號保持停用，已完成一次性 cohort 不重 apply。

本批 runtime、074 forward-only migration、owner migration fence與測試集中驗證：修改的 23 個聚焦 test files 156 PASS；owner-native suite 97 PASS；typecheck／DB boundary PASS。OrgMaster→AI-PDM 真實 PostgreSQL 22-case 指派／撤權／scope／技轉與管理 HTTP 整鏈 PASS，session 為受控替身；074 專用 PostgreSQL harness 最終 26 項 PASS，metadata／session invalidation、actor grant／scope／lifecycle／撤權均驗證；三次 synthetic fixture 失敗完整保留，cluster／port／temp cleanup 全通過。受控證據：[AAL1 PostgreSQL receipt](qa/DEV-121-human-assurance-aal1-postgres-2026-10-01.json)。來源 merge、fresh runner image／APP_INFRA_IMAGE_ROTATION、Principal-only recovery／fence／intent、正式發布與 F01–F10 L4 尚未完成。現行契約：[DEV-121](specs/DEV-121-target-authorization-boundary.md)；跨專案受控證據 JENFU/DEV-015 `dev015-aal1-cross-owner-postgres-20261001-r3.json`。下方 R17／AAL2／TOTP／Workspace trust 僅留歷史，不再施工。

## R17 執行狀態（歷史紀錄，已被 AAL1 決議取代）

OrgMaster R17 owner run `36823937856` 為 `SUCCESS`／`RELEASED`，source revision `30cac631e7971b7f9dcdb40a6c96cb6047867072`。正式 revision 為 `orgmaster-prod-eb6cc270f2b7`、generation `204` 承接 100% traffic、無 candidate tag。正式 browser 部分流程：初始 SSO 為 `07:08:38.938Z`；於 `07:16:01Z`（elapsed 442 秒，超過 wire 60 秒）Org `GET /api/auth/me` 仍回 HTTP 200、`principalPresent=true`。真實 UI local logout 後 Org `/api/auth/me` 回 401，而 Platform `/api/auth/me` 仍為 200、Principal 仍存在；未執行 global 或 AI-PDM logout。這只證明 Org local logout 的部分 Production 行為，不代表完整 F01／F09 或 L4。Migration readback 為 `0 applied／28 replayed`。

AI-PDM R17 one-shot cohort apply 與 idempotent replay 均成功：1 個 profile activated、3 個 withheld；replay 為同一 receipt SHA-256 `977da4d3bc1a1ea898d059152b3abc17ee667160ab79f404e99f1ccbb3b6f28a`。cohort 不回退、不重新 apply；Job 刪除後 provider readback 為 404。

AI-PDM full owner run `36825643088`（source `3ade17707f166985c34cf70743705464b11e7323`，重用 R15 capsule）在 candidate verify 失敗，terminal state 為 `PRE_ACTIVATION_ABORTED`／control `FINALIZED`；callback evidence 是 stage `session_issue`、code `auth_token_invalid`。activate／canonical 未執行。Provider readback 為 generation `75`、`MANUAL 0`、無 candidate tag。

現有 smoke refresh token 的 provider claims 為 `sign_in_provider=password`、`second_factor=null`、`amr` 不含 MFA、`email_verified=true`，不足以滿足 privileged Principal 的 AAL2。Candidate env 為 `PDM_TRUST_GOOGLE_WORKSPACE_MFA=false`、legacy pilot `PDM_ALLOW_GOOGLE_WORKSPACE_AAL1_PRIVILEGED=true`、domains `jenfu.com.tw`。已保存的 Google Admin screenshot 顯示 root OU 的 2-Step Verification enforcement 為 OFF；child OU 設定未知，政策未修改。故目前 callback 拒絕符合 fail-closed 契約，沒有證據指向 grant-v3 defect，也沒有 Workspace MFA 已驗證的結論；不得降低 AAL2 或藉 pilot 放行，Workspace policy 後續處置待人類決策。

Candidate smoke 使用 refresh-token credential，沒有互動 MFA challenge；現行 receipt 未攜帶同次 source-bound provider facts。Platform dca165 producer 將 Firebase `amr=mfa` 映為 AAL2、僅將 `sign_in_second_factor=totp` 傳為 `secondFactor`；AI Principal resolver 重新計算 assurance，不採 handoff 的 `assuranceLevel`。須以經核實的 Google／TOTP MFA 身分取得同一 candidate 的 redacted provider-facts evidence，且不得猜測 email 綁定。

AI-PDM 本機驗證：`npm run test:dev-117:continuous` PASS 97/97、`npm run test:dev-117:abort` PASS 6/6、`npm run check:db-boundary` PASS（11 governed files）。continuous suite 的 task-owned recovery test 使用 loopback 動態 port，並在 `finally` 關閉 server；未啟動 app runtime 或雲端動作。`npm run qc:dev-117:continuous` 未執行，因其命令鏈含 `typecheck:app`、`build:isolated` 並寫入 owner report。

F01–F10 Production L4 尚未完成；Org browser 證據只覆蓋上述部分流程，cohort receipt 與 AI-PDM candidate failure 也不代表完整端到端業務驗收或 L4。JENFU/DEV-015 currentCheckpoint=`deliveryCheckpoint20261001R17`。

精確 readbacks（Jenfu-Platform root）：`output/dev-012/inputs/dev057-stage-readback-20261001-r17.json`、`dev121-one-shot-apply-20261001-r17-state.json`、`dev121-full-owner-workflow-20261001-r17-state.json`、`dev121-ai-pdm-full-stage-readback-20261001-r17.json`、`dev121-assurance-cause-20261001-r17.json`、`dev015-orgmaster-browser-assertion-ttl-20261001-r17.json`、`dev015-orgmaster-local-logout-20261001-r17.json`。

### R11／R12 前置查證紀錄（僅供追溯，不再是施工指令）

Principal-only 與 F01–F10 固定必要業務分母不變。三個 GCC applicability adapter 已通過既有 required CI 並合併：Platform #78（dca1658）、OrgMaster #83（8e6c123）、AI-PDM #170（3ade177）。精確 merged-source、recovery 與 scan 證據見 [本 owner 受控紀錄](qa/DEV-121-gcc-pbds-applicability-2026-10-01.json) 的 postMergeDelivery20261001R11；原 R10 查證完整保留為歷史，不再是待合併施工指令。

GCC 仍只對 CVE-2026-102010／Debian 13 gcc-14 14.2.0-19 與本 owner 完整 compiled-input 查證作 NOT_AFFECTED。原始 HIGH 保留，其他 HIGH／CRITICAL 或未知／漂移 native code 照常拒絕。Platform R11 真實 owner workflow 已對新 application digest a530fe97… 完成 build／SBOM／精確容器隔離檢查並產生 scan PASS；不是以來源名稱、符號搜尋或套件版本推論不受影響。OrgMaster／AI-PDM application full-owner scan 尚未執行，不用先前 artifact PASS 代替它。

三 owner 新合併來源的 Principal-only recovery 已建立且 provider 核對（generation 91／189／72），沒有切流或 candidate tag；原 UID 授權版本不能作切換後回復。全部 runner／controller Docker COPY 輸入與實際已套用 executable 逐檔一致，故未重建或旋轉。OrgMaster 使用自己的 native preparation 與 fresh-source provider infra receipt，不套用 Platform producer 的不存在 stage；R8 未套用的 image/receipt 不再當基線。準備工具失敗及 plan-bytes 未保留的限制留存。

Platform 正式 session/code census 於 01:50:23Z 為 active v1/v2=0、recent v1=0。R11 workflow #36803272241 在 migration 出現 fetch failed，candidate／切流未執行，已由 owner failure workflow 封存 PRE_ACTIVATION_ABORTED；02:10Z 再讀仍 MANUAL zero、原 revision100%、無 tag、Job 範本已還原。不能由 terminal 的 NOT_APPLIED 宣稱獨立證明完整 ledger 無變動；既有 forward-only runner 在新嘗試時須仍核對 ledger 前綴及原 checksum。

已取得新證據：同 immutable runner／identity／bundle 的只讀 token、GCS metadata、media、CRC／bundle hash／target 十個 entries 均成功，未連接或寫入 DB；診斷 Job 已精確还原。原失敗 fetch 步驟仍未知，Direct VPC startup 延遲僅是可能原因，不當成已證根因。Platform R12 #36805052755 的 prepare／build／scan 已通過，新 application digest a0c99cef… 有獨立精確容器檢查；截至 02:53:12Z migration 等待 hosted runner，無人工核准等待，02:51:56Z provider 仍 generation91／MANUAL0／原 revision100%／無 active migration。保留 R11 失敗；若再失敗，先取得步驟與 cause 證據，不原樣重跑。這批是發布工具／artifact 進度，沒有新增已完成業務流程；grant-v3 共同邊界最新 9/30 受控盤點已記11次，並記載已通知重估；這輪不增加該累計。較早6次只是當時快照。後續同根因再次失敗須先取得新證據，超過8次的重估規則仍有效。

唯一施工順序：完成 Platform full v2→OrgMaster grant-v3/full→AI-PDM migration-only→同 R11 fresh fence cohort apply／replay→AI-PDM full owner→F01–F10 Production L4→入口重開。AI 在 cohort 前不得建立 candidate/tag 或改 generation72；未核實及原停用者保持停用。禁止逐人雙軌、舊 capsule／fence 與 UID 授權回復。正式業務、同窗切流與 L4 未完成。JENFU/DEV-015 baseline currentCheckpoint=deliveryCheckpoint20261001R11；下方全部日期快照僅供歷史追溯。

L4 執行準備：沿用 JFS9014／JFS9015，先讀回 OrgMaster 已發布 typed Principal，再走既有 AI-PDM Principal 新帳號 UI／provision 契約建立應用 profile；callback 不自動建立，不用 UID／email 猜測綁定，不取代歷史 cohort 核對。目前尚未啟用、指派或建立這兩個測試 profile。既有 Playwright CLI 0.1.22 可啟動且沒有既有 CLI browser session；Codex CUA kernel 的 Windows error5 另列工具限制，沒有修改安全設定。一次性 apply／replay 腳本已更新最新 R11 operator／census／fence 並通過語法檢查，尚未執行。

## 歷史施工快照與原契約（保留追溯）

> **2026-10-01 F06 共用設定根因及現行施工：** PR #166 已合併 protected main dcfa607；新 immutable owner operator 讀回 workbench canonical_only／dev090-v1／rowVersion 9／expectedCommit 91de3a65df58dc60ddde88aab5263e9470a84565，serving ai-pdm-prod-f5ee2af2d7ec 沒有 PDM_BUILD_COMMIT，舊 guard 因而比較 local-dev，release profile 也未携帶此值。這是已核實的必要 workbench／審批共同缺口，不是 grant v3 映射錯誤。新候選使用 owner profile 固定的 PDM_WORKBENCH_AUTHORITY_COMMIT 綁定已發布資料契約；application source／image 仍由原 owner release provenance 證明。Production 缺設定、錯 revision、非 canonical mode 或錯 schema 均拒絕，不 fallback 到 build SHA。token 的公司／profile 業務關聯与簽章保持，授權主體仍只來自已驗 principal_id；不改資料庫或已套用 migration。disposable PostgreSQL reviewer fixture 使用相同明確 binding，禁止以 local-dev seed 推論正式可用。新來源 recovery 已備、臨時 read-only Job 已刪除；實際 application release、資料轉換、正式儲存／provider／browser／L4 未完成。精確 evidence 與修正驗證將保留於 [native QA](qa/DEV-121-workbench-runtime-contract-2026-10-01.json)；下方逐人過渡及舊日期紀錄均為歷史，不再是施工指令。

> **2026-10-01 DEV-121 現行增量：** ORGMASTER/DEV-057 grant v3 在 native PostgreSQL 下完成指派、撤權、scope、委派來源撤權／到期／未核實身分拒絕；本 consumer 完成實際料件建立／修改／送審／指定 Principal 核准與圖面上傳／送審／退回修正，原技轉／下載鏈仍通過。fixture 首次建立正確不可變 Principal profile，未刪除重綁或放寬 grant。來源與失敗／清理見 [native 證據](qa/DEV-121-review-delegation-postgres-2026-10-01.json)。PR #165 已合併 main 810f331b6；本批尚待 protected PR／CI／merge。writer-readback.v2 新增持久工作台 mode／expectedCommit／schemaHash／rowVersion 的唯讀欄位，不將零 writer 或 local canonical seed 當可用性證明；下一步由新 official source immutable operator 讀回 Production。真實 provider、正式儲存／browser／L4、停寫轉換與三 owner 切流未完成。下方舊日期文字只保留當時快照。

> **2026-09-30 F05 最新候選：** 七個編號命令將同次已驗 Principal 傳到共同稽核寫入點；保留 profile 業務 ID，PostgreSQL 稽核固定 Principal／profileVersion／actorKind／reason，缺少或混用 actor 整筆回復。OrgMaster 實際 grant v3→AI-PDM native PostgreSQL 的建立、料號／圖號／圖料追加、重播、reload／搜尋，及撤權／錯 scope／跨公司正反鏈通過；未擴權、未新增 migration。Session 仍為受控替身，頁面／真實 provider／正式切流與 L4 未驗；本機整鏈不升級完整業務完成度。 [native 證據](qa/DEV-121-numbering-owner-grant-postgres-2026-09-30.json)。PR #164 已合併 main 5fd4d31；本批修正仍須 protected PR／CI／merge，新 application source 不沿用舊 source-bound artifact 作發布。

> **2026-09-30 F07 交接／採購真實 PostgreSQL 下載增量。** 既有 D57-21 現串接 OrgMaster 真實發布 writer／grant v3、受限 AI-PDM PostgreSQL、交接與採購 GET、Released／公司資源、實際檔案位元組與 Principal 稽核；指派／撤權／異 scope、未發布／舊版本／跨公司與檔案竄改正反鏈通過，D57-21／22 完整 22 項與 28 項聚焦測試 PASS。首次撤權下載回 503 的證據已保留；共同根因為 Principal HTTP 入口將 typed entitlement 拒絕當成依賴故障，現於單一共用邊界沿既有 taxonomy 修正，未知例外仍回 503、未擴權。共同邊界累計失敗 11；已通知並按同一根因修正。R5 同庫再驗送審原檔案下載／PDF 預覽、檔案與 submission／公司歸屬、實際 bytes／Principal audit，以及缺檔／竄改拒絕；八個發布階段各九項 HTTP 檢查與既有 D57-21／22 均 PASS。R3 是測試隔離的暫存 DB 名稱檢查錯誤，已保留並於 R4 修正，不重複算作共同授權契約失敗。Session 為替身、storage 為 task-owned local adapter；真實 provider／正式物件來源／瀏覽器與 Production L4 仍未驗，不能升級完整 F07 或整體上線狀態。[native 證據](qa/DEV-121-published-package-grant-postgres-2026-09-30.json)，producer 完整來源證據引用 JENFU/DEV-015。

> **歷史施工快照：2026-09-30 一次性 cohort operator 本機整合（其後 PR #163 已合併並完成 immutable operator／zero-traffic recovery 讀回，尚未正式轉換）。** 既有 inventory Job 的 v3 `principal_only_apply` 接到唯一 owner 交易；輸入僅引用不可變來源收據與原 source operation，取得 cohort／table locks 後再核對 live manual-zero fence、同來源維護 recovery revision 及零 owner writer。已提交 operation 的重播不再要求舊停寫狀態，只讀回原結果並補發相同 GCS bytes；輸入漂移拒絕。真實 disposable PostgreSQL 已驗 writer 拒絕、寫入後失敗整筆 rollback、提交、重播、變更 input 衝突及零本機 ACL。來源／封裝／transport 20、owner primitive 4、PostgreSQL 20 與 typecheck PASS；[native 收據](qa/DEV-121-one-shot-inventory-operator-postgres-2026-09-30.json)。現為未提交候選，下一步 protected PR／merge、source-bound operator image／recovery proof，再於三 owner 停寫視窗使用；不另建 bridge 或逐人切換。下方早期「正式 apply runner 未接起／待實作」為歷史快照。F01–F10 正式狀態不升級。

> **2026-09-30 DEV-121 F08 獨立 worker 進程**：[現行授權契約](specs/DEV-121-target-authorization-boundary.md)與 `JENFU/ai-doc/qa/DEV-015-aipdm-recognition-worker-process-postgres-2026-09-30.json` 記錄實際 worker process→claim／heartbeat／holder-only source-content／complete HTTP handlers→受限 PostgreSQL；來源大小／雜湊、發起 Principal 與 adapter 結果讀回通過，18／18，臨時資源已清理。正式 CAD 解析、outbox delivery、provider／Production L4 仍待驗證。

> **2026-09-30 DEV-121／DEV-057 跨 owner 送審整鏈**：[現行 consumer 契約](specs/DEV-121-target-authorization-boundary.md)與 `JENFU/ai-doc/qa/DEV-015-orgmaster-aipdm-grant-v3-submit-review-postgres-2026-09-30.json` 記錄 OrgMaster 發布 grant v3 後的 Draft 送審、精確 reviewer 待辦、審批及 Principal outbox；撤權／異 scope 不寫入。全套 21／21，仍屬本機同庫證據；真實 provider、候選 runtime、Production L4 未完成。

> **2026-09-29 AIPDM/DEV-121 全鏈盤點（進行中）**：[293 method 受控清單](specs/DEV-121-authorization-caller-inventory.v1.json)與 [本 owner 契約](specs/DEV-121-target-authorization-boundary.md)逐項保留 route policy、caller 線索、守衛、處置與證據缺口；標記只作待追線索，不能替代語義／Production 驗證。與 `JENFU/DEV-015`、`ORGMASTER/DEV-057` 合併根因後集中重構。

> **2026-09-29 DEV-121 來源 receipt 校驗及指紋更正**：[現行 DEV-121 契約](specs/DEV-121-target-authorization-boundary.md)已依 GCS bytes 修正 SHA-256 抄錄，並新增 fail-closed source／cohort receipt 驗證器；實際唯讀 receipt 與合成負例 PASS。正式資料及 traffic 未改，切流條件仍未滿足。

> **2026-09-28 DEV-121 全 cohort 正式 source readback**：[現行 DEV-121 契約](specs/DEV-121-target-authorization-boundary.md)記錄受保護來源、immutable operator、唯讀 Job 與受限 receipt：4 筆歷史啟用 profile 中 1 筆精確已核實、3 筆 withheld。一次性 Job 已清理，正式資料／traffic 未改；此證據不代表 one-shot apply、候選切流或 Production L4。

> **2026-09-28 DEV-121 來源重驗**：[DEV-121 現行契約](specs/DEV-121-target-authorization-boundary.md)另封存第二次 Production 唯讀 receipt：4 組 Firebase pair 中只有 1 組與 OrgMaster 已發布 canonical／typed 身分一致，3 組仍無可用綁定；不能依 email 或歷史 Google 列補授權。正式資料與 traffic 未變。

> **2026-09-28 DEV-121 全 cohort 正式基線**：[現行 DEV-121 契約](specs/DEV-121-target-authorization-boundary.md)記錄 AI-PDM Production 唯讀盤點的受限 receipt：4 筆歷史啟用 profile 全缺 Principal account，0 筆達可切流條件；Job 已清理，未改 traffic／資料。這取代下方「尚未執行全員讀回」的舊狀態，並不表示已核實個人歸屬或完成轉換。

> **2026-09-28 DEV-121 owner ledger floor**：[DEV-121 契約](specs/DEV-121-target-authorization-boundary.md)與 [任務板](dev_task.md)記錄三 owner 正式 migration 前置已發布，AI-PDM 唯讀 owner proof 現拒絕早於 Platform 010／OrgMaster 027／AI-PDM 020 的收據；不等於 cutover apply 或 L4。

> **2026-09-28 DEV-121 Production 單人預覽證據**：[DEV-121 任務紀錄](dev_task.md)保留 Jed 唯讀 operation、operator source／digest、唯一啟用排序的 owner UI readback 與受限 receipt 指紋。這只證明單人 workspace shadow 無缺口，`applyAllowed=false`；全 cohort 歸屬、完整 resource／delegation 等價、recovery、service 切流與 Production L4 尚未完成。

> **2026-09-28 DEV-121 正式來源決策**：[ADR-PDM-RELEASE-SOURCE-001](decisions/ADR-PDM-RELEASE-SOURCE-001-small-team-official-source.md)固定 PR／Codex QC／required CI／provider branch protection 的真實證據，不要求第二位人工審查者；active ruleset 與 classic protection 已讀回，但文件本身不能當成 owner release PASS。

> **2026-09-26 DEV-121 R5 現行診斷／來源 policy**：[同一 DEV-121 契約](specs/DEV-121-target-authorization-boundary.md)記錄 R5 私有 profile label、三個未映射 Firebase pair、共用信箱承接與正式 `firebase_bff` 來源集合；歷史 Google OAuth 列不作當前登入證據。局部修正尚未發布，權限切換與 L4 仍停用。

> **2026-09-26 DEV-121 目前缺列證據**：[DEV-121 雙 owner Production readback](specs/DEV-121-target-authorization-boundary.md)保留 AI-PDM R4／OrgMaster 精確 pair hash receipt、五組 producer 來源缺列與後續停止條件；private profile label 僅供查明 owner，不作 email mapping。沿用 DEV-121 子任務，不新增主任務。

> **架構定案：已定案／RD Implementation Ready（Documents Only）**：[AIPDM/DEV-121 單一交接入口](specs/DEV-121-target-authorization-boundary.md#architecture-final)固定目前 owner 契約、來源／雜湊與失敗／恢復；與 JENFU/DEV-015 同名節對齊。沿用原子任務，先依相依順序實作；consumer conformance／recovery／Production L4 尚未完成。下方歷史紀錄不覆蓋此入口。 本輪再審核補 session／epoch 同快照、cutover 鎖後完整來源捕捉及 provision replay 分支；相關案例未執行。

> **2026-09-24 ownership／command 現行修訂（Documents Only）**：verified principal貫穿factory／command／receipt／outbox／replay；新帳號直接provision為principal_active，target assurance與來源facts分開，高權限不沿用舊AAL1 pilot。 [目前交接契約](specs/DEV-121-target-authorization-boundary.md#principal-owner-command-amendment)承接原子任務；歷史證據保留，文件RD Implementation Ready不等於產品PASS。SQLite／release工具整併留後續，不新增主任務或分母。

> **2026-09-24 RD 執行一致性複審**：[同一DEV的複審修正](specs/DEV-121-target-authorization-boundary.md#principal-review-20260924)已對齊缺列epoch鎖、cohort/receipt基數、相容inventory、token信任欄位及最低assurance；遷移等價性與明列安全修正分開驗。B／RD Implementation Ready維持，未新增主任務或產品PASS；本輪Documents Only。

> **2026-09-24 B 文件收斂完成**：本次三專案 principal-first 既有子任務為 `Architecture Finalized / RD Implementation Ready / Documents Only`；以 [實作定案](specs/DEV-121-target-authorization-boundary.md#principal-implementation-contract)為目前交接入口。DDL／versioned contract、所有登入與helper、原子切換／writer fence、相容／rollback及原驗收案例均已固定。下方登入等待、bridge或local PASS是各次歷史狀態，不是本輪重跑舊流程的指令；B產品與Production驗證未完成。不新增主任務、不改算歷史分母。

> **2026-09-23 DEV-121 目標端授權邊界（RD implementation in progress）**：native `AIPDM/DEV-121#target-authorization` 承接主責 `JENFU/DEV-015`，producer 為 `ORGMASTER/DEV-057#identity-grants`。[DEV-121 contract](specs/DEV-121-target-authorization-boundary.md)定案 handoff 版號語意、短暫唯讀 repeatable-read、共用 transaction decision time、verified actor、session company workspace mapping、唯一 active role priority、fail-closed mode 與 typed route discriminator。AI-PDM focused `7 files / 42 tests`、repository consumer `32/32`、change-feed consumer `5/5`、typecheck、DB boundary、DEV-005 route／contract／runtime QC與D121-PG-01／02隔離race PASS；全 API 255 files／292 methods分類完成且直接role gate=0。已建立 `config/access-control/jenfu-route-policy-dispositions.v1.json`，25筆字面代碼全部唯一並採 `deny_or_retire / deny / 403`；route-policy QC PASS，保留 OrgMaster authority fail-closed，沒有新增猜測式 grant。既有 DEV-005 catalog source discovery 已修正為優先 canonical `Jenfu-Platform`，`check:jms-dev-005-role-catalog`與contract QC均PASS。Platform typecheck PASS；OrgMaster producer migration 021及task-owned PostgreSQL D57-01～06亦PASS。DEV-101 v1／v2 local owner-flow 各為 5/6，因現有 snapshot 的 `company_id` schema drift 未認列 browser PASS；Production L4仍待完成。不修改DEV-118 checkpoint或C01／C02分母。

> **2026-09-24 DEV-121 子任務（B 架構已定案／RD 複審已補正）**：`AIPDM/DEV-121#principal-consumer-impact` 對應 `JENFU/DEV-015#principal-identity-reassessment`；[DEV-121 contract](specs/DEV-121-target-authorization-boundary.md#principal-consumer-impact)固定 principal account／profile／ACL／registry，wire version 與持久 subject 切換狀態分離、原子回填／舊 writer fence、principal-aware rollback 及正常路徑 UID resolver 退役。`pdm_user_id` 保留 domain／歷史 FK。成熟度 `RD Implementation Ready`，既有 access-control／SSO capsule 已加明確 amendment 指向，不新增 DEV 或改寫本機／Production 歷史證據及 DEV-118 分母。

> **2026-09-22 DEV-118 Production current checkpoint（現行）**：118-C current owner run `35669545522`已把main `6e21bb4c2f39d4b4777320d202a2037bde609b00`發布為`ai-pdm-prod-f5ee2af2d7ec`，image `sha256:fee7d3e6f653e29332a77a87ca53fa897b76aed215dcdee54f16fd585fde10bd`承接100% traffic；explicit local logout correction與current conformance均已發布。Workspace Google-first及`JFS0005`工號起手皆完成Platform session、AI-PDM handoff／reload、帳號管理與permission；global logout後AI-PDM protected APIs均401。AI-PDM local logout另以POST=200、protected APIs 401及Platform session免Google重驗重新handoff=200證明target-only session撤銷。這認列`PDM-W-G`、`PDM-W-E`與global invalidation的current evidence；Free-only／無Gmail fixture及negative／rate／race cells仍缺，C01／C02四格及LOGIN六案未full PASS。下方舊的production NOT_RUN／release pending文字均保留為歷史。

> **2026-09-22 DEV-118 zero-paid-seat completion override（現行）**：由 Platform DEV-014 v2 plan 管理剩餘 Production L4。保留既有 `employee-shijie`／`jedchang0308@jenfu.com.tw` 的 Workspace 證據且不改其 state；只新增 `dev014-fp-google@jenfu.com.tw`、`dev014-fp-number@jenfu.com.tw` 兩個 Cloud Identity Free-only／無 Gmail principals 及其 bounded fixture state。Workspace pending cells由既成 Google／工號證據產生 `W-P-G-EQV`／`W-P-E-EQV` 等價性 proof；Free pending／active與 `PDM-F-G`／`PDM-F-E` 均須直接執行。完成條件是 `jenfu.dev014.login-production-completion.v2` 自驗章 aggregate receipt；禁止以付費席次、新既有帳號變更或自由格式敘述補足分母。

> **2026-09-22 DEV-118 local logout correction（歷史 pre-release checkpoint；已由上段 current release 取代）**：Production browser檢查曾發現已登入側欄帳號入口未結束AI-PDM本地session。修正把入口改為呼叫既有`POST /api/auth/logout`，成功才導向`/login?reason=local-logout`，失敗保留session並顯示錯誤；contract=`14/14 PASS`、real-browser=`33/33 PASS`、`typecheck:app=PASS`，證據run=`DEV118-browser-2026-09-21T22-24-37-833Z`。此修正現已包含在owner run `35669545522`與current revision `ai-pdm-prod-f5ee2af2d7ec`；完整登入分母仍為`0/6 full cases`。

> **2026-09-16 R78 workbench authority incident recovery（current）**：資料切換收據仍證明151 tables／3,569 rows完整；503根因是R78 runtime缺`PDM_BUILD_COMMIT`且authority仍綁舊正式commit。On-demand backup後，以live export＋serializable CAS只將singleton expected_commit由`bb30682c...`綁到R78、row_version 8→9，沒有重匯或業務資料異動。受控recovery重用R78 exact image建立0% candidate，從圖號／料號response contract token證明authority commit與50／59筆資料；activation停在獨立protected environment。Authority為[DEV-117 SPEC §31](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md)與[QA §20](qa/qa-dev-117-ai-pdm-independent-production-deployment-validation-plan-2026-09-07.md)。

> **2026-09-15 DEV-117／DEV-012 R78完成（現行）**：source=`91de3a65df58dc60ddde88aab5263e9470a84565`已由owner run `34952087442`完成正式十階段release；revision=`ai-pdm-prod-29a4a765563c`、100% traffic、canonical=`https://ai-pdm-prod-9536592944.asia-east1.run.app`，terminal=`RELEASED`、`remainingHumanAction=0`。151 tables／3,569 rows cutover與identity／row／hash／FK reconciliation、authenticated smoke、rollback與cleanup全PASS。後續ordinary release由本repo獨立執行；下方R72／S2／Production NOT_RUN只是歷史。

> **2026-09-15 R72 current handoff**：R72 15-entry migration與3,623-row export PASS；target import因DEV087 polymorphic trigger dependency未被FK-only topological plan表示而整筆ROLLBACK。Legacy access／原revision／100% traffic已恢復，HTTP 200，Jobs／temporary IAM清除，R72固定為`RECOVERED_ABORT / releaseAuthority=false`。Current source將六條trigger-backed依賴寫入immutable export/import plan並做exact join；production catalog計算無cycle，`drawing_revision_works／part_change_works`先於`canonical_workbench_states`。Local data-cutover 18／18、continuous owner 32／32、isolated PostgreSQL、DB boundary、typecheck與isolated build PASS；commit／push後只可用fresh release。Authority為[SPEC §29](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md#dev012-r66-ai-pdm-data-cutover)與[QA §18](qa/qa-dev-117-ai-pdm-independent-production-deployment-validation-plan-2026-09-07.md#dev012-r66-data-cutover-qa)。

> **2026-09-11 R38 historical handoff**：R35 AI-PDM production migration replay=`14 replayed`；candidate／entrypoint／traffic未執行。Owner修正Cloud Run v2 completion readback與exact Job viewer，且DEV-117 V1歷史adapter 12／12與V3 direct-run 28／28已拆分驗證。測試修正造成source drift，因此R37不得再作release authority且未執行AI-PDM app apply；當時operator取得新授權後以fresh R38繼續。這是歷史事實；現行DEV-013 v2只因source drift重建machine evidence，不要求SHA-bound human reauthorization。Current serving仍只允許provider `run.app`，不使用custom domain、Hosting、shared LB或TOTP。

> **2026-09-10 R26 current handoff**：upstream app apply前揭露SBOM IAM stage classification缺口，AI-PDM未dispatch。Current owner docs固定三個SBOM binding為`incident_runtime_enabled` APP_INFRA_B additional `[0]` addresses；fresh source／provider only-create readback前Production仍NOT_RUN。

> **2026-09-10 R25 current handoff**：DEV-117 current additive authority為[SPEC §27](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md)與[QA §16](qa/qa-dev-117-ai-pdm-independent-production-deployment-validation-plan-2026-09-07.md)。AI-PDM未在R25 dispatch；own-prefix SBOM與exact-job override IAM完成source／provider重證後才可進production。

> **2026-09-10 DEV-117 R22 correction（historical）**：AI-PDM未dispatch；該輪owner release實作新增per-kind exact-digest Artifact Analysis查詢、discovery-before-SBOM HTTP-400-only bounded retry與pinned non-root Node 24 Distroless production runner。該輪aggregate QC已PASS，但當時production為NOT_RUN；Current狀態只依上方R38 handoff。

> **2026-09-10 DEV-117 R20 correction（historical）**：AI-PDM owner infra新增custom Cloud Build builder self-only `iam.serviceAccounts.actAs`與APP_INFRA_B additional complete-set驗證，stage A不含此build-runtime權限；R20未dispatch AI-PDM，R21舊分類作廢，當時production為NOT_RUN。Current狀態只依上方R38 handoff。

This project uses `.ai-doc` as the single project documentation center.

Cold start / progressive-read rule:

1. Read `.ai-doc/cold-start.md` first for the low-token current boundary.
2. Open `.ai-doc/dev_task.md` and read only `### 派工規則` and `### 目前派工任務清單`; do not load the full
   `## 總任務清單` container.
3. If a DEV ID is known, search its canonical index item and read only until the next peer DEV item.
   If it is unknown, search by status symbol and feature term before opening any task detail.
4. Select the target DEV / package from `dev_task.md`; then return to this map only for the matching package heading.
5. Read only directly linked package docs for the selected DEV. Do not load unrelated `specs/`, `qa/`, `qc/`,
   `reports/`, `archived/`, or historical package sections.
6. Full-map reads are allowed only for documentation-map maintenance, archive restructuring, or explicit cross-package
   consistency audits.
7. Before product code/API/schema/state/permission/UI-flow/acceptance/release behavior changes, run the Spec Impact
   Preflight in `.ai-doc/cold-start.md`; classify the result as `No conflict`, `Compatible exception`,
   `Intentional replacement`, or `Unresolved conflict`.
8. Current production status: `DEV-032` completed Gate A-E and closed on 2026-09-03. Exact source `bb30682c0a9671fb66564127643ccf3913fa732b` / revision `ai-pdm-prod-gh-bb30682c-33729286511` serves 100% traffic. `DEV-030/031` remain traceable completed sub-gates, not active tasks.
9. For the five-user system, named-user Wave 0, fixed observation and waiver ceremony remain retired. Future release capsules must still repeat exact artifact, backup/restore, zero-traffic candidate, authenticated Level 4, zero open P0/P1, rollback readiness, Product Owner GO, explicit promotion and canonical smoke.

> **2026-09-10 DEV-117 continuous V3 authority（current）**：current owner docs為[DEV-117 SPEC §26](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md)與[QA-DEV-117 §15](qa/qa-dev-117-ai-pdm-independent-production-deployment-validation-plan-2026-09-07.md)，上游為Platform DEV-012 §29，contract SHA-256=`857f8a94ab13f63071156f85e76e5c675b348588b1126c147e0e54b431b6e8c5`。狀態=`Architecture Finalized / RD Tech Lead PASS / P0=0 / P1=0 / V3 runtime correction implemented / S2 Paused for Operator Re-auth / Production Migration Replay PASS / Candidate、Entrypoint、Traffic NOT_RUN`。AI-PDM canonical entry為provider-verified `https://ai-pdm-prod-9536592944.asia-east1.run.app`；正式runtime固定共同身分`on`、entitlement `enforce`與exact shared identity tuple，custom domain、Hosting與shared edge只保留歷史／`RETAINED_UNUSED_EDGE`。

> **2026-09-10 DEV-117 dependency gate refresh（current）**：release source固定Next.js 16.3.4與sharp 0.35.4；fresh production audit為`0 HIGH／0 CRITICAL`，owner／abort、DB boundary、typecheck及isolated build皆PASS。任何更舊source或R13 pre-fix receipt不得作本次release authority。

> **2026-09-08 DEV-012 S1C production-entry correction（V2 historical）**：official release source固定為
> `https://github.com/jedchang0308-jenfu/AI-PDM`的`main`。[DEV-117 §§24～25](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md)的own native source/runtime/intent producer、Workflows internal OIDC smoke與numeric smoke Secret均已完成本機實作；當時canonical由shared HTTPS LB提供，legacy Hosting不改指neutral target。V2 snapshot=`S1C owner RD Implementation Complete / LOCAL_CONTRACT PASS / S2 Upfront Prerequisites In Progress`；serving entry與S2狀態以其上V3 authority為準。
> 本次TOTP延期已從production login移除enrollment、challenge UI與client resolver；production provider固定disabled，既有AAL2-only operation維持fail closed。

> **2026-09-09 DEV-117 continuous v2 authority（historical）**：owner docs為DEV-117 §§21～25與QA forward amendments；其two-capsule、migration、runtime及provider transport仍是V3基礎，但custom-domain與nine-stage current指令已由上方V3 authority取代。V2證據不得作V3 release authority。
>
> **2026-09-07 DEV-117 independent deployment authority（v1 historical）**：使用者已確認AI_PDM與Jenfu-Platform分開部署。AI_PDM v1 app-owned release authority為[DEV-117 SPEC](specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md)與[QA-DEV-117](qa/qa-dev-117-ai-pdm-independent-production-deployment-validation-plan-2026-09-07.md)：target固定`jenfu-platform-prod / asia-east1 / ai-pdm-prod`、runtime=`aipdm-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com`、database=`jenfu-platform-prod-pg / jenfu_prod`、canonical=`https://pdm.jenfu.com.tw`。legacy workflow只屬`jenfu-ai-pdm-prod`，不得替代neutral lane。`117-S1 Local Implementation Complete / QA-QC 12 of 12 PASS / Provider NOT_RUN`仍是有效本機歷史證據，但不得冒充continuous v2或production readiness。

> **2026-09-05 Platform DEV-010 physical-topology successor（現行）**：AI-PDM `DEV-032`第一版production release維持已完成，但三系統共用資料庫的physical project／instance／database、schema placement與cross-app role契約改由Platform [DEV-010 direct spec](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/specs/DEV-010-three-system-database-consolidation-contract.md) 接管。Current production target=`db-custom-1-3840 / ZONAL_DEDICATED / USD 100`；backup、PITR、deletion protection、private IAM與schema-role隔離不變，HA延後且不得宣稱automatic cross-zone failover。RD技術主管複審判定此成本決策未走回頭路；其後010-R1E已完成PostgreSQL verifier NOLOGIN group、三app owner-owned evidence views、exact IAM login binding與read-only executor source，fresh N1A=`11＋30 PASS`、R1E=`14＋4 PASS`、detached exact-HEAD N2=`48/48 PASS`，原P0 source blocker已關閉。R1-04 read-only verifier、三repo A immutable artifact producer、必要時F fail-closed first-revision producer與B digest-only neutral revision source均已完成；B=`7/7`、F=`8/8`、IaC合併=`22/22 PASS`。R1O再以Platform `3a3a3e9`強制九個operational cases具有同candidate typed evidence；R1R完成R1-05四來源capture source，R1S完成R1-08 rollback-readiness describe-only source，R1T完成R1-06三類source authority與可恢復DB ACL fence，R1U完成post-fence read-only exact-zero finalizer，R1V完成R1-09 least-privilege read-only observation executor（10/10 PASS），R1W完成R1-10 retirement-readiness finalizer（7/7 PASS）並保留rollback，R1X以Platform `20f020a`完成R1-12三版本、最小權限rotation executor（8/8 PASS；IaC 8/8 PASS）；R1-07 exact一筆`company-smoke` pending outbox被固定為consumer-disabled quarantine，不列unexpected backlog。Production R1仍有既有9項human／target／capacity blocker，正式migration／binding、A／F／B provider execution、reviewed runtime／rollback／write-fence／observation／retirement／rotation plan、R1-12 actual execution、其餘R1-13／14／15 provider executors、R1-06 actual fence／capture／finalization、R1-09／10 actual evidence、15案actual provider execution、deploy、DNS及authority／traffic switch只能由獨立release gate啟動；AI-PDM write smoke另要求Platform R1-04、R1-07與DEV-116 R01／R02引用同一AI-PDM source／digest／revision及exact company-smoke receipt。

> **2026-09-05 DEV-010 R1P reconciliation dependency（現行）**：Platform `9b1bd5f`新增12組canonical source／candidate snapshots與repair-ledger assembler，unit=`9/9 PASS`、含adapter focused QC=`28/28 PASS`；四類provider snapshot producers及actual snapshots仍`NOT_RUN`。R1-05與QA-116-R02必須引用同一R1-04 candidate並各自PASS：前者證明canonical migration data完整，後者證明Production Auth／UI／API／Cloud SQL中的company-smoke COMMIT＋reload與Jenfu零污染，任一不得替代另一個。

> **2026-09-05 DEV-010 R1Q snapshot producer dependency（現行）**：Platform `c194081`已完成reviewed mapping＋四captures到兩份canonical snapshots的typed producer，focused=`7/7`、combined=`35/35 PASS`；raw rows不落盤。Provider-native capture execution仍`NOT_RUN`，不增加R1-05或DEV-116 R02分子。

> **2026-09-05 DEV-010 R1R provider capture executor dependency（現行）**：Platform `fa2aaf6／11c79b9`已完成四來源default-deny capture source，DB／frozen filesystem／exact GCS object metadata邊界與raw-row memory-only均有negative oracle；unit=`7/7`、combined=`42/42 PASS`。Current preflight仍`BLOCKED 9`，actual mapping／projection catalog、captures、R1-05及DEV-116 R02皆`NOT_RUN`；不啟用GCS writer或file-authority migration。

> **2026-09-05 DEV-010 R1S rollback readiness dependency（現行）**：Platform已完成R1-08唯讀executor source；只有同release R1-03／04／05 PASS與reviewed plan成立後，才describe三service previous／candidate revisions與exact secret versions，要求previous=100%、candidate=0%、single writer及前後secret ENABLED。Unit=`7/7`、combined=`49/49 PASS`；actual plan／provider evidence、R1-08與DEV-116 R02仍`NOT_RUN`，R1-13 executed drill與R1-06 actual write-freeze均未被替代。

> **2026-09-05 DEV-010 R1T source write-fence dependency（現行）**：Platform已完成R1-06 source executor；Platform為0 connected legacy runtime、OrgMaster為frozen Git／local-json，AI-PDM則由不掛Cloud Run的dedicated fence IAM／NOLOGIN controller在PostgreSQL authority同transaction撤銷migration IAM membership與`pdm_runtime` DML／sequence write ACL，並在DB ledger保存exact privilege／membership restore manifest。Platform Unit=`6/6`＋QC、AI-PDM controller source=`2/2 PASS`；current在provider／credential前BLOCKED，controller apply、actual fence、post-cutoff final delta=0與R1-06 receipt仍`NOT_RUN`。它不替代DEV-116 R02的`company-smoke`真實COMMIT＋reload，也不調高USD 100 budget。

> **2026-09-05 DEV-010 R1U zero-delta finalizer dependency（現行）**：Platform `adc0269`已完成R1-06 post-fence finalizer source；四份post-cutoff read-only provider capture會在記憶體重建source／candidate snapshots，並與外部snapshot SHA hard join，要求同source lock／candidate／cursor、≤300秒skew及12組row／PK／content／FK／audit／file／migration ledger／domain／mapping／unclassified差異精確為0。Mode固定為`POST_FENCE_ZERO_DELTA_RECONCILIATION`且`candidateDatabaseWrites=false`，真正的`company-smoke` write只屬R1-07／QA-116-R02。Unit／QC=`6/6 PASS`、相鄰鏈=`61/61 PASS`；current `BLOCKED 9`，actual capture／finalizer／R1-06與R02均`NOT_RUN`，固定月成本增量0、USD 100 budget不變。

> **2026-09-05 DEV-010 R1V read-only observation dependency（現行）**：Platform已完成R1-09 executor source；full preflight與R1-04／07／08 same-candidate成立後，以least-privilege `dev010-r1-verifier`讀Logging requests、Monitoring connections／alerts及DB views。P0／P1由provider alert ledger推導，connection samples須完整覆蓋30～120分鐘window；R1-07 exact一筆`company-smoke` pending outbox是consumer-disabled quarantine evidence，其他eligible backlog須為0，不得啟用consumer或刪除清零。Unit=`10/10 PASS`、focused QC PASS；current在credential前`BLOCKED`，actual R1-09／R02均`NOT_RUN`，固定月成本增量0、USD 100與Level 4責任不變。

> **2026-09-05 DEV-010 R1W retirement-readiness dependency（現行）**：Platform已完成R1-10 read-only finalizer並修正舊的循環gate；R1-01 exact consumer manifest必須完整配置promotion後action，R1-08 rollback retained、R1-09至少30分鐘且P0／P1=0，三owner signoff不得授權提前retire／delete。Unit=`7/7 PASS`、focused QC PASS；actual R1-10／R02均`NOT_RUN / BLOCKED`，actual legacy retirement另需post-promotion gate，固定月成本增量0。

> **2026-09-05 DEV-010 R1X guarded credential-rotation dependency（現行）**：Platform `20f020a`已完成R1-12 three-version executor source。R1-08綁定的rollback previous與candidate current都必須保持`ENABLED`；只有相異的superseded version在全部Cloud Run revisions／jobs零引用後，才可由只含`secretmanager.versions.disable`的custom role停用。禁止使用權限過寬的預定義Secret Version Manager，並以pre-disable `OUTCOME_UNKNOWN` progress ledger阻止不確定結果被盲目重跑。Unit=`8/8`、release=`19/19`、IaC=`8/8 PASS`；actual R1-12與R02均`NOT_RUN / BLOCKED`，固定月成本增量0，R1X不構成Production Level 4 claim。

> **2026-09-05 DEV-010 R1Y isolated runtime-pointer rollback dependency（現行）**：Platform `21f5f3a`已完成R1-13 default-deny executor source。只在同project／region／tier／PG17 private clone建立task-owned schemas／NOLOGIN roles，三元件各執行previous→candidate→previous的catalog pointer、single-writer authority與無schema名稱runtime query，共9次readback；candidate只寫3筆clone sentinel，復原後data／auth before=after、unknown window=0、source unchanged且task DB objects／clone residue=0。Unit=`10/10`、release=`19/19`、focused QC=`PASS`；actual R1-13與R02均`NOT_RUN / BLOCKED`，固定月成本增量0。R1Y只證明rollback mechanics，不構成或替代Production Level 4；本段前向取代上方physical-topology摘要中「R1-13 executor尚未實作」的舊狀態，R1-14／15仍未實作。

> **2026-09-05 DEV-010 R1Z read-only convergence readiness dependency（現行）**：Platform已把R1-14由互相矛盾的「pre-promotion outbox清零／candidate write rehearsal」前向修正為`READ_ONLY_CONVERGENCE_READINESS`。同candidate的R1-07／QA-116-R02 exact 1筆`company-smoke` event必須維持pending、consumer disabled；只有unexpected outbox、scheduled／retry／file-operation、external delivery、file delta及old-target activity須為0，actual drain另需post-promotion gate。Unit=`7/7`、R1-09 regression=`10/10`、release=`19/19`、focused QC=`PASS`；actual R1-14與R02均`NOT_RUN / BLOCKED`，固定月成本增量0。本段前向取代上方「R1-14 executor尚未實作」及R1Y尾句的舊狀態；目前只剩R1-15 source未完成。

> **2026-09-05 DEV-010 R1AA read-only operational readiness dependency（現行）**：Platform已完成R1-15 tabletop-only finalizer，硬綁R1-02／04／09／10／13／14、四owner hashes、incident alert route、限時GO／NO_GO／ABORT／CLEANUP與handoff。Provider／DB／notification／traffic／cleanup mutation皆禁止，receipt不授權promotion。Unit=`7/7`、R1-09=`10/10`、R1-14=`7/7`、release=`19/19`、preflight=`16/16`及focused QC PASS；15案machine source paths已齊備，actual仍`0/15 PASS / BLOCKED 9`，R02與Production Level 4均`NOT_RUN`。本段前向取代R1Z尾句的「只剩R1-15 source」狀態。

## 1. Authoritative Entry Points

DEV-109 evidence correction (2026-09-01)：historical aggregate=`output/qa/dev-109-unified/2026-08-31T20-00-15-154Z/aggregate.json`；provider=`provider/postgres.json`為task-owned PostgreSQL S0／S1 actual 054 apply＋rerun，repository為task-owned SQLite actual create／save／review／release readback；T01～T08 transaction runner僅提供source-contract evidence。A0044 CAPA已重開且契約由SPEC §34／QA §12修正；本機CAPA-L01～L08=8/8、歷史54/54 `missing=[]`（receipt=`output/qa/dev-109-capa/2026-09-01T02-31-21-606Z/capa.json`），另含disposable PostgreSQL `CAPA-PG-01` exact SLDASM promotion／replay no-op。使用者授權續接後，正式 Cloud Run migration runner 已完成 CAPA-P01 read-only schema／SLDASM inventory；production receipt=`output/qa/dev-109-capa-production/2026-09-01T0315Z/p01-readonly.json`：正式 schema 僅至`052`、`053/054`缺少，A0044-P01為`Draft/single_part`且無active primary exact `.SLDASM`，exact target=`0`；P02僅NO_OP eligible，P03/P04尚未執行。Local PASS不得延伸解讀為production corrected、activation或external-storage runtime PASS。

| Need | Read |
|---|---|
| DEV-120／Platform DEV-013 P_BOTH target session expiry修正 | [任務板](dev_task.md) → [DEV-120 QC receipt](qc/qc-dev-120-dev013-target-session-expiry-2026-09-21.md)；程式 `src/lib/jenfu-sso-handoff.ts`、回歸測試 `src/lib/jenfu-sso-handoff.test.ts`。根因為callback誤把短效`handoff.expiresAt`用作target session上限；current修正固定`min(now + 8h, sourceSessionExpiresAt)`，assertion expiry仍只驗callback freshness。Local=`test:dev-013` 4／4、`test:dev-013:l3` 17／17、typecheck、DB boundary、isolated build PASS；Production已安全回切`employee-shijie / ai-pdm`至`legacy_authority:5`，新revision deploy／re-switch／完整L4／global logout=`NOT_RUN`。 |
| DEV-119／DEV-013 `013-S4-L3-AIPDM-ENV` shared-staging owner release | [任務板](dev_task.md) → [DEV-013 AI-PDM owner capsule](specs/DEV-013-ai-pdm-sso-consumer.md)；[local readiness receipt](qc/qc-dev-119-dev013-staging-release-readiness-2026-09-17.md)；profile `config/release/dev013-ai-pdm-managed-staging.json`；owner-native adapter／CLI／focused tests `scripts/lib/dev013-ai-pdm-managed-staging.mjs`、`scripts/dev013-ai-pdm-managed-staging.mjs`、`scripts/dev013-ai-pdm-managed-staging.test.mjs`；app-owned Infra A `infra/google-cloud/dev-013-l3-ai-pdm`。Status=`READY_FOR_NONPROD_APPLY`；manifest=`jenfu.dev013.l3-managed-staging.v2`／SHA `eefcfbd8…`，target固定`jenfu-platform-nonprod / asia-east1 / ai-pdm-stg / jenfu_stg`。Infra A只建立repository／evidence bucket／exact IAM並有8-address exact-after plan gate；existing service不納Terraform。Fresh owner-native read-only plan先把現有`latest=100%`固定至ready revision並啟用deletion protection，update mask只可為`traffic`或`traffic,deletionProtection`，template／labels／siblings=0；hard join完成後才可進入Secret numeric-pinning candidate與traffic-only activation並產生bootstrap receipt v2。final owner receipt v2另要求source／digest／etag／SA uniqueId／origin／callback／三組numeric refs／mode=on／100% traffic與rollback-floor exact join。所有雲端mutation／DB migration／L3 browser=`NOT_RUN`。 |
| DEV-118 平台登入入口與 Google／工號契約 | [任務板](dev_task.md) → [PDM SPEC](specs/SPEC-PDM-PRODUCTION-GOOGLE-SIGN-IN-READINESS-001-provider-capability-and-entrypoint-gate.md)；[118-A QC](qc/qc-dev-118-local-implementation-2026-09-17.md)；[118-B 交接審查與歷史](qc/qc-dev-118-platform-handoff-readonly-2026-09-17.md)；[Production L4 checkpoint](qc/qc-dev-118-production-l4-2026-09-22.md)；[DEV-014 Production runbook](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/runbooks/DEV-014-production-protected-release.md)。118-C current owner run `35669545522`已把main `6e21bb4c2f39d4b4777320d202a2037bde609b00`發布至`ai-pdm-prod-f5ee2af2d7ec`並承接100% traffic。`PDM-W-G`、`PDM-W-E`、global invalidation及target-only local logout continuity具current evidence；完成仍以production canonical LOGIN六案與PDM C01／C02四格為準。 |
| DEV-117 AI_PDM 獨立正式部署 adapter | `.ai-doc/dev_task.md`；SPEC §26；QA §15；registry `.ai-doc/qa/dev-117-current-case-registry.json`；V3 profile `config/release/dev117-ai-pdm-independent-production-v3.json`；workflow `.github/workflows/deploy-ai-pdm-independent-production.yml`；Platform對稱authority `../../Jenfu-Platform/ai-doc/specs/DEV-011-independent-platform-production-deployment-contract.md`。Status: `Architecture Finalized / RD Tech Lead PASS / V3 Owner Implementation Complete / S1B-20 PASS / DEV-012 S1C 8 of 8 PASS / S2 Paused for Operator Re-auth / Production Migration Replay PASS / Candidate、Entrypoint、Traffic NOT_RUN / Production Release Gated`。正式release需fresh clean main source lock、Billing／quota／capacity、Identity／entry baseline、Secret／notification、foundation／APP_INFRA、neutral candidate、DEV-116 R02及`run.app` canonical evidence。 |
| DEV-116 Production Level 4 smoke tenant隔離與可稽核證據關卡 | `.ai-doc/dev_task.md` (`DEV-116 / DEV-PDM-PRODUCTION-SMOKE-TENANT-ISOLATION-001`)；focused SPEC `.ai-doc/specs/SPEC-PDM-PRODUCTION-SMOKE-TENANT-001-level4-isolation-and-evidence.md`；fixed QA `.ai-doc/qa/qa-dev-116-production-smoke-tenant-isolation-validation-plan-2026-09-04.md`；machine registry `.ai-doc/qa/dev-116-current-case-registry.json`；R01 report `.ai-doc/reports/pm/pm-dev-116-r01-production-release-preflight-2026-09-04.md`。Status: `Local 31/31 PASS / Legacy 063 Apply + Rerun + Readback Complete / Legacy Ledger 54 Highest 063 / Neutral candidate and R01-R03 NOT_RUN / Deployment lane owned by DEV-117`。DEV-116只擁有`company-smoke` authenticated Level 4與Jenfu zero-leak evidence；candidate／promotion／rollback／live receipt由DEV-117擁有。Legacy `jenfu-ai-pdm-prod` service仍承接100% traffic，且不得替代neutral target；`jenfu-platform-prod billingEnabled=false`。 |
| DEV-032 production release closure | `.ai-doc/dev_task.md` (`DEV-032`)；QC `.ai-doc/qc/qc-dev-032-production-release-closure-2026-09-03.md`；manifest `output/qa/dev-032-production-release/final-release-manifest.json`；candidate run evidence `output/qa/dev-032-production-release/run-33729286511/`；promotion evidence `output/qa/dev-032-production-release/run-33730726544/`。Status: `Production Released / Gate A-E PASS / Closed`；canonical URL=`https://jenfu-ai-pdm-prod.web.app`，source=`bb30682c`，revision=`ai-pdm-prod-gh-bb30682c-33729286511`，traffic=100%，canonical smoke=14/14。 |
| DEV-115 QA gate convergence／DEV-079與DEV-080 current closure | `.ai-doc/dev_task.md` (`DEV-115/079/080`)；registries `.ai-doc/qa/dev-079-current-case-registry.json`、`.ai-doc/qa/dev-080-current-case-registry.json`；QA amendments `.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`、`.ai-doc/qa/qa-dev-080-system-status-visibility-validation-plan-2026-08-19.md`；QC `.ai-doc/qc/qc-dev-115-qa-gate-convergence-2026-09-03.md`。Status: `DEV-115 Complete / DEV-079 Current Matrix 42 of 42 PASS / DEV-080 Current Matrix 12 of 12 PASS and Merged into DEV-087/112 / Production Release Owned by DEV-032`。Final manifests=`output/qa/dev-115-qa-gate-convergence/DEV115-DEV-079-2026-09-03T04-49-20-491Z/aggregate-manifest.json`與`DEV115-DEV-080-2026-09-03T04-50-38-215Z/aggregate-manifest.json`；primary invariant與task-owned cleanup均PASS。 |
| DEV-106 退役Relation/BOM殘留清除與recovery防回流 | `.ai-doc/dev_task.md` (`DEV-106`)；SPEC `.ai-doc/specs/SPEC-PDM-RETIREMENT-RESIDUE-CLEANUP-001-forward-only-recovery-guard.md`；QA `.ai-doc/qa/qa-dev-106-retired-residue-cleanup-validation-plan-2026-08-30.md`；local receipt `.ai-doc/qc/qc-dev-106-local-release-readiness-2026-08-30.md`；PostgreSQL `db/postgres/052_retired_workbench_residue_cleanup.sql`；focused QC `scripts/qc-dev-106-retired-residue-cleanup.mjs`與`scripts/qc-dev-106-postgres-retirement.mjs`。Status: `Local RD + Pre-release QA/QC Complete / 13 of 13 Local Gates PASS / Production Release Owned by DEV-032`。只清除空Relation work schema與Part work JSON的退役BOM key，保留正式drawing-part links、canonical identities與歷史evidence；recovery mapper不得再重播042。 |
| DEV-104 BOM 工作台 V2（歷史計畫） | `.ai-doc/dev_task.md` (`DEV-104 / DEV-PDM-BOM-WORKBENCH-V2-001`)及原SPEC只供追溯。Status: `Historical Planning Only / Superseded by DEV-095 BOM Hard Retirement / Do Not Implement or Restore`。原48-case分母與RD Implementation Ready狀態已撤回，不是current acceptance authority。 |
| DEV-103 工作臺關聯矩陣編輯入口與冗餘提示收斂 | `.ai-doc/dev_task.md` (`DEV-103`)；`src/components/canonical-pdm-workbench.tsx`；`scripts/qc-dev-090-contract.mjs`。Status: `Local RD Implemented / Focused Contract QC 25/25 / Typecheck + Isolated Build + Browser PASS / Production Release Gated`。只改 presentation/action placement：移除關聯矩陣常駐 helper，將既有「編輯關聯」置於關聯矩陣標題列的「＋建立編號」左側；矩陣 editing、儲存／取消、API、schema、資料與權限不變。截圖所示「有新版本可用」獨立 modal 不存在於現行 source，沒有建立替代元件。 |
| DEV-102 圖號報表獨立頁面拆除 | `.ai-doc/dev_task.md` (`DEV-102`)；`scripts/qc-pdm-numbering-report-retirement.mjs`。Status: `Local RD Implemented / Focused Retirement QC 13/13 / Typecheck + Isolated Build PASS / Browser PASS / Production Release Gated`。`/numbering/reports` route、sidebar/dashboard/handoff 現行入口與 report status-scope registry 已拆除；不保留舊網址轉址。月報／匯出 API、資料表與 `numbering.reports` API 權限保留，歷史 report-center UI spec/QC 不再視為現行 UI 契約。 |
| DEV-101 審核工作臺共用圖號／料號完整工作區 | `.ai-doc/dev_task.md` (`DEV-101`)；SPEC `.ai-doc/specs/SPEC-PDM-APPROVAL-CANONICAL-REVIEW-WORKSPACE-001-snapshot-package-and-shared-renderers.md`；ADR `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md` DEV-101 amendment；QA `.ai-doc/qa/qa-dev-101-approval-canonical-review-workspace-validation-plan-2026-08-26.md`；CAPA `.ai-doc/qc/qc-dev-101-approval-inbox-discoverability-capa-2026-08-27.md`與`.ai-doc/qc/qc-dev-079-dev-101-recognition-owner-review-parity-capa-2026-08-27.md`；RD receipt `.ai-doc/qc/qc-dev-101-rd-implementation-completion-receipt-2026-08-27.md`；independent closure `.ai-doc/qc/qc-dev-101-independent-qa-qc-closure-2026-08-27.md`；current manifest `output/qa/dev-101-independent-aggregate/DEV101-INDEPENDENT-AGGREGATE-2026-08-27T15-19-16-555Z/manifest.json`。Status: `Local RD Implemented / Independent QA-QC Complete / Fixed QA 48 of 48 PASS / Production Release Gated`。actor-scoped inbox、normal submit→list→page→return、v1／v2分離、exact full recognition projection／inner hash、shared owner-review projector／panel、owner fail-closed與latest-session isolation已完成；current-source四runner aggregate為48/48。existing v1不backfill／改hash；reviewer只讀immutable package。Primary/staging/production與actual runtime activation仍受release gate。 |
| DEV-087 三工作臺狀態資料重建、漏接功能回復、Drawing最多三個研發分支與人類語意極簡整頓 | `.ai-doc/dev_task.md` (`DEV-087`)；SPEC `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` §15／§15.3／§15.9／§15.15；ADR `.ai-doc/decisions/ADR-PDM-STATUS-DATA-REBUILD-001-single-current-state-authority.md` §11～§12；主QA `.ai-doc/qa/qa-dev-087-status-data-rebuild-validation-plan-2026-08-21.md` §25～§28；UI-only子契約 `.ai-doc/qa/qa-dev-087-ui-only-lifecycle-operation-validation-plan-2026-08-22.md` §0.1A／§6／§27～§30；current QC `.ai-doc/qc/qc-dev-087-post-fff-source-revalidation-2026-08-31.md`；historical QC `.ai-doc/qc/qc-dev-087-trusted-solo-local-completion-2026-08-28.md`、`.ai-doc/qc/qc-dev-087-new-architecture-zero-loss-local-2026-08-23.md`；historical anti-cheat child `DEV-097`；CAPA `DEV-092`、`DEV-094`、`DEV-100`。Status: `Local RD/QA-QC Complete / Human Confirmed / 94 of 94 Product Cases + 3 of 3 Quality Gates PASS (2026-08-31 post-FFF source revalidation) / Production Release Gated`。current evidence=`output/qa/dev-087-aggregate/DEV087-aggregate-2026-08-30T15-29-47-476Z/manifest.json`，source fingerprint=`7c54dc2aac2852b313400c003cecf1d2b7304718b4bc5847829a72ab5924c12f`；21/21 commands、94/94 cases、3/3 gates、`completionCandidate=true`。Provider 6/6＋12 mutation receipts、security zero-write 8/8、UI family-viewport 32/32皆PASS，DEV-100 18/18與isolated typecheck/build PASS；2026-08-30T14-15-03-301Z因BOM既有工作檔案在執行中變更而fail-closed，保留為歷史邊界，不替代本次重驗證。server只依`predecessor_revision_id`判定FFF：首版只顯示中性`relatedParts`且zero FFF，進版才顯示判定範圍、分離`affectedParts`並要求三軸人工明確判定。actual AT維持選配；DEV-097為`Skipped / Historical Supporting`且不阻擋completion。schema／migration／production backfill=`none`；production migration、deploy、release未執行，`part_root`搜尋結果自己的明細與動作仍為本期明確排除。 |
| DEV-097 DEV-087 QA完成分母與反假PASS封口 | `.ai-doc/dev_task.md` (`DEV-097`)；DEV-087 SPEC historical §15.12～§15.14；主QA historical §27H；UI-only QA historical §29H。Status: `Skipped / Historical Supporting / Superseded by Trusted-Solo QA Decision`。既有registry/schema、case-ID migration、oracle、mutants、integrity runner、raw G4、receipt template與fail-closed aggregate均保留，不刪除產品或測試artifact；但QA-087-219..228、Independent QC／AT receipt與anti-cheat結果不再計入DEV-087 current denominator或release re-entry。若未來要恢復多人稽核，必須由使用者另行明確決策。 |
| DEV-098 圖面版次與研發分支統一生命週期 | `.ai-doc/dev_task.md` (`DEV-098`)；SPEC `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-BRANCH-LIFECYCLE-001-unified-revision-and-branch-flow.md` §15；ADR `.ai-doc/decisions/ADR-PDM-DRAWING-REVISION-BRANCH-LIFECYCLE-001-bounded-manual-minor-and-stale-freeze.md`；QA `.ai-doc/qa/qa-dev-098-drawing-revision-branch-lifecycle-validation-plan-2026-08-25.md`；QC `.ai-doc/qc/qc-dev-098-local-completion-2026-08-28.md`；關聯authority為`DEV-050`、`DEV-087`、`DEV-053`與`DEV-079`。Status: `Local RD/QA-QC Complete / Fixed QA 31 of 31 PASS / Production Release Gated`。使用者確認`1C-bounded／2A／3A`；contract、repository、normal-path browser、disposable PostgreSQL、affected DEV-087 regression與engineering gates已由current aggregate全部PASS，evidence=`output/qa/dev-098/DEV098-aggregate-2026-08-28T07-21-30-116Z/manifest.json`，`completionCandidate=true`。單人可信任RD→QA→QC不要求獨立人員或防作弊收據；schema／migration=`none`，未執行production migration、deploy、traffic或release。 |
| DEV-092 遷移圖號工作檔案快照完整性修復 | `.ai-doc/dev_task.md` (`DEV-092`)；authority amendment在DEV-087 SPEC §0.3／§3.1.1／§8／§10.2／§12；QA在DEV-087主QA §23（`QA-087-179..186`）；QC record在`.ai-doc/qc/qc-dev-087-new-architecture-zero-loss-local-2026-08-23.md`。Status: `RD Implemented / QA-087-179..186 PASS / Browser PASS / Disposable PostgreSQL PASS / Production Data Repair & Release Gated`。A0006-M01 work-file snapshot、converter、idempotent forward repair、PostgreSQL composite receipt、runtime invariant與recognition exact-context gate均已完成並由DEV-094 fresh aggregate重驗；禁止UI fallback、改寫舊recognition context或未授權production mutation。ADR判定`No New ADR`。 |
| DEV-100 遷移圖號工作檔案合法替換後快照一致性 CAPA | `.ai-doc/dev_task.md` (`DEV-100`)；DEV-087 SPEC §0.5／§15.7.2；DEV-087主QA §28（`QA-100-001..018`）；QC `.ai-doc/qc/qc-dev-100-drawing-work-file-replacement-capa-2026-08-26.md`。Status: `Local RD Implemented / CAPA Effective / Local QA-QC Complete / Local Fix Verified / A0044 Data Repair Human-Gated / Production Release Gated`。active/tombstone classifier、post-write gate、409 stale-state freeze與same-role exact filename提示已完成；fresh aggregate `output/qa/dev-100/DEV100-2026-08-26T11-50-35-191Z/manifest.json`為18/18、13/13 commands，SQLite／disposable PostgreSQL、headed browser、雙mutant與build均PASS。舊DEV-087 parent曾因DEV-097 anti-cheat分母未完成而fail closed，該父判定已降為Historical；DEV-100產品／資料CAPA仍是DEV-087新94＋3契約的必要回歸依賴。保留單一Drawing入口與一個primary 3D，不實作assembly parser／自動BOM；A0044 apply前仍須人類選A0043或A0044，目前apply count 0。ADR=`No New ADR`。 |
| DEV-111 料號核准後 canonical state 與關聯矩陣導航完整性 CAPA | `.ai-doc/dev_task.md` (`DEV-111`)；主SPEC `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` 的 `DEV-111 CAPA amendment`；QA `.ai-doc/qa/qa-dev-111-canonical-state-transition-capa-validation-plan-2026-09-01.md`；QC `.ai-doc/qc/qc-dev-111-canonical-state-transition-capa-2026-09-01.md`；primary apply=`output/qa/dev-111-primary-repair/PRIMARY-APPLY-2026-09-01T07-29-00/manifest.json`；production release evidence=`output/qa/dev-111-production-release/`。Status: `CAPA Closed / Local + Primary SQLite + Production Code/Schema Effectiveness Verified / Production Released`。地端唯一repairable A0044-P01已backup/fingerprint/dry-run/apply/replay；正式Cloud SQL pre/post inventory的Part/Drawing gap、non-navigable link與repair plan皆為0，故live data repair=NO-OP。PR #28 merge commit=`221b25c1`、revision=`ai-pdm-prod-gh-221b25c1-33457759159`、candidate/canonical smoke=14/14、production-bound rollback rehearsal formal=1/work=0且持久指紋不變。正式`/approvals`仍由production slice關閉；authenticated approval E2E保留為未來slice activation gate，不得標示PASS。ADR=`No New ADR`。 |
| DEV-112 圖號／料號工作台三種顯示模式 | `.ai-doc/dev_task.md` (`DEV-112 / DEV-PDM-WORKBENCH-THREE-VIEW-MODES-001`)；preview SPEC `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md` §0T／§0S；topbar SPEC `.ai-doc/specs/SPEC-UX-PDM-WORKBENCH-TOPBAR-001-unified-toolbar-muscle-memory.md` §0E／§0D；QA `.ai-doc/qa/qa-dev-065-workbench-preview-gallery-validation-plan-2026-08-11.md` §0T／§0S（`TVM-001..024`）及DEV-066 QA §0；parent=`DEV-065`，related=`DEV-066/087/105`。Status: `Local RD Implemented / RD Tech Lead Corrections Closed / Human Confirmed / QA-QC Complete 24/24 / P1 / Medium / Production Release Gated`。固定 `/numbering/drawings` 與 `/parts` 的結果顯示為 `文字清單／3D 清單／預覽圖`三種互斥模式；頁首只保留名稱與建立動作，篩選只管理資料範圍，顯示方式位於結果區上緣。3D清單沿用表格並在編號儲存格呈現84×63／窄版約62×47縮圖，不新增欄或3D開關；URL=`layout=list|list_3d|preview`，只有URL key missing可讀stored preference，invalid raw必回list。文字清單不下載圖片或poll；Current Phase不做viewport lazy，image-bearing mode首次media request受current cursor page ready rows（limit<=100）約束；gallery／inline共用wrapper處理non-image／decode failure。`qc:dev-112:contract` C01..C16=16/16、task-owned Chromium TVM-001..024=24/24、P0/P1=0，Drawing／Part三模式×四viewport截圖24張；security no-cookie=401、跨公司／tampered=404、受保護bytes與raw authority leak=0。Aggregate evidence=`output/qa/dev-112-three-view-modes/DEV112-aggregate-2026-09-01T04-22-28-720Z/aggregate-manifest.json`，contract/browser candidate fingerprint match、DEV-065 contract、`typecheck:app`與`build:isolated`均PASS，primary logical invariants與task-owned cleanup通過。Spec Impact=`Intentional replacement + compatible reuse`；schema／API route／permission／data mutation=`none`。未連線或寫入production，production release仍受獨立gate。 |
| DEV-094 SQLite 圖料主檔遷移完整性與 runtime 隔離 CAPA | `.ai-doc/dev_task.md` (`DEV-094`)；SPEC `.ai-doc/specs/SPEC-PDM-SQLITE-MIGRATION-INTEGRITY-CAPA-001-root-recovery-and-runtime-isolation.md`；QA `.ai-doc/qa/qa-dev-094-sqlite-migration-integrity-capa-validation-plan-2026-08-24.md`；QC `.ai-doc/qc/qc-dev-094-sqlite-migration-integrity-capa-2026-08-24.md`。Status: `Local RD Implemented / QA-QC PASS / CAPA Effective / P0 Closed / Production Release Gated`。主SQLite已exact recovery為roots/parts=3/3、FK=0、staging=0且第二次NO_OP；initializer跨process lock、atomic migration、isolated build data root、detail local anomaly與browser pre-seed source gate均完成。fresh DEV-087 aggregate 16/16 PASS。ADR=`No new ADR required`。 |
| DEV-095 BOM 模組硬刪除 | `.ai-doc/dev_task.md` (`DEV-095`)；ADR `.ai-doc/decisions/ADR-PDM-BOM-RETIREMENT-001-hard-delete-and-rebuild-boundary.md`；QA `.ai-doc/qa/qa-dev-095-bom-retirement-validation-plan-2026-08-24.md`；QC `.ai-doc/qc/qc-dev-095-bom-retirement-2026-08-24.md`；SQLite runner `scripts/migrate-dev-095-bom-retirement.mjs`。Status: `Closed / Local Hard Retirement Complete / Focused QC PASS / Typecheck PASS / Isolated Build PASS / Production Retirement Out of Scope`。現行產品不提供BOM、Where-used、結構分類或舊BOM審核契約；原正式 Cloud SQL deletion／047 migration 方案保留為歷史追溯，不是本 DEV current scope。 |
| DEV-099 結構型態延後分類與 BOM readiness 解耦（歷史） | `.ai-doc/dev_task.md` (`DEV-099`)及原SPEC／ADR／QA只供追溯。Status: `Historical / Superseded by DEV-095 BOM Hard Retirement / Do Not Restore`。BOM readiness、Part結構分類UI與專用驗證已移除。 |
| DEV-096 組立件情境式共用 BOM 重建（歷史） | `.ai-doc/dev_task.md` (`DEV-096`)及原SPEC／ADR／QA/QC只供追溯。Status: `Historical / Superseded by DEV-095 BOM Hard Retirement / Do Not Restore`。產品、schema/migration、flag與專用驗證已移除。 |
| DEV-086 三工作台量產／研發最新版雙列投影 | `.ai-doc/dev_task.md` (`DEV-086`, CAPA Corrective Implementation Verified / Local QA-QC PASS)；`.ai-doc/specs/SPEC-PDM-WORKBENCH-PRODUCTION-RD-LANES-001-dual-latest-projection.md`；`.ai-doc/decisions/ADR-PDM-WORKBENCH-PRODUCTION-RD-LANES-001-dual-lane-authority.md`；`.ai-doc/qa/qa-dev-086-production-rd-lanes-validation-plan-2026-08-20.md`；CAPA `.ai-doc/qc/qc-dev-086-dual-lane-completion-capa-2026-08-21.md`。Status: `Historical Runtime Baseline / Superseded by DEV-087 and DEV-090 / Production Release Gated`。目前runtime baseline與2026-08-21 evidence保留作歷史追溯；Drawing雙列／單一RD aggregate由DEV-087多open-branch latest取代，Relation formal/work兩列由DEV-090 inline matrix取代，Part仍由DEV-087 formal/work契約負責。不得把歷史evidence誤報為現行runtime。 |
| DEV-088 替代料號附件人工沿用與安靜選擇 | `.ai-doc/dev_task.md` (`DEV-088`)；authority SPEC `.ai-doc/specs/SPEC-PDM-PART-ATTACHMENT-REUSE-002-replacement-selection-snapshot.md`、ADR `.ai-doc/decisions/ADR-PDM-PART-ATTACHMENT-REUSE-002-file-asset-snapshot.md`、QA `.ai-doc/qa/qa-dev-088-replacement-part-attachment-selection-2026-08-22.md`、QC `.ai-doc/qc/qc-dev-088-local-implementation-2026-08-22.md`；歷史DEV-084三文件僅供追溯。Status: `Local RD Implemented / Focused QA-QC PASS / P1 / Production Migration & Release Gated`。來源formal Part active direct附件預設全選，可取消／新增，Drawing類檔案排除；一次性target `file_assets` snapshot共用immutable storage bytes，不移動source、不後續同步。最小兩表schema與041、source stale、dedupe、idempotency、atomic promotion、batch insert及安靜UI已完成；`qc:dev-088` 7/7 PASS，cleanup補強後HTTP 15/15、browser 37/37。原DEV-084五表、權限改寫與whole-part lease永久不作現行authority；Cloud SQL 041 apply、deploy、release與physical GC仍受gate管控。 |
| DEV-089 Canonical 圖料工作臺抽屜關聯矩陣 | `.ai-doc/dev_task.md` (`DEV-089`)；authority沿用`.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` §6.3、§9.1、§12；focused evidence由`qc:dev-087:repository`、`qc:dev-087:contract`、`qc:dev-087:browser`產生。Status: `Historical / Superseded by DEV-090 / Production Release Gated`。Relation list/drawer owner、formal/work projection與Relation current work語意只作歷史基線；matrix軸、cell語意、root/company validation與single projection證據由DEV-090保留。 |
| DEV-090 圖料工作台退役與抽屜關聯矩陣直接編輯 | `.ai-doc/dev_task.md` (`DEV-090`)；SPEC `.ai-doc/specs/SPEC-PDM-INLINE-RELATION-MATRIX-001-direct-formal-edit.md`；ADR `.ai-doc/decisions/ADR-PDM-RELATION-EDITING-001-direct-formal-authority.md`；QA `.ai-doc/qa/qa-dev-090-inline-relation-matrix-validation-plan-2026-08-23.md`。Status: `RD Implementation Complete / Human Confirmed / Local RD Implemented / Local QA-QC Complete / Production Release Gated`。Drawing／Part drawer以同一root-level matrix取代直接關聯並可原位編輯；一個`儲存`可原子提交最多2,500格，以strong ETag＋idempotency＋transaction立即更新`drawing_part_links`，不autosave、不建立Relation work、不送審。`RelationFormalAuthorityRepository`（含SQLite sync adapter）是唯一formal writer，全部編號／正式化／替代料號／主圖恢復／direct edit flow共用root-first lock；舊Relation route/service/repository已移除。SQLite current projection cleanup、PostgreSQL 043 fail-closed migration與provider-aware rehearsal runner已完成；正式PostgreSQL parity、zero-loss reconciliation與release仍須另行授權。 |
| DEV-093 Canonical 統一建立編號 | `.ai-doc/dev_task.md` (`DEV-093`)；SPEC `.ai-doc/specs/SPEC-PDM-CANONICAL-NUMBER-CREATION-001-unified-contextual-create.md`；QA `.ai-doc/qa/qa-dev-093-canonical-number-creation-validation-plan-2026-08-24.md`。Status: `Local RD Implemented / Corrective QA-QC Passed / Production Release Gated`。本次只精簡existing-root：UI只保留root、料號／圖號／兩者、必要M／R與追加原因、單行「將建立」及一個primary；不顯示五項料件profile或「沿用設定」列，canonical request也不傳。server在transaction內繼承root Part的`itemKind/structureType/isUniversal/seriesCode/customSpecification`，unclassified雙層fail closed；Part提交另以root-scoped lock依正式Part與recovery reservation重算最低可用號，`numbering_sequences`不再是唯一權威，SQL／constraint錯誤不進UI；new-root完整命名流程維持不變。QA-093-001..111、兩輪fresh Chromium stale-counter fault injection、desktop／320px、DB/API/UI reconciliation、legacy caller=0與isolated build均PASS；證據`output/qa/dev-093/DEV093-2026-08-25T01-32-17-561Z/`。不新增schema，不恢復draft workspace、candidate reservation、legacy publication、fallback或dual-write；正式migration／deploy／release均未執行。required structure／first-Part inheritance／unclassified block將由未實作的DEV-099有意取代；歷史111-case不變。 |
| DEV-085 三工作台 Excel 式複選篩選器 | `.ai-doc/dev_task.md` (`DEV-085`, historical／superseded)`；`.ai-doc/specs/SPEC-PDM-WORKBENCH-MULTISELECT-FILTER-001-excel-style-filter-contract.md`；`.ai-doc/qa/qa-dev-085-workbench-multiselect-filter-validation-plan-2026-08-20.md`；parent `DEV-066`；current consumers `DEV-087`、`DEV-090`。Status: `Historical / Superseded by DEV-087 and DEV-090 / Shared Mechanics Retained / No Separate Release Target`。原三工作台 Excel 式複選的 explicit `all / none / some`、repeated URL、cursor reset、RWD／keyboard mechanics已保留並由 current canonical workbench 承接；舊 domain adapter、狀態 query、版本列與 Relation semantic 已退役，不得復活 legacy source。selection／query／contract／browser evidence保留於 `output/qa/dev-085-workbench-multiselect-filter/` 作歷史追溯；舊分母與 independent QC不再是 current completion gate。無新增 schema、permission、mutation或lifecycle；production release仍受 current DEV-087／DEV-090 gate控制。 |
| DEV-079 2026-08-20 density/layout amendment | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`。Owner workspace 移除預覽計數／重複圖號／預覽 footer 檔名／受控檔案輔助 metadata 與多餘留白，2D／3D tab 顯示檔名；`npm.cmd run qc:dev-079:layout-browser` 三 viewport PASS。Evidence：`output/qa/dev-079-layout/20260820020110-browser/`。不改 domain／permission／lifecycle／submit authority，DEV-079 仍為 `Independent QC Pending / Production Release Gated`。 |
| DEV-079 2026-08-20 recognition density amendment（歷史切片） | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`。移除 badge、輔助工具標籤、重複說明／統計／分類標題及候選輔助文字；該輪逐欄操作已由下一項 silent auto-recognition amendment 取代。Evidence：`output/qa/dev-079-recognition-layout/20260820013849-browser/`。 |
| DEV-079 2026-08-20 silent auto-recognition amendment | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md`、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`。取消正常流程`開始辨識`；candidate upload成功後server自動ensure去重，進頁自動補建舊檔缺漏並輪詢。候選欄位直接定位、無座標顯示來源提示、逐欄按鈕改為單一批次儲存及已修改訊號。Focused contract、layout／recognition browser、typecheck、lint、DEV-068 contract與三viewport browser PASS。Evidence：`output/qa/dev-079-layout/20260820161642-browser/`、`output/qa/dev-079-recognition-layout/20260820161949-browser/`。DEV-079仍為`Independent QC Pending / Production Release Gated`。 |
| DEV-079 2026-08-27 unresolved part-owner correction | `.ai-doc/dev_task.md`、`.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md` §32、`.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md` QA-079-29。A0044-M01 non-terminal unique-owner self-heal、SQLite／PostgreSQL雙併發與主要環境readback均保留為historical supporting evidence；report=`output/qa/dev-079-owner-resolution/DEV079-OWNER-2026-08-27T08-40-52-011Z/report.json`。A0002已證明accepted legacy不在self-heal範圍，且editor→review immutable parity未被覆蓋，因此原`Production Recurrence Gate Wired`宣告撤回。Status：`Supporting Evidence Only / Superseded by Owner-Review Parity CAPA / Production Release Gated`。 |
| DEV-079／DEV-101 2026-08-27 智慧辨識料號歸屬與審核快照一致性 CAPA | CAPA `.ai-doc/qc/qc-dev-079-dev-101-recognition-owner-review-parity-capa-2026-08-27.md`；tasks `.ai-doc/dev_task.md` (`DEV-079`、`DEV-101`)；recognition SPEC `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md` §32；review SPEC `.ai-doc/specs/SPEC-PDM-APPROVAL-CANONICAL-REVIEW-WORKSPACE-001-snapshot-package-and-shared-renderers.md`；closure `.ai-doc/qc/qc-dev-101-independent-qa-qc-closure-2026-08-27.md`。Status：`Corrective Actions Implemented Locally / Local Effectiveness Verified / Primary SQLite Reconciled / Production Effectiveness Pending / Release Gated`。DEV-079單一resolver、accepted-state command＋SQLite／PostgreSQL DB invariant、受控reconciliation與GET zero-write已通過隔離驗證；DEV-101 immutable projection與固定48案為48/48 PASS。Primary SQLite依授權套用guard與21筆exactly-one repair，零差異重跑為0且最終40筆全valid；A0002既有v1 request不backfill、不改hash。Staging／production schema／data apply、writer activation、deploy／traffic／release仍需人類與release gate。 |
| Current task, blockers, next executable work | `.ai-doc/dev_task.md` |
| PDM 核心物料身份治理：何時升 Drawing/BOM Rev、何時換 Part Number | `.ai-doc/decisions/ADR-PDM-MATERIAL-IDENTITY-REVISION-001-part-number-vs-controlled-definition-revision.md`; limited amendment `.ai-doc/decisions/ADR-PDM-BOM-STRUCTURE-SHARING-001-variant-part-applicability.md`; `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`; `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md`。Part Number 是無版次的物料身份；Drawing 與 BOM 各自獨立版控。同身份只升受影響定義 Rev；建立新 Part Number時必須具有明確BOM適用綁定與確定投影。結構相同的變體可共用一份BOM，結構不同時須建立或fork獨立BOM；Released history不得靜默改寫。未來跨模組 DEV 必須遵守。 |
| DEV-062 料號／圖料單頁工作台與共用 Workbench Core | `.ai-doc/dev_task.md` (`DEV-062`); core authority `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md`; architecture `.ai-doc/decisions/ADR-PDM-WORKBENCH-CORE-001-shared-mechanics-and-domain-adapters.md`; domain amendments `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`, `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`; validation `.ai-doc/qa/qa-dev-062-unified-part-relation-workbench-validation-plan-2026-08-10.md`; QC `.ai-doc/qc/qc-dev-062-unified-part-relation-workbench-report-2026-08-10.md`. Status: `Local RD Implemented / Fixed-3000 QA-QC Passed / Release Gated`。Isolated run `DEV062-20260810-121012-local-isolated`通過aggregate 15/15、contract 40/40、browser 33/33；使用者截圖重開QC後，fixed runtime run `DEV062-FIX-20260810124507-fixed3000`再通過10/10，證明兩路由hard reload後舊頁籤DOM=0、formal/candidate同頁、legacy URL正規化、visible／console／server error為0。Fixed local launcher預設啟用DEV-062且health check會阻擋Legacy狀態；production/deploy/release仍未執行。 |
| 料號／製造成本模組退役 | `.ai-doc/decisions/ADR-PDM-PART-COST-RETIREMENT-001.md`; retired historical spec `.ai-doc/specs/SPEC-PDM-PART-COST-001-root-linked-drawing-part-cost.md`; local migration `db/postgres/032_remove_part_cost.sql`; QC `npm.cmd run qc:pdm-part-cost-retirement`。現行產品不再提供料號成本 UI/API/repository/schema；檔案儲存、雲端預算與 AI API cost governance 不在退役範圍。正式 Cloud SQL apply 仍受 production migration gate 管制。 |
| DEV-064 圖號單一資料層與共用明細入口 | `.ai-doc/dev_task.md` (`DEV-064`); authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md`; decision `.ai-doc/decisions/ADR-PDM-UNIFIED-DRAWING-AGGREGATE-001-canonical-drawing-and-revision.md`; validation `.ai-doc/qa/qa-dev-064-unified-drawing-aggregate-validation-plan-2026-08-11.md`; QC `.ai-doc/qc/qc-dev-064-unified-drawing-aggregate-report-2026-08-11.md`與DEV-052 QC report的2026-08-15 focused amendment。Status: `Local RD Implemented / Focused Verification Passed / Existing Independent QC Baseline Retained / Production Migration & Release Gated`。此 DEV intentional-replace DEV-052/053 的 candidate→formal 雙物件權威：canonical Drawing/Revision/File 保持 stable identity，workspace 與既有 candidate/formal tables 僅作流程容器／相容投影；workbench只由`drawings`產生stable row，待處理與研發可用共用圖號明細入口；server/DB共同驗證狀態與受控不可變性。2026-08-15 user-visible authority由DEV-064 spec與`projectNumberLifecycleUserView`共同約束：所有preformal／nonterminal舊保留號只顯示「首版準備」，來源state／approval／recovery仍為DEV-052 server/admin evidence；正式／發布／terminal保持真實狀態。focused evidence為DEV-064 8/8、DEV-052 data protection 6/6、UI 17/17與current unified drawer Chromium 7/7；production另受reservation-ID級零遺漏gate約束，unmapped/duplicate/renumbered全為0，cutover freeze期間source-hash-changed為0；未執行production migration/deploy/release。 |
| DEV-105 SolidWorks 3D 預覽首次載入同步、silent gap 與 worker capability CAPA | `.ai-doc/dev_task.md` (`DEV-105`); authority `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md` §0B／§0A；gallery amendment `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md` §0R；QA `.ai-doc/qa/qa-dev-105-3d-preview-recovery-validation-plan-2026-08-30.md` §7；CAPA `.ai-doc/qc/qc-dev-105-3d-preview-capa-2026-08-30.md` §7；related `DEV-056/065/087`。Status: `RD Implemented / QA-QC Complete / Effectiveness Reclosed / QA-105-019..030 12 of 12 PASS / Primary Backfill Human-Gated / Production Release Gated`。2026-08-31已修正first-load list convergence、no-source sourceType、binding＋job-intent transaction、pending-only visible polling、strict map/state與卡片內精簡loader/reduced-motion；aggregate=`output/qa/dev-105-3d-preview/DEV105-aggregate-2026-08-31T02-21-16-600Z/aggregate-manifest.json`，指定回歸與primary/cleanup invariant均保留。無新schema/ADR、SSE/WebSocket、primary apply或production deploy/release。 |
| DEV-065 圖號／料號工作台預覽圖模式（新架構恢復） | `.ai-doc/dev_task.md` (`DEV-065`); authority `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md`（Phase 1 Drawing §0、Phase 2 Part implementation/result §0.16，best-available amendment §0.16.19）; ADR `.ai-doc/decisions/ADR-PDM-PART-PREVIEW-AUTHORITY-001-part-setting-and-shared-projection.md`; QA `.ai-doc/qa/qa-dev-065-workbench-preview-gallery-validation-plan-2026-08-11.md`（Phase 1 result §0.6、Phase 2 execution §0.7）; QC `.ai-doc/qc/qc-dev-065-part-preview-local-execution-2026-08-24.md`; parent `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md`與file authority `.ai-doc/specs/SPEC-PDM-FILE-OWNERSHIP-001-contextual-drawing-part-files-and-3d-reuse.md`。Status: `Phase 1 Drawing + Phase 2 Part Local RD Implemented / SQLite + Browser QA Passed / PostgreSQL Shadow Blocked / Capability Default Off / Production Release Gated`。Part預覽代表Part本身：auto只取direct unique primary manufacturing Drawing，production ready優先，否則取latest open active RD ready；custom使用persistent `part_preview_settings`＋reserved Part-owned `part_preview_image`，custom invalid不silent fallback。Schema 046/DB guards、direct `sharp@0.35.3`／`server-only@0.0.1`、idempotent service/storage、active-delete 409、neutral `previewByRowKey`、same-snapshot bounded query與shared resolver/media/panel/gallery均已實作，沒有新增branch preference或第二套元件。Local evidence為contract 28/28、SQLite 30/30、Chromium 112 checks；A0005-P01四viewport顯示`研發預覽 · A0005-M01 · 0.1`。DEV-087/088 focused regressions與isolated build 126/126先前PASS；PostgreSQL runner因無safe shadow為BLOCKED，不得宣稱full provider QA、activation或release。Relation已由DEV-090退役；production migration/deploy/release另走gate。 |
| DEV-066 三工作台頂部欄一致化與肌肉記憶 | `.ai-doc/dev_task.md` (`DEV-066`); historical authority `.ai-doc/specs/SPEC-UX-PDM-WORKBENCH-TOPBAR-001-unified-toolbar-muscle-memory.md`; supersession guard `scripts/qc-dev-066-workbench-topbar.mjs`; successors `DEV-087`／`DEV-090`／`DEV-112`。Status: `Historical / Superseded by DEV-087/DEV-090/DEV-112 / Shared Mechanics Retained / No Separate Release Target`。舊三工作台 source 已退役；現行 canonical filter／pagination／history由DEV-087承接、Relation matrix由DEV-090承接、Drawing／Part三模式由DEV-112承接。歷史TB與screenshots僅作追溯，不得當作現行分母；successor contract／browser／aggregate才是current evidence。 |
| DEV-067 PDM 統一實體明細投影、審核全景與送審鎖定 | `.ai-doc/dev_task.md` (`DEV-067`); implementation authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` (`DEV-067 RD Implementation Contract`); architecture `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`; QA `.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`; data authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md`; relation/core/review/lock amendments `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`, `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md`, `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`, `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`. Status: `Local RD Implemented / Focused Contract + Query + PostgreSQL Concurrency + Authenticated Browser Matrix Passed / Production Release Gated`。三工作台使用同一composer與domain-owned projections；Drawing/Part一般surface依任務刪減，Relation full aggregate／Relation owner與review clauses已由DEV-090標為歷史取代；assigned reviewer仍僅在exact request/company scope內取得Drawing／Part scope。Feature flag default off；query budget、canonical lock order、isolated build、static contract/preflight與三入口／審核 owner route browser matrix已通過；browser evidence為18/18 cases、4 viewport、flag on/off、focus/keyboard/returnTo與console/network/5xx sweep。schema、production、deploy與release仍受 gate 管制。 |
| DEV-072 PDM 四工作台明細動作可發現性與鎖定提示 | `.ai-doc/dev_task.md` (`DEV-072`); authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`（2026-08-14 amendment）; scoped next-step exception `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`; Drawing lifecycle compatibility `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`; QA `.ai-doc/qa/qa-dev-072-pdm-action-discoverability-ai-real-operation-validation-plan-2026-08-14.md`; QC `.ai-doc/qc/qc-dev-072-pdm-action-discoverability-2026-08-14.md`. Status: `Local RD/QA/QC Complete / Human Confirmed / Production Release Gated`。Drawing／Part／Relation／Approval owner detail共用`pdm-entity-detail.v2` server action truth；applicable action固定可見，locked reason由hover／focus／touch取得，inapplicable與terminal mutation省略。Final AI Chromium run `DEV072-20260814T050039Z-113d57e2`為21/21、13 screenshots、0 unexpected error；403/409旁路資料不變，五種正向mutation exactly once，aggregate與isolated build通過；manifest含實際HEAD與scoped dirty/content SHA-256。 |
| DEV-073 狀態、責任與審核工作項一致性 CAPA | `.ai-doc/dev_task.md` (`DEV-073`); authority `.ai-doc/specs/SPEC-PDM-STATUS-ACTIONABILITY-CAPA-001-state-workitem-consistency.md`; QA `.ai-doc/qa/qa-dev-073-status-actionability-capa-validation-plan-2026-08-14.md`; QC `.ai-doc/qc/qc-dev-073-status-actionability-capa-2026-08-14.md`; evidence `output/qa/dev-073-status-actionability/`; related authorities `SPEC-PDM-STATUS-UX-004`、`SPEC-PDM-ENTITY-DETAIL-DRAWER-001`、`SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001`、`SPEC-PDM-APPROVAL-PLATFORM-001`. Status: `Local RD/QA/QC Complete / Human Confirmed / Production Release Gated`。A0005-M01與0.2／0.3／0.5已safe repair為effective `rd_controlled`，physical package／review evidence未變；三viewport顯示研發可用與建立新版次／歷史／返回，active inbox正確排除歷史；orphan review fail closed為負責人待確認並提供PDM管理者恢復提示。正式／staging資料、schema、permission與decision authority不在本輪。 |
| DEV-074 料號／圖號全生命週期 AI UI 真實操作驗證 | `.ai-doc/dev_task.md` (`DEV-074`); QA authority `.ai-doc/qa/qa-dev-074-pdm-complete-lifecycle-ui-real-operation-validation-plan-2026-08-15.md`; QC `.ai-doc/qc/qc-dev-074-pdm-complete-lifecycle-ui-real-operation-report-2026-08-15.md`; evidence `output/qa/dev-074-pdm-complete-lifecycle-ui/`; parent authorities `DEV-052/053/060/061/062/064/067/068/070/071/072/073`。Status: `Executed / QC Passed 58/58 / Historical Pre-DEV-087 Baseline / Local Isolated Only`。2026-08-15～16以真實rendered UI執行7個家族、58條in-scope journey，Blocked=0、open P0/P1=0；`B09`、`D15`、`E02`、`F08`與工程內容差異為當期Out of Scope。此結果只證明DEV-087前舊模型，不得替代DEV-087新增的67條UI-only lifecycle與11個triad gates。 |
| DEV-076 還原資料候選關聯自動投影與移轉對帳 | `.ai-doc/dev_task.md` (`DEV-076`); authority amendment `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md` § DEV-076; validation amendment `.ai-doc/qa/qa-dev-062-unified-part-relation-workbench-validation-plan-2026-08-10.md` § DEV-076；QC `.ai-doc/qc/qc-dev-076-candidate-relation-reconciliation-2026-08-17.md`；evidence `output/qa/dev-076-candidate-relation-reconciliation/DEV076-20260817-182941-staging-readonly/`；parents `DEV-062/064`。Status: `RD/QA/QC Complete / Authenticated Staging Read-only Passed / Production Release Gated`。Commit `89e8023a...` 已部署 staging revision `ai-pdm-stg-dev07689e802`；A0002/A0003/A0004 tree、matrix、API 與 zero-write hash對帳PASS，使用者不需手動轉換。Exact-commit local Chromium覆蓋1440/1024/390，live staging覆蓋authenticated data/UI/API/console；未執行production write/deploy/release。 |
| DEV-077 正式編號草稿作廢與 production lifecycle 收斂 | `.ai-doc/dev_task.md` (`DEV-077`, `RD Implementation Contract`); amended decision `.ai-doc/decisions/ADR-PDM-LIFECYCLE-ACTIONS-001-ui-vocabulary-and-backend-lifecycle.md`; amended authorities `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`, `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`, `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`; QA `.ai-doc/qa/qa-dev-077-official-numbering-obsolete-production-lifecycle-validation-plan-2026-08-18.md`; browser evidence `output/qa/dev-077-browser/dev-077-desktop.png`、`output/qa/dev-077-browser/dev-077-tablet.png`、`output/qa/dev-077-browser/dev-077-mobile.png`; parents `DEV-040`、`DEV-PDM-NUMBERING-004`、`DEV-PDM-LIFECYCLE-ACTIONS-001`。Status: `RD Implementation Ready / Human Confirmed / RD Implemented / Local-Staging Implementation Complete / Production Release Gated`。`HD-077-01..03` 已採用；server policy、A/B/C env gate、SQLite／PostgreSQL transaction contract、Idempotency-Key、snapshot、stable errors、no-migration判定已收斂；focused contract 12/12、gate 5/5、isolated API 14/14、PostgreSQL concurrency 17/17、authenticated browser 27/27、既有 API 23/23、numbering concurrency 32/32、approval platform 123/123、production-slice 34/34、typecheck／isolated build已完成。Production deployment／traffic／write smoke／rollback仍由 QA／DEV-032 release gate 管控。 |
| DEV-078 固定責任稱謂與六狀態 UI 投影 | `.ai-doc/dev_task.md` (`DEV-078`, Phase 2 RD Implementation Contract); amended authority `.ai-doc/specs/SPEC-PDM-STATUS-UX-004-human-status-projection.md` §18～§19; compatible CAPA amendment `.ai-doc/specs/SPEC-PDM-STATUS-ACTIONABILITY-CAPA-001-state-workitem-consistency.md` §7～§9; amended ADR `.ai-doc/decisions/ADR-PDM-STATUS-UX-004-task-driven-human-status-projection.md`; QA `.ai-doc/qa/qa-dev-078-responsibility-status-vocabulary-validation-plan-2026-08-18.md` §11; parents `DEV-055`、`DEV-073`; lifecycle dependencies `DEV-052`、`DEV-053`。Status: `Phase 1 + Phase 2 Local RD Implemented / Human Confirmed / Full Aggregate QC Passed / Production Release Gated`。Phase 2 visible vocabulary固定為六項；inventory為17 required source＋12 required tests＋`package.json`，共30 direct files，另有4 validation-only source、9 consumer files／13 badge points／5 filter points。shared presentation projector、query／history scope與aggregate prevention gates均已實作並通過；DEV-078 projection 42/42、contract 53/53、browser、parent regressions、typecheck與isolated build均PASS，evidence見SPEC §19.7與QA §11.3.1；不改schema、permission或write flow。 |
| DEV-079 圖號唯讀抽屜與全頁編輯工作區分流 | `.ai-doc/dev_task.md` (`DEV-079`, CAPA-corrected); primary authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`；QA `.ai-doc/qa/qa-dev-079-drawing-readonly-drawer-fullpage-workspace-validation-plan-2026-08-19.md`；closure `.ai-doc/qc/qc-dev-115-qa-gate-convergence-2026-09-03.md`。Status: `Local RD/QA-QC Complete / Current Matrix 42 of 42 PASS / Closed`。Canonical routes、drawer zero-write、accepted-state invariant與controlled reconciliation evidence保留；不再列獨立actor/failure matrix待辦。 |
| DEV-080 全系統第一層狀態可見性與例外分層 | `.ai-doc/dev_task.md` (`DEV-080`); authority `.ai-doc/specs/SPEC-PDM-STATUS-UX-005-first-layer-status-visibility-policy.md`; QA `.ai-doc/qa/qa-dev-080-system-status-visibility-validation-plan-2026-08-19.md`; closure `.ai-doc/qc/qc-dev-115-qa-gate-convergence-2026-09-03.md`。Status: `Local QA-QC Complete 12 of 12 / Merged into DEV-087 and DEV-112 / Closed`。現行presentation authority由successors承接；歷史projection/browser evidence只供追溯，不再形成獨立派工或release owner。 |
| DEV-081 主管與系統管理員跨負責人編輯 | `.ai-doc/dev_task.md` (`DEV-081`); authority `.ai-doc/specs/SPEC-PDM-SUPERVISOR-EDIT-SCOPE-001-manager-admin-nonowner-edit.md`; QA `.ai-doc/qa/qa-dev-081-supervisor-nonowner-edit-scope-validation-plan-2026-08-19.md`; parents `DEV-052`、`DEV-060`、`DEV-062`、`DEV-067`、`DEV-079`; related `DEV-068`。Status: `Local RD Implemented / Human Confirmed / Focused QA Passed / Disposable Mutation QC Passed / Production Release Gated`。`R&D Manager`、`Admin`與`Engineer`可跨負責人編輯同公司Drawing／Part／Relation／BOM，並依action permission取消、撤回未決案、審核與發行；保留company、lifecycle／已決案鎖定、owner identity與audit actor，migration `040`補齊`rd_manager`發行權。Focused contract、typecheck、lint、isolated build、affected regressions、三角色 browser／API mutation matrix與Part三 viewport已PASS；最新 evidence=`output/qa/dev-081-mutation/DEV081-MUT-20260902T174802Z-b73b92b3/manifest.json`，disposable runtime cleanup、browser errors與failed responses均通過。正式環境 migration／deploy／release及未納入runner的完整 cancel／withdraw／review／release／OCR仍受獨立 gate。 |
| DEV-082 PDF OCR 跨來源版次整合與證據定位 | `.ai-doc/dev_task.md` (`DEV-082`, child of `DEV-068`); Current Phase authority `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md` §0.13; QA `.ai-doc/qa/qa-dev-068-drawing-recognition-validation-plan-2026-08-12.md` §9; QC `.ai-doc/qc/qc-dev-082-browser-pdf-ocr-2026-08-20.md`; related `DEV-035`、`DEV-079`。Status: `RD Implemented / Local QA-QC Complete / OCR-082-001..044 PASS / Production Release Gated`。§0.13以完整文字優先、自適應倍率及同一已載入PDF page proxy高解析crop取代固定3×二次放大預覽canvas；082-I 已實作 target/crop、direct high-res render、single yellow ring、LRU/recovery diagnostics，082-J runner 已補 039..044 斷言。isolated A0002 successor fixture 的 Chromium 1440／1024／390 已證明 `OCR-082-039..044` 全部 PASS、完整 `不鏽鋼SUS304`、coverage `1`、backing scale `2.5`、單一黃色鏡框與無外框螢光筆；最新 contract、repository、synthetic OCR、cross-DEV regression與gate共證44/44 PASS。不新增schema、OCR主機、API key、server OCR compute或第三方流量。 |
| DEV-083 料號／圖料唯讀抽屜與完整 URL 編輯工作區 | `.ai-doc/dev_task.md` (`DEV-083`, RD Implemented); authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` (`2026-08-20 DEV-083 RD Implementation Contract`); amended ADR `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`; compatible core `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md` §0B; QA `.ai-doc/qa/qa-dev-083-part-relation-readonly-drawer-fullpage-workspace-validation-plan-2026-08-20.md`; QC `.ai-doc/qc/qc-dev-072-pdm-action-discoverability-2026-08-14.md`; parents `DEV-062/067/079`; related `DEV-070/072/081`。Status: `RD Implemented / Focused Contract+API+Authenticated Browser PASS / Disposable Mutation PASS / Typecheck + Affected Lint + Isolated Build PASS / Latest completed aggregate 29/30 PASS with one accepted-superseded parent baseline / DEV-067 parent browser 18/18 PASS / DEV-072 accepted-superseded QC disposition recorded / QA-083-01～24 PASS / QA-083-24 Closed / Production Release Gated`。canonical routes、page frame、candidate／Part／Relation／review owner與drawer zero-write已落實；`qc:dev-083:contract`、`:api`、最新22-check authenticated browser與`qc:dev-083:mutation`已PASS。最新mutation=`output/qa/dev-083-mutation/DEV083-MUT-20260820T115907Z-a9063105/manifest.json`（31/31 result rows PASS，cleanup=removed），以disposable SQLite＋Chromium證實candidate lifecycle/recovery、Part variant、Part／Drawing／Relation Engineer owner/non-owner與Manager／Admin同公司正向、Manufacturing fail-closed、cross-company denial、Relation五種操作與reviewer `needs_info`／reject／approve、scope denial、snapshot drift與retry formalization的exactly-once/readback/audit；QA-083-11/12/13/17/18/19已閉合。另修正cancel payload邊界、Part editor server actionBar gate、審核 retry JSON content type與Part／Drawing same-company resource guard。證據：browser=`output/qa/dev-083-part-relation-fullpage-workspaces/DEV083-20260820T115715Z-6b9c5ec8/manifest.json`；completed aggregate=`output/qa/dev-083-aggregate/DEV083-aggregate-20260820T115712Z-15206e0d/manifest.json`（30 child／29 PASS／1 DEV-072 parent baseline FAIL，`accepted-superseded`）；DEV-072 bounded runner=`output/qa/dev-072-pdm-action-discoverability/DEV072-20260820T120228Z-4a4dff7c/run-manifest.json`保留cleanup與obsolete marker觀測；DEV-067 parent latest=`output/playwright/dev-067-unified-entity-detail/DEV067-20260820T120043Z-e58ce7cb/manifest.json`（18/18、browserErrors=0、failedResponses=0）。Part／Relation candidate、formal、legacy、unified與approval drawer全部zero-write；DEV-072舊action runner保留FK／cleanup與obsolete marker failure，現行DEV-079 contract 22/22、layout 3/3、recognition layout 3/3作replacement evidence，不誤報舊runner PASS；candidate唯一`/numbering/workspaces/[workspaceId]`，formal Part=`/parts/[partId]/workspace`，formal Relation=`/numbering/relations/[rootId]/workspace`，exact reviewer共用`/approvals/[requestId]`。只共用page mechanics與candidate editor，domain editor分離；Drawing不重構。無schema／permission／lifecycle／new write API／new flag；`qc-next-app-runner` readiness probe每次2秒可取消、DEV-072 legacy marker wait限縮5秒但保留舊expected；禁止GenericWorkbench、跨domain command runner、平行candidate URL與drawer/page雙寫。QA-083-24已由QC disposition關閉。 |
| DEV-068 圖面／CAD 全項辨識與人工確認入庫 | `.ai-doc/dev_task.md` (`DEV-068`, parent); child `DEV-082`; authority `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md`; QA `.ai-doc/qa/qa-dev-068-drawing-recognition-validation-plan-2026-08-12.md`; historical QC `.ai-doc/qc/qc-dev-082-browser-pdf-ocr-2026-08-20.md`與既有 DEV-068 baseline。Status: `Local RD/QA/QC Complete / OCR-082-001..044 PASS / Production Release Gated`。既有candidate、人工核對、impact、atomic formalization、A0005及PDF OCR抽取基線保留；DEV-035、DEV-068、DEV-079 affected regression、typecheck、affected lint、isolated build與DEV-082 gate均通過。production representative accuracy、正式檔案存取、migration、deploy與release仍受獨立 gate 管制。 |
| DEV-035 SolidWorks 原生屬性讀取與辨識診斷可視化 | `.ai-doc/dev_task.md` (`DEV-035 / DEV-CAD-001`); implementation authority `.ai-doc/specs/SPEC-PDM-SOLIDWORKS-METADATA-READER-001-native-property-extraction.md`（§0 Reopen Amendment與§0.4 Draft Population Amendment為現行authority）; QA `.ai-doc/qa/qa-dev-035-solidworks-native-metadata-reader-validation-plan-2026-08-19.md`; QC `.ai-doc/qc/qc-dev-035-a0002-real-repeatability-2026-08-28.md`; fixture expectation `.ai-doc/qa/fixtures/dev-035-a0002-property-expectations.md`; current evidence `output/qa/dev-035-a0002-repeatability/DEV035-A0002-REPEATABILITY-2026-08-28T06-49-41-924Z/manifest.json`; parent `.ai-doc/specs/SPEC-PDM-DRAWING-RECOGNITION-001-candidate-review-and-formalization.md`; worker/credential authorities `ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001`、`SPEC-PDM-GCP-SECRET-MANAGER-001`; relations `DEV-056`、`DEV-058`、`DEV-079`。Status: `Local RD/QA-QC Complete / Current Real A0002 Closure 21/21 PASS / Production Release Gated`。Canonical workspace正常「重新辨識」連續兩次以真實Document Manager reader讀取相同495749-byte／SHA-256來源，均為14 observations、八欄exact且兩份現行projection hash一致；DPAPI、real probe、exact-version heartbeat、completion gate、browser、FK、primary invariant與cleanup皆PASS。未儲存狀態、Add-in、CAD回寫、OCR、2D preview與production release仍排除。 |
| DEV-069 AI-PDM 預上線 GCP 降本與低成本 Staging | `.ai-doc/dev_task.md` (`DEV-069`, merged source); implementation authority `.ai-doc/specs/SPEC-PDM-GCP-COST-OPTIMIZATION-001-prelaunch-runtime-topology.md`; decision `.ai-doc/decisions/ADR-PDM-GCP-COST-OPTIMIZATION-001-prelaunch-firebase-hosting-zonal-micro.md`。Status: `Local RD/QC Closed / First-version Live Release Obligation Completed through DEV-032 / Closed`。本地topology與targeted QC保留；未來成本或staging架構調整須依新需求另立DEV，DEV-069不再是active release owner。 |
| DEV-070 審核清單共用 PDM 工作台骨架與精確返回 | `.ai-doc/dev_task.md` (`DEV-070`); implementation authority `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md` (`DEV-070 RD Implementation Contract`); shared mechanics `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md`; spatial/UI amendment `.ai-doc/specs/SPEC-UX-PDM-WORKBENCH-TOPBAR-001-unified-toolbar-muscle-memory.md`; QA `.ai-doc/qa/qa-pdm-approval-platform-validation-plan-2026-07-08.md` (`APW-001..028`); related detail authority `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` (`DEV-067`)。Status: `Local RD Implemented / Focused Contract + Query + Browser QC Passed / Full APW Matrix Pending / Production Release Gated`。已完成 shared PDM workbench mechanics、六來源 scoped/keyset list、signed bidirectional cursor、exact summary、owner/fallback/unavailable navigation、company predicate、sidebar consolidation與 focused contract/query/navigation/core/regression/typecheck/build/browser evidence；PostgreSQL runtime parity與完整 `APW-001..028` 仍受 gate 管制。無schema/migration、新dependency或env；未stage/commit/merge/PR/deploy/release。 |
| DEV-063 編號、圖號、料號與圖料根號使用者詞彙統一 | `.ai-doc/dev_task.md` (`DEV-063`); current SPEC amendment `.ai-doc/specs/SPEC-PDM-STATUS-UX-003-state-axis-vocabulary-and-header-help.md`; related authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`, `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`; ADR `.ai-doc/decisions/ADR-PDM-NUMBERING-IDENTITY-VOCABULARY-001-stored-label-rewrite.md`; QA `.ai-doc/qa/qa-dev-063-numbering-vocabulary-rewrite-validation-plan-2026-08-11.md`. Status: `RD Implementation Ready / Human Confirmed / RD Not Started / Production Release Gated`。使用者已確認 `1C / 2C / 3B / 4A / 5C`；本 phase 不要求稽核證據保存，5C 直接納入人類可讀文字改寫與不可變資料顯示投影，raw audit／snapshot 不覆寫，不改 machine code、ID、hash、enum、權限、API shape 或 authority。2026-08-12 追加：user-facing `主根號` 改為 `圖料根號`，`同主根號料號` 改為 `同根料號`；底層 `reserved`／`candidate`／`official`、舊 query 與資料 authority 保留。 |
| DEV-061 圖號／料號檔案歸屬、送審必備檔與 3D 內容共用 | `.ai-doc/decisions/ADR-PDM-FILE-OWNERSHIP-001-contextual-files-and-3d-content-reuse.md`; `.ai-doc/specs/SPEC-PDM-FILE-OWNERSHIP-001-contextual-drawing-part-files-and-3d-reuse.md`; `.ai-doc/qa/qa-dev-061-pdm-file-ownership-and-3d-reuse-validation-plan-2026-08-10.md`; `.ai-doc/qa/qa-dev-061-ai-real-operation-validation-plan-2026-08-10.md`; `.ai-doc/qa/DEV-061-real-operation-evidence-2026-08-10.md`; `.ai-doc/dev_task.md` (`DEV-061`)。Status: `Local RD Implemented / Focused QA-QC Passed / Production Release Gated`。圖號只放受控版次檔，料號保留精簡且不收合的文件清單；每次首版／進版 hard-require 本次上傳 `.SLDDRW` + `.SLDPRT/.SLDASM`，相同 3D bytes 在 company/owner scope 內自動共用 canonical asset。既有無引用圖號一般／參考附件只可依 dry-run、protected reference scan 與 release gate 清理。 |
| Task-driven human status projection, six-state UI vocabulary, viewer actionability and R&D/production availability scope | `.ai-doc/specs/SPEC-PDM-STATUS-UX-004-human-status-projection.md` (`DEV-078` Phase 2 authority §19); `.ai-doc/decisions/ADR-PDM-STATUS-UX-004-task-driven-human-status-projection.md`; `.ai-doc/qa/qa-pdm-human-status-projection-validation-plan-2026-08-06.md`; `.ai-doc/qa/qa-dev-078-responsibility-status-vocabulary-validation-plan-2026-08-18.md` §11; `.ai-doc/qc/qc-dev-055-human-status-projection-2026-08-06.md`; `.ai-doc/dev_task.md` (`DEV-055`, `DEV-078`). DEV-055 status: `Local RD Implemented / QA-QC Passed / Production Release Gated`；DEV-078 Phase 1＋Phase 2：`Local RD Implemented / Human Confirmed / Full Aggregate QC Passed / Production Release Gated`。現行第一層可見語彙與exact file inventory以§19為authority；Phase 2 browser／aggregate evidence見SPEC §19.7與QA §11.3.1。 |
| System-wide first-layer status visibility and exception hierarchy | `.ai-doc/specs/SPEC-PDM-STATUS-UX-005-first-layer-status-visibility-policy.md`; `.ai-doc/qa/qa-dev-080-system-status-visibility-validation-plan-2026-08-19.md`; `.ai-doc/decisions/ADR-PDM-STATUS-UX-004-task-driven-human-status-projection.md` (`DEV-080 amendment`); `.ai-doc/dev_task.md` (`DEV-080`)。此authority只治理presentation visibility，不合併13條資料軸、不改六狀態primary、actionability、permission或lifecycle。`缺製造圖`等阻擋留第一層，`關聯完整`等正常完成訊號預設降層；hover必須同時有focus/click/touch/Escape替代。 |
| Phase 1 native SolidWorks preview auto-orchestration follow-up | `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md`（2026-08-19 Phase 1E authority）; `.ai-doc/decisions/ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-worker-derivative-boundary.md`; `.ai-doc/qa/qa-pdm-sw-native-preview-worker-validation-plan-2026-07-06.md`（Phase 1E matrix）; `.ai-doc/dev_task.md` (`DEV-056`)。Status: `RD Implementation Complete / Local E2E Verified / P0 / Local Only / Production Release Gated`。舊A0002 `drawing_pdf/queued`／2D `not_configured`僅保留為reopen baseline；現行A0002已由dedicated 2D worker以`native_thumbnail_png` claim並產生current-hash `image/png`，heartbeat `solidworks_2d_preview_png` ready，三viewport browser gate通過，且PNG以image renderer置中填滿預覽舞台。Evidence：`output/qa/dev-056-2d-preview/20260819132108/`、`output/qa/dev-056-2d-preview/20260819135345-browser/`。Phase 2 PDF、interactive 3D、broader `.SLDASM`與production rollout仍排除。 |
| Google Secret Manager authority and SolidWorks 2D worker credential integration | `.ai-doc/specs/SPEC-PDM-GCP-SECRET-MANAGER-001-solidworks-worker-credential.md`; `.ai-doc/qa/qa-pdm-gcp-secret-manager-solidworks-worker-validation-plan-2026-08-07.md`; `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`; `.ai-doc/dev_task.md` (`DEV-058`). Status: `RD Implementation Ready / Human Confirmed / RD Not Started / Production Release Gated`. This intentionally replaces the old Supabase Vault provider direction while retaining generic settings lifecycle/redaction rules. Current executable boundary is local provider/schema/lifecycle/broker/readiness/QC only; live GCP resource/IAM/deploy/release is excluded. |
| Simplified drawing detail workcard, shared `DrawingWorkspaceDrawer`, state-driven CTA hierarchy and discoverable secondary actions | `.ai-doc/dev_task.md` (`DEV-057`); authoritative UI contract `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`; QA/evidence `.ai-doc/qa/qa-pdm-entity-detail-drawer-validation-plan-2026-07-09.md`, `output/qa/pdm-entity-detail-drawer-ai/20260808021459-single-workspace-recheck/`; related authority `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`, `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`, `.ai-doc/specs/SPEC-PDM-STATUS-UX-004-human-status-projection.md`. Status: `Local RD Implemented / QA-QC Passed by DEV-059 / Commit Pending / Production Release Gated`. A0005 正式圖號抽屜保留為唯一現行視覺基準；候選與審核 placement依2026-08-19決策由DEV-079／DEV-087 current contract承接，DEV-057原始placement evidence僅作歷史追溯；API、資料與審核命令契約仍保留。 |
| Candidate bundle submit confirmation modal local-close, reload/history/bfcache/runtime recovery and AI real-operation validation | `.ai-doc/specs/SPEC-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001.md`; `.ai-doc/qa/qa-pdm-candidate-bundle-submit-modal-runtime-recovery-validation-plan-2026-08-09.md`; `.ai-doc/qa/DEV-059-real-operation-evidence-2026-08-09.md`; `.ai-doc/dev_task.md` (`DEV-059`, child development point of `DEV-057`). Status: `Local RD Implemented / Focused AI QA-QC Passed / Disposable Mutation Passed / Commit Pending / Production Release Gated`; parent `DEV-057`已恢復本機QA/QC完成。Current evidence covers same-route dynamic root-cause reproduction, local UI lifecycle/recovery, focused regression, AI real browser、isolated flow/integration與disposable mutation/cleanup；`productionConnected=false`、`productionWrites=false`、`cleanupStatus=removed`。cloud/production/deploy/release remain unauthorized。 |
| Revision release gate, minor/major lifecycle policy and server-created suggested revision snapshot | `.ai-doc/specs/SPEC-PDM-REVISION-POLICY-002-release-gate-and-suggestion-engine.md`; `.ai-doc/qa/qa-pdm-revision-policy-release-gate-validation-plan-2026-07-17.md`; `.ai-doc/dev_task.md` (`DEV-050`) |
| Reservation-to-first-drawing revision timing UX, rowVersion display, publication-gated first drawing CTA, implementation and QA/QC evidence | `.ai-doc/specs/SPEC-PDM-REVISION-TIMING-UX-001-reservation-first-drawing-revision-entry.md`; `.ai-doc/qa/qa-pdm-revision-timing-ux-validation-plan-2026-07-18.md`; `output/playwright/dev051-reservation-revision-timing-ux/`; `.ai-doc/dev_task.md` (`DEV-051`) |
| Efficiency-first reservation, candidate first-drawing, bundle review and approval auto-finalization with additive adoption of existing production reservations | `.ai-doc/specs/SPEC-PDM-NUMBER-LIFECYCLE-SIMPLIFICATION-001-efficiency-first-bundle-flow.md`; `.ai-doc/decisions/ADR-PDM-NUMBER-LIFECYCLE-SIMPLIFICATION-001-additive-adoption-and-auto-finalization.md`; `.ai-doc/qa/qa-pdm-number-lifecycle-simplification-validation-plan-2026-08-03.md`; `.ai-doc/qc/qc-dev-052-number-lifecycle-simplification-2026-08-04.md`; `.ai-doc/dev_task.md` (`DEV-052`). Status: `Phase 1A-1D Independent Local QC Passed / Production Release Gated`。2026-08-15 human decision新增唯一使用者路徑：所有preformal／nonterminal舊保留號在開發階段即只投影到「首版準備」，不得顯示legacy adoption、舊審核、補登、復原、整併或對帳過程；來源state／approval／reason／owner保留為server/admin evidence，正式／發布／terminal仍依真實狀態。production另受全量reservation-ID gate約束：每筆恰好映射一次，unmapped/duplicate/renumbered/source-hash-changed全為0才可activation。V2仍在production mutation allowlist之外，未執行production migration/deploy/release。 |
| Human-confirmed single drawing workbench that removes the `圖號總表／保留號` page split while preserving separate candidate/master/revision/approval authority and all existing formal drawing-management capabilities | `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md`; `.ai-doc/decisions/ADR-PDM-UNIFIED-DRAWING-WORKBENCH-001-read-projection-and-source-context.md`; `.ai-doc/qa/qa-pdm-unified-drawing-workbench-validation-plan-2026-08-04.md`; `.ai-doc/qc/qc-dev-053-unified-drawing-workbench-2026-08-04.md`; `.ai-doc/dev_task.md` (`DEV-053`). Status: `Phase 1H Independent Local QC Passed / Commit Pending / Production Release Gated`。Phase 1F 92/92證據保留為歷史基線；Phase 1H AI QA與獨立QC各59/59，真實Chromium、TypeScript、30檔scoped lint、isolated build、Supabase mirror 76/76及approval-platform 126/126通過。Fresh flow沒有legacy submission／永久task／notification，terminal後transient graph清除而正式package/files/三料scope保留；DEV-054持續為受保護並行任務。 |
| Current DEV-053 Phase 1G one-drawing/multi-part batch revision scope, atomic release and legacy-data compatibility | `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`; `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`; `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md`; `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`; `.ai-doc/dev_task.md` (`DEV-053 Phase 1G`). Status: `Multi-Part Local RD / AI QC Passed / Commit Pending / Production Migration & Release Gated`. A0005-M01 defaults P01/P02/P03 selected, permits a non-empty subset, creates one submission/shared attachment package, freezes `submission_part_scopes`, and releases all scoped parts atomically. Existing submissions/reservations are not backfilled; PostgreSQL/Supabase 025 exists only as a local additive artifact. Confirmed-impact multi-part remains fail closed pending per-old-part replacement mapping. DEV-054 remains protected. |
| Current DEV-053 Phase 1H single lifecycle and approval-authority convergence | `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-WORKBENCH-001-single-page-lifecycle-workbench.md` (`0.10`); `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`; `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-003-drawing-revision-lifecycle-only-retention.md`; `.ai-doc/qa/qa-pdm-unified-drawing-workbench-validation-plan-2026-08-04.md` (`9G`); `.ai-doc/qc/qc-dev-053-unified-drawing-workbench-2026-08-04.md` (`18`); `.ai-doc/dev_task.md` (`DEV-053 Phase 1H`). Status: `Local Development Closed / AI QA + Independent QC Passed / Production Activation Owned by DEV-032`. Target `2-1-1-0` is implemented and independent run `DEV053-PHASE1H-20260806-134417` passed 59/59 with production connection/write false and cleanup removed。Live adoption/migration、flag activation、deploy與release仍未授權，只由DEV-032承接；DEV-050 policy與DEV-054 protected scope不變。 |
| Five-year Google Cloud ERP platform, IAM, Cloud SQL Taiwan, storage and ontology authority | `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`; `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`; `.ai-doc/qa/qa-pdm-erp-google-cloudsql-platform-validation-plan-2026-07-13.md` |
| RD supervisor multi-level review and closed `HD-6` / `HD-7` / `HD-8-1..4` decisions | `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-document-review-2026-07-13.md` |
| DEV-046 Phase 2B local Firebase BFF implementation and QC evidence | `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-implementation-2026-07-13.md`; `.ai-doc/qc/qc-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-report-2026-07-13.md` |
| DEV-046 Phase 2B Cloud SQL admin bootstrap and live migration evidence | `output/dev-046-live-migration/execution-summary.json`; `output/dev-046-live-migration/execution-summary.md` |
| DEV-046 staging Firebase Hosting entrypoint, targeted Cloud Run plan/apply and runtime smoke | `output/dev-046-firebase-hosting/deployment-summary.json`; `output/dev-046-firebase-hosting/plan-summary.json`; `output/dev-046-firebase-hosting/runtime-smoke.json` |
| DEV-046 application artifact provenance and local dirty-candidate evidence | `output/dev-046-artifact-provenance/report.json`; `output/dev-046-artifact-provenance/local-candidate-smoke.json` |
| DEV-032 production release gate pre-build, source-boundary, commit-plan and production-target preflight evidence | `.ai-doc/reports/pm/pm-dev-032-production-release-gate-preflight-2026-07-15.md`; `.ai-doc/reports/pm/pm-dev-032-source-boundary-classification-2026-07-15.md`; `.ai-doc/reports/pm/pm-dev-032-release-source-manifest-2026-07-15.md`; `output/dev-032-release-source/manifest.json`; `output/dev-032-release-source/commit-plan.json`; `output/dev-032-production-target-preflight/report.json` |
| DEV-032 production activation seed / access policy / restore gate package | `config/platform/clean-production-seed.template.json`; `config/platform/production-activation-checklist.template.json`; `config/platform/production-activation-evidence.json`; `.ai-doc/runbooks/runbook-dev-032-production-canary-restore-reconciliation-2026-07-15.md`; `.ai-doc/runbooks/runbook-dev-032-production-activation-2026-07-15.md`; `.ai-doc/reports/pm/pm-dev-032-production-gate-package-2026-07-15.md`; `output/dev-032-production-live-readback/report.json`; `output/dev-032-production-slice-activation/github-f70c8982-release-evidence.json`; `output/dev-032-production-activation-readiness/historical-activation-closure-hotfix-1936e93d.json`; `output/dev-032-production-activation-readiness/report.json`; `scripts/capture-dev-032-production-live-readback.mjs`; `scripts/generate-dev-032-production-activation-readiness.mjs`; `scripts/qc-dev-032-release-gate-package.mjs`; `scripts/qc-dev-032-production-activation-checklist.mjs`; `scripts/qc-dev-032-production-activation-readiness.mjs` |
| DEV-032 Gate A-E canonical production execution sequence | `.ai-doc/dev_task.md` (`DEV-032`); A=config/plan review, B=resource apply, C=clean seed/restore/reconciliation, D=immutable zero-traffic deploy/Level 4, E=Product Owner GO/explicit traffic promotion/canonical smoke |
| DEV-046 initial staging Admin principal bootstrap proposal, readback, access rollback and disposable PostgreSQL evidence | `output/dev-046-staging-principal-bootstrap/manifest.json`; `output/dev-046-staging-principal-bootstrap/report.md`; `output/dev-046-staging-principal-bootstrap/shadow-report.json` |
| DEV-046 employee-number login alias local implementation and QC evidence | `.ai-doc/reports/rd/rd-dev-046-employee-login-alias-local-slice-2026-07-13.md`; `.ai-doc/qc/qc-dev-046-employee-login-alias-local-slice-2026-07-13.md` |
| DEV-046 employee privacy notice and acknowledgement local implementation/QC | `.ai-doc/specs/SPEC-PDM-EMPLOYEE-PRIVACY-NOTICE-001-pilot-notice-and-acknowledgement.md`; `.ai-doc/reports/rd/rd-dev-046-privacy-notice-acknowledgement-local-slice-2026-07-13.md`; `.ai-doc/qc/qc-dev-046-privacy-notice-acknowledgement-local-slice-2026-07-13.md` |
| Internal-pilot account lifecycle and security console | `.ai-doc/specs/SPEC-PDM-ACCOUNT-LIFECYCLE-001-admin-account-security-console.md`; `.ai-doc/qa/qa-pdm-account-lifecycle-validation-plan-2026-07-12.md`; `.ai-doc/qc/qc-pdm-account-lifecycle-report-2026-07-13.md` |
| ERP-ready AI_PDM Phase 1-3 boundary, identity decisions and evidence | `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-001-integration-ready-boundary.md`; `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-002-shared-identity-governance.md`; `.ai-doc/specs/SPEC-PDM-ERP-MODULE-FOUNDATION-001-platform-contract.md`; `.ai-doc/reports/rd/rd-pdm-erp-module-foundation-phase1-3-report-2026-07-12.md`; `.ai-doc/qc/qc-pdm-erp-module-foundation-report-2026-07-12.md` |
| Pre-deploy local development completion audit | `.ai-doc/reports/pm/pm-predeploy-development-completion-audit-2026-07-10.md` |
| Completed DEV / gate evidence index | `.ai-doc/archived/completed-dev-index-2026-06.md`; `.ai-doc/archived/completed-dev-index-2026-07.md` |
| Archive policy and snapshots | `.ai-doc/archived/README.md` |
| Requirements and design specs | `.ai-doc/specs/` |
| Architecture decisions | `.ai-doc/decisions/` |
| QA plans | `.ai-doc/qa/` |
| RD implementation reports | `.ai-doc/reports/rd/` |
| QC and evidence reports | `.ai-doc/reports/qc/`, `.ai-doc/qc/` |
| PM handoff / release / governance reports | `.ai-doc/reports/pm/` |
| Runbooks | `.ai-doc/runbooks/` |

Historical snapshots:

- `.ai-doc/archived/dev_task_before_archive_sweep_2026-07-09.md`
- `.ai-doc/archived/dev_task_before_pm_governance_restructure_2026-06-30.md`
- `.ai-doc/archived/documentation_map_before_pm_governance_restructure_2026-06-30.md`
- `.ai-doc/archived/dev_task_legacy_before_pm_cleanup_2026-06-16.md`
- `.ai-doc/archived/report-path-index.md`

## 2. Current Dispatch Status / Non-Executable Work

Current dispatch rule:

- No local product DEV is automatically executable from this section. The authoritative PM dispatch entry is `.ai-doc/dev_task.md` Section `目前派工任務清單`.
- `DEV-PDM-ERP-MODULE-FOUNDATION-001` / `DEV-044` Phase 1-3 is complete locally with QC evidence. Phase 4 ERP shell and all production IAM/migration/release work remain unexecuted; no phase may modify ProJED.
- `DEV-PDM-ACCOUNT-LIFECYCLE-001` / `DEV-045` Phase 1 and Phase 2 local slice are complete locally with QC evidence. It adds the consolidated 「帳號與權限」 settings area, Admin account list/detail, lifecycle, identity status, global session revoke, provider-managed recovery handoff, self-service session/device visibility, one-time password reset compatibility and role time-window enforcement without starting live Firebase Auth / Identity Platform/MFA/provider/release work.
- First-version production release is complete. Production authority is Firebase Hosting → Cloud Run → Cloud SQL PostgreSQL; the first-version file workflow remains fail-closed and Supabase remains retired. `DEV-032 Gate A-E` closed with current candidate-bound evidence on 2026-09-03. Future source, migration, scope or authority changes require a new release capsule; DEV-046 Phase 3B+ remains future scope.
- 2026-08-11 DEV-032 production evidence reconciliation is retained as historical release evidence: target preflight/live readback, Cloud Run, Cloud SQL, backup/PITR/deletion protection, private restore, principal, migration/reconciliation and production-slice checks passed for its exact artifact. Its prior authenticated Level 4 remains historical and cannot satisfy a newer candidate. The active A9 is now `A9-production-go-no-go`; named-user Wave 0 and waiver fields are retired. Evidence lives in `config/platform/production-activation-evidence.json`, `output/dev-032-production-live-readback/report.json`, `output/dev-032-production-slice-activation/github-f70c8982-release-evidence.json` and `output/dev-032-production-activation-readiness/report.json`.
- 2026-08-26 DEV-032 current PDM candidate boundary: historical Gate C and separate-target restore cover 18 migrations only. The current proposal contains 47 ordered migrations with manifest SHA-256 `27c4d4e6cb85a95b8b63d0fceb9b1b505177fd1880b6f61dc1097e93651ee81f`; masked formal-data transport and disposable PostgreSQL formal-ledger rehearsal pass. Authenticated read-only Cloud SQL discovery now proves the production source is private/RUNNABLE with automated backup, PITR and deletion protection enabled; successful automated backup `1787680800000` completed at `2026-08-25T20:35:02.233Z`, within 48 hours. The historical restore target `ai-pdm-prod-restore-20260716a` now returns 404 and no longer exists, so `output/dev-032-cloudsql-backup-readiness/report.json` remains fail-closed only for a new separate restore target and exact-manifest native backup restore/apply/rerun/reconciliation evidence. The 18-version history must not satisfy this candidate. No production mutation, deploy or activation was performed.
- 2026-08-11 branch predeploy verification: `qc:full` passed 42/42 steps and `qc:industrialization` passed 41/41 steps, including isolated dev and standalone production API/UI/file-integrity execution; target preflight passed 16/16, activation readiness passed 18/18, and the dependency audit reported zero vulnerabilities. These are historical exact-artifact results. Current readiness remains blocked by any missing current-release Level 4, zero-open-P0/P1, rollback, Product Owner GO or exact promotion evidence; named-user Wave 0 is no longer requested.
- 2026-07-15 follow-up staging deploy: AI_PDM no longer starts its own TOTP enrollment for Google Workspace users. The user also deferred Google Workspace admin-side 2-Step Verification for the initial 3-person internal pilot, so staging now allows verified Firebase `google.com` sign-in plus configured Workspace domain (`jenfu.com.tw`) as an explicit AAL1 pilot exception via `PDM_ALLOW_GOOGLE_WORKSPACE_AAL1_PRIVILEGED=true`; `PDM_TRUST_GOOGLE_WORKSPACE_MFA=false` because Workspace 2SV is not yet enforced. Deployed Cloud Run revision `ai-pdm-stg-00007-cam`, image `sha256:c677ab0822328944c304afc17877963f611f010c972400fed838ce5153d1818c`, 100% traffic; rollback target is `ai-pdm-stg-00005-4xp`.
- 2026-07-15 privacy acknowledgement staging hotfix: fixed the Google sign-in -> employee privacy acknowledgement handoff that lost the session across Firebase Hosting/Cloud Run rewrite and left `/privacy/acknowledgement` at "確認工作階段已失效". Root cause: Firebase Hosting only forwards the reserved `__session` cookie to Cloud Run, while the app previously relied on `pdm_session`. The fix writes both `__session` and `pdm_session`, reads `__session` first for Firebase Hosting, uses `NextResponse.cookies.set()` and a 200 body-code `privacy_ack_required` login handoff while protected BFF APIs still fail closed with the privacy 428 gate until acknowledgement. Evidence: privacy QC 20/20, Phase 2B QC 15/15, employee alias QC 21/21, TypeScript, isolated build, local container smoke, candidate and official staging `/login` + `/api/auth/mode` + unauth privacy API gate, and browser smoke with no TOTP enrollment or material runtime failure. Human Google-account acknowledgement retest subsequently passed; production remains untouched.
- 2026-07-15 dashboard PostgreSQL compatibility staging hotfix: after human login succeeded through `https://jenfu-ai-pdm-stg-361825.web.app`, dashboard startup showed 500s on `/api/submissions`, `/api/lifecycle/controlled-history`, `/api/notifications` and `/api/approvals/inbox`. Cloud Run stderr showed Postgres parameter type inference `42P08` in `listSubmissions` plus a notification aggregate `GROUP BY` incompatibility. Current staging Cloud Run revision is `ai-pdm-stg-00015-tim`, image `sha256:9a6ba6dd1d2c6e2266ee477e4014c4378d36e95107990f30c3bf2dd29b34138b`, 100% traffic. Evidence: TypeScript, isolated build, DEV-046 privacy QC 20/20, Phase 2B QC 15/15, employee alias QC 21/21, candidate and official staging `/login` + `/api/auth/mode` + unauth privacy API gate. Authenticated dashboard API retest is the remaining field confirmation for this specific hotfix; rollback target is `ai-pdm-stg-00013-vev`.
- Employee privacy notice and UI contract: `.ai-doc/specs/SPEC-PDM-EMPLOYEE-PRIVACY-NOTICE-001-pilot-notice-and-acknowledgement.md`; machine-readable contract: `config/platform/employee-privacy-notice.template.json`. Pilot v1.0 is company-approved and becomes effective on staging opening; minimum official-number/non-reuse records are permanent, while closed/cancelled drafts and operation audit are retained for three years. Immutable version/hash, activation acknowledgement, permanent employee access, protected BFF recheck and read-only Admin evidence are locally implemented and QC-accepted. Actual staging effective timestamp, Cloud SQL migration and provider-backed Google/non-Google evidence remain live gates.
- The package entries below are current implementation context, protected evidence, or read-order guidance. They must not override `dev_task.md` status symbols, stop conditions, release gate wording, or external-evidence blockers.
- Documentation-only governance work remains allowed when scoped to `.ai-doc/dev_task.md`, `.ai-doc/documentation_map.md`, `.ai-doc/archived/`, or the current PM audit report.
- `DEV-PDM-NUMBER-STATE-FLOW-001` / `DEV-048` is `Phase 1E P0 QC Passed / Local Product Integration Complete / Local Only`. Phase 1A-1D local QC passed, and Phase 1E P0 repaired the post-048 create-numbering managed naming, drawing-need guidance and warning-only duplicate-check gap inside DEV-048, not a new DEV. Do not change v3 numbering, `000` universal number behavior, or M/R purpose-code design in this phase. G8/G9 live provider/staging/release remain unexecuted. `HD-048-01..03` are closed by human decisions `1C / 2C / 3C`. Read the package before changing numbering, draft, approval/publication, status, sidebar, transfer or handoff behavior.
- `DEV-PDM-REVISION-POLICY-002` / `DEV-050` is Phase 1A/1B implemented locally with focused QC passed. It intentionally amends lifecycle semantics so minor revisions can remain controlled RD/design-change/history records but cannot become production-effective `Released`; Phase 1A creates server-derived suggestion responses and stores them in submission snapshots, Phase 1B blocks minor `Released` in final approval, retry-release and release workflow paths, and Phase 1C emergency-use lanes are deferred. Read this package before changing revision suggestion, approval, retry-release, release workflow, current/latest computation, conditional-use/trial use or production handoff behavior.
- `DEV-PDM-REVISION-TIMING-UX-001` / `DEV-051` is locally implemented with QA/QC passed. It removes raw reserve-row `v{rowVersion}`, labels audit metadata as `系統紀錄版本`, adds a server-derived first-drawing suggestion preview, and keeps the `建立首版圖面` CTA disabled until publication promotes the candidate drawing to formal master data. The preview uses the route's read-only GET interface so it remains available inside the official-numbering production slice without widening mutation allowlists; formal `/numbering/revisions` handoff remains disabled while that slice is enforced. Outside the slice, after promotion the CTA opens `/numbering/revisions` with `rd_workspace` context; the workbench recomputes the central `DEV-050` suggestion and preserves manual edits. No reservation revision field, schema migration or emergency-use lane was added. Read this package and its browser evidence before changing reserve-number row labels, revision-preparation copy, CTA authority gating, or revision workbench prefill/handoff.

Implemented / protected context:

- `DEV-PDM-ACCOUNT-LIFECYCLE-001` / `DEV-045`: Phase 1 local implementation and QC passed on 2026-07-13; Phase 2 provider-managed recovery handoff/session visibility local slice passed on 2026-07-14. `/settings/accounts` is the consolidated Admin-facing 「帳號與權限」 area with tabs for 帳號管理、邀請新帳號、角色與權限、異動紀錄. Account management covers list/detail, suspend/reactivate/offboard/return-to-work, identity enable/disable, global session revoke and Admin-issued one-time password reset through `/account-recovery`. `/account/security` covers current account security, session/device visibility and revoking other sessions; provider recovery handoff uses a generic response and does not create AI_PDM-owned reset tokens. Local bootstrap evidence now has `jedchang0308@jenfu.com.tw` as the only active Admin; demo users are offboarded, the database backup exists and integrity is `ok`. The requested `1655` was not stored because it violates the 10-character minimum; a 24-hour one-time recovery request was created and its raw token is intentionally absent from documentation. This is local managed-auth state, not production Firebase reprovisioning. Production deploy, live migration, provider pointer, live Firebase Auth / Identity Platform/MFA, merge, PR, rollback and production smoke remain unauthorized.

- `DEV-PDM-ERP-MODULE-FOUNDATION-001` / `DEV-044`: Phase 1-3 local implementation and QC passed on 2026-07-12. Server-derived actor/company command boundaries protect selected numbering/draft mutations; command receipts and transactional outbox are additive across SQLite/PostgreSQL/Supabase with RLS/default-deny; provider-neutral principal/organization mappings preserve PDM IDs and carry platform IDs in evidence; guarded collision tooling passed against a copied local database with 5 users, 2 companies and zero collisions. The original Supabase Auth target is superseded by `DEV-046`; current target governance is Firebase Auth / Identity Platform plus `Person/Identity/Organization/Membership/RoleAssignment`, Admin/Approver MFA and central suspension/session revocation. This is not a provider cutover or production release. ProJED was not modified.

- `DEV-PDM-APPROVAL-PLATFORM-001`: Phase 1A-1B local implementation, Phase 1C-A reviewer entrypoint consolidation, Phase 1C-B legacy reviewer page convergence and Phase 1C-C drawing object pending-review projection complete; transitional adapters, friendly-route delegation and guarded migration dry-run/apply tooling present; release/live migration not authorized. 2026-07-08 architecture decisions: launch timing is not urgent, stability is preferred, and full-system approval platformization should be done before launch. ADR 002 selected additive `approval_platform_*` v2 tables. Local implementation added platform schema, repository/service, `/api/approvals/*`, `/approvals`, legacy adapters including drawing revision impact reviews, friendly decision routes delegating through the platform facade, focused QC, guarded migration dry-run/apply self-test, build and browser evidence. Phase 1C-A makes `審核工作台` the single primary reviewer approval sidebar entry, adds a reviewer-role/company-scoped pending badge, and exposes status/domain/action filters with URL query deep links; Phase 1C-B redirects `/numbering/approvals`, `/bom/reviews` and `/numbering/change-reviews` into equivalent workbench filter states with compatibility messages; Phase 1C-C projects pending drawing revision impact reviews onto the affected drawing number, drawing detail and attachment revision/history rows as compact read-only cues with reviewer deep links. 2026-07-09 system drawer, numbering and lifecycle QC governance was aligned so `/numbering/approvals` and `/bom/reviews` are verified as legacy redirects into canonical `/approvals`, not as stale independent reviewer pages. Production deploy/cutover, Supabase live migration, direct data repair/deletion, merge, PR, rollback and release artifacts are not authorized. Read `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`, `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-001-shared-core-domain-handlers.md`, `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-002-v2-platform-tables.md` and `.ai-doc/qa/qa-pdm-approval-platform-validation-plan-2026-07-08.md`.

- `DEV-PDM-UNIFIED-ENTITY-DETAIL-REVIEW-001` / `DEV-067`: `Local RD Implemented / Focused Contract + Query + PostgreSQL Concurrency + Authenticated Browser Matrix Passed / Production Release Gated`。已落地 `UnifiedPdmEntityDetailDrawer`、Drawing/Part/Relation/Review projections、server policy/read facade、request-scoped receipt、review media scope、active-review mutation guards、ownerHref與safe returnTo；`/approvals` enabled path只提供 inbox並導向 owner route。Evidence包含SQLite查詢預算、disposable PostgreSQL row-lock interleavings、isolated build 125/125、affected lint/diff check，以及真實 Chromium 4 viewport × 3 owner entrypoint、review owner route、shared preview、a11y/overflow、focus restore、keyboard、close/Escape/returnTo與flag on/off。schema、production/staging、merge/PR/deploy/release仍gated；詳見 `.ai-doc/dev_task.md` (`DEV-067`)、`.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`、`.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`、`.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`及 browser manifest。

- `DEV-PDM-DETAIL-ACTION-DISCOVERABILITY-001` / `DEV-072`: `Local RD/QA/QC Complete / Human Confirmed / Production Release Gated`。DEV-067單一composer已升級為`pdm-entity-detail.v2` server action truth，固定capability/action resolver、stable IDs/group/order、nullable唯一primary、typed execution、focusable low-tone locked control、hover/focus/touch reason與fixed action slot均已落地；不適用、跨domain、terminal mutation在payload/DOM省略。Final AI Chromium run 21/21，403/409 direct bypass資料不變，submit/withdraw/needs-info/reject/approve各exactly once，四viewport、cleanup、DEV-067 regressions、typecheck及isolated build均PASS。無schema/migration、新permission/API/flag/dependency；production release仍gated。

- `DEV-PDM-NUMBERING-004`: Implemented / local verification passed for Phase 1-3; release not authorized. Object-context root/drawing/part entrances now support adding `M02/R01`, adding `P02`, requesting obsolete for root/drawing/part, root obsolete impact preview plus aggregate approval package, and `/numbering/request` `既有主根號追加` fallback. APP feedback follow-up also adds draft-only `刪除草稿`, cancellable add drawing/part dialogs, `新增相關資料` wording instead of `接續操作`, and root-owned part naming with no editable 料號/圖號 level 品名 in add flows. Verified with `tsc`, lint, build, focused QC 44/44, isolated API smoke 10/10 and browser screenshots. Production deploy, Supabase live cutover, provider pointer change, direct data repair/deletion, merge, PR, rollback and release artifacts remain not authorized. Read `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`, `.ai-doc/qa/qa-pdm-numbering-004-contextual-entrypoints-validation-plan-2026-07-08.md` and `.ai-doc/qc/qc-pdm-numbering-004-contextual-entrypoints-report-2026-07-08.md`.

- `DEV-PDM-ENTITY-DETAIL-DRAWER-001`: Historical Phase 1C shared shell/content record. It is superseded for current cross-domain composition by `DEV-067`; current status and evidence are maintained in the DEV-067 row above. Parent release remains gated; production deploy, merge, PR, rollback and release artifacts remain unauthorized.
- `DEV-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001` / `DEV-059`: `Local RD Implemented / Focused AI QA-QC Passed / Commit Pending / Production Release Gated`. The focused contract treats the field screenshot as first-class evidence, records that `A0006-M01` readiness data/files are present, and now records dynamic same-route root cause plus AI browser recovery. Isolated flow/integration covers submit/withdraw/fault behavior; shared candidate mutation was not run. Read `.ai-doc/specs/SPEC-PDM-CANDIDATE-BUNDLE-SUBMIT-MODAL-RECOVERY-001.md`, `.ai-doc/qa/qa-pdm-candidate-bundle-submit-modal-runtime-recovery-validation-plan-2026-08-09.md`, `.ai-doc/qa/DEV-059-real-operation-evidence-2026-08-09.md` and `.ai-doc/dev_task.md` (`DEV-059`).

- `DEV-PDM-ACCESS-CONTROL-001`: 已完成並通過本地驗證。2026-07-07 授權的鉦富先上線切片已落地：`/settings/workflow` 顯示唯讀「鉦富 Jenfu PDM」工作區且沒有公司選擇器；已建立製造、採購、外部專員角色；角色指派可設定適用範圍、指定範圍、內部負責人與 90 天複核日；外部專員預設只能查詢、看圖、留言與提供建議；畫面提供權限預覽與「異動紀錄」分頁；審核矩陣第一欄為唯讀「規則摘要」，用「情境 / 處理」使用者語言呈現，且畫面將情境與處理分行顯示，由觸發動作、條件、是否需要審核、標示方式與審核角色自動產生，不再讓管理員自由輸入規則名稱或手動設定使用/發行阻擋。一般審核規則由系統推導為工作中使用只標示風險、正式發行一律進 gate；硬性限制仍可禁止工作中使用。2026-07-10 `DEV-PDM-ACCOUNT-INVITATION-001` 補上無 Google 帳號邀請與首次密碼設定，`DEV-PDM-GOOGLE-IDENTITY-001` 再完成 `auth_identities`、Google 邀請式綁定與 provider-neutral lookup。本地完成不等於 live provider 已開放；完整帳號生命週期、完整路由旁路權限切換、未來久方工作區、Google Cloud credential、正式環境部署/遷移與 live Supabase migration 仍需後續 gate。讀 `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`。
- `DEV-PDM-NEXT-STEP-UX-001`: Implemented / verification passed locally for Phase 1 on 2026-07-04 after user `執行開發` authorization. Shared next-step state, status/error fallback, lifecycle next-step visibility, dashboard action failures, drawing revision blockers, DVT missing-item guidance, submission-detail error states, handoff missing-package guidance, empty/no-result states and master-attachment error/empty states now answer `那我現在要幹嘛` more directly. Verified with `tsc`, lint, status vocabulary QC, numbering search UI QC, DVT UI QC, report center UI QC, master attachments QC, drawing submission UI operation QC and local dev health. Build was blocked by the intentional local-dev guard because AI_PDM was listening on port 3000; no bypass was used. Read `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`.
- `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002`: Implemented / verification passed locally for Phase 1, with Phase 1 contract and QA plan prepared and Phase 2+ RD Contract Ready. Local worktree changes cover `Cancelled` / release-recovery schema fields, same-revision blocker classification, Pending cancel support, release workflow wrapping, approve-flow integration, canonical workbench page/API, retry-release API, return-for-correction API, module CTA routing, submission-detail recovery UI, resolved ReleaseFailed dashboard/todo de-noising and async transaction boundaries. Verified evidence includes focused recovery QC, disposable mutation lifecycle QC, DB transaction provider QC, `tsc`, lint, build, D-0014 workbench API smoke, D-0014 release-incomplete browser smoke and D-0014 submission-detail browser smoke. The mutation gate used temporary local fixture records and did not mutate existing D-0014 or other user data. Phase 2+ preserves RD handoff contracts for master-data completion/writeback through owner APIs, drawing attachment upload, collaboration, dashboard/todo de-noising, and production cutover/historical repair gates. Production deploy, production migration, direct DB cleanup, historical repair and data deletion remain unapproved.
- `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-003`: Implemented / verification passed locally on 2026-07-02 after user RD authorization. UI-level release-incomplete self-recovery now includes human-readable diagnosis, drawing-owned attachment organizer, released-filename preflight, explicit selected-attachment correction submission, formal-record lock state, submission-detail recovery link, focused QC and a UI-only operation validation gate covering route identity, retired upload, blocker wording, correction flow, permissions, detail states and RWD. Production deploy, production migration, direct DB cleanup, historical repair, data deletion, released-file overwrite, collaboration/dashboard later phases and Google Drive production movement remain unapproved.
- `DEV-PDM-STATUS-UX-001`: Implemented / verification passed locally on 2026-07-03. Phase 1 adds a central UI status dictionary, Chinese-only normal UI status display, status filter/badge/error mapping, development phase display mapping, shared status badge/header/help components and the required `?` help popover on user-visible status table columns. Verified with `npm run qc:pdm-status-ui-vocabulary` 44/44, `npx tsc --noEmit --pretty false`, `npm run lint`, `npm run build`, browser UI evidence on `/settings`, browser UI evidence on `/numbering/drawings` for `已發布 / 正式階段`, and `npm run dev:local:check`. Remaining Phase 2 hardening, DB enum/schema rename, production deploy, production migration, audit payload migration and historical data repair require explicit approval.
- `DEV-PDM-STATUS-UX-002`: Implemented / verification passed locally for Phase 1 on 2026-07-07 after user `執行開發` authorization. Status help is now task-specific across task/import/settings/report/DVT/restore contexts, approval wording uses `待補資料`, mixed master-data columns are labeled `狀態 / 階段 / 提醒`, and focused QC covers context mismatch risks. Verified with `tsc`, lint, status vocabulary QC 81/81, browser status-context checks 73/73, DVT fixture browser check 11/11, 390px task popover sanity 4/4 and local dev health. Phase 2 scanner hardening/checklist, DB/API/schema changes, production deploy, historical repair and audit raw-payload migration remain unapproved.
- `DEV-PDM-PROJECT-STATUS-BOUNDARY-001` / `DEV-054`: Local RD/QA/QC passed / Production Release Gated on 2026-08-05. Active EVT/DVT/PVT and semantic-equivalent PLM phase-gate schema/API/UI/approval blocking are removed; quality stage is limited to research/technical-transfer presentation and change control is a separate dimension. Registered regressions, semantic absence gate, isolated router/build and browser R12 all pass. Historical audit/migrations remain immutable; no live migration, production data rewrite or deploy was executed. Read `.ai-doc/specs/SPEC-PDM-PROJECT-STATUS-BOUNDARY-001-remove-project-phase-authority.md`, `.ai-doc/decisions/ADR-PDM-PROJECT-STATUS-BOUNDARY-001-external-project-authority.md`, `.ai-doc/qa/qa-pdm-project-status-removal-validation-plan-2026-08-04.md` and `.ai-doc/qc/qc-dev-054-project-status-removal-2026-08-04.md`.
- `DEV-PDM-NUMBERING-002`: Implemented / verification passed locally for Phase 1-4 on 2026-07-07 after user RD authorization and explicit formal-cutover authorization. New normal records use compact v2 identities `00001`, `00001-P01`, `00001-M01`, `00001-R01`; root remains a reusable design-object root; normal drawing purpose is `M/R`; local/runtime master rows were converted from `0007/0014`, `P-0007-001/P-0014-001`, `D-0007-MA1/D-0014-MA1` to `00007/00014`, `00007-P01/00014-P01`, `00007-M01/00014-M01`; `numbering-rule-v1` is retired and `numbering-rule-v2` is active. Cutover backup is `data/backups/pdm-numbering-v2-cutover-20260707-052403/ai-pdm.sqlite`; cutover reports are under `output/qc-pdm-numbering-v2-cutover/` and `output/qc-pdm-numbering-v2-cutover-check/`. Historical evidence strings in audit/export/file/package evidence are intentionally retained. Verified with `tsc`, lint, build, formal cutover QC, v2 compact QC, numbering core/API/data/concurrency/draft lifecycle/UI regressions, change-control, master attachments, master workbench and Supabase runtime migration QC. External production/Supabase live cutover, direct data repair/deletion, project/order/equipment numbering and extra visible category codes remain unapproved.
- `DEV-PDM-NUMBERING-SEQUENCE-CAPA-001`: Implemented / verification passed locally for Phase 1-3 on 2026-07-07. Allocating numbering QC scripts are guarded from protected `data/ai-pdm.sqlite`, sequence/master/audit drift is detectable by an integrity gate, SQLite `createNumberingRecord` is covered by the async transaction boundary, and the authorized local repair retained drawing-module visible formal roots while purging local test sequence pollution. Duplicate submit prevention now blocks same-form re-entry in UI and returns an existing same company/user/payload create result within a 60-second server replay window before allocating a new root. After user critical review, V2 root allocation is gap-aware: use the lowest root absent from controlled `part_roots`; existing master rows remain occupied even if Draft/Obsolete; purged test roots absent from master rows are reusable. Repair backup is `data/backups/pdm-numbering-sequence-repair-20260707-160332/ai-pdm.sqlite`; current runtime occupied roots are `00007`, `00014`, `00056`, `00057`, `00058`, `00059`; computed lowest available root is `00001`; runtime integrity is `clean=true`. Verified with isolation QC 46/46, integrity QC 3/3, transaction QC 4/4, duplicate-submit guard 10/10, gap reuse QC 8/8, `tsc`, lint and numbering core 241/241. Phase 4 production/Supabase remains unapproved.
- `DEV-PDM-DRAWING-REVISION-SUBMISSION-001`: Implemented / verification passed locally on 2026-07-03 after user RD authorization, with 2026-07-05 APP feedback, Phase 2 multi-file package implementation, Phase 3 out-of-order revision/latest-history implementation and Phase 4 first-class revision attachment package model applied. `/numbering/revisions` now includes the `新版圖面` step, selected/uploaded drawing-owned attachments for the intended revision, target-revision-only primary attachment selection, collapsed read-only previous/other-revision reference attachments, a dedicated controlled drawing-revision submission API, Pending submission creation, FFF assessment linkage through `drawing_revision_fff_assessments.submission_id`, selected-attachment revision validation, multi-file `版次檔案包` intake, extension-based role correction, warning-only package completeness, reviewer warning parity, next-revision suggestion with intentional override guidance, release lifecycle latest/history recomputation and duplicate same-revision formal blocking. Phase 4 adds stable `packageId`, package file membership, Released-core immutability, supplement request/approval by current reviewer/supervisor or Admin, approved supplement `補件` tagging in the main attachment list and migration dry-run reporting. Verified implementation evidence now exists for Phase 1-4. **DEV-061 amendment:** warning-only 2D/3D completeness、collapsed previous/reference picker、generic drawing attachment write 與新 supplement write 只保留歷史證據；新 write 必須本次上傳 `.SLDDRW` + `.SLDPRT/.SLDASM`，並改走 package/canonical asset authority。Production deploy, production migration/cutover, direct data repair, historical cleanup, CAD/OCR dependency, forced part/BOM revision, strict chronological approval and dedicated mobile-phone UI remain excluded. Phones use the desktop/default surface.
- Local dev entrypoint CAPA PA is implemented and hardened: use `npm run dev:local` for normal 3000 startup, `npm run dev:local:check` for non-browser health diagnosis, and `npm run dev:local:restart` only when the project-owned 3000 process is stale/unhealthy. The managed launcher performs multi-route HTTP health checks for `/`, `/login`, and `/api/auth/me`, writes launcher PID, port-owner PID, status JSON and logs to `tmp/local-dev/`, and `clean:next` / `prebuild` refuse to remove `.next` while the project-owned 3000 server is listening unless an explicit bypass is set. Guarded by `npm run qc:local-dev-entrypoint`.
- `DEV-PDM-SUBMISSION-CONFLICT-001`: Implemented / verification passed locally on 2026-07-02. Duplicate drawing + revision submission is classified as `submission_conflict`, blocked at readiness/submit/reviewer guard, shown with human Chinese recovery, audited through structured blocked-attempt payloads, and raw DB uniqueness errors are shielded from UI. Production deploy, production migration, direct DB cleanup and historical duplicate repair remain unapproved.
- `DEV-PDM-DRAWING-PART-WORKBENCH-001`: Implemented / verification passed locally on 2026-07-01 after user RD authorization. Drawing module stays drawing-focused; 圖料/圖號 shortcuts route to a controlled drawing submission workbench; inline edits write through owner APIs and audit; ambiguous root/drawing/part relationships block submission; submission uses canonical immutable snapshot/hash; idempotency and failed-attempt audit are enforced; duplicate attachment filenames are blocked with Chinese domain errors; generic `/upload` and generic `POST /api/submissions` formal creation are retired. Production deploy, production migration, direct DB cleanup, data deletion and existing-data repair remain unapproved.
- Non-production executable-work audit: completed locally on 2026-06-30. Production/cutover remains excluded. No local or unclassified open task remains; only external-evidence blockers remain visible under `.ai-doc/dev_task.md` Section 3.
- `DEV-PDM-DRAWING-SUBMISSION-001`: Implemented / verification passed locally. User decision on 2026-06-30: drawing module completes master data; drawing-source `送審` is review-only and does not collect PDM master fields. Production deploy remains unapproved/out of scope.
- `DEV-PDM-UI-POLISH-001`: Implemented / verification passed on 2026-06-30. Upload UI simplification, multi-file SolidWorks-primary metadata, conflict warnings, SolidWorks preview fallback, compact drawing governance actions, and `DEV-PDM-UI-POLISH-001A` drawing revision workbench are complete. Continue only for user APP validation feedback or separately scoped enhancements.
- `DEV-PDM-UI-POLISH-001A`: Implemented / verification passed. Drawing revision workbench focused slice completed on 2026-06-30; continue only for user APP validation feedback or separately scoped enhancements.
- `DEV-PDM-SETTINGS-CENTER-001`: Generic settings lifecycle implemented / verification passed locally on 2026-08-07. `/settings` has an overview/work queue, five management-area routes, server-only SolidWorks secret lifecycle APIs, additive metadata tables, redacted UI and `local_test_double` evidence. Its original Supabase Vault provider choice is superseded by `DEV-058`; only the settings information architecture, lifecycle, Admin activation, redaction and audit contracts remain current.
- `DEV-PDM-SHARED-3D-MA-BASELINE-001`: Implemented / verification passed locally on 2026-07-06 after user authorization. Part/root-owned shared 3D model versions, MA package model-basis API, MA release workflow gate, reviewed `2D-only / no 3D impact` exception, required-MA resolver, manufacturing baseline draft/release, immutable released baseline snapshot, part-detail UI slice, part-level 3D/intermediate attachment categories and additive SQLite/Postgres schema are implemented. Verified with `tsc`, lint, `qc:pdm-shared-3d-ma-baseline` 20/20, drawing revision package regression, change-control regression, DB/Supabase boundary gates and browser smoke screenshot `output/playwright/shared-3d-ma-baseline/parts-shared-3d-baseline-desktop.png`. **DEV-061 amendment:** `two_d_only` 僅為歷史相容資料，新 write 禁止；每版仍須重新上傳 3D，再由系統依 company/owner/hash/size 自動共用 canonical asset。Production deploy/migration, direct data repair/deletion, CAD/OCR extraction, forced part/BOM/FFF rule changes and production cutover remain separately gated.
- `DEV-PDM-SW-NATIVE-PREVIEW-WORKER-001`: Implemented / verification passed locally for Phase 1 on 2026-07-06 after user authorization, then amended on 2026-08-07 with real Windows Shell worker evidence, a SolidWorks Document Manager SLDDRW PNG worker path, automatic worker credential resolution and readiness reporting. PDM now has preview job and file-derivative metadata, fake local PNG worker, token-gated worker claim/complete contract, Windows Shell thumbnail worker, Document Manager sheet-preview exporter/worker, blank/low-information PNG quality gate, nested attachment preview APIs, derivative streaming under source attachment permission routes, no-store attachment list refresh and derivative-aware 3D/2D preview cards. Full `.SLDDRW` success now depends on `DEV-058` Google Secret Manager exact-version broker integration and real Windows evidence; local test-double or historical Supabase metadata cannot report ready. Full `.SLDASM` evidence, `.SLDDRW -> PDF`, interactive 3D, production rollout, historical backfill and direct data repair remain separately gated.
- `DEV-PDM-DRAWING-PART-RELATION-VIEW-001`: Implemented / verification passed locally on 2026-07-07 after user authorization for Phase 1-3. `/numbering/search` now defaults to root-grouped 圖料關係樹, includes matrix review, and exposes controlled relationship maintenance through `/api/numbering/relations` with permission, company/root, locked-status and audit gates. Verified with `tsc`, lint, build, `qc:pdm-numbering-search-ui` 30/30, `qc:pdm-master-workbench-layout` 205/205 and `qc:pdm-drawing-part-relation-view` 56/56. Screenshots are under `output/playwright/pdm-drawing-part-relation-view/`. Production deploy, Supabase live cutover, direct data repair/deletion, schema migration, generic bulk relationship API and release artifacts remain separately gated.
- Local PM document governance work: allowed when scoped to `.ai-doc/dev_task.md`, `.ai-doc/documentation_map.md`, and `.ai-doc/archived/`.

Not executable without explicit approval:

- `DEV-PDM-ACCOUNT-LIFECYCLE-001` / `DEV-045` continuation only: Phase 1, Phase 2 local recovery/session-visibility slice and the Phase 3 employee-login-alias local slice are complete locally. Phase 2 remains only an additive registry/UX layer bound to `DEV-046` BFF session v2, not a second session authority. Live Firebase Auth / Identity Platform provider MFA/central offboarding through `DEV-046`, Cloud SQL migration/provider-backed alias evidence, production deploy/smoke, hard delete/merge and ProJED integration remain not executable without explicit human/release gate. AI_PDM-owned password/reset/MFA authority is rejected for production.

- `DEV-PDM-ERP-MODULE-FOUNDATION-001` / `DEV-044` release continuation only: Phase 1-3 provider-neutral foundation is complete locally. The original Supabase Auth provider target is superseded by `DEV-046`; production cutover now proceeds only through `DEV-032`, with former `DEV-030/031` concerns retained as its database/data-continuity sub-gates. Phase 4 ERP shell/integration remains contract-only; ProJED requires a separate repository-owned DEV and is explicitly untouched.
- `DEV-PDM-ERP-GOOGLE-CLOUDSQL-001` / `DEV-046`: architecture authority is coherent and closed decisions remain recorded. The USD 210 forecast is below the USD 240 stop. Project, billing, protected state/secrets, Firebase identity, Cloud SQL/Run, ALB, budget, admin bootstrap, migration/idempotence, Firebase Hosting default-domain entrypoint, runtime smoke, live principal bootstrap and staging artifact/readback evidence exist. DNS/public managed TLS remains deferred. Phase 2B staging activation is complete; production deploy, GCS file authority and ProJED change do not exist. Executable without extra release approval: staging-only maintenance/hotfix and release-package preparation. Not executable without explicit high-risk release gate: Phase 3A production canary, production seed/migration/restore, allowlist rollout and production smoke.
- `DEV-PDM-PRODUCTION-SLICE-001`: Phase 1 local product slice implemented and verified; release gate required for production execution. DEV-040原始`/numbering/part-drafts`工作台決策已由DEV-048取代；canonical草稿UI是`/parts?tab=drafts` owner workspace，建立入口位於圖料／圖號／料號owner surfaces。`/numbering/part-drafts`與`/numbering/request`沒有可操作頁面，只由middleware保留相容轉址。Production-slice capability、method-level API default-deny、roadmap `未開放`、owner-workspace inert formal actions、candidate safety及正式號不可重用邊界維持有效。Production target readiness, deploy, provider pointer switch, rollback and production smoke remain in `DEV-032` release gate. Read `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`, `.ai-doc/decisions/ADR-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch-boundary.md`, `.ai-doc/qa/qa-pdm-production-slice-numbering-draft-validation-plan-2026-07-09.md` and `.ai-doc/qc/qc-pdm-production-slice-numbering-draft-report-2026-07-10.md`.
- `DEV-PDM-APPROVAL-PLATFORM-001`: Phase 1A-1B local implementation, Phase 1C-A reviewer entrypoint consolidation, Phase 1C-B legacy reviewer page convergence and Phase 1C-C drawing object pending-review projection complete; transitional adapters, friendly-route delegation and guarded migration dry-run/apply tooling present; release/live migration not authorized. Stop if work needs fragmented formal approval inboxes at launch, multiple primary reviewer approval sidebar entries, badge counts that ignore reviewer-role/company scope, one monolithic all-domain apply module, direct formal lifecycle mutation without platform audit, root obsolete without aggregate intent/impact preview, cost/supplement adapters as final launch-readiness state, production/Supabase live migration, provider pointer switch, direct data repair/deletion, merge, PR, rollback or release artifacts.
- `DEV-PDM-NUMBERING-004` Phase 4 release/live work: Phase 1-3 are implemented locally. Do not perform production deploy, Supabase live migration/cutover, provider pointer change, direct data repair/deletion, merge, PR, rollback or release artifacts without explicit release authorization.
- `DEV-PDM-ACCESS-CONTROL-001` 剩餘階段：本地上線切片、邀請、Google identity 與 `DEV-045` Phase 1 帳號生命週期已完成；複核日仍只提醒，不自動停權；角色硬性到期只撤銷該角色效力，不冒充帳號停權。自助密碼、email provider 與 session visibility 由 `DEV-045` Phase 2；Firebase Auth / Identity Platform/MFA 由 Phase 3 與 `DEV-046`。完整路由旁路權限切換、未來久方工作區、外部專員帳號級自動停權與平台級多公司管理台仍需各自續接。
- `DEV-PDM-ACCOUNT-INVITATION-001` / `DEV-042`: 本地完成 / release 未授權。Admin 可在 `/settings/account-invitations` 建立、查看、撤銷一次性邀請；受邀者在 `/invite/accept` 自行設定密碼。資料庫只存 token hash，清單不洩漏 token，接受/撤銷/到期/重複與非 Admin 路徑 fail closed，audit、provider-neutral identities 與 JENFU membership 已接上；managed login 不顯示 demo 帳密。邀請交付目前使用預填郵件或複製連結，不宣稱自動寄信。證據：`qc:pdm-account-invitations` 25/25、`qc:postgres-shadow` 26/26、`qc:supabase-runtime-migrations` 33/33、desktop/mobile screenshots。讀 `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`、`.ai-doc/qa/qa-pdm-account-invitation-validation-plan-2026-07-10.md`、`.ai-doc/qc/qc-pdm-account-invitation-report-2026-07-10.md`。
- `DEV-PDM-GOOGLE-IDENTITY-001` / `DEV-043`: 本地完成 / live provider 與 release 未執行。Google 初次綁定只能從有效 Admin 邀請進入，verified email 必須符合邀請；一般登入只依已綁定 Google `sub`，不做 email/domain 自動授權。OAuth 使用 server-side code flow、state、nonce、PKCE，token/secret 不落 DB/audit；`suspended` 等非 active 帳號會拒絕新登入與既有 session。未設定 credential 時 UI 保留停用按鈕與未開放提示。證據：`qc:pdm-google-identity` 19/19、`qc:pdm-account-invitations` 25/25、`qc:managed-auth` 21/21、migration QC、typecheck、lint、isolated build 與 desktop/mobile screenshots。讀 `.ai-doc/qa/qa-pdm-google-identity-validation-plan-2026-07-10.md`、`.ai-doc/qc/qc-pdm-google-identity-report-2026-07-10.md`。
- `DEV-PDM-SUBMISSION-GATE-001` / `DEV-005`: Phase 1 local implementation passed on 2026-07-10. It owns the research/technical-transfer mode split, rule resolver, direct single-item technical-transfer fail-closed guard, parent package/readiness/sign-off/release policy and Parent Phase 2/4 contracts. Its Phase 1 completion remains valid; future transfer-package product delivery is no longer hidden beneath this completed DEV.
- `DEV-PDM-TRANSFER-PACKAGE-INTAKE-001` / `DEV-041`: child technical-transfer delivery created by user decision `3A`. Phase 3A-0 is locally implemented and QA-passed on 2026-07-13; Phase 3A-1 through 3C are `RD Contract Ready / Not Requested This Turn`. The implemented slice adds explicit idempotent Draft creation, stable package identity, shared create/detail workbench, scope/header maintenance, adapter summaries, blocker guidance, audit events and terminal cancellation. Q3-Q8 remain authoritative for later phases: linked delta packages, atomic multi-top approval, deterministic rules without AI authority, manager-approved formal `no_change` and canonical defer follow-up. Read the child SPEC/QA/QC, parent SPEC/ADR, BOM, approval, access-control, numbering-task and file-storage authorities before later-phase implementation.
- `DEV-PDM-BOM-MODULE-ENTRY-001` / `DEV-060`: `Local RD/QA/QC Passed / Commit Pending / Production Release Gated`；三路徑建立入口、組合件來源步驟、canonical Part Number owner、獨立 BOM Rev與review/release/export/read整合已完成。
  User confirmed Scheme B `1A`, material identity rule `2`, and source scope `3B` on 2026-08-10. `/bom/new` 首屏分流已偵測組合件、全新空白 BOM、已有 BOM 草稿；進行中 Draft 不再列為新建候選，空白 BOM 可直接建立，XLS 保留次要入口，組合件仍可進入 CAD/XLS/空白來源步驟。Additive schema/migration、canonical create APIs、permission、idempotency/readback、`draftId` handoff、review/release/export/read整合與isolated QA/QC均已完成；focused QC 50/50、migration baseline 21/21、TypeScript與affected lint通過。未執行live migration、production mutation、production allowlist change或release。
- `DEV-PDM-BOM-VISUAL-EDITOR-002` / `DEV-071`: `Local RD Implemented / AI Real-browser QC Passed / Production Release Gated`。52px／10-slot toolbar、右側 inspector、右下 Map/Outliner＋zoom、XMind 對應 shortcuts、canonical inline picker、Insert Parent/Floating/Group menu、node hover＋、context menu、三區 drop、leaf direct-delete＋Undo、branch confirmation、More lifecycle actions、semantic history，以及可保存／重開的「未納入 BOM」Floating Topic 已實作。最新 `npm run qc:dev-071-browser` 為 56/56、17 screenshots、console error 0、unexpected HTTP 0；獨立 flag-off browser 為 10/10，證明 FF-002 legacy surface、FF-003 blocked handoff、FF-004 409 fail-closed 與 floating graph unchanged。Contract 18/18、API 16/16、migration 21/21、PostgreSQL shadow 27/27 仍保留為 supporting evidence；完整規格與操作界線見 `.ai-doc/qa/qa-dev-071-ai-full-operation-validation-plan-2026-08-13.md`。正式 BOM 仍是嚴格樹；flag 預設關閉，未執行 production rollout。
- `DEV-PDM-NUMBERING-003`: Implemented / verification passed locally for Phase 1-3. New normal v3 creation uses `A0001-Z9999` alphanumeric roots and `A0001-P01`, `A0001-M01`, `A0001-R01`; root letters are capacity bands only; existing v1/v2 identities remain readable; v3 allocation reserves legacy numeric root ordinals and audit/control root evidence; `M` is category only and `R` cannot be manufacturing basis. Local/runtime master identities were converted from v2 numeric roots to v3 through scripted dry-run, backup, apply and independent check; historical audit/file/release evidence strings were retained. `I/O/Q` exclusion, production/Supabase migration, direct data repair/deletion outside the scripted local cutover boundary and release artifacts remain not authorized. Read `.ai-doc/specs/SPEC-PDM-NUMBERING-003-alphanumeric-root-identity.md`, `.ai-doc/decisions/ADR-PDM-NUMBERING-003-alphanumeric-root-identity.md` and `.ai-doc/qa/qa-pdm-numbering-003-alphanumeric-root-validation-plan-2026-07-07.md`.
- `DEV-PDM-NUMBERING-SEQUENCE-CAPA-001` Phase 4 and any further data repair: Phase 1-3 local CAPA controls and the authorized local repair are implemented and verified. Production/Supabase rollout, visible formal-number renumbering, reset/reuse/backfill/voiding/deletion beyond the captured repair audit, merge, deploy, rollback and production smoke remain not executable without explicit human authorization. Runtime evidence is retained under `output/qc-pdm-numbering-sequence-integrity/` and `output/pdm-numbering-sequence-repair-runtime/`.
- `DEV-PDM-NEXT-STEP-UX-001` Phase 2+: regression scanner/checklist hardening and production release are not authorized. DB/API/permission/state-machine changes, production deploy, direct data repair, historical cleanup, admin/debug raw payload full localization and full platform navigation redesign are excluded unless separately approved.
- `DEV-PDM-RELEASE-MASTER-STATUS-SYNC-001`: Prepared / RD Implementation Ready for Phase 1 documentation only. It captures the D-0014-MA1 mismatch where submission release state is `Released` while drawing/part/root master statuses remain `Draft`. Phase 1 requires release-time master lifecycle sync in the same DB transaction as submission `Released`, audit and visible inconsistency guard. Phase 2 historical scanner/Admin repair and Phase 3 production cutover are documented but not authorized. No historical D-0014 repair, production migration, direct DB mutation or data deletion is authorized.
- `DEV-PDM-FILE-STORAGE-001`: Historical adapter implementation / local QC passed. Provider pointer, hash/manifest, migration guard, fail-closed Supabase Storage adapter and Drive backup helper evidence remain protected, but the unexecuted production target is superseded by `DEV-046`: GCS is the binary authority and Shared Drive is approved delivery/collaboration only. No provider switch, file migration, live bucket/Drive action or production release is authorized. Read the historical SPEC/ADR/QA/QC plus the current `DEV-046` package.
- `DEV-CLOUDSQL-DB-001-DATA-PARITY`: prepared but blocked; requires parity tier, Cloud SQL target, data scope, cleanup owner, and credential boundary. The former Supabase policy is historical input only.
- `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002-P2P`: Phase 2+ RD Contract Ready only and rechecked under the latest `dev-pm` All-Phase Gate. Phase 2 requires Phase 1 implemented/verified and explicit authorization; Phase 3 requires Phase 2 implemented/verified and explicit authorization; Phase 4 requires production release-gate approval. Continuation commands must not start Phase 2+ unless `.ai-doc/dev_task.md` is explicitly updated.
- `DEV-CLOUDSQL-DB-001-PROD-GATE`: deferred; production/cutover remains unapproved and deferred.
- First-version launch evidence split: `DEV-IND-007` is complete for disposable local PostgreSQL compatibility. `DEV-FIELD-001` and its fixed observation were cancelled by `HD-9-1` on 2026-07-14. On 2026-08-29 the remaining named-user Wave 0 acceptance and waiver path were permanently retired. `DEV-032` retains exact-artifact provenance, applicable migration/restore reconciliation, zero-traffic candidate, authenticated Level 4, zero open P0/P1, rollback readiness, Product Owner GO, explicit traffic promotion and canonical post-promotion smoke. Production access allowlist changes remain separate security administration. `DEV-CAD-001`, `DEV-SW-001`, and `DEV-BACKUP-001` remain deferred full-PDM scopes.
- `DEV-STORAGE-COST-001`: product rollout backlog / parked scope; requires real storage inventory, target, cost, retention policy, and production timing approval.
- Any production deployment, Cloud SQL/GCS production cutover, schema migration, direct DB mutation, data deletion, provider pointer switch, or cost-incurring external action.

## 3. Active Package Read Order

### DEV-PDM-ERP-GOOGLE-CLOUDSQL-001

Status: `DEV-046` architecture recorded; `HD-8-1..4 Closed`; Phase 1A-1E, Phase 2A, Phase 2B local Firebase BFF, staging runtime/Cloud SQL migration, Firebase Hosting default-domain entrypoint, runtime smoke, live principal bootstrap, staging auth activation and current staging hotfix evidence complete. Public staging DNS/TLS remains deferred. Current executable work is limited to staging hotfix/maintenance or `DEV-032` release-gate preparation; Phase 3A production release requires explicit high-risk release instruction and `HD-8-4 / 1A` restore/reconciliation. Phase 3A numbering/draft release remains independent from Phase 3B direct-GCS file cutover and deferred full-PDM file/offline restore.

Read:

1. `.ai-doc/dev_task.md` (`DEV-046`)
2. `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`
3. `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`
4. `.ai-doc/qa/qa-pdm-erp-google-cloudsql-platform-validation-plan-2026-07-13.md`
5. `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-document-review-2026-07-13.md`
6. `.ai-doc/reports/rd/rd-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-implementation-2026-07-13.md`
7. `.ai-doc/qc/qc-pdm-erp-google-cloudsql-phase2b-local-firebase-bff-report-2026-07-13.md`
8. DEV-044 platform contract and shared-identity ADR
9. DEV-045 account lifecycle SPEC
10. Historical Supabase runtime/file-storage package, compatibility evidence only

Confirmed decisions:

- Current authority: Cloud SQL PostgreSQL in `asia-east1` is staging/production operational relational authority; Supabase is not a production target.
- `2A`: Firebase Auth with Identity Platform is the sole shared ERP IAM.
- `3A`: GCS is authoritative for PDM binaries; Shared Drive is approved delivery/collaboration only.
- RD review `1A`: Firebase terminates at the Next.js BFF; browsers do not connect directly to Cloud SQL or provider table APIs.
- Earlier RD review `2B` proposed operational PITR continuity, weekly independent logical backup, hourly control-ledger reconciliation and GCS restore drills. `HD-8-4 / 1A` supersedes the first-version execution scope: retain automated Cloud SQL backup/PITR plus one pre-canary separate-target restore/numbering reconciliation; defer independent long-retention/offline/GCS/full-PDM recovery work.
- RD review `3A`: Admin/Approver TOTP, eight-hour BFF session, two hardware-key break-glass administrators and Firebase-managed action email; the fourth review later fixes the invitation variant to email-link followed by password linking.
- Third review `1A`: Phase 3A launches App Hosting/Firebase/BFF/Cloud SQL official-numbering/drafts with file workflows closed; Phase 3B later owns GCS file migration and cannot block 3A.
- Third review `2C`: existing PDM/already-implemented platform tables stay locked in `public`; new post-DEV-046 platform/ontology/integration tables use bounded schemas; `DEV-047` owns post-production-stability legacy migration without a fixed observation-period gate.
- Third review `3A`: first ontology MVP is Drawing -> Part -> BOM only; Project/Equipment waits for a ProJED-owned source contract.
- Fourth review HCS default `1B`: Phase 3A.0 deploys only to a named 3-5-user production canary. Its Phase 3A.1 `DEV-FIELD-001` expansion blocker was later superseded by `HD-9-1`: the fixed-duration validation is cancelled, while explicit allowlist/release control remains.
- Fourth review HCS default `2A`: database outage stops official numbering; no paper/Excel/offline issuance or later backfill exists in the first version.
- Fourth review HCS default `3A`: non-Google invitation uses Firebase-managed email-link, canonical invitation/email validation and freshly authenticated password linking; password reset is recovery-only.
- Fifth RD review confirmed credential reprovisioning, Wave 0 -> Wave 1 -> Wave 2 rollout and Google Taiwan primary DB/file placement. Its production stable-ID preservation wording is superseded by the tenth review: clean production creates new production PDM IDs and keeps source actor/history separate. Its wording that Firebase Authentication's US identity processing was already accepted is superseded by the sixth review.
- At the sixth RD supervisor review stage, Taiwan primary DB/file placement was confirmed but Firebase US identity processing was not yet accepted (`HD-6-1`); same-region HA/PITR was separated from regional DR (`HD-6-2`); and day-one regional HA cost remained open (`HD-6-3`). The seventh decision record below supersedes those open statuses.
- Seventh decision closure `1A/2A/3A`: accept Firebase US identity processing with required privacy controls; keep cloud recovery copies Taiwan-only and accept no committed full-region RPO/RTO/no regional-DR claim; require Cloud SQL regional HA from the first canary. Actual privacy notice/inventory, billing owner/budget/alerts, provider resources and release evidence remain unexecuted.
- Eighth RD multi-level review reopened three non-inferable choices: `HD-7-1` because the repository pins `next@16.2.6` while current App Hosting official support lists through Next.js 15.2; `HD-7-2` because the production migrate/seed/archive/exclude row classes were undefined; `HD-7-3` because RPO/RTO lacked a support calendar and incident clock. The active SPEC now includes the Architecture Memory Capsule, five Phase 1 handoff slices, failure/recovery contracts, Deferred Scope Audit and All-Phase Coverage Matrix. Production source auto-rollout is prohibited regardless of the eventual runtime.
- Ninth decision closure `1A/2B/3B`: use App Hosting after an exact Next.js 15.2.x downgrade/pin; create clean production with only initial Admin/minimum configuration/numbering seed/non-reuse reservations and retain local source read-only; measure RPO continuously and RTO during Monday-Friday 08:00-17:00 `Asia/Taipei` excluding company holidays with immediate 24x7 security/data-loss escalation. The user further fixed Cloud SQL as all formal-data authority, direct GCS as all formal-file authority and portable HTTP/BFF as all business-logic boundary, explicitly rejecting Firestore, Firebase Storage, Firebase Functions, Callable and Firestore triggers.
- Tenth RD independent review reopened `HD-8-1` because App Hosting/Next.js 15.2 compatibility does not prove five-year security/LTS maintainability, `HD-8-2` because "immediate 24x7" is not measurable, and `HD-8-3` because non-Google production admission has no wave. It also corrected clean production to new production PDM IDs with source actor/history archive-only, Firebase-managed action email without mandatory custom SMTP, Phase 1 GCS interfaces/fakes with live adapter deferred to 3B, automatic IAM DB auth/no static password, thin Route Handler/middleware/Server Action adapters and a concrete outbox worker retry/DLQ contract.
- Eleventh decision closure `1A/2A/3B`: close `HD-8-1` with `asia-east1` Cloud Run + Next.js 16 Active LTS container behind external ALB/managed TLS/custom domain and restricted immutable-asset CDN; close `HD-8-2` with internal primary+backup all-hours on-call, critical security/data-loss acknowledgement/containment within 60 minutes and no 24x7 restoration claim; close `HD-8-3` with Google/non-Google staging coverage, Google Workspace-only Wave 0 and at least one controlled non-Google user in Wave 1. The user also deferred full PDM/GCS/offline backup-and-restore work and opened `HD-8-4` only for minimum Cloud SQL restore-evidence timing.
- Twelfth decision closure `1A`: close `HD-8-4` by retaining automated Cloud SQL backup/PITR plus one pre-canary separate-target restore and numbering-ledger/sequence/non-reuse-reservation reconciliation. Full PDM/GCS/offline and independent long-retention recovery work remains deferred under `DEV-037`; the minimum DB drill is release evidence, not a product restore feature.

Execution boundary:

- Phase 0 architecture baseline and `HD-8-1..4` decisions are complete.
- Phase 1A-1E were implemented and locally QC-accepted in `ec68981`. Phase 2A then added reviewed fail-closed Terraform, provider lock and no-credential preflight. Phase 2B runtime infrastructure, admin bootstrap, Cloud SQL migration, Firebase Hosting staging gateway and runtime smoke completed under explicit approvals. Public DNS/TLS is deferred; principal mapping and an exact reviewed source-to-image digest with no accepted-route drift remain required before staging acceptance.
- Continuity staging and production require billing/credential/target ownership, least privilege, runtime support/upgrade runway and immutable manual rollout, no Firebase data/storage/function authority, clean seed/read-only archive/non-reuse manifest, continuous-RPO/business-hours-RTO and primary+backup 60-minute critical acknowledgement evidence, full location inventory, VPC/private Cloud SQL/IAM DB auth, connection/migration/cost/IAM evidence and the `HD-8-4 / 1A` pre-canary separate-target restore/numbering reconciliation. Phase 3A.0 keeps direct-GCS PDM writes dormant and restricts access to a Google Workspace new-production-ID canary allowlist; Phase 3A.1 Wave 1 includes at least one controlled non-Google account and supplies field acceptance. Phase 3B requires GCS adapter/integration and its own file migration release gate.
- ProJED is not modified; any future adoption requires a separate ProJED-owned DEV.

Stop local Phase 1 only if work deviates from closed HD-6/HD-7/HD-8, runtime migration regressions are undispositioned, Route Handler/middleware/Server Action owns domain rules, Firebase data/storage/function authority appears, static DB password is introduced, or work needs external cost/live credential/data/production/ProJED/release artifacts. Separately stop production canary if the `HD-8-4 / 1A` restore/reconciliation is missing or failed, non-seed source rows/source actor mappings enter production, the source archive is mutated/deleted, production can auto-roll out, or merge/PR/deploy/rollback/release is requested without its gate.

### DEV-PDM-ERP-BOUNDED-SCHEMA-MIGRATION-001

Status: `DEV-047` Phase A0 deterministic local inventory tooling is complete and QC-passed; authoritative Phase A remains blocked until DEV-046 Phase 3A production slice has a representative PostgreSQL target/snapshot, read-only operator and evidence owner. Do not run DEV-047 authoritative inventory from staging-only or local evidence, because it would produce a speculative schema migration plan. Phase B-D are evidence-sequenced, post-production-slice only and not a first-launch blocker.

Read:

1. `.ai-doc/dev_task.md` (`DEV-047`)
2. `.ai-doc/specs/SPEC-PDM-ERP-BOUNDED-SCHEMA-MIGRATION-001.md`
3. `.ai-doc/qa/qa-pdm-erp-bounded-schema-migration-validation-plan-2026-07-13.md`
4. `.ai-doc/reports/rd/rd-dev-047-phase-a0-local-inventory-tooling-2026-07-13.md`
5. `.ai-doc/qc/qc-dev-047-phase-a0-local-inventory-tooling-2026-07-13.md`
6. DEV-046 ADR/SPEC/QA transition contract and provider-neutral PostgreSQL/Supabase compatibility evidence

Execution boundary:

- Local Phase A0 may inventory repository artifacts without credentials or a database. It cannot classify live authority or propose a migration batch.
- Authoritative Phase A starts only after a stable Phase 3A pilot, representative target/snapshot identity, read-only operator and evidence owner are recorded.
- No big-bang legacy table move, duplicate PDM authority schema or launch-time compatibility rewrite is permitted.
- Any live schema move/table lock/downtime remains migration/release gated.

### DEV-PDM-ACCOUNT-LIFECYCLE-001

Status: Phase 1 + Phase 2 local slice `本機完成 / QC Passed`; Phase 3A employee-login-alias local slice `Implemented / QC Accepted`; Phase 3B provider/staging/production `Release Gate Required`.

Read:

1. `.ai-doc/dev_task.md` (`DEV-045`)
2. `.ai-doc/specs/SPEC-PDM-ACCOUNT-LIFECYCLE-001-admin-account-security-console.md`
3. `.ai-doc/qa/qa-pdm-account-lifecycle-validation-plan-2026-07-12.md`
4. `.ai-doc/qc/qc-pdm-account-lifecycle-report-2026-07-13.md`
5. `.ai-doc/qc/qc-dev-045-phase2-session-recovery-2026-07-14.md`
6. `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
7. `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-002-shared-identity-governance.md`
8. DEV-042/043 invitation and identity QA/QC reports
9. DEV-044 RD/QC reports and platform command/outbox contract

Execution boundary:

- Phase 1 and Phase 2 local implementation are complete and should not be reimplemented from scratch.
- Before release, rerun build evidence in a clean condition because the 2026-07-13 build attempt was blocked by the local 3000 dev-server guard.
- Phase 2 live provider execution still requires human confirmation for provider recovery destination, authorized domain/quota, privacy retention and session metadata retention.
- Phase 3 provider/session core belongs to `DEV-046`; DEV-045 may only continue account-console, self-service and Admin lifecycle UX after the shared-IAM contract is stable.
- Production Wave 0 is limited to named Google Workspace users; controlled non-Google Wave 1 requires explicit `DEV-032` allowlist/release evidence.
- Cloud break-glass identities are cloud governance accounts, not PDM business users, and must not receive PDM application sessions.
- No phase may modify ProJED under this AI_PDM task.

Stop if work needs account hard delete/merge, historical actor rewrite, live provider/credential, direct data repair, production migration/deploy, release artifacts or ProJED changes.

### DEV-PDM-ERP-MODULE-FOUNDATION-001

Status: Phase 1-3 complete locally / QC passed; Phase 4 and production IAM/release work remain pending. This package makes AI_PDM integration-ready as a future ERP PDM module while preserving the current official-numbering/draft launch boundary. It does not promote the current ProJED architecture to ERP authority and does not permit any ProJED change.

Read:

1. `.ai-doc/dev_task.md` (`DEV-044`)
2. `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-001-integration-ready-boundary.md`
3. `.ai-doc/decisions/ADR-PDM-ERP-MODULE-FOUNDATION-002-shared-identity-governance.md`
4. `.ai-doc/specs/SPEC-PDM-ERP-MODULE-FOUNDATION-001-platform-contract.md`
5. `.ai-doc/qa/qa-pdm-erp-module-foundation-validation-plan-2026-07-12.md`
6. `.ai-doc/reports/rd/rd-pdm-erp-module-foundation-phase1-3-report-2026-07-12.md`
7. `.ai-doc/qc/qc-pdm-erp-module-foundation-report-2026-07-12.md`
8. Current identity authority: `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
9. Current runtime target authority: `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`
10. Current first-launch authority: `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`

Human decisions:

- AI_PDM is a future ERP PDM module.
- ProJED may be a future project-management module, but it is not changed by this package.
- Unified ERP experience does not require one process or immediate repository merge.
- PDM controlled data remains server/database authoritative.
- The current official-numbering/draft production slice remains the first launch scope.

Execution boundary:

- Phase 1-3 local development and QC are complete.
- Phase 3 provider-neutral decisions do not authorize Firebase Auth / Identity Platform, MFA or session-revocation production rollout; current provider execution is owned by `DEV-046`.
- Phase 4 cannot modify ProJED; any ProJED consumption requires a separate ProJED-owned task.
- Production, migration, domain routing, rollback and smoke remain release-gated.

Stop if:

- RD needs to change login provider or current user-facing auth in Phase 1.
- RD needs to rewrite stable PDM user/company/object IDs or audit history.
- RD needs browser-authoritative state, browser service-role access or direct cross-module table writes.
- RD needs any ProJED change.
- RD needs live schema/data migration, production, merge, PR, deploy, rollback or release artifacts.

### DEV-PDM-NUMBER-STATE-FLOW-001

Status: `Phase 1E P0 QC Passed / Local Product Integration Complete / Local Only`. Local Phase 1A through Phase 1D independent QC are complete, and the 2026-07-14 post-048 request-equivalence repair restored part of the old numbering request rules inside the new draft flow. The 2026-07-15 Phase 1E P0 repair restored create-numbering naming guidance, management-method confirmed-name templates, drawing-need defaulting and warning-only duplicate-check behavior. Live provider, staging and release credit have not been granted.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-048`
2. `.ai-doc/specs/SPEC-PDM-NUMBER-STATE-FLOW-001-unified-numbering-draft-and-transfer-functional-spec.md`
3. `.ai-doc/decisions/ADR-PDM-NUMBER-STATE-FLOW-001-publish-boundary-and-candidate-reservation.md`
4. `.ai-doc/qa/qa-pdm-number-state-flow-validation-plan-2026-07-13.md`
5. `.ai-doc/reports/rd/rd-dev-048-phase1a-number-state-flow-report-2026-07-13.md`
6. `.ai-doc/qc/qc-pdm-number-state-flow-phase1a-report-2026-07-13.md`
7. `.ai-doc/reports/rd/rd-dev-048-phase1b-number-state-flow-ui-report-2026-07-13.md`
8. `.ai-doc/reports/rd/rd-dev-048-phase1c-number-state-flow-publication-report-2026-07-13.md`
9. `.ai-doc/qc/qc-pdm-number-state-flow-phase1c-report-2026-07-13.md`
10. `.ai-doc/reports/rd/rd-dev-048-phase1d-number-state-flow-transfer-report-2026-07-13.md`
11. `.ai-doc/qc/qc-pdm-number-state-flow-phase1d-report-2026-07-13.md`
12. `.ai-doc/reports/rd/rd-dev-048-request-equivalence-repair-2026-07-14.md`
13. `.ai-doc/reports/rd/rd-dev-048-phase1e-name-builder-repair-2026-07-15.md`
14. DEV-046 platform ADR: `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`
15. DEV-046 platform SPEC: `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`
16. Platform command foundation: `.ai-doc/specs/SPEC-PDM-ERP-MODULE-FOUNDATION-001-platform-contract.md`
17. Existing contextual-entry authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
18. Existing status authority: `.ai-doc/specs/SPEC-PDM-STATUS-UX-002-status-context-disambiguation.md`
19. Existing transfer authority: `.ai-doc/specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md`
20. Existing release/master sync authority: `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
21. Amended historical draft/recycle ADR: `.ai-doc/decisions/ADR-PDM-CHANGE-CONTROL-001-reserved-draft-number-policy.md`
22. Amended production-slice SPEC: `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`

Human decisions:

- `＋建立圖料號` belongs at the top-right of the drawing-part module; drawing and part modules retain their task-specific create CTAs and contextual drawer shortcuts.
- Technical-transfer batch submission belongs under `發行 / 交接 > 技術移轉` and must operate through a case-scoped transfer package, not generic upload or direct single-item transfer submission.
- Permanent number control begins at formal publication. Unpublished draft candidates may be recycled when explicitly cancelled, unreferenced and not review-locked; the first version has no mandatory seven-day cooling period.
- 2026-07-15 Phase 1E decisions: keep current v3 numbering (`A0001-P01`, `A0001-M01/R01` style), keep current M/R purpose-code design, do not implement `000` universal number behavior now, use management-method name templates to generate a manually editable `確定品名`, keep name segments optional/non-blocking, and convert similar-name duplicate checks from blocker to warning.
- 2026-07-15 Phase 1E P0 evidence: `qc:pdm-number-state-flow-request-equivalence` 10/10, `qc:pdm-number-state-flow-phase1b` 14/14, `qc:pdm-numbering-contextual-entrypoints` 46/46, `qc:pdm-number-state-flow-contract` 19/19, `qc:pdm-number-state-flow-runtime` 7/7, `qc:pdm-number-state-flow-http` 21/21, TypeScript, lint, `dev:local:check`, and authenticated local browser smoke at 1440/390 with screenshots under `output/playwright/number-state-phase1e/`. A same-day QC reopen found existing local SQLite drift (`append_reason` missing) causing create-draft 500; RD fixed startup additive SQLite repair for `append_reason` / `universal_reason`. The later management-method name-builder browser QC passed create 201, candidate acquire 200 and cancel/recycle 200, generated `腳架測試121150_JF_100L_白鐵_A`, verified `確定品名`, historical 品名/料號系列欄位分工, no visible error, no console error, no horizontal overflow, no official master pollution and recycled candidates. Follow-up UI-noise QC removed visible `須製程管制`, kept `包含圖號草稿` as the only drawing toggle, confirmed common/shared does not imply drawing by default, and removed common-sense shared explanations. Latest field correction treats `系列代號（選填）` as a single self-made non-shared part metadata field that persists to draft/part data and does not auto-write into `確定品名`. The authenticated browser smoke used a local session cookie for the active local Admin only to verify the UI/API surface; it is not login-flow evidence.
- `HD-048-01 / 1C`: DEV-048 owner surfaces replace the four visible sidebar entries `料號草稿 / 領號申請 / 上傳送審 / 製造交接`. `/parts?tab=drafts` is the canonical draft workspace; old URLs retain redirect/guidance and context only, never a second mutation flow. The 2026-07-17 integration correction removed an erroneous amendment that had reversed this decision.
- `HD-048-02 / 2C`: Drawing and drawing/required-file transfer publication requires finalized controlled-file evidence. Root-only and eligible part-only publication may use a versioned server-side `not_required` result. Production file-required publication remains locked until the direct GCS verifier is ready.
- `HD-048-03 / 3C`: One natural person may submit, approve and publish only when independently granted every required permission. Each step retains a separate command, confirmation, receipt and audit action; approval never auto-publishes and no role/Admin identity implies another permission.

Intentional replacement:

- The latest product rule replaces the older semantics that submission itself makes a candidate permanently non-reusable.
- It also replaces the production-slice assumption that every root/drawing/part record created through the formal form is immediately an official permanent number.
- The replacement is now recorded in `ADR-PDM-NUMBER-STATE-FLOW-001` and amendment banners on the affected change-control and production-slice ADR/SPEC files. Historical implementation/QC evidence remains protected.

Architecture authority:

- New work uses stable `numbering_draft_workspaces` plus typed root/part/drawing/relation draft items. Draft may remain unnumbered.
- Candidate exclusivity is owned by `number_candidate_reservations`; recycled code receives a new reservation ID, while events remain append-only.
- New candidate data does not enter `part_roots / part_numbers / drawing_numbers` until the explicit publication transaction succeeds.
- Approval and transfer review only freeze/lock an immutable snapshot. They do not publish. `/approvals` remains the single reviewer inbox.
- Publication atomically creates the complete official master bundle, promotes reservations, writes audit/receipt/outbox and emits `pdm.numbering.official_number_published.v1` for DEV-046 signed-ledger/recovery handling.
- Production clean seed excludes candidates/local drafts; only published/obsolete official numbers and recovery non-reuse reservations are eligible.

Execution boundary:

- Phase 1A local product code, tests and migration artifacts are implemented and independent local QC passed on 2026-07-13; no UI/sidebar, approval/publication, transfer integration, live provider, credential, production or release artifact was changed.
- Independent QC passed aggregate 47/47 plus PostgreSQL/Supabase mirror checks; this does not grant live provider, staging or release evidence.
- Phase 1B-1D future contracts are in SPEC Section 30; phase-specific QA/QC handoff and evidence are in QA Section 12. `HD-048-01..03` are closed in SPEC Section 1.7 and dev_task.
- Phase 1B, Phase 1C and Phase 1D independent QC passed on 2026-07-13. DEV-048 Phase 1E P0 passed on 2026-07-15, so the local product integration boundary is complete again. Existing-drawing new part variants / one-drawing-many-parts remain a later relation-contract slice. Provider/staging/release work requires explicit DEV-046 / DEV-032 dispatch.
- Live historical repair, Cloud SQL/Firebase/GCS execution, migration/cutover, merge, PR, deploy, smoke, rollback and release require their own high-risk/release gate.

### DEV-PDM-PRODUCTION-SLICE-001

Status: Phase 1 local product slice implemented and verified; release gate required for production execution. This package defines the narrow internal launch slice: Web official numbering plus the DEV-048 `/parts?tab=drafts` owner workspace. `/numbering/part-drafts` and `/numbering/request` are redirect-only compatibility routes. Future roadmap UI remains visible where applicable, but unopened actions must be marked `未開放` and method-level server-side feature gates must fail closed. It does not claim full PDM production readiness.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch.md`
3. `.ai-doc/decisions/ADR-PDM-PRODUCTION-SLICE-001-official-numbering-draft-launch-boundary.md`
4. `.ai-doc/qa/qa-pdm-production-slice-numbering-draft-validation-plan-2026-07-09.md`
5. `.ai-doc/qc/qc-pdm-production-slice-numbering-draft-report-2026-07-10.md`
6. Related numbering implementation authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
7. Related sequence integrity authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-SEQUENCE-CAPA-001-qc-isolation-and-sequence-integrity.md`
8. Related access-control authority: `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
9. Related Supabase runtime authority: `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`

Human decisions:

- First open surface is Web only.
- Real user-created numbers are official controlled records.
- Launch a narrow `正式領號 / 草稿 production slice`, not full PDM production.
- Keep roadmap UI visible, but mark unopened controls and block APIs server-side.
- Use a smoke company / tenant as the first default for routine production smoke; a dedicated smoke sequence namespace is only a future fallback design.
- First users are 3-5 internal users: Admin, RD Manager and 2-3 engineers.
- Historical RD supervisor follow-up `1B`: draft management is part of the first slice; DEV-048 later moved that capability to `/parts?tab=drafts` and retired the standalone page.
- RD supervisor follow-up `2C`: provisional part-number drafts may be deleted/recycled before controlled boundary; official root/drawing/part numbers may not be recycled.
- RD supervisor follow-up `3A`: release-gate smoke defaults to smoke company / tenant; any leakage into normal Jenfu surfaces blocks production write smoke.

Execution boundary:

- Phase 0 documentation is complete.
- Phase 1 local product slice is implemented and verified.
- Phase 1 implementation follows the SPEC route/API matrix, draft operation matrix, direct-route blocked-state behavior, existing draft lifecycle action closures and narrow admin setup boundary.
- Phase 2+ production target readiness, deployment, provider pointer switch, rollback, production smoke and release report require release-type command plus high-risk confirmation.
- Direct data repair/deletion, live Supabase migration and direct Data API application access are outside this execution boundary.

Stop if:

- RD proposes UI-only disabled controls without server-side API denial.
- Smoke company / tenant isolation cannot be proven.
- RD cannot reuse or faithfully wrap the existing part-number draft controlled-boundary predicate for delete/recycle.
- Work expands into formal submission, release, CAD parsing, SolidWorks Add-in, BOM/manufacturing baseline or full PDM production readiness.
- Any step needs production/Supabase live changes, direct data repair/deletion, merge, PR, rollback or release artifacts.

### DEV-PDM-ENTITY-DETAIL-DRAWER-001

Status: Historical parent record; Relation owner/work/review clauses are superseded by `DEV-090`. Phase 1A shared shell/core sections implemented locally; `DEV-067` cross-domain projection amendment is `Local RD Implemented / Local QA-QC Passed`; `DEV-083` is `RD Implemented / Focused Contract+API+Authenticated Browser PASS / Disposable Mutation PASS / Typecheck + Affected Lint + Isolated Build PASS / Latest completed aggregate 29/30 PASS with one accepted-superseded parent baseline / DEV-067 parent browser 18/18 PASS / DEV-072 accepted-superseded QC disposition recorded / QA-083-01～24 PASS / QA-083-24 Closed`; production release not authorized. The three task entry pages remain separate only for Drawing／Part tasks; current Relation owner surface is the Drawing／Part drawer matrix. Legacy Relation evidence and paths below are historical and must not be used as current route or mutation contract. Latest evidence includes the 22-check browser `output/qa/dev-083-part-relation-fullpage-workspaces/DEV083-20260820T115715Z-6b9c5ec8/manifest.json`, disposable mutation `output/qa/dev-083-mutation/DEV083-MUT-20260820T115907Z-a9063105/manifest.json`（31/31 result rows passed、cleanup=removed）, DEV-067 parent browser `output/playwright/dev-067-unified-entity-detail/DEV067-20260820T120043Z-e58ce7cb/manifest.json`（18/18、browserErrors=0、failedResponses=0）, and latest completed aggregate `output/qa/dev-083-aggregate/DEV083-aggregate-20260820T115712Z-15206e0d/manifest.json`（30 child／29 PASS／1 DEV-072 parent baseline FAIL）. DEV-072 bounded runner `output/qa/dev-072-pdm-action-discoverability/DEV072-20260820T120228Z-4a4dff7c/run-manifest.json`保留cleanup與obsolete marker observation；`qc-next-app-runner` readiness probe每次2秒可取消、legacy marker wait限縮5秒但保留舊expected。QA-083-11/12/13/17/18/19 are evidenced, with QA-083-19 now closed by Engineer owner/non-owner and Manager／Admin three-domain authority readback. DEV-079 contract 22/22、layout 3/3與recognition layout 3/3 are the current replacement evidence, not a rewritten PASS for the legacy runner. `.ai-doc/qc/qc-dev-072-pdm-action-discoverability-2026-08-14.md` records the accepted-superseded disposition and QA-083-24 closure. DEV-079 contract and `typecheck:app` have been rerun PASS. No expected or product data was changed.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`
3. `.ai-doc/qa/qa-pdm-entity-detail-drawer-validation-plan-2026-07-09.md`
4. Drawer behavior authority: `.ai-doc/specs/SPEC-PDM-DETAIL-DRAWER-001-system-detail-drawer-standard.md`
5. Master workbench authority: `.ai-doc/specs/SPEC-PDM-MASTER-WORKBENCH-001-drawing-part-master-layout.md`
6. Relation-view authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
7. Contextual action authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
8. Current code anchors: `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/parts/page.tsx`, `src/components/numbering-contextual-entrypoints.tsx`
9. DEV-067 architecture: `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`
10. DEV-067 executable QA: `.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`
11. DEV-083 RD Implementation Contract: `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md` § `2026-08-20 DEV-083 RD Implementation Contract`
12. DEV-083 ADR amendment: `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md` § `2026-08-20 DEV-083 Amendment`
13. DEV-083 compatible core contract: `.ai-doc/specs/SPEC-PDM-WORKBENCH-CORE-001-shared-read-and-controller-contract.md` §0B
14. DEV-083 QA: `.ai-doc/qa/qa-dev-083-part-relation-readonly-drawer-fullpage-workspace-validation-plan-2026-08-20.md`

Human decisions:

- Same object ID should not have different visible truth by source module.
- The rule applies to drawing numbers and part numbers.
- Root/drawing/part clicks must open matching entity details.
- Keep the three entry pages because their tasks differ.
- Source context can change focus/highlight and server-authorized projection depth, but never object identity, underlying truth or permission. Omitted/summary projections are an explicit task policy, not another object version.
- Drawing owner does not expose Part detail; Part owner does not receive Drawing files/revision detail; Relation exposes the full aggregate; assigned active review exposes the exact reviewed aggregate.
- DEV-083: Part／Relation drawers follow the same browse-only task mode as Drawing; editing moves to canonical full-page URLs while the three list entry pages remain separate.
- DEV-083: one candidate aggregate has one `/numbering/workspaces/[workspaceId]`; formal Part and Relation use separate stable-ID owner routes. Share only the page mechanics and candidate editor body; keep Part attributes, Relation tree/matrix and Drawing preview/OCR domain-owned.
- DEV-083: do not refactor the current Drawing workspace in this phase and do not introduce `GenericWorkbench<T>`, schema-driven editors or a cross-domain action runner.
- DEV-083: Part／Relation approval drawer is also zero-write; `/approvals/[requestId]` becomes the existing-authority, three-domain exact reviewer workspace so the shared drawer does not retain a command runner.
- DEV-083: exact return preserves allowlisted list query/filter/sort/layout/history/cursor/page/detail/selection/focus; route identity or intent never expands permission.

Authorization boundary:

- Phase 0 documentation is complete.
- Phase 1A target-aware local implementation is complete and verified locally.
- Phase 1B shared shell extraction was authorized and implemented locally on 2026-08-07; release remains gated.
- DEV-067 composer/projection/server-policy implementation is `Local RD Implemented / Local QA-QC Passed`; browser manifest and focused DB/build evidence are complete, with production deploy, merge, PR and release still unauthorized.
- DEV-083 documentation and local implementation are complete within the exact 28-source／19-script boundary, dirty-hunk protection, function/type delta, baseline and named runners. Focused contract/API/browser, disposable mutation, typecheck, lint and isolated build are evidenced; QA-083-11/12/13/17/18/19 are closed by mutation evidence including Engineer owner/non-owner and Manager／Admin three-domain authority readback; DEV-067 parent browser is now 18/18 PASS, while DEV-072 remains an explicitly retained `accepted-superseded` legacy runner disposition awaiting independent-QC acceptance and QA-083-24 closure. Commit／merge／PR／deploy／release remain unauthorized.
- Production deploy, Supabase live cutover, merge, PR, rollback, production smoke and release artifacts require explicit release authorization.

Stop if:

- RD requires a global reviewer permission bypass, cross-domain data owner or snapshot-backed visible object detail.
- RD cannot preserve Drawing preview/attachment/readiness or Part attributes/permitted documents inside their domain-owned projections.
- API returns `full` projection payloads to contexts that should receive `summary/none`, even if the UI hides them.
- Required Relation/review full projections cannot be hydrated in one bounded consistency boundary, or multi-target review has no canonical aggregate/decision scope.
- The implementation would merge the three entry pages instead of unifying object detail.
- DEV-083 would produce multiple candidate URLs, duplicate drawer/full-page command paths, retain any approval drawer decision, add domain conditionals／command href inside the shared page frame, require client-side cursor/data joins, create a universal editor/action runner, or require the current Drawing workspace to be refactored before Part／Relation can ship.
- Any step needs production/Supabase live changes, direct data repair/deletion, merge, PR, rollback or release artifacts.

### DEV-PDM-APPROVAL-PLATFORM-001

Status: Phase 1A-1B local implementation complete; Phase 1C-A reviewer entrypoint consolidation complete; Phase 1C-B legacy redirect implemented and locally verified; Phase 1C-C drawing object pending-review projection implemented and locally verified; Phase 1C-D / `DEV-067` is `Local RD Implemented / Local QA-QC Passed`; transitional adapters, friendly-route delegation and guarded migration dry-run/apply tooling present; release/live migration not authorized. DEV-090 is the current Relation amendment: new Relation matrix edits do not enter `/approvals`, and only Drawing／Part owner drawers provide matrix read/edit. Relation review traces／snapshots remain historical evidence only. It captures the user's 2026-07-08 decision that launch timing is not urgent, stability is preferred, and full-system approval platformization should be completed before launch. The selected architecture is shared approval core plus domain-specific handlers, not fragmented approval islands and not a monolithic all-domain apply module. ADR 002 selected additive v2 platform tables; local implementation added platform schema, APIs, `/approvals`, legacy adapters, friendly decision routes through the platform facade, focused QC, guarded migration reporting/self-test, build and browser evidence. Phase 1C-A now provides one `審核工作台` primary reviewer sidebar entry, a reviewer-role/company-scoped pending badge and workbench filters; Phase 1C-B now redirects legacy reviewer routes into equivalent workbench filter states after adding drawing revision impact review parity; Phase 1C-C now shows compact pending-review cues on affected drawing numbers and attachment revisions. The human-confirmed Phase 1C-D contract intentionally replaces approval-only visible details for Drawing/Part; `/approvals` remains the inbox, while assigned reviewers receive full projections only inside exact active request/company scope plus one context action bar and safe return path. Exact implementation and QA are in DEV-067 master SPEC/QA plan.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`
3. `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-001-shared-core-domain-handlers.md`
4. `.ai-doc/decisions/ADR-PDM-APPROVAL-PLATFORM-002-v2-platform-tables.md`
5. `.ai-doc/qa/qa-pdm-approval-platform-validation-plan-2026-07-08.md`
6. `.ai-doc/qc/qc-pdm-approval-platform-report-2026-07-08.md`
7. Related numbering entrypoint authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
8. Related submission gate authority: `.ai-doc/specs/SPEC-PDM-SUBMISSION-GATE-001-research-transfer-package-readiness.md`
9. Related lifecycle authority: `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`
10. Current approval code anchors: `db/schema.sql`, `src/lib/repositories/approval-platform-async-repository.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/approval-platform.ts`, `src/app/api/approvals`, `src/app/api/numbering/drawings/route.ts`, `src/app/approvals/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `src/components/master-attachment-panel.tsx`, `scripts/qc-pdm-approval-platform.mjs`, `scripts/generate-pdm-approval-platform-migration-dry-run.mjs`
11. DEV-067 entity-detail UI authority: `.ai-doc/specs/SPEC-PDM-ENTITY-DETAIL-DRAWER-001-unified-object-detail-contract.md`; architecture: `.ai-doc/decisions/ADR-PDM-UNIFIED-ENTITY-DETAIL-PROJECTIONS-001-composer-and-policy.md`; canonical Drawing data authority: `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md`
12. DEV-067 executable QA: `.ai-doc/qa/qa-dev-067-unified-pdm-entity-detail-validation-plan-2026-08-12.md`

Current local implementation delivery:

- `DEV-067 / Phase 1C-D`（Drawing／Part current）：Drawing/Part converge on one `UnifiedPdmEntityDetailDrawer` composer; domain projections remain owner-controlled and assigned active review is a server-scoped full aggregate over the same locked owner data. Relation full-page owner/review is historical and superseded by DEV-090 inline matrix.
- Review context and decision descriptors enter the same projection order and single action bar for Drawing／Part; Relation direct save does not create an approval request or decision.
- Safe same-origin `returnTo` preserves the originating filters and selected request. DEV-090 is the current Relation authority; local implementation is complete, while production/schema/release remains unauthorized.

Human decisions:

- Launch timing is not urgent.
- Stability is preferred over short-term speed.
- Full-system approval platformization should be done before launch.
- Use shared approval core plus domain-specific handlers.
- Avoid both fragmented module-specific approval islands and one monolithic all-domain apply module.
- `1C`: Phase 1A starts with a no-migration architecture spike and ADR before choosing generalized existing tables or v2 platform tables.
- `2B`: Platform core, numbering/root/drawing/part and submission/BOM formal lifecycle are pre-launch blockers; cost/supplement may start as adapters.
- `3C`: All known historical approval-like records must be physically migrated before launch readiness; read adapters are transitional only.
- Reviewer-entrypoint decisions: `1B` single approval workbench primary sidebar entry; `2A` first anti-missed-review slice is pending-count badge only; `3 phased A -> B` keeps legacy reviewer pages reachable short-term and converges them into workbench filters/details long-term.

Authorization boundary:

- Phase 0 documentation is authorized and complete.
- Phase 1A-1C-C local product implementation is complete; further migration/release product work requires explicit authorization.
- Schema migration, Supabase live migration, production deploy/cutover, provider pointer change, direct data repair/deletion, merge, PR, rollback and release artifacts require separate authorization.
- Future migration/release work must start from the existing ADR 002 platform-table decision and the current dry-run/apply guardrails.

Stop if:

- RD needs live schema/data migration, deployment, rollback or production smoke without release/data authorization.
- RD needs fragmented formal approval inboxes at launch.
- RD needs one monolithic all-domain apply module.
- RD needs direct formal lifecycle mutation without platform audit.
- RD needs root obsolete without impact preview and aggregate root intent.
- RD needs an approval action without a deterministic domain handler.
- RD wants cost/supplement adapters to be the final launch-readiness state.
- RD cannot physically migrate known historical approval-like records without data loss or ambiguity.
- RD needs production/Supabase live migration, direct data repair/deletion or release artifacts.

### DEV-PDM-FILE-STORAGE-001

Status: Historical adapter implementation / local QC passed; its unexecuted production target was superseded on 2026-07-13 by `DEV-046`. The completed provider/bucket/key pointers, provider-aware reads, fail-closed Supabase adapter, local fallback, hash/manifest and migration/backup helpers remain reusable evidence. Current target: Cloud SQL PostgreSQL metadata/transactions + GCS binary authority in Google Taiwan; Shared Drive is approved delivery/collaboration only.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-FILE-STORAGE-001-supabase-core-google-drive-backup.md`
3. `.ai-doc/decisions/ADR-PDM-FILE-STORAGE-001-supabase-core-google-drive-backup.md`
4. `.ai-doc/qa/qa-pdm-file-storage-supabase-core-drive-backup-validation-plan-2026-07-08.md`
5. `.ai-doc/qc/qc-pdm-file-storage-supabase-core-drive-backup-report-2026-07-08.md`
6. Existing Supabase DB runtime authority: `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`
7. Existing Supabase target decision: `.ai-doc/decisions/ADR-SUPABASE-DB-001-runtime-provider-and-target.md`
8. Existing storage cost/provider background: `.ai-doc/reports/pm/pdm-file-storage-cost-control-development-plan-2026-06-10.md`
9. Relevant storage service code: `src/lib/file-storage.ts`
10. Relevant backup helper code: `src/lib/file-storage-backup.ts`, `scripts/generate-file-storage-drive-backup-plan.mjs`
11. Relevant legacy Drive code: `src/lib/gdrive.ts`
12. Relevant Drive settings UI/API surfaces: `src/app/settings/page.tsx`, `src/app/api/settings/gdrive/folders/route.ts`

Human decisions:

- 2026-07-13 supersession: `DEV-046` decisions `1B / 2A / 3A` replace the following storage-provider target while retaining its completed adapter evidence.

- `1B`: Supabase Postgres and Supabase Storage become the PDM core authority.
- `2A`: Existing local / legacy Google Drive files are migrated in one controlled migration before cutover; no long-term dual-primary.
- `3A`: Google Drive is async best-effort backup only, using version/type folders and manifest/hash evidence to avoid same-folder same-filename conflicts.
- RD supervisor `1C`: Drive backup uses tiered coverage: released files/packages are required and permanent in the first version, draft/in-review/master files are selective, generated preview derivatives are not backed up by default.
- RD supervisor `2A`: First-version Drive backup does not automatically delete or overwrite backed-up file blobs.
- RD supervisor `3B`: Drive backup includes non-secret metadata snapshots as restore aids only; snapshots are not PDM authority.

Authorization boundary:

- Local RD implementation and local QC are complete.
- Supabase bucket creation, RLS policy changes, provider pointer switch, one-time migration execution, Google Drive live backup worker/external writes, real restore drill, retention cleanup/deletion, production deploy/cutover, direct data repair/deletion, merge, PR, rollback and release artifacts require explicit separate authorization.
- `DEV-STORAGE-COST-001` remains cost-control / alternate-provider background; current production-provider authority is `DEV-046`.

Stop if:

- RD needs Google Drive as primary source, reverse-sync source, or release blocker.
- RD needs public Supabase PDM source buckets.
- RD needs service-role or S3 access keys exposed to browser/client code.
- RD needs Supabase Storage S3 bucket versioning as the PDM version model.
- RD needs long-term dual-primary local/Drive/Supabase storage after cutover.
- RD needs a runtime provider pointer switch before migration parity and rollback evidence exist.
- RD needs generated preview derivatives backed up by default.
- RD needs automated Drive backup deletion/overwrite in the first version.
- RD needs metadata snapshots containing secrets, credentials, session tokens, signed URLs or auth payloads.

### DEV-PDM-ACCESS-CONTROL-001

狀態: 授權的鉦富先上線切片已完成並通過本地驗證。角色管理規則矩陣已改為中文管理語言，並補上預設 v3 rule version seed 自修復。身分提供者、完整路由切換、久方工作區與正式環境階段仍是 RD Contract Ready / 未授權。

閱讀:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
3. 既有設定權責邊界: `.ai-doc/specs/SPEC-PDM-SETTINGS-CENTER-001-system-settings-center-secret-lifecycle.md`
4. 既有角色/代理 QA 脈絡: `.ai-doc/qa/qa-pdm-numbering-permission-guard-validation-plan-2026-06-01.md`, `.ai-doc/qa/qa-pdm-numbering-role-delegation-ui-validation-plan-2026-06-01.md`
5. 已實作的上線切片檔案：`db/schema.sql`, `db/postgres/005_access_control_launch_governance.sql`, `supabase/migrations/20260707010000_access_control_launch_governance.sql`, `src/lib/db.ts`, `src/lib/numbering-permission-codes.ts`, `src/lib/repositories/numbering-repository.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/access-control-async-repository.ts`, `src/app/api/numbering/admin/matrix/route.ts`, `src/app/settings/page.tsx`, `scripts/qc-pdm-access-control-governance.mjs`
6. 既有身分/auth 脈絡，只做理解用: `src/lib/auth-async.ts`, `src/lib/auth.ts`, `src/lib/repositories/user-async-repository.ts`, `src/lib/numbering-permission-guard.ts`, `src/lib/permissions.ts`, `src/lib/company-context.ts`

使用者決策:

- `PDM User ID` 獨立於 Google 信箱。
- Google 信箱與本機/無 Google 帳號都是登入方式，不是授權來源。
- 第一版只上線一個自動判斷的鉦富工作區；未來久方擴充必須沿用工作區抽象層，不新增一般管理員公司選擇器。
- 鉦富/久方這類法律公司或資料所有者是工作區內的選用隱藏分類，不是日常權限設定主軸。
- 部門用於歸屬、待辦分派與預設主管，不是動作權限來源。
- 角色決定可做的動作；範圍模板決定角色套用在哪裡。
- 角色權限設定 UI 拆開「角色/動作定義」與「使用者/範圍指派」。
- 一般管理員看到唯讀目前工作區，不看到公司選擇器。
- 角色 UI 用角色清單/詳情、使用者權限、外部專員、異動紀錄；不得變成公司 x 部門 x 角色 x 權限的大矩陣。
- 使用者指派要有範圍模板與儲存前權限預覽。
- 外部專員指派要有內部負責人、指定範圍與第一次 90 天複核日。
- HCS `1C`: 第一版用可上線的最小 UI 加保守後端相容層。
- HCS `2A`: 一般管理員只看保守範圍模板；`workspace_all` 只給系統/PDM 管理員或 seeded policy。
- HCS `3A`: 外部專員預設只能讀取、留言與提供建議；不預設建立、編輯、審核、發行、批次下載或不受控匯出。
- HCS follow-up `1`: 外部專員複核預設 90 天，到期提醒與留紀錄，不自動停權。
- HCS follow-up `2B`: 第一版角色範圍為研發/研發主管所屬部門、品保預設品質視圖、製造/採購正式資料、外部專員指定範圍。
- HCS follow-up `3B`: 無 Google 使用者由管理員邀請並於第一次登入設定密碼。
- 使用者確認 A+ 工作區策略：鉦富先上線、保留未來久方擴充，不做平台級 SaaS console 或一般管理員公司選擇器。
- RD 主管 follow-up `2A`: Google SSO/本機登入只能連到管理員已建立或已邀請的 PDM 使用者；不允許自行註冊或網域自動授權。
- RD 主管 follow-up `3B with guard`: 先建身分/組織/角色/範圍基礎，再旁路比對與受控 route migration；拒絕一次性完整權限切換。
- 使用者面向只使用「外部專員」。
- 必須支援多角色與多部門/專案/產品/客戶範圍。
- 外部專員是 PDM 使用者，但不在內部組織樹下；必須有內部負責人、指定範圍、90 天軟性複核提醒與異動紀錄。
- PDM 主控角色、審核與權限；Google Workspace 只提供帳號/Drive 來源。
- 拒絕共用人員帳號。

授權邊界:

- Phase 0 文件已完成。
- 2026-07-07 使用者授權的 Phase 2-4 本地上線切片已完成並驗證。
- 2026-07-07 依使用者回報修正角色管理規則矩陣：第一欄改為唯讀「規則摘要」並由觸發動作、條件、控制與審核角色自動產生；2026-07-08 進一步改成「情境 / 處理」使用者語言，避免斜線串欄位與系統控制詞，且情境與處理在畫面分行顯示；2026-07-09 依使用者決策移除一般審核矩陣的「阻擋使用 / 阻擋發行」手動設定，只保留「是否需要審核 / 標示方式」，一般審核規則由系統推導為不阻擋工作中使用、使用處標示風險、正式發行一律進 gate；動作、階段、狀態、料件、風險與硬性限制改用中文管理語言；QC 已防止自由輸入規則名稱、`actionCode`、`riskFlag`、狀態代碼與硬性規則代碼回到可見 UI。
- 2026-07-07 補上 numbering repository 的 v3 rule version seed 自修復，避免舊本機資料庫缺 `numbering-rule-v3-alpha-root` 時 admin matrix API 因 FK 失敗。
- Phase 1 無 Google 邀請/首次密碼設定已由 `DEV-PDM-ACCOUNT-INVITATION-001` 完成本地實作；`DEV-PDM-GOOGLE-IDENTITY-001` 已完成 `auth_identities`、Google 邀請式綁定、provider-neutral lookup 與帳號狀態 fail-closed。本地完成不等於 live provider 已啟用；Google Cloud credential、正式 migration、完整帳號生命週期與 release 仍需後續 gate。
- 目前相容面以外的完整路由盤點、旁路比對、feature-flag cutover 與權限整合仍未授權。
- 未來久方 provisioning 仍未授權。
- 正式 rollout、migration、provider cutover、live Supabase migration、直接修資料/刪資料與 release artifacts 需要明確 release 授權。

停止條件:

- RD 需要 Google Workspace 群組直接主控 PDM 角色。
- RD 需要一般管理員跨 tenant 公司切換。
- RD 需要一般鉦富使用者/角色設定時出現公司或工作區選擇器。
- RD 需要部門歸屬直接給動作權限。
- RD 需要 Google 自行註冊或依網域自動授權。
- RD 需要外部專員預設具備審核或發行權。
- RD 需要外部專員預設可建立、編輯、審核、發行、批次下載或不受控匯出。
- RD 需要把外部專員 90 天軟性複核改成自動停權或 hard expiry，且未另行授權。
- RD 需要共用人員帳號。
- RD 需要高風險角色/範圍變更不經預覽、原因與異動紀錄。
- RD 需要無路由盤點、無旁路差異證據、無 feature flag、無 rollback/recovery gate 的一次性完整權限切換。
- RD 需要正式部署、migration、live OAuth setup、直接修資料/刪資料，或改 production schema/RLS。

### DEV-PDM-NUMBERING-004

Status: Implemented / local verification passed for Phase 1-3; release not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-004-contextual-numbering-lifecycle-entrypoints.md`
3. `.ai-doc/qa/qa-pdm-numbering-004-contextual-entrypoints-validation-plan-2026-07-08.md`
4. `.ai-doc/qc/qc-pdm-numbering-004-contextual-entrypoints-report-2026-07-08.md`
5. Existing identity authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-003-alphanumeric-root-identity.md`
6. Existing relation-view authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
7. Existing lifecycle authority: `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`
8. Existing ownership/security authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
9. Current implementation surfaces: `src/components/numbering-contextual-entrypoints.tsx`, `src/components/number-state-workspace.tsx`, `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/parts/page.tsx`, `src/app/api/numbering/roots/[rootCode]/*`, `src/app/api/lifecycle/obsolete-requests/route.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/lib/numbering-async.ts`, `src/lib/numbering-permission-codes.ts`, `db/schema.sql`, and `scripts/qc-pdm-numbering-contextual-entrypoints.mjs`; the former standalone request page was retired by DEV-048.

Human-confirmed problem:

- Existing root with `M01`: user cannot find where to add `M02` or `R01`.
- Existing drawing with `P01`: user cannot find where to add `P02`.
- Root/drawing/part formal obsolete request entrances are not discoverable in object-context UI.

Human decisions:

- `1B`: first delivery is a usable local vertical slice with UI/API/repository/audit/QA support.
- `2B+C`: root obsolete is a visible entry with impact preview and aggregate approval package supporting whole-root batch intent; no one-click mutation.
- `3B`: primary entries live in root/drawing/part detail drawers; `/numbering/request` is only a fallback with `既有主根號追加`.

Authorization boundary:

- Phase 1-3 local product implementation is authorized and complete.
- Production deploy, Supabase live cutover, provider pointer change, direct runtime DB mutation, direct data repair/deletion, merge, PR, rollback and release artifacts require separate authorization.

Stop if:

- RD needs root obsolete without impact preview and approval.
- RD needs existing-root append to create a new root.
- RD needs an `R` drawing to become manufacturing basis.
- RD cannot preserve root-level reason and child target list in root obsolete approval.
- RD needs production deploy, live migration, direct DB mutation or release artifacts.

### DEV-PDM-SUBMISSION-GATE-001

Status: Phase 1 local implementation passed on 2026-07-10. Parent Phase 2 and Phase 4 are RD Contract Ready / Not Requested This Turn. Technical-transfer Phase 3 implementation is delegated to child `DEV-041`: Phase 3A-0 Local Implementation Complete / QA Passed 2026-07-13; Phase 3A-1 through 3C RD Contract Ready / Not Requested This Turn. Release Gate Required for production work.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SUBMISSION-GATE-001-research-transfer-package-readiness.md`
3. `.ai-doc/decisions/ADR-PDM-SUBMISSION-GATE-001-transfer-package-and-exception-policy.md`
4. `.ai-doc/qa/qa-pdm-submission-gate-research-transfer-package-validation-plan-2026-07-07.md`
5. `.ai-doc/qc/qc-pdm-submission-gate-phase1-report-2026-07-10.md`
6. Phase 3A transfer intake spec: `.ai-doc/specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md`
7. Phase 3A QA plan: `.ai-doc/qa/qa-pdm-transfer-package-intake-pack-and-go-validation-plan-2026-07-10.md`
8. Phase 3A-0 QC report: `.ai-doc/qc/qc-pdm-transfer-package-phase3a0-report-2026-07-13.md`
9. Existing drawing submission authority: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
10. Existing workbench authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
11. Existing relation view context: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
12. Existing release lifecycle authority: `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
13. Implemented surfaces: `src/lib/transfer-packages.ts`, `src/lib/transfer-package-api.ts`, `src/lib/repositories/transfer-package-async-repository.ts`, `src/app/api/transfer-packages`, `src/components/transfer-package-workbench.tsx`, `src/app/transfer-packages`, `db/postgres/010_transfer_package_phase3a0.sql`, `scripts/qc-pdm-transfer-package-phase3a0.mjs`.

Human decisions:

- User selected `1B`: submission page must let the user choose `研發送審` or `技術移轉送審`.
- User amended the rule: `技術移轉送審` must not be a direct single drawing or single part submission; it must be a case-scoped transfer package for a development case or design-change case.
- User selected `2B`: required-data rules use a versioned submission rule matrix.
- User selected `3B`: technical transfer hard-blocks missing required data; research submission may allow controlled manager exception with reason and audit.
- Follow-up `1B`: one-item technical transfer package is allowed only with package context, case/change reason, `no other affected items` declaration and reviewer scope confirmation.
- Follow-up `2B`: technical transfer does not allow missing-required-data exception; applicable Manufacturing/Procurement/QA/QC sign off after readiness passes.
- Follow-up `3C`: research exceptions may be submitted with reason, but final approval requires reviewer or supervisor exception decision.
- RD supervisor review `1C`: `ApprovedForTransfer` is controlled handoff package approval, not formal master release. RD Manager/Admin must trigger existing release workflow separately.
- RD supervisor review `2B`: rule matrix determines sign-off applicability; applicable roles must sign, and not-applicable requires rule source or RD Manager/Admin reason/audit.
- RD supervisor review `3B`: package item or readiness-driving data changes invalidate readiness snapshot and affected sign-offs; package must be re-resolved and affected roles re-sign.
- 2026-07-10 Phase 3A guided decision `1B`: Pack-and-Go ZIP upload first enters `Transfer Intake`; integer major baseline is frozen only after human-confirmed classification, BOM, missing-file review and mapping.
- 2026-07-10 Phase 3A guided decision `2A`: first implementation path accepts Pack and Go or equivalent path-preserving ZIP and does not require SolidWorks Add-in; it preserves relative paths and must not overclaim native SolidWorks open verification.
- 2026-07-10 Phase 3A guided decision `3A`: system suggests classifications for part drawings, transient subassemblies, formal subassemblies and top assembly, but humans retain final adjustment authority over all classifications.
- 2026-07-10 UX guided decision `1B`: upgrade existing `/transfer-packages/new` into a transfer package workbench; do not create one page per transfer subtask.
- 2026-07-10 UX guided decision `2B`: use adapter cards inside the workbench to summarize existing BOM, attachment, drawing/part and approval modules; heavy editing stays in owner modules.
- 2026-07-10 UX guided decision `3B`: first recommended product slice is Phase 3A-0 workbench shell, module entry points and blocker summary; full ZIP parser is deferred to Phase 3A-1.
- 2026-07-10 RD completeness decision `1A`: positive integer major belongs to immutable transfer-package baseline; controlled parts, formal subassemblies and top assembly retain independent revisions, and each baseline stores exact revision/hash snapshots.
- 2026-07-10 RD completeness decision `2A`: opening `/transfer-packages/new` is read-only; only required case data plus explicit `建立技轉包` creates a persistent Draft and stable package ID.
- 2026-07-10 RD completeness decision `3A`: child product delivery is `DEV-041`; `DEV-005` remains complete for Phase 1 and parent governance.
- 2026-07-13 design-change decision `1A`: later changes create a new delta package linked to prior current-effective configurations; approved packages are terminal and unchanged evidence is inherited into complete candidates.
- 2026-07-13 multi-top decision `2A`: all governed top assemblies inside one package approve atomically; staged timing requires separate packages.
- 2026-07-13 formal defer decision `1C`: only interchangeable/backward-compatible, non-critical and sufficiently evidenced impacts may defer with R&D Manager reason, owner, due date, follow-up and exact-old-revision availability.
- 2026-07-13 visible-state decision: verified no-change shows `不需進版`; defer/update internal states both show only `已非最新版 / 待更新`.
- 2026-07-13 suggestion-authority decision `1A`: assembly-impact suggestions use deterministic, versioned pure rules with normalized input hash, matched rule IDs and reasons; no AI/LLM/network call or automatic decision authority is allowed.
- 2026-07-13 formal no-change decision `2B`: every formal-lane `no_change` requires R&D Manager approval after exact candidate configuration and SolidWorks verification evidence.
- 2026-07-13 defer-follow-up decision `3A`: formal defer creates canonical `transfer_follow_up` data with owner/due time/evidence and projects it idempotently into the existing workbench and `/numbering/tasks`; no standalone page or global generic-task due-date change is introduced.

Authorization boundary:

- Phase 1 local product slice is implemented and QC-passed.
- `DEV-041` Phase 3A-0 is implemented locally and QA-passed; its local evidence does not authorize live migration or release.
- `DEV-041` Phase 3A-1 through 3C are contract-ready. Each phase still requires the prior child-phase entry evidence before implementation or promotion.
- Parent Phase 2 research exception and Parent Phase 4 rule admin remain under `DEV-005` and were not requested this turn.
- Schema migration, production deploy, Supabase live cutover, direct data repair/deletion, merge, PR, rollback and release artifacts require separate release/high-risk authorization.

Stop if:

- RD needs to allow single-item technical-transfer submission.
- RD needs missing-required technical-transfer exception.
- RD needs research exception final approval without reviewer/supervisor decision.
- RD cannot enforce one-item package declaration and reviewer scope confirmation.
- RD needs `ApprovedForTransfer` to directly mutate drawing/part/root lifecycle to `Released / Release`.
- RD needs stale readiness snapshots or stale affected sign-offs to remain valid after package changes.
- RD cannot provide canonical access-control capability/auth/API assignment for quality sign-off before child Phase 3C.
- RD needs production deploy, live migration or direct DB mutation.
- RD cannot preserve drawing/part owner-domain responsibility.
- RD cannot capture rule-set version with package readiness.
- RD needs full ERP sync, supplier portal or visual BOM/CAD graph in the first slice.

### DEV-PDM-TRANSFER-PACKAGE-INTAKE-001

Status: `DEV-041` Phase 3A-0 Local Implementation Complete / QA Passed 2026-07-13; Phase 3A-1 to 3C RD Contract Ready / Not Requested This Turn.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-041`
2. `.ai-doc/specs/SPEC-PDM-TRANSFER-PACKAGE-INTAKE-001-pack-and-go-assembly-classification.md`
3. `.ai-doc/qa/qa-pdm-transfer-package-intake-pack-and-go-validation-plan-2026-07-10.md`
4. `.ai-doc/qc/qc-pdm-transfer-package-phase3a0-report-2026-07-13.md`
5. `.ai-doc/specs/SPEC-PDM-SUBMISSION-GATE-001-research-transfer-package-readiness.md`
6. `.ai-doc/decisions/ADR-PDM-SUBMISSION-GATE-001-transfer-package-and-exception-policy.md`
7. `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md`
8. `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md`
9. `.ai-doc/specs/SPEC-PDM-ACCESS-CONTROL-001-user-identity-permission-architecture.md`
10. `.ai-doc/specs/SPEC-PDM-FILE-STORAGE-001-supabase-core-google-drive-backup.md`

Execution boundary:

- Phase 3A-0 is complete locally: explicit persistent Draft creation, stable package ID, shared workbench shell, scope, adapters, blockers and return context.
- The next possible product slice is Phase 3A-1 only after an explicit implementation request and acceptance of Phase 3A-0 evidence. ZIP parsing/classification belongs to 3A-1; mapping/BOM/baseline, readiness and review/sign-off remain later phases.
- Package baseline integer never synchronizes item revisions; incomplete manual/file-preview BOM never passes baseline.
- Formal submit requires real-machine SolidWorks open/missing-reference evidence for the exact materialized candidate configuration, without requiring an Add-in.
- One package may govern multiple explicitly selected top assemblies and approves atomically. Later design change uses a new delta package with inherited unchanged evidence; approved packages are terminal.
- System assembly-revision suggestions require human `no_change`/`defer`/`update`; development decimal and formal integer impacts are strictly isolated. Formal defer follows the Q5 `1C` compatibility/risk/manager/follow-up Gate. Human-visible status is limited to verified `不需進版` or `已非最新版 / 待更新`.
- Impact suggestions are deterministic and versioned with no AI/LLM/network authority. Every formal `no_change` requires R&D Manager approval. Formal defer owns a canonical `transfer_follow_up` with due time and an idempotent projection into the existing task center; the generic task remains non-canonical and its global no-due-date policy is unchanged.
- Formal package download, candidate materialization and SolidWorks verification resolve the exact configuration manifest, item revisions and hashes; ambiguous filename-based `latest` resolution is forbidden. Confirmed/approved canonical evidence is immutable. Drive backup remains tiered: released evidence is required/permanent in the first version, pre-release evidence is selective and existing mirrored blobs are never auto-overwritten or auto-deleted.
- No product code, schema migration, production data, provider change, SolidWorks integration or release work was performed by the document-completeness review.

Stop if:

- GET/open must create a package, owner logic must be duplicated, company/RLS boundary cannot be enforced, parser cannot stream/fail closed, a formal/top assembly can baseline without controlled identity, or transfer approval would directly release a master.
- Development impact would stale formal configuration, formal defer could bypass its Gate, UI must expose separate normal defer/in-progress badges, multi-root approval cannot be atomic, or an approved package must be reopened.

### DEV-PDM-BOM-MODULE-ENTRY-001

Status: `DEV-060 Local RD/QA/QC Passed / Commit Pending / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-060`
2. `.ai-doc/decisions/ADR-PDM-MATERIAL-IDENTITY-REVISION-001-part-number-vs-controlled-definition-revision.md`
3. `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md` section 17
4. `.ai-doc/qa/qa-dev-060-bom-entry-material-identity-validation-plan-2026-08-10.md`
5. `.ai-doc/qc/qc-dev-060-bom-entry-material-identity-validation-report-2026-08-10.md`
6. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`
7. `.ai-doc/specs/SPEC-PDM-REVISION-POLICY-002-release-gate-and-suggestion-engine.md`
8. `.ai-doc/specs/SPEC-PDM-APPROVAL-PLATFORM-001-system-approval-platform.md` only when changing the BOM
   review handoff

Execution boundary:

- Human decisions: `1A` = independent two-step full page; material identity rule = Part Number has no Revision,
  Drawing/BOM are independently revisioned; `3B` = CAD, SolidWorks XLS and blank/manual are all first-release sources.
- Phase 1A canonical ownership/migration、Phase 1B API/permission/idempotency、Phase 1C兩步驟三來源UI與Phase 1D
  review/release/export/read integration均已完成；server另阻擋occupied/non-forward BOM Rev。
- BOM review remains canonical `/approvals?domain=bom`; production-slice open-page/mutation allowlists remain unchanged.
- 本機產品與isolated migration/runtime已完成；沒有apply live migration、修改production資料、stage/commit、deploy或release。

Next step:

- 若要commit、live migration、staging/production deploy或release，另走Git/release gate；不得把本機PASS當作production evidence。

Stop if:

- Canonical Part Number ownership cannot replace submission ownership; legacy BOM Rev must be guessed or Released
  history changed/deleted; three sources cannot share atomic idempotent create authority; company/API permission cannot
  fail closed; or implementation requires approval-authority change, live migration, production mutation/deploy/release.

### DEV-PDM-BOM-VISUAL-EDITOR-002

Status: `DEV-071 Local RD Implemented / AI Real-browser QC Passed / Human Confirmed / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` entry `DEV-071`
2. `.ai-doc/specs/SPEC-BOM-VISUAL-EDITOR-001-xmind-style-bom-editor.md` sections 7-8, especially section 8 RD Implementation Contract
3. `.ai-doc/qa/qa-dev-071-ai-full-operation-validation-plan-2026-08-13.md` for the current AI-operated, every-feature QC gate
4. `.ai-doc/qa/qa-dev-071-xmind-bom-editor-validation-plan-2026-08-13.md` for historical focused baseline only
5. `.ai-doc/qc/qc-dev-071-xmind-bom-editor-2026-08-13.md` for latest AI real-browser QC evidence and local release gate
6. `.ai-doc/specs/SPEC-BOM-WORKBENCH-001-bom-workbench.md` for current Draft, review, release and export authority
7. `.ai-doc/specs/SPEC-PDM-DETAIL-DRAWER-001-system-detail-drawer-standard.md` only when changing drawer behavior

Human-confirmed decision:

- Floating Topic is required during editing. It belongs to a visibly separate `未納入 BOM` Draft staging area, may survive save/reopen, and becomes canonical only after the user places it into the formal tree.
- Unresolved Floating Topics block review, release and formal export in both UI and server paths. They must never be silently deleted, excluded or assigned a guessed parent.

Execution boundary:

- Local Phase 1A～1D is complete: schema/repository/API, editor core, XMind spatial UI and focused QA/QC all have traceable evidence.
- Preserve `DEV-060` as completed local entry/material-identity/revision integration; DEV-071 is a separate UX enhancement and does not reopen that delivery.
- Formal BOM remains a deterministic, auditable tree. XMind free positioning is only a Draft staging mental model, never canonical BOM order or relationship authority.
- Production/live migration、formal data、stage/commit/merge/PR/deploy/release remain separately gated.

Next step:

- Production adoption requires an explicit release gate: review migration plan, apply live PostgreSQL migration, deliberately activate `PDM_BOM_XMIND_EDITOR_V2_ENABLED`, deploy and run production smoke. None is authorized by this local completion.

Stop if:

- Floating Topics would share ambiguous `parent_line_id = null` semantics with root children, disappear after Draft save, bypass server submission/export gates, lose descendants silently, or cannot participate in deterministic Undo/Redo.
- Implementation would overwrite dirty `db/schema.sql`、`package.json`、`src/app/globals.css`、`src/lib/bom-create-context.ts` or untracked migration 033/034 instead of preserving them hunk-by-hunk.

### DEV-PDM-DRAWING-PART-RELATION-VIEW-001

Status: Implemented / local verification passed for Phase 1-3.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-PART-RELATION-VIEW-001-root-drawing-part-relation-list.md`
3. `.ai-doc/qa/qa-pdm-drawing-part-relation-view-validation-plan-2026-07-07.md`
4. Existing ownership authority: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
5. Existing ownership ADR: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
6. Existing layout baseline: `.ai-doc/specs/SPEC-PDM-MASTER-WORKBENCH-001-drawing-part-master-layout.md`
7. Existing identity-list context: `.ai-doc/specs/SPEC-PDM-IDENTITY-LIST-001-master-list-primary-columns.md`
8. Implemented surfaces: `src/app/numbering/search/page.tsx`, `src/app/api/numbering/relations/route.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/lib/numbering-async.ts`, `src/app/globals.css`, `src/app/parts/page.tsx`, `scripts/qc-pdm-numbering-search-ui.mjs`, `scripts/qc-pdm-master-workbench-layout.mjs`, `scripts/qc-pdm-drawing-part-relation-view.mjs`.

Human-confirmed problem:

- Current 圖料工作台 flat list repeats root/drawing/part rows and does not show the relationship.
- The UI must support one root to many drawings, one drawing to many parts and one part to multiple drawings.
- Default view should be root-grouped relationship tree; matrix is a review mode.

Authorization boundary:

- Phase 1-3 local implementation is complete and verified.
- Production deploy, Supabase live cutover, schema migration, direct data repair/deletion, generic bulk relationship API, merge/PR/release/rollback artifacts remain not authorized.
- Verification evidence: `tsc`, lint, build, search UI 30/30, master workbench 205/205, relation view 56/56.

### DEV-PDM-NUMBERING-002

Status: Implemented / verification passed locally for Phase 1-4 local/runtime formal cutover. External production/Supabase live cutover remains approval-gated.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-002-compact-root-drawing-part-numbering.md`
3. `.ai-doc/decisions/ADR-PDM-NUMBERING-002-compact-root-drawing-part-identity.md`
4. `.ai-doc/qa/qa-pdm-numbering-v2-compact-identity-validation-plan-2026-07-07.md`
5. `.ai-doc/qc/qc-pdm-numbering-v2-compact-identity-report-2026-07-07.md`
6. `.ai-doc/qc/qc-pdm-numbering-v2-formal-cutover-report-2026-07-07.md`
7. Existing v1 authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-001-drawing-part-number-automation.md`
8. Related ownership/submission boundary: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
9. Implemented surfaces: `src/lib/numbering-identity.ts`, `db/schema.sql`, `db/postgres/001_initial_schema.sql`, `db/postgres/004_numbering_v2_compact_identity.sql`, `supabase/migrations/20260707000000_numbering_v2_compact_identity.sql`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/app/api/numbering/records/route.ts`, `src/app/api/numbering/drawings/route.ts`, `src/components/number-state-workspace.tsx`, `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, downstream submission/shared-3D/baseline helpers, import/export scripts, numbering QC scripts, `scripts/pdm-numbering-v2-cutover.mjs`, `scripts/qc-pdm-numbering-v2-formal-cutover.mjs`, `output/qc-pdm-numbering-v2-cutover/report.md` and `output/qc-pdm-numbering-v2-cutover-check/report.md`; DEV-048 later retired the standalone request page without changing identity authority.

Human decisions:

- New compact identities are `00001`, `00001-P01`, `00001-M01` and `00001-R01`.
- `00001` is a reusable PDM design-object root, not a project/order/equipment root.
- Visible drawing code only distinguishes manufacturing drawing from reference drawing.
- Reference subtype belongs in metadata, not number-code expansion.

Target behavior:

- New records use v2 compact format.
- v1 rows remain readable/searchable and gate-compatible.
- Manufacturing/reference logic is semantic: `MA/M` are manufacturing, `OT/R` are reference.
- `R/OT` drawings cannot become manufacturing basis.

Authorization boundary:

- Local Phase 1-4 implementation and runtime formal cutover are complete.
- Stop if work needs external production/Supabase live cutover, direct data repair/deletion outside the scripted cutover boundary, project/order/equipment numbering or more visible category codes.

### DEV-PDM-NUMBERING-003

Status: Implemented / verification passed locally for Phase 1-3; production/Supabase release remains not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-003-alphanumeric-root-identity.md`
3. `.ai-doc/decisions/ADR-PDM-NUMBERING-003-alphanumeric-root-identity.md`
4. `.ai-doc/qa/qa-pdm-numbering-003-alphanumeric-root-validation-plan-2026-07-07.md`
5. Existing implemented authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-002-compact-root-drawing-part-numbering.md`
6. Existing numbering ADR: `.ai-doc/decisions/ADR-PDM-NUMBERING-002-compact-root-drawing-part-identity.md`
7. Sequence integrity context: `.ai-doc/specs/SPEC-PDM-NUMBERING-SEQUENCE-CAPA-001-qc-isolation-and-sequence-integrity.md`

Human decisions:

- Future v3 roots use `A0001-Z9999`.
- Future v3 identities are `A0001-P01`, `A0001-M01` and `A0001-R01`.
- The leading letter is a capacity band only and must not be interpreted as project, customer, product line, drawing type or lifecycle state.
- Root remains a reusable PDM design-object root, not a project/order/equipment root.
- `P/M/R` remain the only visible identity/category codes.

Implemented behavior:

- New v3 creation generates alphanumeric roots instead of pure numeric roots.
- v1 and v2 rows remain readable/searchable.
- CSV/XLSX import/export preserves identity fields as strings and does not rely on user-adjusted spreadsheet formatting.
- Allocation order is `A0001 ... A9999, B0001 ... Z9999`, using the lowest available uncontrolled root.
- `R/OT` drawings remain blocked from manufacturing-basis gates.
- Local runtime master identities have been cut over to v3 through scripted dry-run, backup, apply and independent check.

Authorization boundary:

- Phase 1-3 local v3 creation/compatibility, dry-run and local/runtime cutover are implemented and verified.
- Current local code defaults normal new numbering to `numbering-rule-v3-alpha-root`, and local runtime master identities have been converted to v3.
- Do not run production/Supabase migration, provider pointer change, direct data repair/deletion outside the scripted local cutover boundary, release artifacts or allowed-letter changes such as excluding `I/O/Q` without explicit authorization.

Implemented Phase 1 surfaces:

- `src/lib/numbering-identity.ts`: v3 helper/parser/formatter and full `A-Z` letter sequence.
- `src/lib/repositories/numbering-async-repository.ts` and `src/lib/repositories/numbering-repository.ts`: v3 default creation, legacy numeric ordinal reservation and audit/control root evidence reservation.
- `src/app/api/numbering/relations/route.ts`, `src/app/numbering/search/page.tsx` and `src/app/parts/page.tsx`: wording separates manufacturing-basis relation from actual manufacturability.
- `scripts/qc-pdm-numbering-v3-alpha-root.mjs`: focused v3 governance QC.
- `scripts/pdm-numbering-v3-cutover.mjs`: v3 dry-run/apply/check with classifications `safe_map`, `collision`, `manual_review`, `protected_evidence_retained` and `out_of_scope`.
- `scripts/qc-pdm-numbering-v3-formal-cutover.mjs`: independent runtime cutover verification.

Verification:

- `npm.cmd run qc:pdm-numbering-v3-alpha-root`: passed 14/14.
- `npm.cmd run pdm:numbering-v3:cutover-dry-run`: passed with `safe_map=24`, `collision=0`, `manual_review=0`, `blockers=0`.
- `npm.cmd run pdm:numbering-v3:cutover-apply -- --allow-running-local-server`: passed; backup `data/backups/pdm-numbering-v3-cutover-20260707-131614/ai-pdm.sqlite`.
- `npm.cmd run qc:pdm-numbering-v3-formal-cutover`: passed 8/8.
- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm.cmd run qc:pdm-change-control`: passed 62/62.
- `npm.cmd run qc:pdm-numbering-core`: passed 241/241.
- `npm.cmd run qc:pdm-numbering-gap-reuse`: passed 8/8.
- `npm.cmd run qc:pdm-numbering-qc-isolation`: passed 46/46.
- `npm.cmd run build`: passed.
- `npm.cmd run dev:local:check`: passed; local URL `http://127.0.0.1:3000/`.

### DEV-PDM-NUMBERING-SEQUENCE-CAPA-001

Status: Implemented / verification passed locally for Phase 1-3. Phase 4 production/Supabase and any further data repair are blocked human re-entry.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NUMBERING-SEQUENCE-CAPA-001-qc-isolation-and-sequence-integrity.md`
3. `.ai-doc/qa/qa-pdm-numbering-sequence-capa-validation-plan-2026-07-07.md`
4. `.ai-doc/qc/qc-pdm-numbering-sequence-capa-report-2026-07-07.md`
5. `.ai-doc/qc/qc-pdm-numbering-sequence-repair-report-2026-07-07.md`
6. Existing numbering authority: `.ai-doc/specs/SPEC-PDM-NUMBERING-002-compact-root-drawing-part-numbering.md`
7. Existing numbering ADR: `.ai-doc/decisions/ADR-PDM-NUMBERING-002-compact-root-drawing-part-identity.md`
8. Implemented surfaces: `scripts/numbering-qc-runtime-guard.mjs`, `scripts/pdm-numbering-sequence-repair-runtime.mjs`, `scripts/qc-pdm-numbering-qc-isolation.mjs`, `scripts/qc-pdm-numbering-sequence-integrity.mjs`, `scripts/qc-pdm-numbering-sequence-transaction.mjs`, `scripts/qc-pdm-numbering-duplicate-submit-guard.mjs`, `scripts/qc-pdm-numbering-gap-reuse.mjs`, `src/components/number-state-workspace.tsx`, `src/lib/db-async-provider.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`; UI idempotency ownership moved to the DEV-048 workspace.
9. Guarded allocating QC scripts include `scripts/qc-pdm-numbering-request-ui.mjs`, `scripts/qc-pdm-numbering-api-regression.mjs`, `scripts/qc-pdm-numbering-draft-lifecycle.mjs`, `scripts/qc-pdm-numbering-concurrency-reuse.mjs` and related numbering UI/API QC scripts that allocate roots.

Human decisions and assumptions:

- User reported serial-order mismatch and requested CAPA optimized with `#效用理論`.
- User later instructed `完成此開發任務`, authorizing local Phase 1/2 implementation and verification.
- User later decided that only records currently visible in the drawing-number module UI are formal local data; all other local numbering pollution is test data and may be purged by the documented repair.
- Existing v2 identity policy remains unchanged.
- `00056-M01` is correct as the first manufacturing drawing under root `00056`; the CAPA target is the root sequence jump.
- Retained formal roots after repair: `00007`, `00014`, `00056`, `00057`, `00058`.
- AI assumption after repair: further mutation of `data/ai-pdm.sqlite` still requires explicit data-policy authorization and backup.

Target behavior:

- Allocating numbering QC cannot consume root numbers from shared runtime `data/ai-pdm.sqlite`.
- Sequence integrity drift across `numbering_sequences`, master rows and audit evidence is detectable by an integrity gate.
- SQLite root/part/drawing create is atomic in the async repository path.
- Local repair has backup/apply guardrails, retains formal UI-visible records and purges local test sequence pollution.
- V2 create must allocate the lowest root absent from controlled master rows. Current runtime evidence says occupied roots are `00007`, `00014`, `00056`, `00057`, `00058`, `00059` and lowest available is `00001`.
- Same-form duplicate submit does not consume an additional root number.

Authorization boundary:

- Phase 1-3 implementation, repair and verification are complete.
- Do not treat Phase 3 local repair as authorization for Phase 4 release.
- Do not run further reset, reuse, backfill, voiding, deletion or direct DB mutation without explicit data-repair authorization and backup.
- Production/Supabase, merge, PR, deploy, rollback and production smoke artifacts require explicit release authorization.

Verification evidence:

- `npm run qc:pdm-numbering-qc-isolation`: passed 46/46.
- `npm run qc:pdm-numbering-sequence-integrity`: passed 3/3; current runtime `clean=true`, retained roots 6, audit-created roots 6, purged test roots 53.
- `npm run qc:pdm-numbering-sequence-transaction`: passed 4/4.
- `npm run qc:pdm-numbering-duplicate-submit-guard`: passed 10/10.
- `npm run qc:pdm-numbering-gap-reuse`: passed 8/8; runtime computed lowest available root `00001`.
- `node scripts/pdm-numbering-sequence-repair-runtime.mjs --apply --i-understand-local-runtime-data-repair`: applied with backup `data/backups/pdm-numbering-sequence-repair-20260707-160332/ai-pdm.sqlite`.
- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm run qc:pdm-numbering-core`: passed 241/241.

Stop if:

- Work needs mutation of `data/ai-pdm.sqlite` beyond the documented Phase 3 repair.
- Work needs production/Supabase target access.
- Work changes numbering identity policy, reuse policy, project/order/equipment numbering or visible category codes.

### DEV-PDM-WORKBENCH-PREVIEW-GALLERY-001

Status: `Phase 1 Drawing + Phase 2 Part Local RD Implemented / SQLite + Browser QA Passed / PostgreSQL Shadow Blocked / Capability Default Off / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` (`DEV-065`).
2. `.ai-doc/specs/SPEC-PDM-WORKBENCH-PREVIEW-GALLERY-001-drawing-part-3d-preview-mode.md` §0 — Phase 1 Drawing product／engineering／file-level RD authority；§0.16 — Phase 2 Part implementation authority與§0.16.18 local result；§0.16H與Historical marker後只保留provenance。
3. `.ai-doc/specs/SPEC-PDM-STATUS-DATA-REBUILD-001-canonical-workbench-state-and-branching.md` — canonical workbench、opaque row key 與 current list/detail authority。
4. `.ai-doc/qa/qa-dev-065-workbench-preview-gallery-validation-plan-2026-08-11.md` §0 — Phase 1 `CPG-001`～`CPG-024` QA authority與§0.6 PASS evidence；§0.7 — Phase 2 `PPC-001..018` execution contract與§0.7.5 local result；Historical marker後的`PG-*`不得當current PASS。
5. `.ai-doc/specs/SPEC-PDM-UNIFIED-DRAWING-AGGREGATE-001-single-data-layer.md` — canonical Drawing/Revision/File identity。
6. `.ai-doc/specs/SPEC-PDM-FILE-OWNERSHIP-001-contextual-drawing-part-files-and-3d-reuse.md` — controlled 3D ownership/reuse。
7. `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md` — PNG derivative/hash/real-worker authority。
8. `.ai-doc/decisions/ADR-PDM-PART-PREVIEW-AUTHORITY-001-part-setting-and-shared-projection.md` — Part preview source、persistent setting、active delete與shared projection decision。
9. `.ai-doc/qc/qc-dev-065-part-preview-local-execution-2026-08-24.md` — current versions/hashes、SQLite/browser/regression evidence、PostgreSQL blocker與release boundary。

Phase 1 Drawing implementation contract：

- Phase 1只處理 canonical Drawing workbench；Relation不納入。
- 保留清單模式並新增預覽圖模式；首訪預設清單，有效 URL `layout` 優先於 Drawing local preference。
- 一個 canonical row 對應一張卡；production 與多筆 RD revision 不得因圖號相同而合併。
- Drawing list新增top-level`preview3dByRowKey`；preview必須使用row exact `revision_id`，並在existing list snapshot以兩個bounded statements批次取得；Drawing list總statements仍`<=12`。
- preview bytes 僅使用 `/api/pdm/file-assets/{fileAssetId}`；缺圖、等待、延遲、失敗或不可用仍保留卡片並可開同一明細抽屜。
- URL/storage key=`pdm-canonical-drawing-layout-v1`、switch replaceState、不refetch、latest-request-wins、append map merge；卡片保留最小資訊及完整keyboard/a11y/RWD。
- 不新增schema/migration/API route/feature flag；舊helper/route/flag/lane/token/status current caller必須為0。

Phase 1 implementation result（2026-08-23）：Phase 1A～1D 已完成；`qc:dev-065:contract` 24/24、`qc:dev-065:browser` 35/35，DEV-087 contract/repository/commands/file-read 分別 31/29/39/193，canonical workbench browser 118/118，typecheck、受影響檔 ESLint、isolated build（125/125）與 diff check 均 PASS。舊 `qc:pdm-entity-detail-drawer` 因期待已退役 `src/lib/pdm-entity-detail.ts` 無法執行，已記錄為 legacy runner disposition，不恢復舊 source；current drawer 已由 current canonical browser evidence 覆蓋。無 schema/migration/route/flag/data/release 變更。

Phase 2 Part RD implementation/result（2026-08-24）：

- Preview語意是Part本身。無custom override時只取direct unique`primary_manufacturing` Drawing；production ready優先，否則取latest open active RD ready。禁止root-min、最近附件、reference Drawing、historical／terminal RD、2D或任意附件fallback。
- 有`numbering.attachments.manage`且same-company owner scope者可在Part drawer上傳PNG／JPEG作custom override；custom標`自訂圖片`、auto依來源標`量產預覽／研發預覽`並帶Drawing/revision。Custom不是CAD、DrawingRevisionFile或approval authority。
- 有效custom優先；custom失效顯示`自訂圖片無法顯示`且不silent fallback。Reset必須是明確、idempotent、可readback command；upload／replace／reset失敗保留原來源。
- Part使用獨立`pdm-canonical-part-layout-v1`，list/gallery共享Part identity、排序、分頁、selection與drawer；formal/work/history同一Part共用entity-level override。
- 元件end-state採「共用穩定mechanics、分離domain policy」：safe `CanonicalPreviewProjection`、protected media/state renderer、single/tabs/grid panel與entity-neutral gallery共用；Drawing保留thin compatibility adapter，Part只新增source-control mutation。
- Part gallery與drawer使用同一PartPreviewResolver/projection；drawer只保留一個主要`料號預覽`、source label與`查看主要製造圖`入口，不常駐重複3D／2D board。真實任務證明需內嵌2D時，才另以`主要製造圖`區塊補回。
- 拒絕複製Part gallery/media、custom-as-Drawing-slot、entityType巨型component、boolean-prop soup與list/detail各自選圖SQL。
- 唯一資料權威為persistent `part_preview_settings`：無row=初始auto；set／replace／reset後保留row與monotonic row version，避免reset ABA。Custom是same-Part active `file_assets`、category=`part_preview_image`；setting才是active authority。
- Set／replace與reset routes、expected row version、Idempotency-Key、canonical receipt、append-only audit、permission/review lock、圖片PNG/JPEG <=10 MiB／64..8192、storage compensation均已固定。
- Active custom遭generic delete固定409 `PART_PREVIEW_ACTIVE_ASSET`；先reset／replace。舊asset不被隱式刪除，restore不重新指定。
- Phase 2原子將Drawing-only `preview3dByRowKey`收斂為neutral `previewByRowKey`；Part list/detail只用同一resolver/projection，query固定增量<=4、list/detail總上限<=14，2C exit由SQLite／PostgreSQL runner量測。
- Exact data/image：SQLite同marker＋PostgreSQL `046_part_preview_settings.sql`，DB trigger守company/custom pointer/active delete；direct pinned `sharp@0.35.3`正規化single PNG/JPEG。`part_preview_image`是dedicated route保留write category，generic附件POST不得寫。
- Capability固定default-off `PDM_PART_PREVIEW_V1`且依賴existing gallery/unified Part flags；rollback保留settings／assets／audit／receipts，不做destructive down migration。

Implementation facts：Human、engineering與local implementation blocker皆為0；`ADR-PDM-PART-PREVIEW-AUTHORITY-001`已Accepted。Schema 046／SQLite marker、image normalization、setting owner、best-available resolver、idempotent mutations、delete guard、neutral DTO、shared components與三支runner均已實作。Local evidence為contract 28/28、SQLite 30/30、Chromium 112 checks；A0005-P01四viewport顯示`研發預覽 · A0005-M01 · 0.1`；DEV-087/088 focused regressions與isolated build 126/126先前PASS；Part list 0/1/20/50 statements=2/7/7/7、detail=13。

Execution boundary：Phase 1／2本機RD已完成；PostgreSQL provider runner因缺safe disposable shadow為BLOCKED，不能宣稱full multi-provider QA或activation ready。Capability維持default off；production migration、deploy、release、stage/commit/merge/PR仍需獨立明確授權。

### DEV-PDM-SW-NATIVE-PREVIEW-WORKER-001

Status: `RD Implementation Complete / DEV-056 Phase 1E Local E2E Verified / P0 / Local Only / Production Release Gated`。舊auto-orchestration與Windows Shell `.SLDPRT` evidence只保留為partial baseline；A0002 `.SLDDRW`已完成UI-only credential hot apply、PNG kind一致、獨立renderer heartbeat與unified detail recovery，receipt與三viewport browser evidence已入庫。

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-solidworks-preview-derivatives.md`
3. `.ai-doc/decisions/ADR-PDM-SW-NATIVE-PREVIEW-WORKER-001-windows-worker-derivative-boundary.md`
4. `.ai-doc/qa/qa-pdm-sw-native-preview-worker-validation-plan-2026-07-06.md`
5. Related settings secret context: `.ai-doc/specs/SPEC-PDM-SETTINGS-CENTER-001-system-settings-center-secret-lifecycle.md`, `.ai-doc/decisions/ADR-PDM-SETTINGS-CENTER-001-settings-center-secret-governance.md`
6. Implemented local Phase 1 surfaces: `db/schema.sql`, `db/postgres/001_initial_schema.sql`, `db/postgres/002_supabase_rls_plan.sql`, `src/lib/preview-derivatives.ts`, `src/lib/master-attachments-async.ts`, attachment routes under `src/app/api/numbering/drawings/[drawingNumber]/attachments/` and `src/app/api/parts/[partNumber]/attachments/`, `src/app/api/preview-jobs/*`, `src/app/api/preview-workers/heartbeat/route.ts`, `src/components/master-attachment-panel.tsx`, `scripts/run-solidworks-document-manager-preview-worker.mjs`, `scripts/qc-dev-056-2d-preview-e2e.mjs`, `scripts/qc-dev-056-2d-preview-browser.mjs`, `scripts/qc-pdm-sw-native-preview-worker.mjs`, `scripts/qc-pdm-sw-native-preview-redaction.mjs`, `scripts/qc-master-attachments.mjs`
7. Related native CAD evidence context: `scripts/probe-document-manager-extractor.mjs`, `scripts/document-manager-report-utils.mjs`, `DEV-CAD-001` external evidence row in `.ai-doc/dev_task.md`

Human decisions:

- Users need SolidWorks native attachment previews similar to Windows File Explorer.
- Phase 1 target is `.SLDPRT/.SLDASM/.SLDDRW -> PNG`.
- Phase 2 target is `.SLDDRW -> PDF`.
- Browser must display generated derivatives; it must not parse native SW files directly.
- The existing SolidWorks API key setting is only a prerequisite, not preview generation by itself.

Target behavior:

- Native source attachments enqueue preview jobs.
- A trusted Windows worker generates PNG/PDF derivatives and returns redacted evidence.
- Derivatives are tied to exact source content hash and become stale when source changes.
- Preview cards show generated PNG/PDF before falling back to PDF/image/Drive/source placeholder.
- Failed/skipped preview generation shows a next action and retry/settings recovery path.

Implementation / authorization boundary:

- Prior Phase 1 PDM pipeline evidence verifies a fake local PNG worker plus a real Windows Shell worker for `.SLDPRT`; it remains partial baseline context.
- Current Phase 1E receipt proves the persistent Document Manager worker resolves the UI-activated DPAPI/GSM exact version, claims `native_thumbnail_png`, produces a current-hash A0002 `.SLDDRW` PNG and updates the unified workspace automatically.
- Stop if RD needs browser access to secrets/native CAD tooling, plaintext secret persistence, synchronous COM/eDrawings/SolidWorks calls inside Next.js request handlers, release-blocking preview policy, direct data repair/deletion or production deploy.
- Local controlled Document Manager worker execution is authorized for Phase 1E evidence；Phase 2 `.SLDDRW -> PDF`, Phase 3 interactive 3D, production worker deployment, production migration/cutover and historical backfill remain unauthorized.

Verification evidence:

- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm.cmd run qc:pdm-sw-native-preview-worker`: passed 90/90.
- `npm.cmd run qc:pdm-sw-native-preview-redaction`: passed 68/68.
- `npm.cmd run qc:master-attachments`: passed 101/101.
- `npm.cmd run qc:pdm-settings-center-secret-lifecycle`: passed 22/22.
- `npm.cmd run qc:supabase-secret-boundary`: passed 15/15.
- `npm.cmd run qc:db-provider-contract`: passed 35/35.
- `npm.cmd run qc:db-provider-postgres`: passed 9/9.
- `npm.cmd run qc:pdm-shared-3d-ma-baseline`: passed 20/20.
- `npm.cmd run dev:local:check`: passed; local URL `http://127.0.0.1:3000/`.
- API worker smoke: `D-0007-MA1.SLDPRT` succeeds through `qc-windows-shell-worker` and creates real derivative `4fde352c-eb3c-416e-bcdd-3ccf1fec6640`.
- API worker smoke: `D-0007-MA1.SLDDRW` fails cleanly with the redacted blank-output message because this workstation's Shell provider returns a low-information thumbnail.
- Browser smoke: screenshot `output/playwright/master-attachment-preview/d0007-3d-ready-2d-key-missing-compact.png` shows real 3D preview, compact 2D failed/retry state, and no fake preview display.

DEV-056 Phase 1E local completion receipt (2026-08-19):

- `npm.cmd run qc:dev-056:2d-preview-e2e`: `18/18`; `npm.cmd run qc:dev-056:2d-preview-browser`: desktop/tablet/phone `PASS`; `npm.cmd run qc:dev-035:completion-gate`: `PASS`.
- A0002 `.SLDDRW` source bytes/hash preserved; dedicated worker claim/completion, secure version 3 acknowledgement, ready 640×480 current-hash PNG and no-stuck-processing browser state are recorded under `output/qa/dev-056-2d-preview/20260819132108/` and `output/qa/dev-056-2d-preview/20260819133305-browser/`.
- Temporary worker process was stopped after evidence capture; existing 3000 runtime was preserved. Production deploy/release/migration remains separately gated.

### DEV-PDM-SETTINGS-CENTER-001

Status: Generic lifecycle implemented / verification passed locally. Supabase provider authority superseded by `DEV-058`.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-GCP-SECRET-MANAGER-001-solidworks-worker-credential.md`
3. `.ai-doc/qa/qa-pdm-gcp-secret-manager-solidworks-worker-validation-plan-2026-08-07.md`
4. Historical generic lifecycle context: `.ai-doc/specs/SPEC-PDM-SETTINGS-CENTER-001-system-settings-center-secret-lifecycle.md`, `.ai-doc/decisions/ADR-PDM-SETTINGS-CENTER-001-settings-center-secret-governance.md`, `.ai-doc/qa/qa-pdm-settings-center-secret-lifecycle-validation-plan-2026-07-06.md`
5. Existing and new settings implementation: `src/app/settings/page.tsx`, `src/app/settings/integrations/page.tsx`, `src/app/settings/security/page.tsx`, `src/app/settings/workflow/page.tsx`, `src/app/settings/system/page.tsx`, `src/app/api/settings/route.ts`, `src/app/api/settings/secrets/`, `src/lib/settings-secret-lifecycle.ts`, `src/lib/repositories/settings-secret-async-repository.ts`, `src/lib/system-settings-async.ts`, `src/lib/repositories/system-settings-async-repository.ts`
6. Current platform authority: `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`, `.ai-doc/specs/SPEC-PDM-ERP-GOOGLE-CLOUDSQL-002-five-year-platform-ontology-roadmap.md`
7. CAD blocker context: `DEV-CAD-001` external evidence row in `.ai-doc/dev_task.md`

Human decisions:

- `/settings` becomes a settings center work queue with five management areas.
- Google Secret Manager stores secret material; Cloud SQL stores metadata and exact version references only.
- PDM backend APIs operate Secret Manager through runtime identity; browser/frontend never accesses it directly.
- Google Workspace is account/Drive source; PDM remains role and approval authority.
- High-risk settings require draft, test and Admin activation.
- Visibility is classified by setting type; Manager/Reviewer can see selected redacted status only.
- First implementation slice is SolidWorks secret lifecycle.

Target behavior:

- Admin can enter a SolidWorks/CAD-reader secret once and only see masked/fingerprint status afterward.
- Backend adds a version to a pre-provisioned Google secret and keeps only exact version reference, status and test evidence metadata in Cloud SQL.
- Failed or untested drafts cannot be activated.
- `/settings` overview tells Admin what to do next for missing, test-failed, pending-activation and healthy settings.
- Existing Google Drive settings remain operational until deliberately migrated.

Authorization boundary:

- Historical Phase 1 local lifecycle implementation is complete using `local_test_double`; DEV-058 provider implementation has not started.
- Local Google provider/schema/lifecycle/broker/QC work is executable under `DEV-058`; live Secret Manager/IAM, deploy, production migration and native worker proof remain release-gated.
- Stop if RD needs plaintext storage, browser Secret Manager access, Google credential delivery to the Windows worker, broad Admin/destroy permission or Google Workspace direct PDM role authority.

### DEV-PDM-GCP-SECRET-MANAGER-SW-WORKER-001

Status: `RD Implementation Ready / Human Confirmed / RD Not Started / Production Release Gated`.

Read:

1. `.ai-doc/dev_task.md` (`DEV-058` only)
2. `.ai-doc/specs/SPEC-PDM-GCP-SECRET-MANAGER-001-solidworks-worker-credential.md`
3. `.ai-doc/qa/qa-pdm-gcp-secret-manager-solidworks-worker-validation-plan-2026-08-07.md`
4. `.ai-doc/decisions/ADR-PDM-ERP-PLATFORM-002-google-taiwan-cloud-sql-production.md`
5. Existing implementation boundaries: `src/lib/settings-secret-lifecycle.ts`, `src/lib/repositories/settings-secret-async-repository.ts`, `src/app/api/settings/secrets/`, `src/app/api/preview-workers/solidworks-document-manager-key/route.ts`, `scripts/run-solidworks-document-manager-preview-worker.mjs`, `db/schema.sql`, `db/postgres/001_initial_schema.sql`

Execution boundary:

- Implement local provider/schema/lifecycle/broker/readiness/QC Phase 1A～1D only.
- Keep Cloud SQL metadata-only, pin exact Secret Manager versions and keep the Windows worker free of Google service-account keys.
- Live secret/IAM/Terraform, deploy, production migration, real `.SLDDRW` evidence and release remain under `DEV-032` / deployment release gate.

### DEV-PDM-SHARED-3D-MA-BASELINE-001

Status: Implemented / verification passed locally. Production deploy/migration, direct data repair/deletion, CAD/OCR extraction and production cutover remain gated.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SHARED-3D-MA-BASELINE-001-root-model-and-manufacturing-baseline.md`
3. `.ai-doc/decisions/ADR-PDM-SHARED-3D-MA-BASELINE-001-root-shared-model-and-manufacturing-baseline.md`
4. `.ai-doc/qa/qa-pdm-shared-3d-ma-baseline-validation-plan-2026-07-06.md`
5. Related drawing package model: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-PACKAGE-002-first-class-attachment-package-model.md`
6. Related drawing revision package flow: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md`
7. Related drawing/part workbench ownership: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
8. Related release lifecycle sync: `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
9. Implemented surfaces: `db/schema.sql`, `db/postgres/001_initial_schema.sql`, `db/postgres/002_supabase_rls_plan.sql`, `src/lib/db.ts`, `src/lib/shared-3d-baseline.ts`, `src/lib/repositories/shared-3d-baseline-async-repository.ts`, `src/lib/submission-release-workflow.ts`, shared model / model-basis / manufacturing baseline API routes, `src/lib/repositories/master-attachment-async-repository.ts`, `src/lib/repositories/master-attachment-repository.ts`, `src/components/master-attachment-panel.tsx`, `src/app/parts/page.tsx`, `scripts/qc-pdm-shared-3d-ma-baseline.mjs`, `package.json`.

Human decisions:

- Shared 3D belongs at part/root level, not under one MA drawing.
- Part/root search remains dynamic navigation.
- Manufacturing baseline is a formal frozen evidence object that locks shared 3D hash/model version and MA drawing package revisions.
- MA drawing release requires shared model link or reviewed `2D-only / no 3D impact` exception.

Target behavior:

- Part/root detail has shared 3D model version evidence and hash reuse guidance.
- MA drawing revision package shows linked shared 3D or reviewed 2D-only exception.
- Manufacturing baseline freezes exact shared 3D and MA package ids and is immutable after release.
- Baseline resolver prevents silent omission of required MA drawings.
- Shared model hash/revision conflicts are deterministic and review-gated.
- Model impact analysis lists MA drawings and baselines that use an older model version.

Authorization boundary:

- Local non-production implementation is complete and verified.
- Production deploy/migration, direct data repair/deletion, CAD/OCR extraction, forced part/BOM/FFF rule changes, production cutover and using one MA drawing as the shared 3D owner remain not authorized.
- Handoff/download baseline automation and historical migration dry-run are future gated work.

Evidence:

- `npx.cmd tsc --noEmit --pretty false` passed.
- `npm.cmd run lint -- --quiet` passed.
- `npm.cmd run qc:pdm-shared-3d-ma-baseline` passed 20/20.
- `npm.cmd run qc:pdm-drawing-revision-package-model` passed 59/59.
- `npm.cmd run qc:pdm-change-control` passed 61/61.
- `npm.cmd run qc:db-provider-contract` passed 35/35.
- `npm.cmd run qc:db-provider-postgres` passed 9/9.
- `npm.cmd run qc:supabase-current-change-impact` passed 15/15.
- Browser smoke passed on `http://localhost:3000/parts` with screenshot `output/playwright/shared-3d-ma-baseline/parts-shared-3d-baseline-desktop.png`.

### DEV-PDM-NEXT-STEP-UX-001

Status: Implemented / verification passed locally for Phase 1. Scanner/checklist hardening and production release are not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`
3. Existing status vocabulary context: `.ai-doc/specs/SPEC-PDM-STATUS-UX-001-unified-chinese-status-display.md`
4. Existing lifecycle UX context: `.ai-doc/specs/SPEC-UX-RD-LIFECYCLE-001-object-status-repair.md`
5. Existing platform routing context: `.ai-doc/specs/SPEC-UX-PLATFORM-001-multi-role-pdm-platform-ux.md`
6. Current Phase 1 surfaces: `src/components/dashboard.tsx`, `src/lib/status-display.ts`, `src/components/next-step-state.tsx`, `src/components/lifecycle-ux.tsx`, `src/app/numbering/revisions/page.tsx`, `src/app/numbering/dvt/page.tsx`, `src/app/submissions/[id]/page.tsx`, `src/app/handoff/page.tsx`, `src/app/numbering/search/page.tsx`, `src/app/parts/page.tsx`, `src/components/number-state-workspace.tsx`, `src/components/master-attachment-panel.tsx`, `src/app/numbering/reports/page.tsx`.

Human decisions:

- Normal user UI must answer `那我現在要幹嘛`.
- Correct next action can be `不用處理`, but it must be explicit.
- Main UI copy must not lead with raw backend code, SQL, HTTP status, enum names, internal IDs or audit detail.
- High-risk states must show responsible role and recovery path.
- Technical detail belongs in secondary details/debug/audit, not the primary answer.

Target behavior:

- Blockers, empty states, disabled actions, failure alerts and detail-page error states start with the user's next action.
- The first CTA matches the recommended next action.
- Terminal states do not invite unavailable actions.
- Recoverable states show owner and route.

Authorization boundary:

- Phase 0 documentation is complete.
- Phase 1 local UI implementation is complete and locally verified.
- Phase 2 scanner/checklist requires explicit authorization.
- Phase 3 production release requires release/deploy approval.
- Stop for PM/ADR if implementation needs DB/API/permission/state-machine changes, production deploy, direct data repair or historical cleanup.

Evidence:

- `npx.cmd tsc --noEmit --pretty false` passed.
- `npm.cmd run lint -- --quiet` passed.
- `npm.cmd run qc:pdm-status-ui-vocabulary` passed 44/44.
- `npm.cmd run qc:pdm-numbering-search-ui` passed 28/28.
- `npm.cmd run qc:pdm-numbering-dvt-ui` passed 24/24.
- `npm.cmd run qc:pdm-numbering-report-center-ui` passed 22/22.
- `npm.cmd run qc:master-attachments` passed 93/93.
- `npm.cmd run qc:pdm-drawing-submission-ui-operation` passed 14/14.
- `npm.cmd run dev:local:check` passed.
- `npm.cmd run build` was blocked by the intentional local-dev guard because AI_PDM was listening on port 3000; no bypass was used.

### DEV-PDM-STATUS-UX-001

Status: Implemented / verification passed locally for Phase 1. Remaining Phase 2 hardening, DB enum/schema rename, production deploy, production migration, audit payload migration and historical data repair are not authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-STATUS-UX-001-unified-chinese-status-display.md`
3. Existing UI vocabulary authority: `.ai-doc/decisions/ADR-PDM-LIFECYCLE-ACTIONS-001-ui-vocabulary-and-backend-lifecycle.md`
4. Existing object lifecycle UX context: `.ai-doc/specs/SPEC-UX-RD-LIFECYCLE-001-object-status-repair.md`
5. Implemented surfaces include: `src/lib/status-display.ts`, `src/components/status-help-popover.tsx`, `src/components/lifecycle-ux.tsx`, `src/components/dashboard.tsx`, `src/components/dashboard/layout-parts.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `src/app/parts/page.tsx`, `src/components/number-state-workspace.tsx`, `src/app/submissions/[id]/page.tsx`, `src/app/upload/page.tsx`, `src/app/bom/workbench/page.tsx`, `src/app/numbering/tasks/page.tsx`, `src/app/numbering/approvals/page.tsx`, `src/app/numbering/reports/page.tsx`, `src/app/settings/page.tsx`, `scripts/qc-pdm-status-ui-vocabulary.mjs`, `package.json`.

Human decisions:

- UI layer must display user-understandable Traditional Chinese status wording only.
- Backend raw status codes may remain in DB/API/audit/debug; normal user UI must not expose them.
- `Released` object status is displayed as `已發布` in normal UI.
- Every table with a status column must add a unified `?` help button in the status column header.
- The status help popover closes on `ESC` and outside click, and must not trigger sort, filter, row selection or navigation.

Target behavior:

- Status badges, filters, table cells, blockers and visible errors use the central status dictionary.
- Status help content is generated from the same dictionary as the visible status label.
- Unknown status fails closed to `未分類狀態` or `異常`; it does not show the raw enum to normal users.

Authorization boundary:

- Phase 1 is implemented and locally verified.
- Remaining Phase 2 hardening/scanner expansion is RD Contract Ready only and requires explicit authorization.
- No DB enum/schema rename, production deploy, production migration, audit payload migration or historical data repair is authorized.

Evidence:

- `npm run qc:pdm-status-ui-vocabulary` passed 44/44.
- `npx tsc --noEmit --pretty false` passed.
- `npm run lint` passed.
- `npm run build` passed.
- Browser UI evidence passed on `/settings`; screenshot `output/playwright/status-ui/settings-status-help-open.png`.
- `npm run dev:local:check` passed after local 3000 restart.

### DEV-PDM-STATUS-UX-002

Status: Implemented / verification passed locally for Phase 1. Phase 2 scanner hardening/checklist remains RD Contract Ready / Not Authorized.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-STATUS-UX-002-status-context-disambiguation.md`
3. `.ai-doc/qa/qa-pdm-status-context-disambiguation-validation-plan-2026-07-07.md`
4. Parent context: `.ai-doc/specs/SPEC-PDM-STATUS-UX-001-unified-chinese-status-display.md`, `.ai-doc/specs/SPEC-PDM-NEXT-STEP-UX-001-actionable-state-guidance.md`
5. Implemented surfaces: `src/lib/status-display.ts`, `src/components/status-help-popover.tsx`, `src/app/numbering/tasks/page.tsx`, `src/app/settings/page.tsx`, `src/app/numbering/reports/page.tsx`, `src/app/numbering/approvals/page.tsx`, `src/app/bom/workbench/page.tsx`, `src/components/number-state-workspace.tsx`, `src/app/parts/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `scripts/qc-pdm-status-ui-vocabulary.mjs`.

Human-confirmed problem:

- The UI should explain task-specific status, not full raw enum lists.
- `?` help must match the column's real status context.
- Mixed columns must be named or grouped so users do not mistake phase/cost/warning chips for the same status.
- Raw DB/API/audit statuses remain unchanged.

Implementation / authorization boundary:

- Phase 1 is implemented and locally verified.
- Phase 2 scanner hardening is RD Contract Ready / Not Authorized.
- Stop if DB/API/schema migration, lifecycle semantic changes, production deploy, historical repair or direct data mutation are needed.

Verification evidence:

- `npx.cmd tsc --noEmit --pretty false`: passed.
- `npm.cmd run lint -- --quiet`: passed.
- `npm.cmd run qc:pdm-status-ui-vocabulary`: passed 81/81.
- Browser status-context checks: passed 73/73 for tasks/imports/settings/reports/approvals.
- Browser DVT status-context check with QC-owned temporary fixture: passed 11/11.
- Browser 390px task status popover sanity: passed 4/4.
- Screenshots: `output/playwright/status-context-disambiguation/`.
- `npm.cmd run dev:local:check`: passed.

### DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002

Status: Implemented / verification passed locally for Phase 1; Phase 2+ RD Contract Ready. Production deploy, production migration, direct DB cleanup, historical data repair and data deletion remain unapproved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
3. Phase 1 QA plan: `.ai-doc/qa/qa-pdm-drawing-submission-workbench-recovery-validation-plan-2026-07-02.md`
4. Background/amended spec: `.ai-doc/specs/SPEC-PDM-SUBMISSION-CONFLICT-001-duplicate-active-submission.md`
5. Background/amended spec: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
6. Existing ADR authority with amendment note: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
7. Current / expected implementation surfaces: `db/schema.sql`, `src/lib/db.ts`, `src/lib/types.ts`, `src/lib/drawing-submission-workbench.ts`, `src/lib/submission-release-workflow.ts`, `src/lib/submission-status-async.ts`, `src/lib/repositories/submission-status-async-repository.ts`, `src/lib/repositories/submission-write-async-repository.ts`, `src/app/api/submissions/[id]/approve/route.ts`, `src/app/api/submissions/[id]/cancel/route.ts`, `src/app/api/submissions/[id]/retry-release/route.ts`, `src/app/api/submissions/[id]/return-for-correction/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-workbench/route.ts`, `src/app/numbering/submissions/drawings/[drawingNumber]/page.tsx`, `src/app/upload/page.tsx`, `src/app/submissions/[id]/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/search/page.tsx`, `src/components/dashboard.tsx`, `scripts/qc-pdm-drawing-submission-workbench-recovery.mjs`, `scripts/qc-pdm-drawing-submission-workbench-mutation.mjs`, `package.json`.

Human decisions:

- 送審入口保留在圖號 / 圖料工作台；工作台可獨立成 `/drawings/[drawingNumber]/submission-workbench`.
- Same-revision records are status-classified: in-progress, release incomplete, released/obsolete locked, and non-blocking history.
- Pending can be cancelled by submitter, R&D Manager or Admin and becomes `Cancelled`.
- ReleaseFailed UI language is `發行未完成`; unresolved ReleaseFailed blocks and must be handled by R&D Manager/Admin.
- ReleaseFailed can be retried or returned for correction; returned correction creates a linked new working submission.
- Successful linked release resolves the old ReleaseFailed, which no longer blocks or appears in main todo.
- All UI blocker/action copy must be user-understandable Traditional Chinese.

Phase 1 scope:

- New workbench route and module CTA target.
- Status-specific same-revision blocker classification.
- Pending cancellation.
- ReleaseFailed retry and return-for-correction.
- Resolved ReleaseFailed relation and de-noising.
- Focused QC and browser evidence.

Current Phase 1 continuation notes:

- Treat Phase 1 as implemented / verification passed locally. Continue only for APP validation feedback or explicitly authorized future phase work.
- Continue from `.ai-doc/dev_task.md` entry `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002`, especially the `Current local implementation status` subsection.
- No Phase 1 local gate remains. Do not start Phase 2+ unless the user explicitly authorizes it.
- Keep all UI copy in user-understandable Traditional Chinese; normal UI must not expose raw internal codes or SQL/constraint errors.

Out of scope for Phase 1:

- Master-data completion/writeback.
- Attachment upload/writeback.
- Collaborative editing.
- Full dashboard/todo refactor.
- Full history/reporting.
- Production deploy/migration or data cleanup.

Phase 2+ RD handoff continuity:

- Phase 2: master-data completion/writeback in the workbench through owner APIs, drawing attachment upload to the attachment library, writeback summary, save-and-submit ordering, stale-version protection, and immutable snapshot after writeback.
- Phase 3: collaboration toggle, invited same-company collaborators, per-field owner-domain permissions, operational edit history, automatic collaboration close, and dashboard/todo de-noising for resolved ReleaseFailed and non-actionable history.
- Phase 4: compatibility cleanup, production migration/cutover and historical repair are parked behind a release gate.
- All Phase 2+ handoff contracts include scope, out of scope, implementation/data/API/permission/state-machine impact, dependencies, entry conditions, acceptance, QA/QC gate, stop conditions, evidence required, deferred decisions and recovery conditions.
- Section 4.5 of the spec records the latest All-Phase Gate closure: Phase 1 is the only authorized implementation scope; Phase 2 and Phase 3 are RD Contract Ready only; Phase 4 is parked behind release gate approval.
- Required read for Phase 2+: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md` Sections 4.1-4.5 and `.ai-doc/dev_task.md` entry `DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-002-P2P`. The P2P row now carries the `dev-pm` executable schema fields for future scope, out-of-scope, implementation contract, acceptance, stop conditions, evidence and re-entry triggers; it is still documentation-only until explicitly authorized.

### DEV-PDM-DRAWING-SUBMISSION-WORKBENCH-003

Status: Implemented / verification passed locally. Continue only for APP validation feedback or separately authorized future work.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-003-ui-self-recovery.md`
3. Current UI real-operation QA plan: `.ai-doc/qa/qa-pdm-drawing-submission-ui-real-operation-validation-plan-2026-07-02.md`
4. Legacy partial UI regression QA plan: `.ai-doc/qa/qa-pdm-drawing-submission-ui-operation-validation-plan-2026-07-02.md`
5. Parent recovery spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
6. Parent review-only spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
7. Parent data-ownership spec: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
8. Implemented surfaces: `src/app/upload/page.tsx`, `src/app/submissions/[id]/page.tsx`, `src/lib/drawing-submission-workbench.ts`, `src/lib/repositories/submission-status-async-repository.ts`, `src/app/api/submissions/[id]/return-for-correction/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/attachments/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-workbench/route.ts`, `scripts/qc-pdm-drawing-submission-ui-self-recovery.mjs`, `scripts/qc-pdm-drawing-submission-ui-operation-scenarios.mjs`, `package.json`.

Human decisions:

- D-0014-like release-incomplete failures must become UI-solvable.
- UI must show conflict filename, conflicting formal record and next action in Traditional Chinese.
- The workbench may organize drawing-owned attachments and create corrected submission packages, but must not overwrite released evidence or weaken release guards.
- `return-for-correction` must not blindly copy the old failed package when the problem is bad attachments.

Implemented scope:

- Release-incomplete recovery panel.
- Attachment organizer with upload/soft-delete/select.
- Server-side release preflight for selected attachments.
- Selected-attachment confirmation before creating a corrected Pending submission.
- Same-revision workflow map, formal-record lock state and role-aware CTAs.
- Submission-detail link back to the workbench for attachment/filename recovery.
- Focused QC command: `npm run qc:pdm-drawing-submission-ui-self-recovery`.
- UI real-operation QA baseline: `.ai-doc/qa/qa-pdm-drawing-submission-ui-real-operation-validation-plan-2026-07-02.md` defines the current 26-case browser UI matrix. This supersedes the ambiguous 14/28-case planning split for future QC closure.
- Legacy UI-only operation QC command: `npm run qc:pdm-drawing-submission-ui-operation`; latest local run passed 14/14 and writes `output/playwright/ui-operation-scenarios/pdm-drawing-submission-ui-operation-report.md`. Treat this as partial regression evidence, not full 26-case UI closure.
  - Clean database continuation note: the QC runner now bootstraps a minimal QC-owned `D-QC-SUBMIT-MA1` fixture only when absent, records fixture setup in the report, treats setup as prerequisite data rather than UI evidence, and removes QC-owned fixture rows/files after browser evidence is captured. Historical D-0014 data is not a required executable fixture.

Remaining high-risk boundaries:

- No production deploy/migration, direct DB cleanup, historical repair, data deletion or released-file overwrite.
- No collaboration/dashboard later phases or Google Drive production file movement without separate authorization.

### DEV-PDM-DRAWING-REVISION-SUBMISSION-001

Status: Implemented / verification passed locally for Phase 1, Phase 2, Phase 3 and Phase 4. Phase 1 includes 2026-07-05 APP feedback that prior-revision attachments must not pollute the primary new-revision work area. Phase 2 implements multi-file revision package intake, extension-based role correction, warning-only completeness and reviewer warning parity. Phase 3 implements out-of-order revision acceptance, duplicate formal same-revision blocking, deterministic latest/history recomputation and latest-only first-level grouping. Phase 4 implements the first-class revision attachment package model with stable `packageId`, package files, Released-core immutability, supplement request/approval, approved supplement `補件` tagging and migration dry-run reporting. Phase 5 CAD/OCR extraction assistance, Phase 6 production/historical classification, production deploy, production migration/cutover, direct data repair, forced part/BOM revision and dedicated mobile-phone UI are not authorized. Phones use the desktop/default surface.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-SUBMISSION-001-controlled-revision-package.md`
3. Phase 4 first-class package model: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-PACKAGE-002-first-class-attachment-package-model.md`
4. Phase 4 ADR: `.ai-doc/decisions/ADR-PDM-DRAWING-REVISION-PACKAGE-001-first-class-package-and-supplement.md`
5. Phase 4 QA plan: `.ai-doc/qa/qa-pdm-drawing-revision-package-model-validation-plan-2026-07-06.md`
6. `.ai-doc/qa/qa-pdm-drawing-revision-submission-validation-plan-2026-07-03.md`
7. Parent change-control spec: `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`
8. Parent drawing revision UX spec: `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`
9. Parent drawing submission workbench spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
10. UI self-recovery/attachment organizer context: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-003-ui-self-recovery.md`
11. Implemented surfaces: `src/app/numbering/revisions/page.tsx`, `src/lib/revision-policy.ts`, `src/lib/drawing-revision-workbench.ts`, `src/lib/pdm-change-control-domain.ts`, `src/lib/drawing-submission-workbench.ts`, `src/lib/submission-release-workflow.ts`, `src/lib/repositories/submission-status-async-repository.ts`, `src/lib/repositories/submission-repository.ts`, `src/app/api/submissions/[id]/approve/route.ts`, `src/app/api/submissions/[id]/retry-release/route.ts`, `src/components/master-attachment-panel.tsx`, `src/app/api/numbering/drawing-revisions/submissions/route.ts`, `src/app/api/numbering/drawing-revisions/fff-assessments/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-workbench/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `scripts/qc-pdm-change-control.mjs`, `src/app/upload/page.tsx`.

Human-confirmed problem:

- A drawing revision may advance from `0.1` to `0.2` while part number and BOM remain unchanged.
- An attachment-library file labelled `0.2` is not a formal drawing revision by itself.
- Formal drawing revision needs selected drawing files, FFF judgement, Pending submission package, reviewer confirmation and release/audit evidence.
- 2026-07-05 Phase 2 decision: a drawing revision upload is a multi-file `版次檔案包`; file category is auto-classified by extension with inline correction; completeness checks are warning-only after at least one valid file exists; the review page/drawer must show the same warnings before approval/rejection.
- 2026-07-05 Phase 3 decision: all revisions may be entered and approved in any order; the system suggests the next likely revision, prevents duplicate formal same drawing + same revision records, computes latest by revision order and moves non-latest approved revisions to history.
- 2026-07-06 Phase 4 decision: the package must become a first-class model with stable `packageId`; Released package core evidence is immutable; supplements are approved child records; approved supplements display in the same attachment list with `補件` tag/icon; ambiguous migration records are reported in IDE/Codex dry-run output, not product UI.

Target behavior:

- `/numbering/revisions` must include a `新版圖面` step.
- The primary `新版圖面` selectable list must show only files matching the intended revision; prior/other-revision files stay traceable in a default-collapsed read-only reference area with no checkbox.
- Attachment upload success must clarify the file is source/staging until included in the revision submission package.
- Formal action is `建立圖面進版送審`.
- The package creation flow links `drawing_revision_fff_assessments.submission_id` to the created Pending submission.
- No-impact path keeps part/BOM unchanged and requires reviewer BOM no-revision confirmation.
- Confirmed-impact path keeps existing replacement draft and drawing part-number match guards.
- Phase 2 implemented target: multi-file package upload, role auto-classification, category correction, warning-only submitter guidance and reviewer warning parity.
- Phase 3 implemented target: lower/skipped revisions can be approved after newer revisions exist; lower backfilled revisions become formal history and do not replace the current latest; higher revisions become latest; first-level views show latest only with older approved revisions in history.
- Phase 4 implemented target: package operations use `packageId`; same drawing + revision duplicate Released package is blocked; Released core files are immutable; late files use supplement request/approval; approved supplements are shown with `補件` marking.

Authorization boundary:

- Phase 1 implementation was authorized by the user's 2026-07-03 `執行開發` instruction and is complete locally.
- Phase 2 multi-file package intake was authorized by the user's 2026-07-05 `執行開發` instruction and is complete locally.
- Phase 3 out-of-order revision acceptance and latest/history view is implemented and locally verified.
- Phase 4 first-class package model is implemented / verification passed locally.
- Phase 5 CAD/OCR extraction assistance and Phase 6 production/historical classification are captured but not authorized.
- Production deploy, production migration/cutover, direct DB mutation against existing user data, historical repair, data deletion, CAD/OCR dependency, optional-warning hard-blocking, strict chronological approval, duplicate formal same-revision records, forced part/BOM revision or dedicated mobile-phone UI remain unauthorized after the Phase 4 local implementation.

Verification evidence:

- `npx tsc --noEmit --pretty false`: passed.
- `npm run lint -- --quiet`: passed on 2026-07-05 APP feedback fix.
- `npm run qc:pdm-change-control`: passed 61/61 after Phase 3 implementation, including lower-after-newer history, higher-as-latest, duplicate same-revision guard and static chronological-blocker removal checks.
- `npm run qc:pdm-drawing-submission-review-only`: passed 14/14.
- `npm run qc:pdm-drawing-submission-workbench-mutation`: passed 33/33.
- Playwright mock browser evidence passed on 2026-07-05 for target revision `0.2` with only prior `0.1` attachment at 1440x900 plus optional 390x844 sanity; screenshots are under `output/playwright/drawing-revision-reference-filter/`.
- Phase 2 Playwright smoke passed for multi-file package submitter guidance and reviewer warning parity. Evidence screenshots: `output/playwright/drawing-revision-package-p2/revision-package-submit-desktop.png`, `output/playwright/drawing-revision-package-p2/submission-review-warning-desktop.png`; `output/playwright/drawing-revision-package-p2/revision-package-submit-mobile.png` is optional viewport sanity only, not mobile support evidence.
- Local page smoke: `/numbering/revisions` returned HTTP 200 from the existing dev server.
- Protected API smoke: unauthenticated `/api/numbering/drawings/D-0007-MA1/submission-workbench?revision=0.2` returned HTTP 401 `需要登入`.
- `npm run build` was not run because the local-dev guard refused to clean `.next` while AI_PDM was already listening on port 3000.
- Phase 4 local implementation evidence: `.ai-doc/specs/SPEC-PDM-DRAWING-REVISION-PACKAGE-002-first-class-attachment-package-model.md`, ADR, QA plan, package schema files, package domain/repository/API integration, `src/components/master-attachment-panel.tsx` supplement UI integration, `scripts/qc-pdm-drawing-revision-package-model.mjs`, `npm.cmd run qc:pdm-drawing-revision-package-model` 59/59, `npm.cmd run qc:pdm-change-control` 61/61, `npx.cmd tsc --noEmit --pretty false`, `npm.cmd run lint -- --quiet` and `npm.cmd run db:init`.

Required future evidence for future changes:

- `npx.cmd tsc --noEmit --pretty false`
- `npm.cmd run lint`
- `npm.cmd run build`
- `npm.cmd run qc:pdm-change-control`
- `npm.cmd run qc:pdm-drawing-submission-workbench-recovery`
- `npm.cmd run qc:pdm-drawing-submission-review-only`
- Focused QC if added: `npm.cmd run qc:pdm-drawing-revision-submission`
- Phase 4 focused QC: `npm.cmd run qc:pdm-drawing-revision-package-model` passed 59/59.
- Browser/API/DB evidence proving Pending submission and FFF assessment linkage, no-impact part/BOM unchanged state and reviewer BOM no-revision confirmation.
- Remaining recommended Phase 4 APP evidence: browser/API/migration evidence proving packageId operations, duplicate Released package guard, Released-core immutability, supplement approval/tagging and migration dry-run ambiguity reporting on real or seeded data.
- Phase 2 regression evidence if touched: multi-file package upload, category auto-classification, inline correction persistence, warning-only submit behavior, reviewer warning parity and shared warning-code evidence.
- Phase 3 evidence in this local pass: approve lower-after-newer into history, approve higher-as-latest, duplicate same-revision block, latest/history UI static guard and static/API proof that chronological order conflict no longer blocks approval. Manual browser evidence for every operational consumer remains recommended for APP validation.

### DEV-PDM-RELEASE-MASTER-STATUS-SYNC-001

Status: Phase 1 implemented / verification passed locally. Historical repair and production work require explicit authorization.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-RELEASE-MASTER-STATUS-SYNC-001-submission-release-master-lifecycle.md`
3. Parent recovery spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-002-release-recovery.md`
4. UI self-recovery spec: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-WORKBENCH-003-ui-self-recovery.md`
5. Data ownership ADR: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
6. Implemented surfaces: `src/lib/repositories/submission-status-async-repository.ts`, `src/lib/repositories/numbering-async-repository.ts`, `src/lib/repositories/numbering-repository.ts`, `src/app/numbering/drawings/page.tsx`, `scripts/qc-pdm-release-master-status-sync.mjs`, `package.json`.

Human-confirmed problem:

- D-0014-MA1 has a released submission but drawing/part/root master statuses remain `Draft`.
- User-facing surfaces must not disagree about whether a drawing is already formal.

Phase 1 result:

- Release success must sync submission, source drawing, primary part and root lifecycle in one DB transaction.
- If master sync fails, the submission must not be reported as `Released`; it must remain recoverable as `發行未完成`.
- Audit must record before/after master status changes.
- Temporary UI guard should surface inconsistency until historical data is repaired.
- Local verification passed: `npm run qc:pdm-release-master-status-sync` 23/23, `npx tsc --noEmit --pretty false`, `npm run lint`, `npm run qc:pdm-drawing-submission-workbench-recovery` 27/27, `npm run qc:pdm-drawing-submission-ui-operation` 14/14, and `output/playwright/pdm-release-master-status-sync-guard-d0014.png`.

Not authorized:

- Historical D-0014 repair.
- Production migration or production data repair.
- Direct DB mutation or data deletion.

### DEV-PDM-SUBMISSION-CONFLICT-001

Status: Implemented / verification passed locally. Production deploy, production migration, direct DB cleanup, historical duplicate repair and data deletion remain unapproved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-SUBMISSION-CONFLICT-001-duplicate-active-submission.md`
3. `.ai-doc/qa/qa-pdm-submission-conflict-duplicate-active-validation-plan-2026-07-02.md`
4. Parent spec: `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
5. Existing ADR authority: `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
6. Current implementation surfaces: `src/lib/drawing-submission-workbench.ts`, `src/app/numbering/submissions/drawings/[drawingNumber]/page.tsx`, `src/app/upload/page.tsx`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/app/api/numbering/roots/[rootCode]/submission-readiness/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-readiness/route.ts`, `src/lib/repositories/submission-write-async-repository.ts`.

Human decisions:

- `duplicate_active_submission` is a `submission_conflict`, not `master_data_missing`.
- Duplicate active drawing + revision submission is blocked, not warning-only.
- Errors must be human-readable Traditional Chinese and must not expose raw DB constraints.
- Blocked attempts retain audit trail.
- Reviewer approval/release must be guarded for legacy duplicate active conflicts.

Target behavior:

- Readiness API and UI group duplicate active conflicts separately from master-data missing blockers.
- Submit-time duplicate active conflict returns 409 with Chinese message and creates no second Pending submission.
- Same-key idempotent replay remains safe.
- Parallel different-key duplicate submit creates at most one active submission.
- Reviewer cannot approve/release legacy duplicate active submissions.

Implementation summary:

- Use `.ai-doc/specs/SPEC-PDM-SUBMISSION-CONFLICT-001-duplicate-active-submission.md` Section 12 as the authoritative plan.
- Implemented blocker grouping, existing-submission lookup, readiness classification, submit-time guard, raw DB shielding, UI grouped state, reviewer guard and focused QC.
- Idempotency replay is checked before duplicate conflict; duplicate conflict is checked before file storage and submission creation.
- Implemented surfaces: `src/lib/drawing-submission-workbench.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/app/upload/page.tsx`, `src/app/api/submissions/[id]/approve/route.ts`, `src/components/dashboard.tsx`, `scripts/qc-pdm-submission-conflict-duplicate-active.mjs`, `scripts/qc-pdm-drawing-submission-review-only.mjs`, `package.json`.

Verification evidence:

- `npx tsc --noEmit`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run qc:pdm-drawing-submission-review-only`: passed 14/14.
- `npm run qc:pdm-drawing-part-workbench-security`: passed.
- `npm run qc:pdm-submission-conflict-duplicate-active`: passed 10/10.
- Browser evidence captured:
  - `output/playwright/pdm-submission-conflict-duplicate-desktop.png` and `output/playwright/pdm-submission-conflict-mobile.png` show D-0014-MA1 duplicate conflict as `已有進行中的送審` with no duplicate-as-master-data wording.
  - `output/playwright/pdm-submission-conflict-ready-desktop.png`, `output/playwright/pdm-submission-conflict-note-required.png`, and `output/playwright/pdm-submission-conflict-mixed-blockers.png` cover ready, note-required and mixed blocker UI states through Playwright route-mock UI contract smoke.
- Reviewer legacy duplicate browser fixture remains recommended for APP validation when disposable duplicate-active data can be created safely; local reviewer guard is covered by API implementation and focused QC.

### Non-Production Completion Audit

Status: Completed locally. Production/cutover excluded.

Read:

1. `.ai-doc/dev_task.md` Section 1.1
2. `scripts/qc-dev-task-completion-audit.mjs`
3. `scripts/qc-production-readiness-test.mjs`

Verification evidence:

- `npm run qc:dev-task-evidence-sync`: passed 13/13.
- `npm run qc:dev-task-completion-audit`: passed 8/8.
- `npm run qc:production-readiness -- --allow-open`: passed with `ready=false`, `supabaseShadowEvidenceReady=true`, and one `external_field_test` gate visible; under the later Phase 3A.0/3A.1 decision this blocks wider opening/pilot acceptance, not the first named-user canary deploy.
- `npx tsc --noEmit`, `npm run lint -- --quiet`, and `npm run build`: passed.

`HD-9-1` cancels the former post-deploy `DEV-FIELD-001` fixed five-business-day acceptance task without treating it as passed. The remaining first-version blocker is production release readiness: DEV-046 Phase 2B staging activation is complete, and the next launch-moving gate is `DEV-032` production release, including the closed `HD-8-4 / 1A` pre-canary production DB restore/reconciliation evidence, rollback readiness, explicit allowlist and post-deploy smoke. `DEV-CAD-001`, `DEV-SW-001`, and `DEV-BACKUP-001` remain deferred full-PDM scopes; `DEV-IND-007` is complete for the disposable shadow gate.

### DEV-PDM-DRAWING-PART-WORKBENCH-001

Status: Implemented / verification passed locally on 2026-07-01. Production deploy, production migration, direct DB cleanup, data deletion and existing-data repair remain unapproved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-PART-WORKBENCH-001-data-flow-security.md`
3. `.ai-doc/decisions/ADR-PDM-DRAWING-PART-WORKBENCH-001-data-ownership-and-submission-snapshot.md`
4. `.ai-doc/qa/qa-pdm-drawing-part-workbench-data-flow-security-validation-plan-2026-07-01.md`
5. Superseded context: `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
6. Layout baseline: `.ai-doc/specs/SPEC-PDM-MASTER-WORKBENCH-001-drawing-part-master-layout.md`
7. Implemented surfaces: `src/app/numbering/search/page.tsx`, `src/app/numbering/drawings/page.tsx`, `src/app/numbering/submissions/drawings/[drawingNumber]/page.tsx`, `src/app/upload/page.tsx`, `src/app/api/submissions/route.ts`, `src/app/api/numbering/roots/[rootCode]/submission-readiness/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-readiness/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/lib/drawing-submission-workbench.ts`, `src/lib/repositories/submission-write-async-repository.ts`, `src/lib/db.ts`, `db/schema.sql`, `scripts/qc-pdm-drawing-part-workbench-security.mjs`, `scripts/qc-pdm-drawing-submission-review-only.mjs`.

Human decisions:

- 圖號工作台 remains drawing-focused.
- 圖料工作台 is the root/drawing/part aggregation and submission-preparation workbench.
- Inline editing is allowed in 圖料工作台 but writes must go through owner domain APIs and audit.
- Submission freezes a snapshot at submit time.
- Send-review safety gate uses frontend visibility, backend enforcement and DB constraints.
- Duplicate attachment filenames are not allowed and must be blocked in Chinese before DB failure.
- Failed submit attempts retain audit trail.
- Generic `/upload` is fully retired from formal submission.
- Generic `POST /api/submissions` no longer creates formal submissions for the retired workflow.
- Ambiguous root/drawing/part relationships block submission and must show Chinese recovery messages.
- Snapshot must include version, rules version, source, canonical hash and immutable owner-field evidence.
- Idempotency must prevent retry/parallel duplicate submission.
- Released master data cannot be patched inline to make submission pass.

Target behavior:

- Drawing/part shortcuts route to 圖料 readiness, not generic upload.
- 圖料 readiness shows owner-labeled fields, blockers, eligible attachments and submit state.
- Successful submit creates Pending submission plus immutable snapshot and source traceability.
- `/upload` no longer shows the generic file dropzone/PDM attribute send-review form.
- Direct generic API bypass is rejected with human-readable Chinese error.

Verification evidence captured:

- `npx tsc --noEmit --pretty false`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run qc:pdm-numbering-api-regression` with temporary `PDM_BASE_URL=http://127.0.0.1:3100`: passed.
- `npm run qc:pdm-drawing-submission-review-only`: passed 14/14.
- `npm run qc:pdm-drawing-part-workbench-security`: passed.
- Browser evidence includes `output/playwright/pdm-upload-retired-desktop.png`, plus same-day drawing submission/master-data screenshots under `output/playwright/`.

### DEV-PDM-DRAWING-SUBMISSION-001

Status: Implemented / verification passed locally. Production deploy not approved.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-DRAWING-SUBMISSION-001-review-only-from-drawing.md`
3. `.ai-doc/qa/qa-pdm-drawing-submission-review-only-validation-plan-2026-06-30.md`
4. Existing auxiliary upload regression context: `.ai-doc/qa/qa-windows-upload-validation-plan-2026-05-26.md`
5. Implementation source files: `src/lib/drawing-submission-workbench.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submission-context/route.ts`, `src/app/api/numbering/drawings/[drawingNumber]/submissions/route.ts`, `src/app/numbering/drawings/page.tsx`, `src/app/upload/page.tsx`, `src/lib/file-store.ts`, `src/lib/repositories/submission-write-async-repository.ts`, `db/schema.sql`, `scripts/qc-pdm-drawing-submission-review-only.mjs`.

Human decision:

- `送審階段不應該再補資料，這些應該都在圖號工作台完成`.

Target behavior:

- Drawing detail `送審` must not open a blank generic `/upload` form.
- Drawing-source submission page shows read-only drawing/part/attachment context.
- Missing master data blocks submission and routes back to master-data surfaces.
- Only review note/reason and selected source attachment(s) are editable.
- Generic `/upload` remains auxiliary/manual intake unless separately retired.

Verification evidence:

- `npx tsc --noEmit`, `npm run lint -- --quiet`, `npm run build`.
- `npm run qc:pdm-drawing-submission-review-only`, `npm run qc:pdm-change-control`, `PDM_BASE_URL=http://127.0.0.1:3001 npm run qc:pdm-numbering-api-regression`.
- Browser smoke screenshots: `output/playwright/pdm-drawing-submission-review-only-desktop.png`, `output/playwright/pdm-drawing-submission-review-only-mobile.png`.
- Final local `http://127.0.0.1:3000` smoke passed for `/upload?source=drawing&drawingNumber=D-0014-MA1`: review-only route, source banner, no generic upload form, zero editable master-data inputs, blocked submit while missing master data exists.
- API smoke with local `QC-DRS-*` fixture proved successful Pending submission creation, source traceability and duplicate-prevention 409.

### DEV-PDM-UI-POLISH-001

Status: Implemented / verification passed. Scope was user-facing UI simplification and polish only; backend rigor may remain complex.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`
3. `.ai-doc/qa/qa-pdm-drawing-revision-workbench-validation-plan-2026-06-30.md`
4. User APP validation screenshots and notes in the current thread
5. Relevant UI source files: `src/app/upload/page.tsx`, `src/lib/pdm-metadata.ts`, `src/components/master-attachment-panel.tsx`, `src/app/numbering/revisions/page.tsx`, `src/app/numbering/drawings/page.tsx`, and related CSS

Completed scope:

- Upload warning copy simplification for missing company-specific SolidWorks Document Manager or equivalent CAD metadata/reference adapter.
- Upload PDM attributes simplification: revision default `0.1`, product series optional, remove unnecessary fields, add remark, one reviewer by default.
- Multi-file upload with SolidWorks-primary metadata and conflict warnings.
- SolidWorks attachment 3D preview area with non-blocking fallback when no server-generated derivative/thumbnail exists.
- Drawing governance compact icon-free actions: `開啟圖料追溯`, `檢查 MA 影響文件`, `進版`, and `送審`. `申請新圖號` is intentionally not shown in the drawing detail governance area. The generic `送審 -> /upload` target is superseded by `DEV-PDM-DRAWING-SUBMISSION-001` for drawing-source review-only submission.
- Drawing revision workbench redesign: focused development spec exists at `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md`. Implemented on 2026-06-30 with official drawing resolver, context summary, FFF outcome preview, confirmed-impact replacement branch, and human-readable error mapping.

Verification evidence is recorded in `.ai-doc/dev_task.md`: `tsc`, `lint`, `build`, focused `/upload` browser smoke, multi-file conflict warning smoke, drawing attachment preview fallback smoke, and compact governance action screenshot.

Implemented focused slice:

- `DEV-PDM-UI-POLISH-001A`: Drawing revision workbench. Required docs are `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-002-drawing-revision-workbench-ux-contract.md` and `.ai-doc/qa/qa-pdm-drawing-revision-workbench-validation-plan-2026-06-30.md`. State: implemented / verification passed. Evidence is recorded in `.ai-doc/dev_task.md`.

### DEV-SUPABASE-DB-001

Status: Staging GATE-B passed for `AI_PDM_STAGING`; production/cutover remains deferred.

Read:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/specs/SPEC-SUPABASE-DB-001-runtime-postgres-migration.md`
3. `.ai-doc/decisions/ADR-SUPABASE-DB-001-runtime-provider-and-target.md`
4. `.ai-doc/qa/qa-supabase-runtime-provider-gate-validation-plan-2026-06-16.md`
5. `.ai-doc/reports/pm/pm-supabase-runtime-gate-b-approval-package-2026-06-16.md`
6. `.ai-doc/runbooks/runbook-supabase-runtime-gate-b-2026-06-16.md`
7. `.ai-doc/reports/qc/qc-supabase-runtime-smoke-report-2026-06-16.md`
8. `.ai-doc/reports/qc/qc-supabase-gate-b-staging-validation-report-2026-06-18.md`
9. `.ai-doc/reports/qc/qc-supabase-target-identity-receipt-2026-06-17.md`
10. `supabase/README.md`
11. `supabase/migrations/manifest.json`

### DEV-PDM-LIFECYCLE-ACTIONS-001

Status: Implemented local/staging package; local commit `21bcf16`; Logical Archive / Protected Evidence. Production and Supabase production cutover excluded.

Read only if debugging or extending lifecycle actions:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/decisions/ADR-PDM-LIFECYCLE-ACTIONS-001-ui-vocabulary-and-backend-lifecycle.md`
3. `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-delete-restore-obsolete.md`
4. `.ai-doc/specs/SPEC-PDM-LIFECYCLE-ACTIONS-001-implementation-contract.md`
5. `.ai-doc/qa/qa-pdm-lifecycle-actions-validation-plan-2026-06-29.md`
6. `.ai-doc/reports/pm/pdm-lifecycle-actions-phase-1-git-boundary-handoff-2026-06-29.md`
7. `src/app/api/lifecycle/controlled-history/route.ts`
8. `src/components/dashboard.tsx`
9. `scripts/qc-pdm-lifecycle-release-readiness.mjs`
10. `scripts/qc-pdm-lifecycle-controlled-history-ui.mjs`
11. `output/playwright/pdm-lifecycle-controlled-history-desktop.png`
12. `output/playwright/pdm-lifecycle-controlled-history-mobile.png`

QC contract phrase: production and Supabase production cutover excluded.

### DEV-PDM-CHANGE-CONTROL-001

Status: Phase 1-5 local implementation captured; production/Supabase migration remains approval-gated.

Read only if changing revision/part/BOM impact control:

1. `.ai-doc/dev_task.md`
2. `.ai-doc/decisions/ADR-PDM-CHANGE-CONTROL-001-reserved-draft-number-policy.md`
3. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-revision-part-bom-flow.md`
4. `.ai-doc/specs/SPEC-PDM-CHANGE-CONTROL-001-implementation-contract.md`
5. `.ai-doc/qa/qa-pdm-change-control-validation-plan-2026-06-24.md`
6. `scripts/qc-pdm-change-control.mjs`
7. `.ai-doc/reports/qc/qc-pdm-change-control-phase-1-report-2026-06-24.md`
8. `.ai-doc/reports/qc/qc-pdm-change-control-phase-2-report-2026-06-24.md`
9. `.ai-doc/reports/qc/qc-pdm-change-control-phase-3-report-2026-06-24.md`
10. `.ai-doc/reports/qc/qc-pdm-change-control-phase-4-5-report-2026-06-24.md`

## 4. Completed / Protected Packages

### Implemented SW License / PDM Company Package

`DEV-SW-LICENSE-PDM-001` is implemented and committed. It remains indexed here because `scripts/qc-sw-license-pdm-git-boundary.mjs` checks this map.

Read:

1. `.ai-doc/reports/pm/pm-sw-license-pdm-company-operational-shared-development-plan-2026-06-18.md`
2. `.ai-doc/specs/SPEC-SW-LICENSE-PDM-001-operational-shared-company-scope.md`
3. `.ai-doc/decisions/ADR-SW-LICENSE-PDM-001-operational-shared.md`
4. `.ai-doc/reports/pm/pm-sw-license-pdm-company-git-boundary-handoff-2026-06-18.md`
5. `.ai-doc/dev_task.md`
6. `scripts/qc-sw-license-pdm-git-boundary.mjs`

Commit boundary: Supabase staging evidence `be333eb`; SW/PDM company boundary `6f4dbab`.

### Revision Policy Package

`DEV-PDM-REVISION-001` is closed on branch `codex/pdm-revision-policy` with commits `8f472d0` and `af08d81`.

`DEV-PDM-REVISION-POLICY-002` / `DEV-050` is the active locally implemented package for lifecycle-aware revision release gating and server-created suggested revision snapshots. It does not repeal out-of-order controlled revision history, but it blocks minor revisions from becoming production-effective `Released`. Phase 1 does not add an independent policy decision table and does not open `ConditionalUse` / `TrialApproved`.

`DEV-PDM-REVISION-TIMING-UX-001` / `DEV-051` is the completed legacy reservation baseline with QA/QC evidence. It moved revision awareness earlier without moving formal revision authority into reservations: raw `v{rowVersion}` was removed and the drawer used a server-derived preview with formal revision editing in `/numbering/revisions`. For lifecycle-V2 candidate first revisions, the later `DEV-052` authority and `DEV-057` single-workspace UI intentionally replace that visible preparation path: candidate editing is inline in `DrawingWorkspaceDrawer` while formal revision authority remains unchanged. Resolve and submission context still use the same `DEV-050` suggestion lane. Historical evidence remains under `output/playwright/dev051-reservation-revision-timing-ux/`; merge, deploy and release remain separate gates.

Read:

1. `.ai-doc/specs/SPEC-PDM-REVISION-POLICY-002-release-gate-and-suggestion-engine.md`
2. `.ai-doc/qa/qa-pdm-revision-policy-release-gate-validation-plan-2026-07-17.md`
3. `.ai-doc/specs/SPEC-PDM-REVISION-TIMING-UX-001-reservation-first-drawing-revision-entry.md`
4. `.ai-doc/qa/qa-pdm-revision-timing-ux-validation-plan-2026-07-18.md`
5. `.ai-doc/qa/qa-pdm-revision-manual-validation-plan-2026-06-22.md`
6. `.ai-doc/dev_task.md`

### Storage Cost-Control Package

`DEV-STORAGE-COST-001` is parked / product rollout backlog. It must not be treated as part of the historical `DEV-SUPABASE-DB-001` completion. Current product authority for file storage direction is `DEV-046` / `ADR-PDM-ERP-PLATFORM-002`: Cloud SQL PostgreSQL metadata/transactions + Google Cloud Storage binary authority in Taiwan, with Shared Drive limited to approved delivery/collaboration. `DEV-PDM-FILE-STORAGE-001` is retained as historical adapter and migration-safety evidence.

Read:

1. `.ai-doc/reports/pm/pdm-file-storage-cost-control-development-plan-2026-06-10.md`
2. `.ai-doc/dev_task.md`

## 5. Protected Evidence

The following evidence is not physically archived in this pass because current scripts, package commands, or active docs reference hardcoded paths. Treat these as Logical Archive / Protected Evidence.

| Evidence group | Protected reason |
|---|---|
| `.ai-doc/dev_task.md` Supabase gate text | `qc:supabase-*` scripts read exact gate state, paths, and tokens. |
| `.ai-doc/documentation_map.md` lifecycle and SW/PDM package text | `qc:pdm-lifecycle-release-readiness` and `qc:sw-license-pdm-git-boundary` read exact paths and phrases. |
| `.ai-doc/reports/pm/pdm-lifecycle-actions-phase-1-git-boundary-handoff-2026-06-29.md` | `qc:pdm-lifecycle-actions-git-boundary` expects the handoff path and candidate group. |
| Lifecycle ADR/SPEC/QA/QC files | Release-readiness and boundary QC scripts check original paths. |
| Supabase QA/QC/runbook/report files | Runtime gate, smoke, receipt, local-readiness, rollback, and staging-validation QC scripts check original paths. |
| SW License / PDM company PM/SPEC/ADR/handoff files | SW/PDM git-boundary QC checks original paths and closure evidence. |
| Output screenshots under `output/playwright/` | Lifecycle UI QC and release-readiness evidence reference these paths. |

## 6. Archive Index

Use `.ai-doc/archived/completed-dev-index-2026-06.md` for completed DEV/Gate IDs, status, evidence, original/current path, and archive/protected reason.

Use `.ai-doc/archived/README.md` for archive policy:

- Unfinished tasks remain in `.ai-doc/dev_task.md`.
- Completed tasks can be summarized and indexed.
- Protected evidence stays at original path until QC scripts are updated.
- Historical snapshots are kept to avoid evidence loss when the active board is shortened.

## 7. Legacy Path Policy

The former `docs/` project-documentation tree was migrated into `.ai-doc` on 2026-06-09. Do not create new PM-dev project files under `docs/`.

## 8. DEV-090 supersession boundary

DEV-090 is the current Relation contract. It supersedes DEV-067／DEV-072／DEV-083／DEV-089 clauses that describe a current Relation list, drawer owner, full-page workspace, review route or `relation_change_works`. Those entries remain historical evidence only; current runtime owner surfaces are Drawing／Part drawers plus minimal `/numbering/search`, and the only formal relation writer is `RelationFormalAuthorityRepository`.
DEV-109 source-boundary latest checkpoint（2026-09-01 05:34Z）：DEV-032 commit plan 雙快照為 `stable=false`、included source=`294`、unknown risk=`0`，`safeToStageIncludedSource=false`／`safeToBuildForProduction=false`；commit-plan QC=`12/12`。本段為 point-in-time evidence，任何後續 source 變更均須重新產生 plan；不得以此作 exact release commit 或 production deployment 證據。

DEV-109 source-boundary recheck（2026-09-01 06:16Z）：plan 產生當下雙快照 `stable=true`、included source=`298`、unknown risk=`0`、`safeToStageIncludedSource=true`，但 `safeToBuildForProduction=false`、`exactReleaseCommitExists=false`；與 §31.10 planning ledger 僅 `52/54` 交集，另有 `246` 個非 CAPA paths，缺少 `src/lib/bom-submission-diff.ts` 與 `src/lib/repositories/numbering-repository.ts`。machine receipts=`output/qa/dev-109-capa-production/2026-09-01T0315Z/source-scope-overlap-2026-09-01T0616Z.json`、`release-owner-decision-packet-2026-09-01T0616Z.json`；本行更新後仍須於 scope/hunk 選定時重新產生 exact source boundary，未完成前不得 stage/build/deploy或關閉CAPA。

DEV-109 source-boundary latest recheck（2026-09-01 06:21Z）：雙快照期間 dirty entries `79,727 → 79,729`，故 `stable=false`、`safeToStageIncludedSource=false`、`safeToBuildForProduction=false`；commit-plan QC=`12/12`。並行 CUA/runtime 造成來源未凍結；須待 runtime 停止、scope/hunk 選定後重新產生 exact source boundary，未完成前不得 stage/build/deploy或關閉CAPA。

DEV-109 source-plan root-cause correction（2026-09-01 continuation）：stability gate 改以 release source/classification hashes、included source count 與 unknown-risk count 判定；generated evidence-only dirty count churn 不再被誤判為 source boundary change，仍保留 telemetry。修正後須重新產生 plan、選定 CAPA scope/hunk 並建立 exact commit；未完成前不得 stage/build/deploy或關閉CAPA。

DEV-109 corrected source-plan recheck（2026-09-01 06:34Z）：dirty evidence churn 下 plan `stable=true`、included source=`299`、unknown risk=`0`、`safeToStageIncludedSource=true`，但仍 `safeToBuildForProduction=false`、`exactReleaseCommitExists=false`；§31.10 planning ledger 交集 `52/54`、非 CAPA paths=`247`。scope/hunk selection與exact commit未完成前，不得進入production build/deploy或關閉CAPA；receipts=`output/qa/dev-109-capa-production/2026-09-01T0315Z/source-scope-overlap-2026-09-01T0634Z.json`、`release-owner-decision-packet-2026-09-01T0634Z.json`。
DEV-109 current local regression checkpoint（2026-09-01 05:44Z）：fresh unified aggregate `54/54 PASS`、`missing=[]`，task-owned provider/browser，`productionConnection=false`／`productionWrites=false`；evidence=`output/qa/dev-109-unified/2026-09-01T05-44-34-610Z/aggregate.json`。此證據仍不代表 production CAPA-P01～P04 完成。
