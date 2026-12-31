# DEV-117：AI_PDM 獨立正式部署 adapter

> **2026-09-30 DEV-121 Principal-only 一次啟用的現行例外**：本段只對 `ai-pdm-prod` 的 source-bound Principal-only release 生效；下文普通 DEV-117 的 `traffic-only activation／old revision rollback` 規則仍供無此封套的普通發布，不能套到本次切流。先從受保護來源建置並讀回無 DB／身分程式的 immutable 維護映像，建立 ready 且 0% 的 recovery revision，驗證後移除其 tag。舊 revision 仍 100% 且無任何 tag 時，將 service 設為 manual zero，等待既有 request timeout＋30 秒並核對 Job／排程／DB writer；migration 073 僅在 live fence 通過後執行。此後才建立 Principal-only candidate tag 並做正常入口 smoke；維持 manual zero 的預設入口不重新放行舊 writer。啟用用同一個 fresh-etag `scaling,traffic` PATCH 同時設 `AUTOMATIC` 與 candidate 100%，並讀回 UID、generation、scaling、traffic、template。owner control head、watchdog、失敗回復均指向先前核實的維護 revision；切流後不得回復舊 UID 授權 revision。未取得完整 recovery proof／fence、候選 smoke 或跨三系統可用性時，保持停寫或維護狀態，不宣告 Production L4。

> **2026-09-18 DEV-013 Production L4 authorization schema amendment（current）**：跨應用L4 human authorization只綁target environment／resources、allowed／forbidden actions、risk scope與expiry；`jenfu.dev013.l4-execution-authorization.v2`及`sequence-root.v2`不得包含source revision。AI-PDM owner source SHA、artifact digest、migration manifest、candidate與deployed revision仍由source freeze、owner release capsule與receipts精確綁定。來源改變會使受影響的build、test、migration、candidate與provenance evidence失效並重跑，但不得僅因SHA改變要求新人類授權。正式migration、live-data、IAM、traffic activation、rollback、canonical smoke、scope／target改變及破壞性操作的既有gate全部保留；歷史v1 receipts不改寫且不能作v2 root。Local QC見[`qc-dev-117-dev013-production-authorization-policy-2026-09-18.md`](../qc/qc-dev-117-dev013-production-authorization-policy-2026-09-18.md)。

> **Final current status（2026-09-15）**：`DEV012-REL-20260915-R78 / Production Level 4 Complete / owner RELEASED / 100% canonical traffic`。最終authority見§30；較早`NOT_RUN／blocked`段落保留provenance。

> **2026-09-15 R71 cancelled drawing number correction（current additive authority）**：R71 provider import以transaction rollback安全停止，legacy service已恢復且task-owned Job／temporary IAM均清除。Safe diagnostics證實`drawings` source=53、target=50，缺少的3筆皆為合法`cancelled`歷史列；根因是folded production baseline `001`仍保留完整`UNIQUE(company_id,drawing_number)`，但current lifecycle authority只允許非cancelled列占用號碼。不得修改已套用的001、手改Cloud SQL或丟棄歷史列；新增forward-only `064_release_cancelled_drawing_number_claims.sql`，先移除obsolete constraint，再保留既有partial unique index `WHERE drawing_number IS NOT NULL AND lifecycle_state <> 'cancelled'`。Current V3 manifest固定15 entries、`schema_migrations=15`；R35的14-entry replay只保留historical provider evidence。Fresh retry須以new source freeze、immutable migration image與APP_INFRA_IMAGE_ROTATION，先由exact fixed migration Job套用／驗證064 receipt，再執行151-table cutover；064未PASS前不得fence、candidate或traffic。

> **2026-09-15 R68 production seed reconciliation correction（current additive authority）**：R68 provider prepare在任何legacy fence／export／import之前證實source與target均為157 tables，且`numbering_rule_versions` 3筆與`pdm_workbench_state_authority_control` 1筆的primary-key集合完全相同，但migration內`now()`令兩環境的non-key內容雜湊必然不同；舊exact-content precheck安全停止並清除兩個task-owned Job與temporary IAM，legacy service保持可用。Current prepare只接受這4筆seed的exact PK set；import必在同一個`SERIALIZABLE` transaction中先驗PK、刪除exact 3+1 baseline、依source bundle重建，再由151-table target summaries與identity mapping完整對帳後才COMMIT。任一row-count、FK、hash或identity差異均ROLLBACK；禁止手改正式DB或用`ON CONFLICT DO NOTHING`保留不同seed內容。修正必以fresh source、fresh immutable migration-runner digest、APP_INFRA_IMAGE_ROTATION與new release執行。

> **2026-09-15 R66 staged-IaC boundary correction（current additive authority）**：production saved-plan gate證實`google_storage_bucket_iam_member.deployer["data_cutover_cleanup"]`是data-cutover runtime新增權限，若列入已完成的APP_INFRA_A會被`APP_INFRA_STAGE_B_MUTATES_STAGE_A`永久拒絕。該地址現歸入APP_INFRA_B additional complete-set；fresh B只允許此own-prefix binding為create，其餘A資源read/no-op，禁止回跑A或手動修改bucket IAM。修正後必重新凍結AI-PDM source，確認Platform foundation既有V3 owner runtime profile hash未變，並由fresh provider plan／apply／readback驗證。

> **2026-09-11 R38 pre-auth execution authority（historical v1 event）**：R35 exact production migration execution `ai-pdm-prod-migration-runner-7gjhv`完成`14 replayed`；此forward-only provider事實不因owner後續readback缺口而回寫為NOT_RUN。當時以Cloud Run v2 `conditions[type=Completed]`驗terminal，並要求own exact migration Job resource-scoped viewer。DEV-117 V1 historical adapter與V3 direct-run測試已拆分，legacy 12／12、V3 28／28、abort 6／6及release adapter QC均PASS。R37因source drift作廢且沒有AI-PDM app apply；當時operator取得新授權後只接受fresh R38。這是歷史事實，不是現行SHA-bound human authorization規則；現行政策依上方2026-09-18 amendment。Candidate／entrypoint／traffic當時仍NOT_RUN，current serving不使用custom domain、Hosting、shared LB或TOTP。

> **2026-09-11 R28 operation／production DB prerequisite correction（current additive authority）**：R28在OrgMaster階段建立migration execution後，因正式庫尚無DEV-010共用roles／schemas以SQLSTATE `42704`停止，AI-PDM未dispatch。Shared owner runtime不再輪詢Cloud Run operations endpoint；Service PATCH只以exact Service readback驗settled及零template／traffic drift，Job run只接受run前後child execution差集內一筆current args完全匹配的新execution。Platform-owned production DB bootstrap immutable receipt是S2 cohort prerequisite；target、source、role／schema／CONNECT隔離與task-owned Job cleanup未PASS前，本owner不得取得intent或執行migrate。R28 receipts不得重用。

> **2026-09-10 R26 staged-IaC correction（current additive authority）**：R26在前序OrgMaster app apply前安全停止，AI-PDM未dispatch且production mutation=0。AI-PDM三個own-prefix SBOM bindings改以`incident_runtime_enabled`建立並列入APP_INFRA_B additional `[0]` complete-set；fresh B只允許它們與own exact-job override為create，其餘read/no-op，禁止回跑A刪除既有B。

> **2026-09-10 R25 IAM correction（current additive authority）**：upstream R25在OrgMaster owner的自動SBOM與migration Job override揭露三owner共通IAM缺口，AI-PDM尚未dispatch、production mutation=0。§27固定AI-PDM builder只對own encoded `aipdm-release` prefix管理SBOM物件，deployer只對`ai-pdm-prod-migration-runner`取得`roles/run.jobsExecutorWithOverrides`；fresh source／APP_INFRA／cohort前不得部署。

> **2026-09-10 R22 artifact-evidence hardening（current）**：R22在OrgMaster build階段安全停止，AI-PDM未dispatch。Owner共用runtime改為四種occurrence按kind＋exact resource獨立分頁，先等`DISCOVERY=FINISHED_SUCCESS`再僅對HTTP 400 bounded retry SBOM，其他status立即FAIL，且仍要求BUILD、SBOM reference及0 High／Critical；AI-PDM production runner改為pinned non-root `gcr.io/distroless/nodejs24-debian13:nonroot@sha256:7781e8b4…b937`，不把build-time npm／OS工具帶入正式映像。Fresh aggregate `2026-09-10T074043-640Z`已PASS；R22不可重用，提交後須fresh source/cohort。

> **2026-09-10 R20 architecture amendment**：Cloud Build REST create指定user-specified builder時，提交主體必須可`iam.serviceAccounts.actAs`該service account。AI-PDM固定以own builder對own builder的`roles/iam.serviceAccountUser`完成，Terraform resource=`google_service_account_iam_member.builder_act_as_self`；禁止授予sibling或runtime identity。該地址屬app-owned APP_INFRA_B additional complete-set，stage A不建立build-runtime act-as；必經exact plan/apply/provider readback，缺少、update/delete/replace或member/target漂移均fail closed。R20未dispatch AI-PDM，R21舊分類已作廢，修正後必用fresh source/cohort。

- 文件成熟度：`V3 Owner RD Implementation Ready + 架構定案：已定案 / RD Tech Lead PASS / P0=0 / P1=0；v1／v2保留歷史`
- 狀態：`V3 Owner Implementation Complete / S1B-20 PASS / DEV-012 S1C 8／8 PASS / S2 Provider Execution In Progress / R35 14-entry Replay Historical PASS / 064 NOT_RUN / Candidate、Entrypoint、Traffic NOT_RUN`
- 風險等級：High
- 日期：2026-09-11
- 來源 ID：`DEV-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001`
- 決策來源：使用者明確要求「AI_PDM 及 Jenfu-Platform 分開部署」並要求先完成可執行部署前的開發文件
- 父關卡：`DEV-116` Production Level 4 smoke tenant evidence
- 外部相容契約：[Platform DEV-011](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/specs/DEV-011-independent-platform-production-deployment-contract.md)
  app-independent deployment、[Platform DEV-010](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/specs/DEV-010-three-system-database-consolidation-contract.md)
  shared production foundation
- QA authority：[QA-DEV-117](../qa/qa-dev-117-ai-pdm-independent-production-deployment-validation-plan-2026-09-07.md)

## 1. 已確認決策

1. `AI_PDM` 與 `Jenfu-Platform` 是兩個獨立可部署單元；兩者各自擁有 source、artifact、service、
   hostname、environment／Secret binding、traffic、release receipt 與 rollback point。
2. 本 repository 只可建置、部署、驗證與回復 `AI_PDM`。不得建置、部署、切換或回復
   `Jenfu-Platform`。
3. Platform `DEV-010` 只供應 shared IAM、Cloud SQL、migration order、capacity、authority 與 compatibility
   evidence；不得因此取得 AI_PDM artifact、service traffic 或 rollback authority。
4. `DEV-116` 保留 `company-smoke` authenticated Level 4 證據責任，不擁有 deployment adapter；
   `DEV-117` 必須引用而不得重造或降低該證據。
5. 既有 [deploy-production.yml](../../.github/workflows/deploy-production.yml) 只指向 legacy
   `jenfu-ai-pdm-prod`，不得冒充 neutral `jenfu-platform-prod / ai-pdm-prod` 的獨立部署 lane。
6. v1文件階段當時只把開發契約寫到RD可直接實作；V3 source implementation現已完成，但正式`REL-*`、
   GCP artifact、production DB、candidate、Identity authorized domains、entrypoint與traffic仍只可依§26及DEV-012 S2／S3執行。

## 2. Problem 與根因

目前存在兩套不同語意：

- legacy workflow 可對 `jenfu-ai-pdm-prod / ai-pdm-prod` 執行 prepare、candidate、promote；
- 現行 neutral production authority 要求 `jenfu-platform-prod / ai-pdm-prod`、獨立 runtime identity、
  shared Cloud SQL contract 與 `https://pdm.jenfu.com.tw`。

因此「legacy pipeline safety PASS」只證明舊 lane 本身可受控執行，不能證明 AI_PDM 已具備新架構下的
app-owned independent release capability。若直接沿用舊 workflow 進行 neutral release，會同時違反 target
identity、DEV-010 evidence prefix、numeric Secret version、first-revision 0% traffic、canonical origin 與
app receipt 契約，形成錯 target 仍可被標示為部署完成的 P0 false-PASS。

根因不是缺少另一份 runbook，而是 deploy authority 尚未被 machine contract 分離：舊 workflow 將 artifact、
migration、candidate、canonical hosting 與 legacy project 綁死；Platform 的三系統 producer 又只能協調 shared
foundation，不能成為 AI_PDM 的長期部署 owner。

## 3. 使用者／公司價值

- AI_PDM 可獨立發版或回復，不要求同步發布 Jenfu-Platform。
- Platform 可藉有效 `jenfu.app.release-receipt.v1` 判斷 AI_PDM 是否可啟動，不用取得 AI_PDM 部署權限。
- shared database 仍由 DEV-010 控制 migration／role／capacity，避免「應用獨立」被誤解成各自改資料庫。
- 每次 promotion 都可追溯 exact source、digest、revision、canonical smoke 與 rollback evidence。

## 4. Current baseline（2026-09-07）

| 項目 | 已驗證事實 | 對 DEV-117 的效力 |
|---|---|---|
| `origin/main` | `9840f201886bbda58d2b8c78b30b9c0e993b98be` | 可作規劃基線；正式 release 仍須重新 freeze clean source |
| legacy prepare | GitHub run `34097879524` success | 只證明 legacy prepare，不是 neutral candidate |
| app image | `sha256:9d114dfe7aa3654210801f6a1b09337f1594419ac6a12bca371b2a4068cd3b6a` | 可作 provenance 對照；除非 neutral provider receipt exact attested，不能直接算 QA-117 artifact PASS |
| migration image | `sha256:505fa8dd5620387bd0669b9d2ed7a7e67be9bd249ce0d287a311d3c0abe04bd4` | 只屬 legacy 063 lane；不得執行 DEV-010 062 |
| legacy migration 063 | backup、restore rehearsal、apply、rerun、readback均完成；ledger 54／highest 063 | 可證明 063 legacy prerequisite；不代表 neutral foundation 已完成 |
| legacy live service | `jenfu-ai-pdm-prod / ai-pdm-prod`，revision `ai-pdm-prod-gh-bb30682c-33729286511`，100% traffic | 保留為 rollback／continuity asset；不是新 neutral live target |
| neutral project | `jenfu-platform-prod` 為 active project，但 `billingEnabled=false` | 正式 provider execution hard blocker |
| local DEV-116 | `31/31 PASS`、claim=`local-foundation` | 支持隔離實作；不能冒充 Production Level 4 |
| neutral candidate／R02 | `NOT_RUN` | promotion hard blocker |

以上 snapshot 只供本次契約；任何 artifact、source、provider 或 billing 狀態變動，都必須由 fresh release
preflight 重新讀回，不得手動覆寫為 READY。

## 5. 範圍

### 5.1 Current Phase `117-S1`：independent release adapter implementation

RD 必須交付：

1. 一份 AI_PDM-owned neutral target machine profile，拒絕 legacy project／origin／identity。
2. 一個本機純驗證 adapter，產生 self-hashed source／target／evidence readiness report；預設無 provider、DB、
   filesystem write 或 credential access。
3. 一個新的 GitHub production workflow，明確拆成
   `prepare → candidate → level4-access → promote → rollback／finalize`，只控制 AI_PDM service。
4. exact digest、numeric Secret version、0% candidate、same-candidate Level 4、traffic-only rollback 與
   `jenfu.app.release-receipt.v1` 的 fail-closed validators。
5. 固定 12 案 QA registry／aggregate gate及 package scripts。
6. 文件、task board 與 cold-start map 同步。

### 5.2 Future Release `117-R1`

只有 `117-S1` 經 QC 全數通過、fresh source freeze 與所有 shared prerequisites READY，且使用者另行啟動
logical release 後，才建立 `REL-*` 並執行：provider artifact、必要時 holding revision、0% candidate、DEV-116
R02、promotion、canonical smoke、observation、rollback drill及 live receipt。

### 5.3 Out of Scope

- 修改或部署 Jenfu-Platform／OrgMaster。
- 由本 repo 建立 shared Cloud SQL、app schema owner、IAM DB user、DEV-010 migration 062 或跨 app role。
- 本階段執行 production migration、principal provisioning、Cloud Build、Artifact Registry push、Cloud Run deploy、
  DNS、authorized domain、traffic、Secret disable／destroy或 legacy retirement。
- 修改 `company-jenfu` 正式業務資料、刪除 legacy service、down migration或將 cleanup 當 rollback。
- 以現行 legacy workflow 直接改 target 來取代獨立 adapter；舊 lane 在 neutral live verified 前保留且唯讀治理。

## 6. Deployable-unit ownership

| Boundary | AI_PDM / DEV-117 owns | Platform / DEV-011 owns | DEV-010 coordinates |
|---|---|---|---|
| Source | AI_PDM clean frozen commit／tree | Platform clean frozen commit／tree | hash reference only |
| Artifact | AI_PDM immutable OCI digest | Platform immutable OCI digest | compatibility／provenance join |
| Runtime | `ai-pdm-prod` revision／config | Platform service revision／config | shared IAM／DB prerequisites |
| Public entry | `https://pdm.jenfu.com.tw` | `https://manage.jenfu.com.tw` | identity audience compatibility |
| Traffic | AI_PDM promotion／rollback | Platform promotion／rollback | ordering only |
| Evidence | AI_PDM app release receipt | Platform app release receipt | cross-app capsule only references |

任何 DEV-117 report 若顯示 Platform artifact、Platform service mutation、combined image 或 dual-app traffic change，
必須 `FAIL`。

## 7. Exact neutral target contract

| Field | Required value |
|---|---|
| GCP project | `jenfu-platform-prod` |
| Region | `asia-east1` |
| Cloud Run service | `ai-pdm-prod` |
| Container name | `ai-pdm` |
| Runtime identity | `aipdm-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com` |
| Cloud SQL connection | `jenfu-platform-prod:asia-east1:jenfu-platform-prod-pg` |
| Database | `jenfu_prod` |
| IAM DB user | `aipdm-prod-runtime@jenfu-platform-prod.iam` |
| App schemas | `ai_pdm_core`, `ai_pdm_contract` |
| Role contract | `jenfu_ai_pdm_migrator`, `jenfu_ai_pdm_runtime` |
| Runtime | CPU `1`、memory `1Gi`、concurrency `20`、timeout `60s`、port `8080`、min `0`、max `1` |
| Startup probe | `/login` |
| Candidate | exact digest、revision traffic `0%`、no tag、no public invoker change |
| Canonical origin | `https://pdm.jenfu.com.tw` |

以下任一值出現即拒絕：project `jenfu-ai-pdm-prod`、canonical
`https://jenfu-ai-pdm-prod.web.app`、runtime identity `pdm-runtime@jenfu-ai-pdm-prod...`、Secret version
`latest`、mutable image tag、candidate traffic非0、candidate tag、combined Platform artifact。

## 8. Runtime environment／Secret contract

### 8.1 Fixed plain environment

- `NODE_ENV=production`
- `PDM_AUTH_MODE=firebase_bff`
- `PDM_PRODUCTION_SLICE_MODE=official-numbering-draft`
- `PDM_NUMBER_STATE_FLOW_V1=true`
- `PDM_NUMBER_LIFECYCLE_V2=true`
- `PDM_UNIFIED_DRAWING_WORKBENCH_V1=true`
- `PDM_DRAWING_RECOGNITION_V1=true`
- `PDM_REVIEW_PACKAGE_V2_WRITE=true`
- `PDM_UNIFIED_PART_RELATION_WORKBENCH_V1=true`
- `PDM_UNIFIED_ENTITY_DETAIL_V1=true`
- `PDM_DRAWING_REVISION_LIFECYCLE_MODE=enforced`
- `PDM_SMOKE_GCS_WRITER=disabled`
- `PDM_SMOKE_OUTBOX_CONSUMER=disabled`
- `PDM_SMOKE_EXTERNAL_NOTIFICATION=disabled`
- `PDM_DB_PROVIDER=cloud_sql_postgres`
- `DEV010_N2_DATABASE_BOUNDARY=required`
- `PDM_CLOUD_SQL_INSTANCE_CONNECTION_NAME=jenfu-platform-prod:asia-east1:jenfu-platform-prod-pg`
- `PDM_CLOUD_SQL_HOST=127.0.0.1`、`PDM_CLOUD_SQL_PORT=5432`、`PDM_CLOUD_SQL_DATABASE=jenfu_prod`
- `PDM_CLOUD_SQL_USER=aipdm-prod-runtime@jenfu-platform-prod.iam`
- pool／timeout：`8 / 10000 / 600000 / 30000 / 35000 ms`
- `PDM_CANDIDATE_CLOUD_RUN_SERVICE=ai-pdm-prod`
- `PDM_CANDIDATE_CLOUD_RUN_TAG=candidate` 只供 app 自我辨識；Cloud Run candidate tag仍禁止建立
- `PDM_COOKIE_SECURE=true`
- `PDM_TRUST_GOOGLE_WORKSPACE_MFA=false`
- `PDM_ALLOW_GOOGLE_WORKSPACE_AAL1_PRIVILEGED=false`
- `PDM_PUBLIC_BASE_URL=https://pdm.jenfu.com.tw`；candidate的受限tag只作驗證路由，不改寫app public origin

Firebase public metadata、identity issuer／audience、Workspace domains、session key IDs 等非固定值，必須由 reviewed
runtime manifest提供並以 provider readback比對；不得臨場手填來解除 blocker。

### 8.2 Secret bindings

| Environment | Secret resource |
|---|---|
| `PDM_SESSION_CURRENT_SECRET` | `aipdm-prod-session-current` |
| `PDM_SESSION_PREVIOUS_SECRET` | `aipdm-prod-session-previous` |
| `PDM_WORKBENCH_CONTRACT_SECRET` | `aipdm-prod-workbench-contract` |

每個 binding 必須是 exact numeric enabled version。Workflow、receipt、artifact與 logs 只能保存 resource name、version、
state與hash，不得讀出或落盤 payload。previous rollback version在 rollback window內不得被停用。

## 9. State machine 與權限分離

唯一正常路徑：

`UNASSESSED -> SOURCE_FROZEN -> CI_VERIFIED -> ARTIFACT_READY -> SHARED_GATE_VERIFIED -> CANDIDATE_READY -> LEVEL4_ACCESS_READY -> LEVEL4_VERIFIED -> PROMOTION_PENDING -> ACTIVATING -> LIVE_VERIFIED`

終止／恢復狀態：`BLOCKED`、`INVALIDATED`、`FAILED`、`ROLLED_BACK`。

- `117-S1` 最多只能產生 `CI_VERIFIED`，不得產生 production receipt。
- `prepare` 可建置一次 immutable artifact；`candidate` 只能使用 prepare receipt的 exact digest，不得 rebuild。
- `candidate` 不可切 canonical traffic；全新 service若不存在，必須先引用 DEV-010 R1-04F 503-only、no-role
  holding receipt，再由 digest-only candidate取代 latest ready revision並保持0%。
- `level4-access` 必須是candidate provider readback後的獨立dispatch與approval。它只可將固定tag綁到exact
  candidate revision，並引用identity／server-origin owner對exact host完成的authorized-domain／allowlist receipt；
  不得切canonical traffic、改image／env／Secret、使用wildcard或把tag access誤算成promotion。
- `promote` 必須是獨立 dispatch，要求 same-candidate DEV-116 R02 PASS、zero open P0/P1、rollback ready與
  Product Owner明確 GO；不得由 prepare／candidate自動觸發。
- 任一 post-promotion smoke失敗時，只回復 AI_PDM traffic到已驗證 previous neutral revision；不執行 down
  migration、不改 Platform traffic、不刪 candidate。

## 10. Machine-readable contracts

### 10.1 `IndependentReleaseProfile`

必要欄位：`schemaVersion=jenfu.ai-pdm.independent-release-profile.v1`、application／environment、exact target、
runtime identity、database contract、canonical origin、runtime limits、plain environment、numeric Secret refs、
forbidden legacy values、self-hash。

### 10.2 `SourceLockReceipt`

必要欄位：release ID、repository、branch／ref、full commit、tree、required file hashes、dirty／untracked required
source count、workflow hash、profile hash、createdAt、self-hash。只有 clean immutable commit可 `FROZEN`。

### 10.3 `ArtifactReceipt`

必要欄位：source lock hash、builder identity、registry repository、OCI digest、platform `linux/amd64`、SBOM、
provenance、secret scan、vulnerability counts、createdAt、self-hash。HIGH／CRITICAL非0或 digest不一致即 FAIL。

### 10.4 `SharedGateReceipt`

只引用 DEV-010 provider receipts：neutral project billing／API、database／roles／IAM、migration order、capacity、
runtime manifest、candidate prerequisite與各 receipt hash。DEV-117不得自行生成或修改這些 shared facts。

### 10.5 `CandidateReceipt`

必要欄位：source／artifact／shared gate hashes、service／revision、image digest、effective runtime config、Secret
version metadata、previous revision、traffic before／after、candidate percent、provider readback、mutation ledger、
self-hash。`candidatePercent`必須0且 Platform service mutation count必須0。

### 10.6 `Level4AccessReceipt`

必要欄位：candidate receipt hash、exact candidate revision、fixed tag／host、tag before／after、authorized-domain／
server-origin owner receipts、approval、canonical traffic before／after、expiresAt、self-hash。只有tag指向exact 0%
candidate、canonical traffic不變且無wildcard時可 `LEVEL4_ACCESS_READY`；R02完成或access window到期後依reviewed
plan移除tag／temporary allowlist，並以provider readback證明沒有改動canonical traffic。

### 10.7 `jenfu.app.release-receipt.v1`

必要欄位：`schemaVersion`、`applicationId`、`environment`、`releaseId`、`sourceRevision`、`sourceTree`、
`artifactDigest`、`serviceName`、`serviceRevision`、`canonicalOrigin`、`status`、`verifiedAt`、`expiresAt`、
`smokeEvidenceRef`、`rollbackEvidenceRef`、`credentialMaterialPresent`、`evidenceSha256`。

固定值：`applicationId=ai-pdm`、`environment=production`、`status=LIVE_VERIFIED`、
`canonicalOrigin=https://pdm.jenfu.com.tw`、`credentialMaterialPresent=false`。只有 canonical post-promotion smoke與
rollback readiness都綁 exact revision時可簽發；Platform只能驗證和引用，不得補值或代簽。

## 11. Exact file impact for `117-S1`

### Add

- `config/release/dev117-ai-pdm-independent-production.json`
- `scripts/lib/dev117-ai-pdm-independent-release.mjs`
- `scripts/dev117-ai-pdm-independent-release.mjs`
- `scripts/dev117-ai-pdm-independent-release.test.mjs`
- `scripts/qc-dev-117-ai-pdm-independent-release.mjs`
- `.github/workflows/deploy-ai-pdm-independent-production.yml`
- `.ai-doc/qa/dev-117-current-case-registry.json`（本文件階段已建立並凍結12案）

### Modify

- `package.json`
- `.ai-doc/dev_task.md`
- `.ai-doc/documentation_map.md`
- 本 SPEC 與 QA-DEV-117（只回寫實作、驗證結果和 evidence）
- DEV-116 SPEC／QA（只維持責任切分，不增加原分母）

### No-touch

- `.github/workflows/deploy-production.yml`：legacy rollback asset；不得改成 neutral workflow。
- `db/postgres/**`：本切片不新增或修改 DDL；shared migration由 DEV-010 管理。
- `infra/google-cloud/production/**`：legacy IaC不改 target；neutral foundation由 DEV-010 provider manifest供應。
- Platform／OrgMaster repositories、production data、DNS、Cloud Run／Cloud SQL／IAM／Secret resources。

## 12. Planned command interface

RD 必須加入：

```text
npm run test:dev-117:release-adapter
npm run qc:dev-117:release-adapter
npm run dev-117:release -- --stage=preflight --release-id=<REL-ID> --source-lock=<path> --output=<task-owned-dir>
```

`preflight` 預設只讀 repository與輸入 receipts，沒有 `--execute` 能力。正式 provider stages只存在新 workflow，
workflow dispatch inputs至少包含：`stage`、`release_id`、`release_commit`、`source_lock_sha256`、
`artifact_receipt_ref`、`shared_gate_receipt_ref`、`candidate_receipt_ref`、`level4_access_receipt_ref`、
`level4_receipt_ref`、`product_owner_decision`、`promotion_approval`。每一 stage 都須再次讀回 target identity和
前一 stage receipt。

`candidate`與`promote`不得接受自由文字 URL、project、service、identity、database或secret name；這些值只可來自
reviewed profile。`promote` approval固定為獨立、一次性 release-bound token，不得沿用 legacy
`AI-PDM-PRODUCTION-PROMOTION-APPROVED`來證明 neutral target approval。

## 13. DB、data 與 migration boundary

- DEV-117 runtime只可取得 `jenfu_ai_pdm_runtime` 的最小 DML／execute權限；不得有 owner、DDL、migrator或
  role-admin權限。
- 任何 DDL只可由 forward-only `db/postgres` artifact與 DEV-010 migration order執行；不得手動改 shared DB。
- 本 repo只可涉及 `ai_pdm_core`、`ai_pdm_contract`，不得引用其他 app 的 `*_core`。
- candidate建立前必須有 `npm run check:db-boundary` PASS與 DEV-010 provider receipt；本地 PASS不能替代正式
  schema placement／membership readback。
- DEV-116 R02只能以 `company-smoke`真實 COMMIT＋reload；`company-jenfu` before／after必須一致，外部副作用
  維持 disabled。該一筆 quarantined outbox evidence不得被 cleanup或consumer清除來換取 PASS。

## 14. Failure recovery 與 stop conditions

| Failure | Required result | Recovery |
|---|---|---|
| dirty／drifted source | `INVALIDATED`，artifact不得沿用 | 新 commit／tree重新 freeze及build |
| billing／API／IAM／DB prerequisite缺失 | `BLOCKED`，credential前停止 | DEV-010 fresh provider receipt後新 run |
| neutral service不存在 | 不直接宣稱0% candidate | 先執行R1-04F holding，再建立0% candidate |
| artifact／revision digest mismatch | `FAILED`，不 smoke／不 promote | 廢棄 candidate，以 exact digest新 revision |
| candidate traffic非0或有tag | `FAILED`，立即停止 | 恢復 service baseline並以新 run重建 |
| R02／P0-P1／rollback任一未PASS | `PROMOTION_PENDING`不得前進 | 修正後同candidate重驗或使舊evidence失效重建 |
| promotion後canonical smoke失敗 | `ROLLED_BACK` | AI_PDM traffic-only回 previous neutral revision，重新驗證 |
| provider outcome unknown | `BLOCKED / OUTCOME_UNKNOWN`，禁止盲目重跑 | 先readback provider state，再由新run收斂 |
| Platform state發生非預期diff | `FAILED` | 回復AI_PDM本次mutation；Platform由其owner處理，DEV-117不得修改 |

以下情況一律停止：legacy target被選中、Secret payload進 evidence、使用 `latest`、shared receipt過期／hash drift、
candidate rebuild、migration order不一致、DEV-116 R02跨candidate拼接、Product Owner未獨立 GO、canonical origin非
`pdm.jenfu.com.tw`、或 rollback target不是 same service的已驗證 neutral revision。

## 15. Acceptance Criteria

- [x] `117-S1` 的 12 個固定 QA cases全部 PASS，P0／P1=0。
- [x] 新 adapter預設 fail-closed且在 READY 前 provider／credential／DB／traffic mutation全為0。
- [x] config與 workflow只接受第7節 neutral target；所有 legacy mutant都被拒絕。
- [x] prepare一次建置；candidate不rebuild／不建tag；level4-access與promote各自獨立dispatch；rollback只改AI_PDM traffic。
- [x] first-revision lifecycle同時支援 existing service與missing service，不會把第一個revision誤報成0%。
- [x] runtime env、numeric Secret versions、least privilege與DB boundary可由 machine readback驗證。
- [x] DEV-116 R02和candidate receipt exact join；local／legacy／staging evidence不能形成 Production Level 4。
- [x] live receipt符合 `jenfu.app.release-receipt.v1`且 Platform可唯讀消費。
- [x] 現行 legacy workflow保持不變並被新 adapter列為 forbidden target，不造成 rollback capability退化。
- [x] `documentation_map.md`、`dev_task.md`、DEV-116與DEV-117指向同一下一步和同一 blocker。

## 16. RD slice 與 entry／exit

### `117-S1A` Profile／validator

- Entry：本 SPEC與QA為 current authority。
- Work：新增 target profile、schema validators、source／receipt self-hash、legacy mutants。
- Exit：QA-117-001～004 PASS，provider／credential access=0。

### `117-S1B` Workflow／candidate lifecycle

- Entry：S1A PASS。
- Work：新增 AI-only workflow，實作prepare-once、holding conditional、0% no-tag candidate、獨立
  level4-access、separate promotion、outcome-unknown ledger與traffic-only rollback。
- Exit：QA-117-005～009 PASS；workflow static／mutant gate PASS，remote mutation=0。

### `117-S1C` Receipt／aggregate／handoff

- Entry：S1B PASS。
- Work：加入 Level 4 exact join、canonical verification與app live receipt validator／aggregate；同步文件。
- Exit：QA-117-010～012 PASS，`npm run qc:dev-117:release-adapter`固定12/12且 release gate仍NOT_RUN。

## 17. Readiness 與 blockers

### RD readiness

- Scope／Out of Scope：明確。
- exact target、files、machine schema、commands、state transitions、stop／recovery：明確。
- P0／P1 implementation decision gap：0。
- 狀態：`117-S1 Local Implementation Complete / QA-QC 12 of 12 PASS`。三個slice已依序完成；下一步是
  在clean `origin/main`建立fresh release source lock並重跑preflight，不是直接切traffic。

### 2026-09-07 implementation／QC evidence

- 已新增reviewed profile、純函式validators、本機preflight CLI、固定12案tests／aggregate QC與獨立
  `prepare / candidate / level4-access / promote / rollback / finalize` workflow。
- `npm run test:dev-117:release-adapter`：`12/12 PASS`。
- `npm run qc:dev-117:release-adapter`：`12/12 PASS`、P0/P1=`0/0`、provider／cloud／DB／traffic／credential／
  sibling-repo counters均為0；provider execution=`NOT_RUN`。
- Final aggregate：`output/qa/dev-117-independent-release/20260907T132932Z/aggregate-manifest.json`，
  evidence SHA-256=`f3445b374d8ecd0a52c609892c25cb6d1dfaa80be45332ca497cf3bd624dcd3e`。
- 交叉驗證：legacy production pipeline=`25/25 PASS`、DB boundary=`PASS`、`typecheck:app=PASS`、
  `build:isolated=PASS`且primary invariant／cleanup均PASS。
- Current worktree並非clean main，故本機preflight如實為`sourceLock=INVALIDATED / status=BLOCKED`；這是
  release gate的正確結果，不影響S1程式契約PASS，也不得被改寫為production ready。

### Production release blockers

1. fresh clean `origin/main` source freeze與DEV-117 release preflight尚未完成；current dirty branch evidence不可沿用。
2. `jenfu-platform-prod` billing尚未啟用。
3. DEV-010 provider-attested shared gate、reviewed runtime manifest、foundation／migration／capacity與相關
   provider cases尚未完成。
4. neutral `ai-pdm-prod` candidate及 DEV-116 R01／R02尚未執行。
5. `pdm.jenfu.com.tw` hostname／authorized-domain／canonical readiness尚無 fresh provider evidence。
6. promotion仍需獨立 Product Owner GO；本文件不是 production mutation或 traffic授權。

## 18. Spec Impact Preflight

- 分類：`Intentional deployment-ownership separation + compatible amendment`。
- 本 SPEC 不取代 DEV-116 的 tenant隔離產品契約，也不取代 DEV-010 的 shared topology；它只補上 AI_PDM
  app-owned deployment lane，與 Platform DEV-011 對稱。
- ADR：`No New ADR`。使用者已明確確認獨立部署，Platform DEV-011已保存跨repo architecture decision；本 repo
  只落實對應 adapter。若未來改成跨app combined image／service、共享traffic owner、或AI_PDM自行建立shared DB，
  必須新 ADR並重開使用者決策。

## 19. Release Impact Note

- Artifact：新增 AI_PDM-only immutable OCI release contract。
- Runtime／hosting：新增 neutral service deployment lane與 `pdm.jenfu.com.tw` canonical contract。
- Migration：不新增DDL；只消費DEV-010與既有AI migration evidence。
- Rollback：AI_PDM traffic-only；不碰Platform traffic、不down migrate。
- Current release：`NOT_STARTED`。`117-S1`本機實作與QC已完成；本輪cloud／DB／traffic／DNS mutation皆為0，
  尚未建立neutral artifact、candidate或live receipt。

使用思考習慣：#風險優先、#可驗證性、#可回復性

## 20. DEV-012 continuous v2 owner handoff（2026-09-08）

本節是DEV-117的historical continuous v1 authority；§§21～25是V2 historical implementation，current執行authority為§26與Platform DEV-012 §29。既有§§1～25與十二案／S1B證據保留，但six-stage人工dispatch、V2 custom-domain／nine-stage、手貼receipt、run中Product Owner GO、fixed observation與legacy target不得作current可執行解釋。

### 20.1 Current v2 outcome and owner boundary

- AI_PDM 只凍結、建置、驗證、部署及回復自己的 source、`ai-pdm-prod` service、`aipdm-release/ai-pdm@sha256` image、`jenfu-platform-prod-aipdm-release` bucket、numeric Secret versions、`ai_pdm_core／ai_pdm_contract`、`pdm.jenfu.com.tw` 與 own receipt。
- Runtime 固定 project=`jenfu-platform-prod`、region=`asia-east1`、service=`ai-pdm-prod`、runtime SA=`aipdm-prod-runtime`、CPU=`1`、memory=`1Gi`、concurrency=`20`、timeout=`60s`、max instances=`1`、pool=`8`。不得退回 legacy project、共享 deploy identity 或 sibling checkout。
- 一次性 coordinator 只能 dispatch owner workflow 並唯讀 owner publication；不得持有 AI_PDM Cloud deploy credential、代簽成功 receipt 或把首次三 app DAG 變成日常 `APP_ONLY` 全域鎖。
- `requiredNewBillingLinks=0` 只表示沿用既有 production project；Billing account、budget、quota、usage、reserve、通知及實際 linked state 留待 DEV-012 S2 fresh readback，UNKNOWN 不得上線。

### 20.2 Single-capsule workflow and machine decision

`.github/workflows/deploy-ai-pdm-independent-production.yml` 的 v2 入口只有 `workflow_dispatch.releaseCapsuleRef`。流程固定 `prepare → build → candidate → verify → decision → activate → canonical → finalize`；所有 job 驗同一 capsule／source hash，相同 fingerprint 重跑重用 artifact 與 candidate。Concurrency key 固定 `production-release-ai-pdm-prod`，不得含 stage 或 run ID。禁止 `stage`、receipt JSON、`product_owner_decision`、approve、skip 或 target override 輸入；GO 只能由 verifier 對 inactive exact candidate 與完整 PRE_ACTIVATION evidence 發布。失敗固定先 readback，再依 own traffic scope abort／rollback，不能等待真人 ack。

OIDC 必須綁 GitHub issuer、exact audience、provider-readback numeric repository/owner IDs、workflow ref/sha、`refs/heads/main` 與 event。一般 workflow 不要求 reusable-only claims；若實際使用 reusable workflow，caller 與 callee 都要驗。長效 key、organization-only condition、display-name-only repo binding 全部拒絕。

### 20.3 Runtime, migrations, evidence and failure contract

Production v2 migration manifest必須從 `config/platform/dev-010-n1c-ai-pdm.json` 複製 current exactly 14 entries 的順序、checksum、trace-only／folded／retired分類與 ledger=`ai_pdm_core.schema_migrations`；source freeze 發現 migration 新增、缺少或 hash drift 時 fail closed，且不得修改 DEV-116 R02 producer。Migration job 只接受 profile 中 exact job、digest、migrator SA、database 與 ordered manifest；execution done 不能取代 ledger／schema readback。

Provider mutation採固定 operation enum，不接受 command／args／SQL／env／任意 host。Cloud Run candidate 只 `updateMask=template` 且 general traffic=0；activation／rollback只 `updateMask=traffic`，以 fresh etag、terminal operation、`reconciling=false` 與 effective exact revision為成功 oracle。任何可能已送達但未得 terminal 結果的 write都先 provider readback，不 blind retry。Native verifier依序 join trusted workflow issuer→source lock→artifact digest→inactive candidate→machine decision→activation→canonical；LOCAL_SYNTHETIC、Actions archive hash或中央 Envelope 不能升格為 production evidence。

### 20.4 Exact implementation boundary and commands

第一個 write 已由本節與 QA／task／map 同步完成。新增檔案固定為 `config/release/dev117-ai-pdm-independent-production-v2.json`、`config/release/dev117-production-release-infra-plan.json`、`scripts/lib/dev117-ai-pdm-continuous-release.mjs`、對應 CLI／test／QC、`tools/dev-117/abort-controller/{package.json,package-lock.json,server.mjs,server.test.mjs,Dockerfile}`，以及 `infra/google-cloud/dev-117-production-release/` 下 `versions.tf,variables.tf,locals.tf,artifact.tf,storage.tf,identity.tf,workload-identity.tf,incident.tf,service-bindings.tf,outputs.tf,README.md,terraform.tfvars.example,backend.production.hcl.example`。修改只限 Platform DEV-012 §23.13.3 列出的 v1 profile／library／CLI／test／QC、owner workflow、`package.json` 與 `AGENTS.md`。Legacy `infra/google-cloud/production` state、DEV-116 R02 producer、產品 source 與 migration SQL均不得修改。

Owner exit commands固定為 `npm run test:dev-117:continuous`、`npm run qc:dev-117:continuous`、`npm run test:dev-117:abort`、`npm run check:db-boundary`、`npm run typecheck:app`、`npm run build:isolated`、三個 IaC stage 的 `terraform fmt -check／init -backend=false／validate` 及 `git diff --check`。S1B fixture或受控 non-serving PASS 只標 `LOCAL_CONTRACT／CONTROLLED_PROVIDER`；完成前維持 `continuous v2 RD Not Started`，完成後最多為 `Implementation Complete / DEV-012 S2 Gated`，不得寫 Deployed 或 Release Ready。

## 21. `CONTINUOUS_NO_DWELL_V2` executable forward amendment（2026-09-08）

本節依Platform DEV-012 §25取代§20中預先完整capsule、八階段、no-tag candidate及未落實migration job的衝突部分。第一次S1B owner local PASS保留但標`SUPERSEDED_BY_CONTRACT_V2`，不得作目前分子。

- `releaseCapsuleRef`指向AI-PDM owner的immutable release intent；intent不含artifact、candidate或decision。`build`以同一source建立application immutable image與content-addressed migration bundle，綁APP_INFRA_B pinned generic runner digest後發布deployment capsule。
- Workflow固定`prepare→build→migrate→candidate→verify→decision→activate→canonical→finalize`；沒有stage／approve／skip／receipt JSON／target override或run中真人GO。
- `migrate`只run exact AI-PDM production Cloud Run Job，runtime為`aipdm-prod-migrator`，database=`jenfu_prod`，manifest exactly 14；execution terminal後仍須`ai_pdm_core.schema_migrations`、schema／role／cross-database及DEV-116必要前置readback。不得修改DEV-116 producer、把staging runner當production或down-migrate。
- Candidate先template-only建立inactive exact revision，再traffic-only附加唯一temporary tag且general traffic完全不變；DEV-116 R02與正常入口驗證只使用provider-readback tag URL。Machine decision、activation、canonical及finalize逐段發布immutable receipt；finalize／rollback移除tag。
- 允許新增`scripts/dev117-production-migration-runner.mjs`及test、`infra/google-cloud/dev-117-production-release/migration-runner.Dockerfile`與`migration.tf`；允許修改continuous v2 profile／lib／CLI／test／QC、workflow、該IaC既有檔及本spec／QA／task／map／AGENTS。產品source、migration SQL、legacy production state與DEV-116 producer仍no-touch。
- 正式CLI不得保留throw-only provider placeholder；必須實作GCS immutable objects、Cloud Build／Artifact Registry、Cloud Run Job、Run service／revision／operation、candidate verification、traffic／rollback與native publication，且所有target只由reviewed profile取得。

本節完成後仍只可標`Implementation Complete / DEV-012 S1B-20 PASS / S2 Gated`；Billing、quota、OIDC、DNS、Secret、正式migration／candidate／traffic與canonical屬後續fresh evidence。

## 22. DEV-012 §§25.6～25.8 implementation conformance（2026-09-08）

AI-PDM production transport已對齊官方regional Cloud Build operation、Artifact Analysis `v1beta1 exportSBOM`與`discoveryOccurrenceId`、Cloud Run exact service/revision URI及GCS generation-bound immutable publication。Cloud Run service必須`reconciling=false`、terminal success且`observedGeneration=generation`；candidate revision缺Ready success或image digest不合即FAIL。Owner workflow維持唯一`releaseCapsuleRef`、九階段、Firebase refresh-token smoke、temporary tag cleanup與own-only rollback。

首次cohort只由Platform coordinator按`OrgMaster → AI-PDM → Platform`dispatch本owner exact run；AI-PDM仍只讀寫own bucket、registry、service、job、schemas與receipts。AI-PDM APP_INFRA_A/B、controller及migration-runner digests、numeric Secret versions、WIF／GitHub production environment與S2 provider receipts必須在首次dispatch前完成；之後日常AI-PDM release不讀Platform／OrgMaster state或source。Local owner PASS最多解鎖S2，不能冒充production readiness或LIVE_VERIFIED。
## 23. DEV-012 §26 runtime template bridge

AI-PDM continuous v2 candidate不再複製R1-04F的一容器holding template。`runtimeConfigRef`須由`config/release/dev117-ai-pdm-independent-production-v2.json`決定性建立完整`ai-pdm`＋digest-pinned `cloud-sql-proxy`兩容器template，plain environment必須exact complete-set，三個session／workbench Secret只允許own ID與enabled numeric version。Owner build只可將`APPLICATION_IMAGE_DIGEST`替換為本repo immutable digest；holding traffic在candidate建立與0% tag加入後逐項不變。

## 24. DEV-012 §27 production-entry closure owner amendment

AI-PDM official release repository固定為`jedchang0308-jenfu/AI-PDM`、branch=`main`。本owner新增source-freeze／runtime-config／release-intent producer與Workflows internal candidate smoke；producer只讀own clean tree、own profile、own bucket及verified shared receipts，input path固定在own `output/dev-012/inputs`且resolved path不可越界，不依賴Platform／OrgMaster checkout、build或state。Legacy `config/platform/firebase-hosting.production.json`與`jenfu-ai-pdm-prod`保留為rollback asset，不得改指neutral production或當成本次canonical route。

Canonical `pdm.jenfu.com.tw`由DEV-012 shared global HTTPS load balancer穩定路由至`ai-pdm-prod`；ordinary AI-PDM release不得修改shared URL map或sibling backend。Service ingress固定`internal-and-cloud-load-balancing`，candidate由同project own verifier job以ID token存取exact tagged revision；Firebase refresh token只存own numeric Secret version並只授權verifier job讀取，不進GitHub env、runtime env、log或receipt。

本節屬`012-S1C`。完成owner source與tests最多標`S1C owner PASS / S2 Gated`；fresh cost／quota、DNS／TLS、production principal、Secret、native freeze及DEV-116 R02仍由S2／S3取得，不預填PASS。

## 25. DEV-012 §28 executable production-entry amendment（V2 predecessor；current由§26取代）

AI-PDM owner source現已實作own prerequisite producer、source-frozen Terraform saved-plan gate／executor、完整兩容器runtime config、Workflows internal OIDC candidate smoke及production stage transport。正式source只接受clean、remote-reachable的`jedchang0308-jenfu/AI-PDM@main` exact commit；`.gitattributes`固定將tracked historical `output/`標為`export-ignore`，保留repository evidence但禁止把約1.1 GiB歷史輸出送入production source archive。APP_INFRA_B plan必綁該revision、provider-readback foundation manifest及Artifact Registry immutable controller／migration-runner digests，CLI variable相同不能代替provenance。

Firebase smoke refresh token只以payload存在AI-PDM GCP Secret Manager numeric version與AI-PDM GitHub `production` environment secret：前者僅供candidate Workflows smoke SA讀取，後者僅供owner workflow在activation後執行canonical smoke。Coordinator、builder、deployer、一般runtime、sibling均不得讀payload；source、runtime env、log與receipt不得含值，receipt只記resource reference、numeric version與hash。這項前置由同一identity bootstrap以已驗信Email/Password AAL1、無enrolled MFA且production TOTP provider disabled的readback在cohort dispatch前完成，不在run中要求真人；AI-PDM正式登入端不保留TOTP enrollment、challenge UI或client resolver，既有AAL2-only operation仍維持fail closed。

DEV-121 principal-first 發布新增同一 owner 的 `deploy-ai-pdm-principal-migrations-production.yml`：它只接受 `releaseCapsuleRef`，共用 `production-release-ai-pdm-prod` concurrency，依序重用既有 executor 的 `prepare／build／migrate`，成功後結束；不提供 actor stage override，也不執行 candidate、service 或 traffic mutation。既有完整 owner workflow 以同一未過期 capsule 重播前置 receipts 後續行。兩個 workflow 的 WIF 限定在同一 numeric repository／owner、main、production 與 `workflow_dispatch`；新增 exact workflow ref 僅能由 `APP_INFRA_AIPDM_PRINCIPAL_MIGRATION_WIF` 的完整 Terraform plan 執行，且唯一 update 為既有 provider 的 `attribute_condition`，before／after 除該欄外完全相同，apply 後 readback 必須精確相符。migration-only 成功不是服務已切流或整體 release 已完成的證據。

AI-PDM candidate pool固定8，三app current connection denominator為61；本owner只在OrgMaster terminal／canonical／cleanup成功後、Platform之前執行。Fresh Billing固定驗linked projects=5、planned new links=0、TWD3,200 budget與15-row quota；R1 capacity及N1C staging必使用current denominator重證。V2當時production intent另等待DNS／TLS；V3 current由§26移除此custom-domain前置，但identity、notification、foundation、AI-PDM APP_INFRA_A/B native receipts及`remainingHumanAction=0`仍必須完成。

## 26. `CONTINUOUS_NO_DWELL_V3_DIRECT_RUN_APP` architecture-final owner amendment（current authority）

分類：`Human Confirmed / Intentional replacement / Architecture Finalized / RD Tech Lead PASS / P0=0 / P1=0 / V3 Implementation Complete / S2 Provider Execution In Progress / R35 14-entry Replay Historical PASS / 064 NOT_RUN / Candidate、Entrypoint、Traffic NOT_RUN`。本節前向取代§§20～25中custom-domain、shared edge、nine-stage與缺少`entrypoint` stage的current指令；其source-freeze、兩容器runtime、current 15-entry migration、DEV-116 R02、Billing／quota、Secret與provider provenance契約仍有效。

- 真正問題是AI-PDM release不應依賴第三方DNS或central edge authority。最小架構固定使用provider readback所得`https://ai-pdm-prod-9536592944.asia-east1.run.app`；V3 owner profile=`config/release/dev117-ai-pdm-independent-production-v3.json`，R71 correction後工作樹SHA-256=`1325298c3c9fe290dfc0766488faca3463849b2aa04199a3a8ff354433f1a08d`（正式authority仍須由clean committed source freeze重算）。此profile是AI-PDM endpoint、entry policy及production runtime mode唯一deploy authority；Platform只hash-ref及join receipt。
- Workflow固定`prepare→build→migrate→candidate→entrypoint→verify→decision→activate→canonical→finalize`。Candidate只建立inactive exact revision及0% tag，並注入唯一`PDM_RELEASE_CANDIDATE_ORIGIN`；canonical及candidate皆拒絕wildcard、legacy hash-host、wrong project／service／tag／region、port、userinfo與path。
- `entrypoint`以fresh etag PATCH exact mask `ingress,defaultUriDisabled,invokerIamDisabled`，target為ingress all、default URL enabled、`invokerIamDisabled=true`；before／after template與traffic必須相同。No-op不PATCH，412／timeout／unknown outcome先readback。失敗固定own traffic rollback→tag cleanup→entry baseline restore，中央及sibling不得代改。
- Public Cloud Run entry只解除infrastructure IAM攔截；AI-PDM既有Firebase identity、host-only Secure HttpOnly session、CSRF、revocation、role／permission、DEV-116 company-smoke isolation及AAL2-only fail-closed契約不變。Identity authorized domains由Platform S2 owner加入exact canonical hosts；Firebase `authDomain`不變，candidate host與TOTP不在scope。
- Existing Firebase Hosting、custom domain、shared LB／DNS／certificate只作`RETAINED_UNUSED_EDGE`，不在serving或rollback path，本次不刪除、不修改、不解除Billing。Legacy `jenfu-ai-pdm-prod`仍是獨立rollback／retirement資產，不能冒充neutral V3 source或canonical。
- No-touch仍包含DEV-116 producer、已套用的001～063 migration SQL、product feature source、legacy production state、sibling repository／schema／service／Secret；R71只授權新增forward-only 064及將current manifest／ledger denominator同步為15。實作模型可決定不改契約的局部命名、純函式分解與fixture；不得改endpoint、stage order、entry mask、origin allowlist、current 15-entry manifest、DEV-116 join、owner權限或candidate順序。命中任一項即停止回送Platform DEV-012規劃authority。

Fresh evidence由Platform `output/dev-012/s1c/2026-09-09T111340-014Z/qc-report.json`提供，SHA-256=`bbd767fffb6364a770586cfe6122269ef1095184244a5ed4b2047d05d48b2b7f`；contract=`d88b9aaa8a5e27082746221fc5b473abd8a78da712409279baf5ecdb0e176f05`。S1A 32／32、S1B 24／24、S1C 8／8，AI-PDM DB boundary、typecheck、isolated build及diff check PASS，V3 Terraform validation PASS，provider／DB／traffic／credential mutation與runtime residue=0。技術主管結論=`PASS / Architecture Finalized / P0=0 / P1=0`，但`releaseAuthority=false`。

Historical R38 execution已留下R35 production migration replay PASS；當時operator取得新授權後，由fresh R38重建remote source freeze、Billing／budget／quota／capacity、Identity／entry baseline、notification／numeric Secret、foundation及AI-PDM APP_INFRA_A/B provider receipts，再以idempotent migration readback續接candidate、entrypoint、DEV-116 R02、traffic與canonical smoke。此處只記錄歷史執行；現行v2在source/profile drift時重建受影響的machine evidence，不因source SHA本身要求新的人類授權。任一UNKNOWN、`remainingHumanAction>0`、human scope／target／risk／expiry改變或需要改上述架構契約仍停止。

2026-09-10 implementation-aware correction：production candidate不得沿用development的default-off相容模式。V3 runtime complete-set新增並固定`PDM_JENFU_PLATFORM_AUTH_MODE=on`、`PDM_JENFU_ENTITLEMENT_MODE=enforce`、`JENFU_FIREBASE_PROJECT_ID=jenfu-platform-prod`、exact issuer及audience；session issuer改綁current direct `run.app` origin。共用runtime builder現在逐項驗證profile `fixedValues`，任何`off`、`legacy`、wrong project／issuer／audience／DB／origin都在Cloud Run write前fail closed。這項修正只落實DEV-004／005與DEV-012既有共同IAM／role authority，未改schema、migration、stage order或edge決策；R12在runtime-config前停止，舊receipts不具新source authority。

2026-09-10 shared-foundation handoff correction：shared foundation維持Platform單一apply authority，但Platform native readiness必將相同canonical foundation receipt鏡像到AI-PDM own release bucket，供owner intent與prepare讀取。Receipt原樣保留`ownerApplicationId=shared-foundation`與Platform `sourceRevision`；`foundation`是唯一豁免AI-PDM owner／source equality的prerequisite，AI-PDM source lock、infra及runtime不得豁免，且app-infra必hard-join AI-PDM owner／source與同一foundation manifest。缺mirror、bytes/provenance drift或豁免擴張均在provider write前FAIL。

2026-09-10 cross-OS／cross-Git source identity correction：AI-PDM `sourceSha256`只接受clean official revision的`git ls-tree -r -z --full-tree <revision>` canonical tree manifest bytes SHA，逐項綁mode／type／object ID／path；owner build先重算驗章，再獨立產tar、gzip並上傳Cloud Build source object，壓縮物件GCS SHA獨立記錄。禁止以跨環境`tar.gz`或raw-tar bytes相等作source identity；任一tree manifest drift或空archive在Cloud Build前FAIL。R18／R19為安全停止歷史證據。

2026-09-10 R24 artifact-policy correction：AI-PDM runner沿用Platform DEV-012 §29.8的相同digest-pinned sanitizer與scratch non-root rootfs，只移除未被Node載入的Distroless OS zlib shared object／metadata，不變更app source、Sharp payload、migration image、runtime identity或severity threshold。Owner runtime regression與`PROD-PIPE-007B`須驗exact sanitizer digest、四個移除path、scratch runner及Node entrypoint；正式build仍須以provider discovery、SBOM及effective HIGH／CRITICAL=0決定PASS。若AI-PDM啟動或candidate smoke顯示任何native dependency需要該shared object，必須在activation前FAIL並own-only cleanup，不得以security allowlist繞過。

### 26.1 `AI_PDM_PROGRAM_ONLY_BASELINE_V1` 固定程式更新發布規則（2026-10-10）

人類選擇「同意，只更新程式（建議）」並要求發布已合併DEV-122 PR257；此項為 `Human Confirmed / Intentional replacement / RD Implementation Ready / Architecture Finalized / TL PASS / P0=0 / P1=0` 的source-owned架構契約；B35 checkpoint為 `IMPLEMENTED / LOCAL_QC_PASS / NOT_DEPLOYED`，Independent Luna Local QC PASS／P0=0／P1=0。六項required checks及本地scope／19-input binding見 [B35 local QC](../qa/DEV-122-B35-program-only-local-qc-2026-10-10.json)；MODELLED/callback program graph、local PG18.4 readonly與ordinary authentic-root208不當actual Git default-reader新branch或production PG17證據。Protected-source新規則／正式owner workflow／production驗證仍 `NOT_RUN`，local gate不升為release authority。精確implementation與QA contract只有 [DEV-122 CURRENT](DEV-122-ai-pdm-internal-function-issues.md)；本小節為長期release authority amendment，不把历史R35/R78/B33升為當前資料庫讀取證據。

合格AI-PDM程式更新保留完整officialsource profile34及其source-lock／intent `migrationManifestSha256`；closed immutable capsule `programOnlyBaseline` 綁FULL34與exactprefix33兩個legacy-schema migrationbundle refs／hash、已驗RELEASED baseline、expectedledger33、existingverifiedrunnerdigest、固定PGOPTIONS及unchangedREADYworker basis。Exact084僅作deferred sourcebinding：order34／`ai-pdm-084`／`dev121_unlinked_legacy_profile_cleanup`／`db/postgres/084_dev121_unlinked_legacy_profile_cleanup.sql`／SHA `6be6eb8cdc4ffb6f83883a17220066d4f91efd0f374b32cee0b50d299eb991e1`。原FULL34 archive/profile validator先驗全部來源，再驗effective33完全等於已驗FULL34前33筆；原default完整manifest及cleanup guards保持。Policy與cleanup／Principal fence/recovery／PAUSEDrepair／data-cutover寫入互斥；涉及SQL／schema／Auth政策或workerclosure/resource變更不使用此branch。

唯一執行例外是既有 `ai-pdm-prod-migration-runner` 的migrationcontainer per-execution固定 `PGOPTIONS=-c default_transaction_read_only=on`，由source/code及capsule決定，submission與fresh完整providerexecution readback必核exactimage／args／env／output／ownerwindow。它不是actor env/command/SQL/target override；Jobstatictemplate／SA／IAM／numericSecret／DBtarget不變，沒有新resource或runnerbuild。Migrate階段確實讀當前DB，native收據原樣另綁sealedprogram-onlyassociation；必須0applied／33replayed／ledger33／bootstrapcreatedfalse、精確version/name/checksum／無084。只承諾零成功persistentDBmutation；缺ledger／缺列的拒絕路徑可能嘗試SQL。Nativeledgerhash與各列source_revision未驗，不造證據。

Program-only時間證明使用既有sealed current sourceLock.observedAt至intent.deadlineAt的固定window，兩端須合法且前者早於後者；owner submission／association、provider create／completion（start若存在）及native start／end各自須在窗內。僅native start≤end及owner submission≤association保序，不要求provider／native／owner跨clock全序；[Cloud Run Execution契約](https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.jobs.executions)不保證這些provider欄位跨operation的happens-before。原source-lock hash及owner/release/source joins、完整before/after inventory、唯一新execution與exact native/submission/provider refs及terminal成功保持；時間不是execution身份替代品。不加skew tolerance、caller lower bound、schema欄位、額外authority或延長deadline／expiry／live timeout；malformed、窗外、stale、ambiguous及UNKNOWN仍依原gate拒絕，未完成association續接不放寬。Program-only abort的唯一matching completed execution也只用failed capsule自己的sealed sourceLock→deadline固定window，不對GitHub runwindow／Date.now或provider跨operation字段作全序；完整兩次相同inventory中所有nonmatching execution仍須terminal、無running/reconciling、所有create/completion及存在的start時間合法且嚴格早於sourceLock下界，並拒current source/output args。原GitHub owner-stage window、owner/native自身排序、control lease expiry及exact matching ref/template/body joins保持。NOT_APPLIED／UNKNOWN照實terminal並拒絕此completedassociation續接，不能擴張ancestor或unsafe retry。

僅對 program-only「build 成功但尚未提交 DB Job」的 closed preexecution abort，新增一層同 kind `PROGRAM_ONLY_ABORT`／`aipdm.program-only-preexecution-abort-basis.v1`。Terminal／rollback 必為 NOT_APPLIED／currentDatabaseReadPerformed=false，rollback.previousReceiptRef=null、entrypointRecovery=NOT_REQUIRED／changedfalse；source observation 必 authentic build_only／releaseAuthorityfalse／migrationVerifiedfalse，完整 FULL34／effective33／worker/source/build/provenance joins 不變。migrate association、native、native submission-intent、execution/job readback，以及 candidate／entrypoint／verify／decision／activate／canonical／finalize 各 URI 必 provider positive MISSING；DENIED／UNKNOWN 不作缺席。兩次完整、相同 inventory 必零 current matching；所有舊執行均終態、無 running／reconciling、時間合法且嚴格早於 failed capsule 自有 sealed sourceLock 下界，拒 current source/output args。Direct ordinary genuine RELEASED33 anchor 必 exact installed-prefix／runner-digest／retained-image joins，拒 ancestry recursion與未知部分執行。完整 FINALIZED failed owner control、run/source identity、100%舊revision／零tags／settledcanonical及entrybaseline不變。Producer authority/readiness及prepare/replay需 exact同basis，重播前再次核對現況。這是 quiescence／來源接續，不是DB證明、image reuse或發布權限；新 attempt仍必 fresh native PG17 readonly33，084仍禁止。以上不放寬 completedassociation branch 或其他 release profile。

PROGRAM_ONLY 的 authenticated source observation adapter只讀 own receipt JSON及固定 worker *-plan.tfplan raw bytes，migration bundle仍走 exact current revision／manifest binding；raw bytes逐項驗 provider generation／CRC、hash及同一 evidence-root memo。Nested historical worker source/provider proof只由原 factory 內部 closure提供，保留原 primary／secondary identity及 readSource；不接受 CLI／capsule/env 新 token或source route。未提供 factory closure時，只可用既有 primary provider驗證，不造 secondary identity。Adapter僅保留 now及四個 recorded service/revision pure guards，無 general request或live provider/mutation methods。Legacy IAM歷史 revision僅容許既有 READBACK_IAM_PATHS四檔及 WORKER_PROFILE_PATH，仍須 plan/profile/build/request joins；不得將該 revision admission放寬至其他 blobs。原 depth/cycle/deadline/hash-conflict、source archive、provider Build/Image及原 readonly nativeDB gate完整保持。

成功／已完成唯讀後中止的disposition固定 `READ_ONLY_BASELINE_VERIFIED,currentDatabaseReadPerformed=true,migrationEvidenceRef`，distinct於FORWARD_APPLIED與HISTORICAL_EVIDENCE_REUSED；未知submission/outcome標UNKNOWN且先providerreadback再重試。原十階段、singlecapsule workflow input、serviceconcurrency、protectedmain／recordedreview/QC／requiredCI／ruleset+admin零bypass、security、machineGO、candidate/canonicalsmoke、traffic/tag/entry恢復完全保留。Unchangedworker只經既有nativeREADY/current-sourceartifact及freshresourceproof讀取保留READY／ENABLED，不pause/rebuild/deploy/run/claim/ACK/rotate/resume；不把READY證据當quiescence。一般Principal歷史續接不放寬，program-onlyabort只有凍結的一層專用seam與immediate RELEASEDbaseline；新attempt仍freshDBread。

此項明確前向取代本spec與AGENTS的「fullsource manifest必等於execution bundle／一概禁止env override」在合格program-onlybranch中的部分。其餘流程無此例外，所有新policy/source須正常受保護PR／CI／exactmain後才具執行效力。SHA／digest／ref等正常machinebinding更新及同scopecorrectivecycle不重新要求人類批准；只有新project/environment/resource/authority/dataownership、destructive或其他不可逆scope才重入人類。效率條件為零新增人工步驟、零unchangedtoolimages；沒有可比正常發布時長，時長維持UNVERIFIED。

### 26.2 DEV-122 RD 權限 ledger readback gate（2026-10-16）

當人類將 full35／085 正式發布明確綁定於「先證明 085 尚未套用」時，不得以歷史 ledger receipt、active catalog v6、無後續 Job execution或 program-only prefix33 單獨取代 current ledger readback。既有 `deploy-ai-pdm-principal-migrations-production.yml` 保持唯一 `releaseCapsuleRef`、protected main、production environment與 service-wide concurrency；它可依 immutable capsule schema 在原 `prepare→build→migrate` 與本 readback-only path之間 fail closed 分流。release capsule 的既有語意與三階段不變；readback capsule 不進入 build或 migrate stage。

Readback intent v2分離兩個不可互換的來源責任：`workflowSourceRevision` 是 producer／controller 的 exact protected main；`runnerSourceRevision` 是 provider Job template 中 `PDM_SOURCE_REVISION` 所證明的 installed immutable migration runner來源。runner source必須是workflow source的祖先，且current 35-entry profile、三份設定、35個SQL、migration runner及Dockerfile共41個輸入在兩個revision間逐檔無差異；任一祖先或輸入漂移即在bundle／intent publication與Job submission前停止。Probe bundle、execution environment及native receipt綁runner source，GitHub checkout／tree／source identity綁workflow source；不得把current SHA寫入historical image的Job env，也不得因workflow前進默默要求修改正式Job。v1 readback capsule保留為歷史證據但不再是可執行入口。

同一責任分離適用 ordinary full owner release：release intent／application artifact／migration bundle 綁 `sourceRevision`，已安裝 migration runner 另以 `migrationRunnerDigest`＋`migrationRunnerSourceRevision` 綁定。APP_INFRA reuse producer 必先讀回 exact provider Job，核對 READY、identity、template、immutable digest 與 `PDM_SOURCE_REVISION`，再發布 v2 reuse receipt；缺 provider projection 的 v1 reuse receipt只保留為歷史證據，不再授予新 prepare。Prepare、deployment capsule、submission intent v2 與 execution readback保留兩個 source，Job base environment核對 runner source，bundle argument仍核對release source；不得因main前進重建未變的runner，也不得用舊receipt放行已漂移的Job。正式app-infra apply必將 runner build source明寫於Job environment，後續漂移在任何 `jobs.run` 前停止。

Readback capsule 必由 exact protected main 派生並綁 source tree／identity、current full35 profile、existing static Job etag/template hash、發布當下 provider Job 回讀的 own Artifact Registry immutable migration-runner digest，以及 descending exact35／exact34／exact33 bundle refs。runner digest 不由 caller 任意輸入，且必須符合 own Artifact Registry 的完整 `@sha256:<64 hex>` 形式；後續 Job／execution readback 必須與 intent 的 exact digest 相等。Owner只可對既有 `ai-pdm-prod-migration-runner` 提交三種固定 per-execution override：current-source bundle args與 `PGOPTIONS=-c default_transaction_read_only=on`；不得接受 target、project、region、job、stage、command、SQL或任意 environment。每個 probe 在 submission 前確認全 Job inventory 無 active execution，寫 immutable submission intent；POST outcome unknown 時只讀 provider inventory找唯一 exact execution，存在 submission 而無 execution或 cardinality不唯一時停止，不重送。

Probe以第一個 native PASS 為 ledger readback：必須 `applied=0`、`ledgerBootstrap.created=false`、`replayed=ledgerCount`、exact manifest/version/name/checksum、cross-database denial與固定 Job/execution template。35 PASS 表示085存在，後續須比對active catalog/hash；不一致時停止 production mutation並走下一個 forward-only corrective migration。34或33 PASS才證明085不存在；34表示084已套用，33表示084亦未套用。其後 full35仍使用既有完整 owner workflow與同一正式授權，且084沒有 `unlinkedProfileCleanupRef`時只安裝函式、不執行資料清理。三個 probe皆未PASS則狀態UNKNOWN並停止。所有 failure execution、Job projection、native與terminal result保存在own release prefix；readback成功不代表candidate、traffic或DEV-122整體PASS。

### 26.3 Change-scoped validation executor（CAPA-002）

Protected required checks、official-source review、single capsule、recovery及production authorization不變。`scripts/plan-production-slice.mjs`是唯一 gate selector，依 base/head changed paths產生 versioned plan；PR／push CI 依該 plan 執行 `scripts/run-production-slice-tests.mjs` 的 applicable groups，並以隔離 PostgreSQL、task-owned data 與無 production environment／WIF／Secret 的方式形成 isolated candidate lane。純 authorization 不再隱含 database、dbBoundary、nativePostgres 或 migration；只有實際 database path 或 `FULL` 才啟用這些 gate。authorization、database、worker、preview、recognition 也不得因未改其他 responsibility 而載入其歷史 queue。

Owner prepare不再重跑相同 source test groups。`dev012-verify-official-source` 必須讀回 exact merged SHA 上由 GitHub Actions app `15368` 產生且 `completed/success` 的 `DEV-012 Isolated PostgreSQL Cutover` 與 `Production Slice QC` check runs；缺件、pending、failure、wrong SHA、wrong app 或重名皆 fail closed。其後 prepare只執行 protection/source binding 與 production-specific live readback。正式 migration、Cloud Run zero-traffic candidate、smoke、traffic與recovery仍在 protected merged-main owner workflow；PR branch isolated candidate不得取得或模擬這些正式權限。

任何 unknown path 一律 `FULL` fail closed，執行 legacy `test:dev-117:continuous` 與既有完整 QC。已分類的 `.github/workflows`、planner、DEV-012/117共同 release source只選 release-control 自身的來源、receipt、續跑、provider routing與recovery契約；package/build、abort-controller、database、authorization、worker、application與infrastructure各自依 changed responsibility 選擇，不再因 release-control 變更自動載入。未被本次plan選中的產品功能若另有缺陷，保存真實失敗並轉入其獨立修復任務，不阻擋本切片，也不得改判PASS。對產品與審查者只呈現 `preflight → build → migrate-if-needed → candidate-smoke → activate-readback` 五個邏輯階段；既有 executor 的內部 jobs 與收據仍可作為相容實作，不形成 DEV-122 的逐項人工驗收清單。

Planner只能減少 unchanged responsibility 的重跑，不能將 required provider check標為 skipped或把 local evidence升為release authority。每個 plan保存 base/head、changed files、slice reasons、gates、release phases與依失效機制選出的 evidence requirements；空集合也視為 unknown/full。Owner workflow只接受 protected exact main，planner不增加actor輸入、target/stage/SQL/env override，也不改 migration／IAM／Secret／traffic authority。

2026-11-19 地端入口分類補齊：精確的 `scripts/start-local-daily.mjs` 是 Platform 共用日常控制器的委派入口，與 retained TestAdmin 一樣選 `local-runtime` 並執行固定入口 QC；它不是 infrastructure 或正式部署輸入。Principal／Cookie、package、planner 的共同變更仍累加其 authorization、application、build、dependency 與 release-control 檢查。未知腳本仍 `FULL`，兩個 required checks 與既有保護不變。舊 `DEV101-CONTRACT-007` 對 reviewer 判斷的字串檢查失敗保留在 run `44477845293`，屬未變更的審核包責任，未在本切片改判 PASS 或修改產品流程。

Reviewed source revision、artifact build inputs與release attempt是三個責任。新的release ID、deadline或重試不得注入OCI image version或其他output-affecting build argument；image version使用exact source revision。相同產物的跨attempt重用仍須由executor讀回immutable digest、原始source/provenance、Docker target／builder／lock與當前scan政策，不得僅憑tree相等或改寫舊receipt宣稱重建。

### 26.4 Pinned in-flight source and bounded read recovery（2026-10-18）

長任務的來源以 freeze／dispatch 時已綁定的 exact merge commit／tree 為準，不追逐持續移動的 main。`dev012-verify-official-source` 仍要求允許的 main workflow 與 checkout=`GITHUB_SHA`；owner runtime 的 workflow SHA／capsule equality、期限、service concurrency 及現況驗證不變。當 main 前進，GitHub provider exact SHA compare 必須回傳 `ahead`、`behind_by=0`、正整數 `ahead_by`，且 base／merge-base 皆為原 source；唯一 merged PR、tree、現行 branch protection/ruleset 全部仍須成立。拒絕 divergent、removed、未知來源；不替換 source、不新增舊版發布或 downgrade override。Verifier 結果另記 observed branch revision、HEAD/ANCESTOR 與 read retry 次數，歷史收據不重寫。[GitHub compare API](https://docs.github.com/en/rest/commits/commits#compare-two-commits)

`dev012-read-retry` 為 official-source 與 owner transport 的共同 GET 復原入口（GitHub run、Cloud Run/provider JSON、固定 generation 的 GCS bytes）。每個讀取最多三次，含退避共用 20 秒（official source）或 30 秒（owner）上限；已辨識暫時網路錯誤及 500/502/503/504 退避 500/1000 毫秒。429 必須有可遵守且不超過 5 秒的 Retry-After；剩餘期限不足也停止，不提前重送。401/403/404、JSON/契約錯誤與未知故障不重試；POST/PATCH/DELETE、token 刷新、IAM 擴張均不在自動重試範圍。未知寫入仍先 provider readback，沒有盲目 Job 重送或延長 capsule 期限。

本機 `npm run test:production-slice:affected` 預設將每個完成群組立即寫入 `output/qa/release-efficiency/checkpoints/` 的 immutable receipt，失敗也保存並停止下游；重啟只重用 24 小時內相同 clean HEAD/tree、測試命令、依賴 lock、Node/OS、sparse scope 與環境 hash 的最近 PASS。dirty／不明輸入、較新 FAIL、損壞、過期、`--fresh` 都重跑；不寫入環境明文。只有 unknown-path `FULL` 從既有 continuous test manifest 展開；已知責任只執行 planner 的 affected groups。CI/GitHub Actions 與 owner profile 禁止讀本機快取，provider required checks 不減免。本機 checkpoint 不作 production authority，也不聲稱驗證跨來源等價；無關文件依 §26.3 分流，真正與 Git HEAD 綁定的測試不任意跨 SHA 重用。Planner 包含刪除與 rename 的舊責任，避免錯判 docs-only。

Owner 產物沿用既有 immutable build／migration receipts 與 source/profile/live-state 驗證，不另建快取。RD readback submission 續跑保留原 observedAt，只比對相同 operation/source/digest/args 的 sealed intent；重啟先查回既有 execution，不因新時間誤拒或再次提交。原失敗收據保留。已終結或過期 capsule 仍走既有 recovery／重新準備。

若 migration Job 已有成功 immutable receipt，但舊 owner failure handler 在 terminal／control publication 前失敗，fresh exact-main attempt 不得把 serving baseline 與 installed database source 混為同一事實，也不得因舊 capsule 不能重新 dispatch 而重送 migration。AI-PDM paused-repair intent 可帶唯一 closed `aipdm.applied-migration-continuation.v1`，只含 prior source、同一 prior capsule root 的 exact prepare／migrate refs，以及 fixed RD ledger readback result ref。Owner 必在任何 provider mutation 前驗 prior source 為 current source 的 merged ancestor、migration-only build provider proof、完整 migration receipt／Principal fence／recovery join、read-only ledger35 intent／Job／Execution／native receipt、runner source/digest compatibility，並證 current migration input 與 installed 35-entry prefix完全等價；之後只沿既有 `HISTORICAL_EVIDENCE_REUSED` 零 Job association。此 continuation 不授予 prior app image／traffic release authority，不改寫舊 receipt，也不接受任意 skip-migration、caller SQL、ledger34／33、缺漏或未知證據。

固定 `.github/workflows/read-ai-pdm-rd-permission-state-production.yml` 作為 closed diagnostics 與 recovery operation 的共同入口，保留原 WIF filename、main/source gate 與 concurrency。唯讀 `rd-permission-state`／`service-state` 在 `inspect` job 使用既有 deployer／verifier，不綁 production environment 人工 approval；具正式寫入的 `openswx-dispatch-recovery` 必須轉入唯一 `recovery` job，保留 production environment approval。`source/rd-permission-readback` 沿用既有 RD operation 與 deployer；`source/production-diagnostics` 僅接受 `{schemaVersion:"aipdm.production-diagnostic-operation.v1",kind:"service-state",operationId,sourceRevision}`，由現有 verifier GET 固定 `jenfu-platform-prod/asia-east1/ai-pdm-prod`，只輸出 revision/generation/traffic，不讀 DB、執行 Job、輸出 env/Secret 或變更服務。兩者都接受 `gs://jenfu-platform-prod-aipdm-release/source/<namespace>/<name>.json#sha256=<hash>`，禁止任意 target/command/SQL。Current protected-main workflow source 與 immutable operation source 分別驗證：executor 必須是 exact clean main，operation source 必須是其已合併祖先；內容 hash、closed kind、固定 target、actor/runner、route 與 fixture 未變時，可在 WIF 下重用既有 operation，main 新增 commit 本身不要求本機 ADC 重新發布。來源不相容或無法證明 lineage 時，必須在 provider read 前拒絕。新的服務狀態快照以 content hash 寫入 own `receipts/diagnostics`，不覆寫舊 readback；沒有新增 IAM/WIF/Secret 資源。新增不同診斷能力仍須同一入口的 source review/CI，不是任意 workflow 放權。

其中固定 WIF provider resource 為非機密 workflow source；唯讀 `inspect` 不得再依賴只有 `production` environment 才能解析的 variable，以免把讀取能力重新綁回人工 approval。WIF provider 只對 exact main 的固定 diagnostics workflow 免除 environment claim；正式 deploy workflows 仍必須帶 `production` environment claim。寫入型 `recovery` 仍由 `production` environment 與既有 WIF 身分共同保護。

變更範圍仍由 §26.3 planner 決定；不取消 required CI，release-control 只執行其自身 gate，unknown path才使用 full fallback。既有授權在同任務正常重試中延續，不因 SHA／attempt 改變重問，但不擴張責任面。本修訂不影響正在執行的既有版本，也不宣告正式發布或 DEV-122 驗收。

continuous／QC／affected-slice runner 共用 `scripts/dev117-test-environment.mjs`，在啟動選定測試前實測其 temporary Git/config、shared Git metadata 寫入及 loopback listen/read 能力。任何需求不可用都以 `BLOCKED / tests=NOT_RUN`、exit 2 結束；不再等完整套件逐案回報同一 sandbox 限制。既有失敗仍保留；執行端可在已核准的 host／CI 重跑相同命令，預檢不得自行提升權限、跳測或將環境不足視為 PASS。純 planner 測試不取得無關能力；required checks不減免，full manifest僅由unknown-path fallback選用。

2026-10-23 DEV-123 forward-prefix 相容修訂：以上零 Job 重用只適用完整 migration input 等價。若受審的完整 38-entry input 保留已證 35-entry 的逐筆 source／applied SQL 與 migration 設定，並追加既定 086–088，沿既有 `FORWARD_APPLIED` 提交真正 migrator、驗證 38-entry native receipt；舊 readback 僅證歷史 35-prefix，不能稱 current38 ledger 已被 closed35 probe 查驗。歷史 content/profile 與 35/34/33 probes 使用經原 immutable bundle 核對的前綴投影，完整 current bundle 仍獨立通過既有 source/content proof。舊 Principal fence／recovery 只保留歷史 binding；實際新 Job、native receipt 與未知 submission 的 fence join 統一依 `requiresPrincipalOnlyMigrationFence`，不能把歷史 MANUAL0 fence 當現行權威。真正待執行的073仍須原 live fence。

同一 principal workflow 對 `FORWARD_APPLIED` 在 prepare／build／migrate 後結束；只有 sealed admission 明確為 `HISTORICAL_EVIDENCE_REUSED` 才沿原 applied-completion steps。OrgMaster consumer 相容及其正式操作責任確認後，完整 owner workflow可接續**同一 capsule 已存在的 prepare 與 migration-admission**；所有 current native/source proof仍在 candidate 前驗證。這是既有 schema-first 順序的接線修正，不新增workflow、actor stage override、IAM或receipt種類，migration不自動套用新矩陣。

2026-10-24 DEV-123 到期續接修訂：已完成 schema-only 的38筆native receipt，不因原capsule到期而重送Job。fresh producer可增加唯一封閉索引 `forwardAppliedMigrationContinuation={schemaVersion:"aipdm.forward-applied-migration-continuation.v1",priorIntentRef,priorPrepareRef,priorMigrationAdmissionRef}`；三個immutable refs必須同一release／capsule hash，native migrate ref只從已驗的prior admission推導。舊v1 `appliedMigrationContinuation`／35-prefix及worker runtime/ref binding原樣保留；prior不得再帶forward索引，禁止自指與遞迴。完整prior38的source／build／provider／native／admission關聯須驗證，current full38的source/applied SQL及migration設定須完全等價；35 probe僅作歷史證據。普通073 live fence及普通worker repair流程不變。

applied-only observation只驗此次app source/build與DB history，先驗v1及runtime/ref、且deployment不得含新worker build；不把保留的舊worker descriptor當current app來源重播。歷史內容解析沿既有opaque root的600秒觀察budget，所有舊寫入時間仍驗原sealed deadline；執行當前stage仍在每次provider動作前後驗fresh intent期限，不延長或改寫舊capsule。Proof object identity／root／hash／max8及artifact provider驗證保持。

fresh migrate驗完prior38及full38等價後，產生自己的標準migrate stage association與admission；association精確綁current source／manifest／deployment及prior native ref，聲明零Job、未作current DB read（live state仍UNKNOWN），不複製舊stage bytes。現行migrator在Job POST前必seal固定submission intent，因此此分支及replay必先取得該current URI的positive MISSING；DENIED／UNKNOWN／已存在均停止。既有admission不可略過prior proof重驗。disposition如實為`HISTORICAL_EVIDENCE_REUSED`；從sealed intent派生admission `schemaStageOnly:true`及CLI `schema_stage_only=true`，principal workflow的13個writer後續步驟全部拒絕此旗標，仍停在schema階段；consumer就緒後由既有完整owner以同一fresh capsule續接。沒有新增mode、workflow input、SQL、IAM或Secret，也沒有新增人工GO。

2026-11-22 ordinary artifact-policy abort continuation: the existing prebuild-abort basis may carry one `preparedBuild` with `failedBuildCount:1` only when both sealed rollback and terminal record `ARTIFACT_POLICY_FAILED`, no later release stages or migration submission exist, and the existing unsealed-provider-build reader verifies the exact source, immutable generation/hash, full build recipe, terminal owner window and two stable Build inventories. The existing migration inventory reader must also prove no execution from this attempt. Inherited bases revalidate the same evidence and compare the complete preparedBuild projection. Consecutive prepared artifact-policy aborts follow their sealed inheritedBasis to the original RELEASED anchor through the existing depth-eight, cycle/hash-checked evidence context; no failed attempt becomes the serving anchor. This is quiescence evidence only (`releaseAuthority:false`, `artifactPolicyPassed:false`, `migrationVerified:false`); fresh release still rebuilds and passes current artifact policy. Zero-build and sealed/unpublished-build paths retain their own checks. Current submission tags must additionally match the recomputed createBuild input hash and immutable submission claim; the original three-tag historical form remains supported.

### 26.5 Source authority and artifact transport separation（2026-10-19）

Active owner release 的跨元件來源權威只由 protected release intent 的 exact `sourceRevision`／canonical tree source lock，以及 worker reuse association 的相同 `sourceRevision`／`sourceLockRef` 構成。app source object 與 worker source object 可由不同 OS、tar 或 gzip 實作產生；兩者的 archive SHA 不得互相比較，也不得用來決定 fresh／reuse、current／historical 或 candidate admission。candidate 另以 immutable worker image digest join；worker input 等價另以逐檔 manifest 與 effective recipe 驗證。

Archive SHA、generation、CRC32C 只屬單次上傳物件與其原始 provider build receipt 的 transport integrity，仍須在該局部邊界 fail closed。既有 v1～v4 descriptor／receipt 中的 `sourceArchiveSha256` 保留為 immutable legacy transport metadata，不重寫，也不再作跨 descriptor、跨 attempt、app↔worker 或 repair source authority。只有 provider readback 證明正式 rollback／recovery 不再引用舊 schema 後，才可另行刪除相容 reader；不得為了欄位減量破壞仍可合法復原的歷史收據。

Reader 能否讀已准入 revision、該次 profile 應採 current 或 historical policy、以及 executable bytes 是 current checkout 或 historical archive，是三個分離事實。validation mode 由 requested revision admission 決定；executable checkout guard 由明示的 byte-origin 決定，不以 `reader.isHistorical` 同時代理三者。歷史 profile／receipt 的 deadline、security 或執行政策不得延伸成本次 attempt 的 authority；新 attempt 仍使用 current profile、fresh deadline、current security readback 與既有 unknown-write readback/recovery。

### 26.6 Release evidence boundary and special-path isolation（2026-10-21）

日常 `full_release`／`build_only` 只接受 reviewed source、current release prerequisites、current build／migration evidence 與 candidate／activation decisions。一次性 data cutover、program-only、principal-only、paused-recovery 及 applied-migration continuation 是特殊 workflow responsibility；它們的歷史 receipt 可作為 immutable provenance，但不得再被日常 owner path 當成 raw input 重新推導。執行器以 `dev117-release-control-policy.mjs` 分類 release mode；daily workflow 以 `PDM_ENFORCE_DAILY_MODE_BOUNDARY=true` fail closed。既有 protected principal workflow 保留單一 capsule 與原 WIF／concurrency：普通 principal intent 仍只能 `prepare → build → migrate`，RD ledger readback 仍只有唯讀 readback；只有同一 capsule 明確含合法 `appliedMigrationContinuation` 時，才可沿該 workflow 續行 candidate／verify／activate／finalize，失敗走既有 rollback。不得以 sentinel、workflow 名稱或人工輸入單獨取得此能力，也不新增第二個 writer、WIF 或 IAM。

`prepare` 是 raw prerequisite 的唯一 live admission boundary：它把 source lineage、evidence scope、deadline、release mode、已驗 runtime config，以及 readiness 中後續真正需要的 data-cutover refs／terminal-transition fact，正規化為 `jenfu.dev117.release-evidence.v1`，封入 immutable prepare receipt；不得把整份 raw readiness 包進 model 交由下游再解讀。build／candidate／verify／canonical 只消費該 model 或其後續 stage receipt，不再重讀 runtime／readiness raw receipt。Migration Job 的 native receipt 只在 `migrate` 驗一次，之後封成 `migration-admission` stage receipt；candidate／finalize／rollback 使用 admission，不再各自重解 raw migration schema。未知寫入而尚未形成 admission 時，rollback 才讀 submission/native readback 決定 `UNKNOWN` 或安全 disposition。正式 provider receipt、candidate／traffic 與專用測試帳號行為仍是正式驗收，不以本機模型取代。

owner CLI 將實際 stage error code寫入 GitHub job output；failure recovery 只把本次 code／family 訊號封入 rollback／terminal receipt，不接受操作人員提供的 ambient history JSON，也不在 rollback 或下一次 `prepare` 前追讀歷史 terminal。Planner 的純函式依既有 CI／attempt evidence辨識同一 failure family，再發兩次時輸出 machine-readable 的 `TRIGGER_AI_COO_REVIEW`／`ai_coo_review_requested`，喚醒一次規則合理性與共同機制審視；它是停止逐點補丁的開發訊號，不是 production prepare／rollback gate、人工簽核或 provider gate，也不得阻斷下一次 `prepare`。來源、權限、資料一致性及復原等既有安全檢查仍各自 fail closed。daily mode boundary 在 app-specific continuation 深度解析之前執行，且啟用時 workflow ref 必須精確等於 protected daily workflow；rollback 亦須通過 protected GitHub context。原有 required CI、source／permission／data safety 與 rollback/recovery 邊界不變。

2026-10-23 DEV-123 daily-entry 相容修訂：完整 owner可在其 exact protected workflow、`full_release`、非cutover／program-only／cleanup 的上下文接續上述已完成schema階段的 applied-prefix capsule。保留 sealed prepared evidence 的 `special_recovery` 原分類，不能為通過日常入口改寫舊model或收據；入口的相容判斷不是新模式或actor flag。未具同capsule既有 prepare／migration-admission 的新capsule不可直接從此入口開始；malformed continuation、來源／prefix／native proof缺失仍在effects或candidate前拒絕。其他special、principal-only、build-only與錯workflow仍沿原daily拒絕。此範圍前向取代上一段一律阻擋 applied-prefix full-owner續接的解讀，不解除其他special路徑邊界。

### 26.7 WIF-owned applied-continuation capsule refresh（2026-10-22）

已套用 migration 的 continuation 不再要求操作者以本機 ADC 為每個新 app-only main SHA 重建 diagnostics operation、worker artifact 或完整歷史證據包。既有 protected principal workflow 先以 verifier WIF 分類輸入；RD readback capsule維持原唯讀路徑且不取得 builder token。對合法 `appliedMigrationContinuation`，同一 workflow 才以既有 verifier／builder／deployer WIF 建立 fresh exact-main source lock、runtime、infra-reuse、routine authority與release intent，並輸出單一 effective capsule供後續既有 stages使用；不新增 workflow、IAM、Secret、operator input或第二個 writer。

App source與 retained finite-worker source是分離的 artifact identity。舊 worker descriptor只有在其 revision 是 current exact main 的祖先，且已驗 manifest 中每個 worker input在 current main的bytes／size／SHA-256完全相同時才可沿用；runtime binding保留descriptor自己的source revision，app intent則綁current source lock。來源分歧、worker bytes漂移、profile不相容、缺 continuation、過期／畸形 ref或 provider readback不一致均須在新receipt或正式mutation前fail closed。新attempt只刷新attempt-owned deadline與receipts；不改寫舊receipt、不重建相同worker、不重送已套用migration，candidate／traffic與rollback仍走原executor。

Applied-migration continuation 中的 Principal recovery receipt、fence 與 recovery revision 只保存 migration 當時的不可變歷史來源與撤離證明；它們不再代表目前 app runtime、traffic 或 rollback 權威。fresh intent 的 `previousRevision` 才是當次服務基線，deployment → migration-admission → candidate → entrypoint及後續 verify／decision／activate／canonical 必須逐段綁定該 revision、exact candidate 與 live provider traffic；失敗後的 rollback／terminal／control也必須記錄同一 `previousRevision`。只有既有已封存、candidate-null、`NOT_APPLIED` 的 prepare 前失敗形狀，可為相容舊收據保留 recovery revision，且該值不得授權 current traffic。已形成 `HISTORICAL_EVIDENCE_REUSED` candidate chain 的 `ROLLED_BACK` 續跑必由 applied-continuation reader 驗完整 chain 與 live current baseline，不得再送入 Principal-only forward-repair reader或回到歷史 MANUAL0 recovery revision。

若 fresh applied-migration attempt 已封存 `prepare`，provider Build 已完成，但 artifact policy 在 build／provenance／SBOM／scan stage receipt 寫入前拒絕該映像，續接器可只把它辨識為 `QUIESCENT_UNSEALED_PROVIDER_BUILD_NOT_REUSED`。此形狀只接受精確的 prepare prerequisite／abort-basis join、`ARTIFACT_POLICY_FAILED`、唯一且兩次清單一致的 terminal Build、exact source object generation／SHA-256、完整 build step recipe、無外加 dependency／Git config／secret／artifact output、exact builder／service account／tag／image digest／owner-run window，以及兩次一致且每筆 execution template／container／args 均可檢查、無本次 source、output 或時間重疊的完整 migration execution inventory；任何 later stage、migration submission、active／ambiguous／不完整 provider state、`DENIED` 讀取或 join 漂移均 fail closed。該失敗 image 的 `releaseAuthority=false`、`artifactPolicyPassed=false`、`migrationVerified=false`，不得重用為下一次 build 或發布證據；fresh source仍須重新執行 provider build 與 artifact policy。

### 26.8 DEV-127 administration consumer migration and compatibility（2026-11-05）

Current owner profile由既有40筆immutable prefix追加order41的`db/postgres/096_dev127_platform_super_admin_consumer.sql`，不得納入local-only091–095。Source與derived applied bytes均由既有migration bundle及owner archive proof核對；baselineCount仍15，ledger、Job／SA、DB、capsule schema、workflow stages、IAM／Secret及traffic權限不變。Historical 32/33/34/35/38/39/40 source proof繼續依原凍結內容驗證；41只接受完整既有prefix與exact096，不將缺失或未知suffix當成功。歷史program-only predecessor可在完整41 source profile下用原34筆profile驗證其歷史證明；本次authorization/schema功能發布本身不得使用program-only路徑。

16 小時 SSO 在上述 41 筆之後追加 order 42 的 `db/postgres/101_dev121_principal_session_16_hours.sql`。現役 `principal_session_time_order` 會拒絕超過 8 小時的工作階段。101 以同一交易將上限改成 16 小時，保留到期必須晚於簽發的條件與所有既有資料。AI-PDM 正式發布須取得此遷移的 owner receipt，Platform 才能開始簽發 16 小時工作階段。原先簽發的工作階段依既有到期時間失效。

`contracts/orgmaster-administration/v1/**`、DEV-127 registry／manifest／generated fixture及migration固定LF，保留producer exact-byte source pin；未知新版本或未分類路徑仍FULL。已審查DEV-127 consumer scripts/package分別選authorization，實際SQL／PGfixture另選database；requiredCI沿既有Production Slice QC驗current DEV-127 source tests，不免除原DEV-123 compatibility或原required checks。

DEV-127 app／authorization-only main CI 依 affected-slice 契約不建置未受影響的 DEV-125 Windows installer；正式 owner workflow 因此不得要求另一個 push CI 恰好存在同 SHA installer artifact。installer stage 改由同一 owner run 的隔離 `windows-latest` job，在 preflight 驗明 protected exact source 後直接建置並驗證 same-source installer，再以 workflow artifact 傳給 production build。該 job 只有 `contents:read`，沒有 production environment、`id-token`、GCP 身分、`actions:read`、跨 run 查找或下載；production build 仍重驗 sourceRevision／manifest／build evidence，image／provenance／capsule 的 installer 綁定不變。

實作gate=`scripts/lib/dev127-role-policy-release-gate.mjs`，由既有prepare/finalize/rollback呼叫。prepare receipt明示從096 commit到compatible consumer部署＋owner catalog upgrade之間的policy-write暫停；普通v1讀取保留，舊v1writer不可拿來governance smoke。finalize必須具正常canonical Principal SSO/session/unauthenticated-deny/logout proof，才寫own `control/dev127/compatible-artifacts/<digest>.json`；source-only、readiness-only與舊v1治理writer成功不構成此證明。正式owner upgrade僅在protected workflow、真FINALIZED control、terminal RELEASED與provider fresh 100%同一compatible artifact後，先建立own `control/dev127/role-policy-v2-activation.json` 再提交DB。失敗／unknown DB結果保留保守fence，依原receipt/status readback恢復，不刪fence以放寬舊rollback。普通rollback在traffic mutation前查fence與exact target artifact相容證明；DENIED/UNKNOWN不能當缺席。既有Principal-only DB-free maintenance沿原獨立exact recovery proof，不以新feature重寫／放寬它。以上只有own既有bucket、WIF transport及identity，沒有新IAM/Secret權限。

Closed post-finalize實作=`dev127-catalog-release-bridge.mjs`＋`dev127-catalog-job.mjs`＋`dev127-role-policy-upgrade.mjs`。同一releaseCapsuleRef的finalize在上述APP FINALIZED後封入own receipts basis，沿原source/migration-bundles transport與exact migration Job執行有限plan/commit/status operation，沒有新workflow input、actor、SQL或env override。Job不得假造protected GitHub context；其固定metadata migrator identity、Cloud Run execution/task、image內source policy、sealed capsule/deployment/runner digest與fresh100%服務image共同驗來源，核096 ledger checksum後由owner-only additive函數CAS提交。Unknown write先provider execution readback及新連線PG原command receipt；不能重送未知writer。既有runner executable-input compatibility gate涵蓋新模組／registry，變更須走既有image rotation。App已RELEASED而catalog後置失敗須保留原terminal與v2 rollback fence；finalize可沿同capsule重入readback，普通failure rollback不得覆寫原terminal或降回v1-only image。真正provider／production執行證據仍由正式流程產生，不以本機模型代替。

096只安裝新view／functions及撤runtime舊writer EXECUTE，不改active catalog或授予管理任用。先有真OrgMaster044/045 producer，再部署且驗明雙讀v1/v2的新PDMconsumer；之後才由source-protected owner command追加current catalog中的protected role，最後OrgMaster核current binding授予app-admin。升級前草稿寫入可明確回UPGRADE_REQUIRED，不能以靜態template重建現行catalog。Owner command、正常本人Google/UI及正式授權結果需各自readback，profile納096不代表已完成。

`dynamic-policy-v2` current publication一旦提交，v1-only舊PDMrevision不能作有效服務rollback：其decoder會fail closed，舊v4也沒有新app管理任用。升級後只可回到已證明支援v2的own revision／相容維護基線或forward repair，不得down migration、覆寫歷史publication或恢復runtime舊writer EXECUTE。此回復前置須在catalog升級前由owner release plan核實；本source回合未執行正式或provider動作。

#### 2026-11-06 owner source state and execution boundary

前一正式attempt `REL-AIPDM-DEV127-20261106-002`綁PR572 merge54f；normal runner build與APP_INFRA rotation已完成，owner migrate replay40／apply096，ledger41；candidate／activate／canonical／finalize／terminal原生RELEASED。後置catalog bridge的source upload DENIED，workflow42155111795因而FAIL，catalog operation／Job未執行；原terminal與v2 rollback fence保留。這不等於catalog upgrade、正常Google/browser或完整接受完成；最新owner-specific事實與source corrective見DEV-127 §8.4。

#### 2026-11-06 closed DEV127 operation source writer

現有主deployer只有source data-cutover cleanup及全object readback，不能建立DEV127 operation source；不以新IAM／Secret補權。normal `createOwnerTransport.putJson`僅對 `ai-pdm.role-policy-catalog-upgrade-operation.v1` 的closed validator、exact `gs://jenfu-platform-prod-aipdm-release/source/migration-bundles/dev127/<sha256(canonicalize(operation))>.json`、own bucket／source prefix及explicit generation-match0通過後，使用workflow已mint的 `AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN`執行單次create-only upload。缺token、wrongowner／URI／hash／operationshape皆write前拒絕；沒有自由token／path sidechannel。

所有receipt／control、Job執行與native consumer仍主deployer／既定migrator；source object metadata／media readback亦走主deployer。canonical newline bytes、CRC／SHA／generation驗證、412 exact reuse、conflict與unknown outcome不重送語意沿原shared upload。17項runner executable closure、SQL096、builderrecipe、sealed basis／Job／actor-bound guards及required checks保持。本次source-only修復不構成provider或catalog PASS；後續以新merged source、新capsule走normalownerattempt，由原gate算reuse／build與ledger replay，不偽造舊workflowSHA或另建recovery mode。

`dev127-upgrade-role-policy.mjs`僅保留read-only plan/status（BEGIN READ ONLY）；已刪除自由DBURL writer，commit在URL解析／Client建構／connect前無條件拒絕。loopback與`dev127_*`名稱不是disposable證明，CLI亦無SET ROLE／upgrade呼叫。受控local bridge已隨PR #571 protected merge；primary install／catalog仍未執行，current owner status見DEV-127 §8.4。Source／隔離結果不代表local privilege、正式資料或產品功能已完成；required CI、provider、正常登入與 UI 驗收各自保留未執行狀態。完整 owner-specific 結果與證據分母見[DEV-127 consumer contract](DEV-127-platform-super-admin-consumer-contract.md) §6–§8。

#### 2026-11-06 owner migration-runner artifact builder

Runner executable-input refresh必先建own tool artifact，再由既有APP_INFRA rotation綁定digest；normal app `build_only`仍先prepare，不能繞過`MIGRATION_RUNNER_SOURCE_REFRESH_REQUIRED`或把app build當runner build。

AI-PDM唯一standalone入口為 `node scripts/dev117-build-migration-runner.mjs --source-lock-ref 'gs://jenfu-platform-prod-aipdm-release/receipts/<existing>.json#sha256=<hash>'`。只讀既有immutable source-lock；own checkout固定為CLI所在repo，必為clean exact protected-main merge來源。CLI重算Git tree identity／tree、source-locked profile與完整migration manifest，以原生official-source verifier向GitHub確認唯一merged PR、ruleset及exact-SHA兩required CI。沒有actor輸入的source／review／CI替代權威、任意root／profile／image／target／SQL／role或自由env override。

只將驗過own profile的artifact URI改為既有 `ai-pdm-migration-runner`、Dockerfile改為own `migration-runner.Dockerfile`、target=`runtime`，沿own `createOwnerTransport.createBuild`／Artifact Registry／scan／SBOM入口。builder固定 `aipdm-prod-builder`，repository／bucket只限 `aipdm-release`／`jenfu-platform-prod-aipdm-release`。Dockerfile新增stage名稱與YAML target不改runtime內容；原16項runner inputs全保留，YAML recipe加入compatibility closure為17項。共用createBuild仍強制app DEV-125 installer；同入口以request/source archive hash作provider lookup與immutable submission fence，僅provider INTERNAL_ERROR／EXPIRED或已證實400／401／403／429拒絕可在三次總界線內續接；unknown先bounded provider readback，查不到維持UNKNOWN，不重新POST。

成功後封存own content-addressed runner-build receipt，記source-lock/generation、profile與實際recipe/input hashes、source archive/generation/CRC、原Cloud Build request/provenance、immutable digest、Artifact Registry與當次scan／SBOM。相同input重用原build；不同source不能改寫既有build的source/provenance。此入口只建立source／artifact／receipt，不執行Job apply、SQL、runtime、traffic、IAM／Secret；後續APP_INFRA與normal owner release仍須各自既有gate及provider readback。本輪source/mock結果不是正式runner rotation、catalog upgrade或§6.3真人接受。

### 26.9 DEV-121 登出撤銷接收與快照分段發布

延用同一 owner profile、單一 capsule 及現有 stage 與 rollback。首次發布以來源固定撤銷接收 `1`、快照 `0`，保留中央查核；精確 canonical origin 作為 Google OIDC audience，接收端固定 Platform runtime 的 email 和 subject。候選與 canonical smoke 另以無憑證 POST 確認 dispatch、readback 都回 401，且現有登入 smoke 仍須通過。工作負載正向驗收使用各 owner 已有的受控身分。

主控先確認其他 owner 的發布屏障、全域登出及補送在正式已生效且驗證，再用新受保護來源將快照值改為 `1`。prepare 與 activate 核對現役 predecessor 的接收設定，首次快照切換的原生 rollback 回到接收版。若正式快照需刻意停用，以正常 owner release 將快照回到 `0` 並保留接收器，才依 pending 狀態評估上游回復。兩次不新增 IAM、Secret、workflow 參數或手動正規化正式資料；migration 與既有撤銷紀錄不倒退。

### 26.10 Inactive candidate delivery（2026-12-02）

使用者要求 DEV-132 部署正式環境但不切流。既有 owner workflow 新增封閉的 `executionMode=candidate_only`；沿用相同 immutable capsule、exact merged main、required CI、WIF、service-wide concurrency 與既有 app-owned 身分，不新增 stage／目標／環境／SQL／命令輸入或 IAM 權限。

- `build_only` 行為不變。`full_release` 仍為預設並沿原順序完成。`candidate_only` 僅執行 `prepare → build → migrate → candidate → entrypoint → verify → decision`，保留已驗證、0% 一般流量的 exact candidate；`activate-readback` job 不執行，因此不執行 activate、canonical 或完整發布 finalize／catalog upgrade。
- Source validator 檢查新模式及固定 job 條件；執行器亦拒絕 candidate-only 呼叫 activate／canonical／finalize，不依賴 UI 選項隱藏。交通切換方法在候選執行範圍拒絕；失敗清理可移除自己的 inactive tag、還原自己的入口基準。若發現候選已成為 active，報 `CANDIDATE_ONLY_TRAFFIC_DRIFT`，不在此模式自行切換一般流量。
- 特殊 migration／Principal-only／recovery authority 不因新模式放寬；normalizer 仍分別判定。候選驗證成功只代表 inactive candidate ready，不能記成已切流或完整正式發布。後續切流需有使用者授權，走既有 full owner 流程及有效 machine evidence。
- 候選模式的 prepare 另凍結已核對的 FINALIZED／RELEASED serving control，必須與 intent 的 previous revision 及 baseline ref 相符。decision 只封存 `CANDIDATE_READY`，不產生可啟用的 GO；再重驗原 revision 仍供應全部一般流量、候選 tag 仍為 0%，以精確 generation CAS 還原原 serving control，並讀回確認。未知寫入只讀回，不重送 CAS；外部 control／traffic 漂移拒絕覆寫。候選失敗完成自己的 tag／入口清理後，也還原該 serving control；不因停放候選而把 active head 永久留在發布進行中。後續正式切流使用新 full capsule，不把本次 CANDIDATE_READY 當 GO。

- 完整發布若因 `CANDIDATE_BASELINE_INVALID` 在建立候選前中止，下一次可用新 capsule 啟動。續接先核對已終止的 owner workflow、無新增遷移的完整原生 migration 收據與 admission 連結、候選及後續收據確實不存在，以及 Cloud Run 無該輪候選 revision。以原已正式發行的 capsule 驗證目前的服務仍由原 revision 承接 100% 流量、入口設定與權限模式一致、候選標籤已清空。新一輪仍執行正常發布驗證及切流。

### 26.11 Published canonical readback（DEV-121，2026-12-11）

同一受保護 owner workflow 新增 `executionMode=canonical_readback`，沿原 production environment、service-wide concurrency、verifier WIF 與既有 smoke Secret。只接受現役已發布 intent 的原 `releaseCapsuleRef`；官方 main／required CI 與 clean source仍必驗。這個模式不進 owner release-stage executor，原 release jobs 全跳過，不取得 builder/deployer，不建立映像、不執行migration、不改traffic/control或業務資料。原full/build/candidate模式與保護契約不變。

讀回先綁 active FINALIZED/RELEASED、published source 為執行source祖先、exact intent/terminal/canonical receipt、現役100% revision與image，再用同一正常 canonical smoke helper建立及登出煙測Session、讀me及料號工作台。執行後重讀service與control，漂移或失敗不可PASS。只新增create-only `receipts/canonical-readbacks/<run-id>-<attempt>/<hash>.json`，不覆寫發布收據；published intent舊deadline不當作新部署授權。此為正式HTTP讀回，非真人瀏覽器驗收；跨App切流前後依實際時間分開。

<a id="dev121-serving-capacity"></a>

### 26.12 七站應用連線上限（2026-12-14，候選）

[DEV-121 來源與讀回](DEV-121-login-session-permissions-and-background-jobs.md#seven-site-pool)。V3 單一實例，應用與代理各設上限 6，共用同一份額度。須以候選固定值重新產生並驗證 runtime config，舊值 8 的收據不能續用。歷史 profile 保留。

既有 0% 候選或有標籤的修訂仍可能連資料庫。七站前提是舊版先停止連線並排空，確認無第二可連線版本，才容許新版本連庫。現有單實例設定無法單獨證明跨修訂互斥。未具備此證據時不得啟動候選。回復亦須先排空，優先使用相同配額前版。若只能回到 8，需先確認 ERP 無可連線版本，由 Platform 重核原容量及回復順序。此次沒有執行正式轉換或回復。

<a id="dev121-split-owner"></a>

### 26.13 DEV-121 分次建置與終止的證據邊界（2026-12-14）

V3 單修訂發布的快取 prepare 必須先驗原模式。建置專用 capsule 不得接續完整發布。模式不符在 preflight 拒絕，後續建置、遷移、切流及 failure job 都不能藉此取得控制權。

只在一般發布已有封存建置、終止結果為 PRE_ACTIVATION_ABORTED / NOT_APPLIED 且兩份終止收據均為 RELEASE_EVIDENCE_MODEL_INVALID 時，分開查證先前成功的 build_only 及後續失敗的 full_release。須同一官方 repo、main、workflow、source、actor、首次 attempt 及同一 intent。原生核發端以既有 gh 唯讀比對兩次 preflight 的 dispatch 參數、prepare 摘要、建置結果、失敗代碼與終止摘要。不得輸出原始 log。不可讀、分頁不完整、時間交疊、關聯不唯一或其他模式均拒絕。Cloud Build 必須在原建置步驟內，deployment 封存必須在原建置 job 內，rollback 和 terminal 必須在第二次失敗處置步驟內。兩次與中間空檔均須無遷移執行或送出證據。

受保護 prepare 重新讀官方 run、jobs、服務及封存證據，核對 generation、雜湊、來源封存、installer、SBOM、掃描、migration bundle、實際舊版、入口、單實例與 100% 無標籤流量。重建結果必須與新來源的 authorization 及 readiness 兩份不可變憑據完全相同。無需在 workflow 增加讀取歷史 log 的權限。此證明只供安全續行，沒有發布、映像重用或遷移通過效力。跨 SHA 必須用新 releaseId 及合併後 exact main 的 CI 重新綁定，維持 26.12 的排空及回復限制。

### 26.14 建置步驟失敗且沒有輸出映像（2026-12-15）

一般發布在遷移前中止，只有 rollback 與 terminal 同為 PRE_ACTIVATION_ABORTED、NOT_APPLIED、BUILD_EXECUTION_FAILED / BUILD，才可核對此失敗情形。須兩次查到同一筆終止的 Cloud Build，核對來源物件與雜湊、不可變送出收據、建置配方、身分及執行時間。唯一 Docker 步驟須為 USER_BUILD_STEP 失敗、退出碼 1，且沒有映像或其他發布產物。不得有遷移送出、准入、執行或後續發布收據。仍須核對現役舊版、入口與流量。續行只證明該次作業已停止，不可採用失敗產物。新版本依原流程重驗並重新建置。

Docker 中間階段產生的 Cloud SQL 清單沿用正式 ledger 版本映射。原 SQL 來源與雜湊保持不變，輸出檔名、順序與版本採用 116、117，原 112 至 115 的意義不變。重複版本仍拒絕。

## 27. R25 provider-proven IAM correction（current additive authority）

AI-PDM APP_INFRA stage A新增own builder的project metadata-only `roles/storage.bucketViewer`、`roles/containeranalysis.notes.attacher`，以及regional Artifact Analysis bucket上`roles/storage.objectAdmin`；最後一項必以condition鎖定encoded `asia-east1-docker.pkg.dev%2Fjenfu-platform-prod%2Faipdm-release%2F` prefix。Project-wide Storage Admin／Object Admin、OrgMaster／Platform prefix及sibling artifact讀寫均禁止。

Stage B新增`google_cloud_run_v2_job_iam_member.migration_runner_with_overrides[0]`，role=`roles/run.jobsExecutorWithOverrides`，resource=`ai-pdm-prod-migration-runner`，member只能是`aipdm-prod-deployer`。既有exact-job `roles/run.invoker` additive保留以避免已套用Terraform state發生replace／delete；不得把兩者提升到project scope，deployer仍不能update Job、actAs migrator、改image／command／DB或操作sibling。Fresh saved plan只允許新地址create及既有地址read／no-op。

R25未dispatch AI-PDM，故沒有可沿用的AI-PDM build／migration／candidate／traffic authority。修正提交後須由Platform DEV-012 fresh cohort重建AI-PDM source lock、APP_INFRA_B、capacity／readiness mirror、runtime與intent；owner build必自行完成SBOM，不得再依賴人類token補跑。

## 28. R28 exact provider readback correction（current additive authority）

AI-PDM owner controller不得使用Cloud Run generic operation作completion authority。Service mutation保留operation name作稽核欄位，但只輪詢`ai-pdm-prod` exact Service並驗requested entry fields、fresh generation／etag、settled及template／traffic projection不變。Migration run前後完整分頁列出`ai-pdm-prod-migration-runner` child executions，只接受一個先前不存在且container args與current immutable bundle／output refs完全一致的新execution，再以exact execution GET至terminal；零筆、多筆、舊execution、args drift、不可讀或deadline均FAIL。

Shared production DB roles／schemas不是AI-PDM business migration的owner。Platform S2 bootstrap receipt須綁同一release ID、Platform source與exact production target，證明neutral／app roles、`ai_pdm_core／ai_pdm_contract` schema、IAM login memberships、direct CONNECT、group／PUBLIC denial、`public`無business object及bootstrap Job cleanup；coordinator在其PASS前不得dispatch。本owner收到有效intent後仍只執行自己current 15-entry forward-only migration，不得內建、重跑或修補shared bootstrap。

<a id="dev012-r66-ai-pdm-data-cutover"></a>

## 29. DEV-012 R66 one-time production data cutover（current additive authority）

R63 的 `principal_not_active` 是正式資料權威缺件：legacy `jenfu-ai-pdm-prod / ai_pdm` 有160 tables、3,623 rows，neutral `jenfu-platform-prod / jenfu_prod / ai_pdm_core`僅有DDL／contract seed。R66不得新增第二個管理員、採email fallback、搬入non-production或把DDL replay當成資料搬移。

### 29.1 Exact source surface

新增 `config/release/dev012-ai-pdm-production-data-cutover.json`、`scripts/lib/dev012-production-data-cutover.mjs`、`scripts/lib/dev012-production-data-cutover-provider.mjs`、兩個CLI、兩份local／recorded-provider test、isolated PostgreSQL test與QC。修改V3 profile／validator、owner CLI／runtime／stage executor、migration-runner image、Terraform storage IAM、plan complete-set、package commands與isolated PostgreSQL runner。產品feature、已套用的001～063 migration SQL、DEV-116 producer、legacy Terraform state及sibling repo source均no-touch；R71另外只新增forward-only 064並把current denominator升為15。R72 provider evidence再證明FK catalog不足以表示DEV087的polymorphic trigger dependencies；current plan另固定六條`canonical_workbench_states／pdm_work_review_requests`對concrete entity／work table的trigger dependency，source bundle與target import必須exact join同一dependency set。

V3 profile的data authority模式固定為 `CUTOVER_OR_LIVE_AUTHORITY`，共同contract SHA-256=`857f8a94ab13f63071156f85e76e5c675b348588b1126c147e0e54b431b6e8c5`，profile Git blob SHA-256=`65615262dab40b713759427f9e63069857be3dce46da439b01a51f1f9a81683c`。第一次release只接受同release／source的 `DATA_READY_FOR_CANDIDATE` handoff，完成live cleanup後，後續ordinary release只接受前次owner terminal、handoff與cleanup三者互相hash-join的 `NEUTRAL_AUTHORITY_LIVE` completion receipt。

### 29.2 Provider state machine and safety

唯一可執行入口是app-owned provider CLI；`run`固定依序執行 `prepare → fence → export → import → reconcile → handoff`，失敗時先清task resources，再依保存的etag與baseline恢復legacy access並發布terminal abort。Export只由task-owned Job以repeatable-read／read-only將151張table直接寫入own release bucket immutable generation；Import只由neutral task-owned Job以serializable transaction、advisory lock、FK＋受控trigger dependency topological order及self-FK convergence寫入 `ai_pdm_core`。任何bundle缺少、增加或漂移固定trigger dependency set均在DB write前`DATA_CUTOVER_IMPORT_PLAN_MISMATCH`。Raw row不得落本機、stdout、receipt、Git或non-production。

Temporary IAM只授權legacy migration SA在exact release object prefix建立物件；兩個Job與IAM在handoff前須不存在。Owner `prepare`與`verify`都重讀handoff及export／import／fence／teardown receipts；candidate、smoke與traffic無法繞過。Owner `finalize`發布RELEASED terminal後自動用generation precondition刪除exact raw bundle，再發布completion receipt；cleanup失敗不回滾已live服務，但DEV-012不得Complete，且不得刪legacy DB／service／Secret或解除Billing。

### 29.3 Current verification and release boundary

2026-09-15 current local evidence：`npm run test:dev-012:data-cutover` 18／18 PASS、`npm run test:dev-117:continuous` 32／32 PASS、`npm run qc:dev-012:data-cutover` PASS、`npm run qc:dev-012:data-cutover:postgres` PASS、DB boundary PASS、typecheck PASS、isolated production build PASS、`git diff --check` PASS。Production R72已由provider完成15-entry migration與immutable export，但import因舊FK-only order觸發`DEV087_WORK_REFERENCE_MISMATCH`而serializable ROLLBACK；legacy access與原traffic已恢復、HTTP 200、task Jobs／temporary IAM零殘留，R72 terminal disposition=`RECOVERED_ABORT / releaseAuthority=false`。

Current source修正尚須commit／push與fresh source freeze；新release必須重建migration image／APP_INFRA、Billing／quota／backup／PITR／catalog、cutover handoff、post-import capacity及所有production-bound receipts。R72任何receipt不得升格或重用為release authority。任何UNKNOWN、raw-data boundary、catalog、UID、hash、transaction、trigger dependency、cleanup或restore失敗均停止，不得dispatch candidate。

## 30. R78 production result與ordinary-release boundary（2026-09-15）

`DEV012-REL-20260915-R78`以frozen source `91de3a65df58dc60ddde88aab5263e9470a84565`完成owner十階段；GitHub run `34952087442`全stage成功，terminal=`RELEASED`、`remainingHumanAction=0`。Immutable artifact=`asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm@sha256:a79ff49747342dc33c7aec7c189cf220540c3851f5614667d64ec97e18dd844e`，revision=`ai-pdm-prod-29a4a765563c`、100% traffic、canonical=`https://ai-pdm-prod-9536592944.asia-east1.run.app`。

One-time cutover完成151 tables／3,569 rows，identity remap與row／hash／FK reconciliation exact PASS；legacy fenced，task Job、temporary IAM與raw bundle cleanup成立。Candidate與canonical的auth mode、session create／reload、DB、permission deny、revoked session均PASS；AAL1 workspace password啟用，TOTP=false。

後續ordinary AI-PDM release只凍結本repo並操作own artifact、migration、service、Secret、entrypoint、traffic與rollback；不讀取或重部署Platform／OrgMaster。Shared foundation只以verified receipt hash作input。Legacy及`RETAINED_UNUSED_EDGE` retirement另立exact-resource gate，不是本DEV殘留；本節是post-release governance，不改R78 source provenance。

## 31. 2026-09-16 R78 workbench authority incident recovery（current additive authority）

R78 的 151-table／3,569-row cutover、revision 與 artifact provenance 不變；production incident 的直接失效條件是
R78 service template 未注入 `PDM_BUILD_COMMIT`，而 cutover 又正確保留舊正式 authority commit
`bb30682c0a9671fb66564127643ccf3913fa732b`，使 runtime fallback=`local-dev` 與 singleton 不一致，圖號與料號
workbench 因 fail-closed 回傳 503。這是 runtime authority handshake/cutover rebind regression，沒有證據支持
資料遺失或要求 151-table 重匯。

本次只允許固定 incident `AIPDM-AUTHORITY-20260916` 的 app-owned recovery workflow：

- workflow=`.github/workflows/recover-ai-pdm-workbench-authority.yml`，唯一 dispatch input 仍是含 SHA-256 的
  immutable `releaseCapsuleRef`；target、service、revision、artifact、commit、DB、backup、row count、stage、command、
  SQL 與 activation 皆不可由 operator 覆寫。
- recovery controller 必須是 official `main` exact commit，target 固定
  `jenfu-platform-prod / asia-east1 / ai-pdm-prod`。候選重用 R78 exact artifact digest，只在既有 template 增加
  `PDM_BUILD_COMMIT=91de...` 與 task-owned candidate origin；其餘 template projection、general traffic、Secret、
  Cloud SQL、IAM 與 sibling resource 必須不變。
- 正式 DB 在任何候選 write 前已有 on-demand backup `1789532631908=SUCCESSFUL`，PITR、14-backup retention 與
  deletion protection 保持啟用。Cloud SQL query export先證明singleton=`canonical_only/bb30682c.../dev090-v1/row_version=8`；
  唯一允許的DB mutation是serializable CAS將expected_commit改為R78、row_version 8→9，pre/SQL/post bytes與SHA須進
  capsule v2。禁止重匯、DDL、migration replay或任何其他row/table mutation；candidate之後不得再寫DB。
- Candidate 維持 0% traffic。Authenticated verifier 必須從圖號／料號 response 的 signed contract-token payload
  讀回 `mode=canonical_only / schemaHash=dev090-v1 / expectedCommit=91de...`，並同時證明圖號 `50`、料號 `59`、
  aggregate `109`。這是 authority singleton 的 application delivery-path readback；任一 503、count、actor、commit、
  schema 或 token mismatch 都在 traffic 前停止並清除 task-owned tag。
- Candidate origin 必須由 Cloud Run provider readback 的固定 `service.uri` 推導，並與 tagged traffic status URI exact
  相等；不得從 canonical hostname 猜測。Candidate 任一 post-mutation failure 均須以 active revision 與 tag readback
  清除 task-owned tag，包含 provider 回覆失敗但 mutation 已生效的 unknown-outcome 情境。
- `activate` job 必須停在獨立 `production-activation` protected environment；candidate PASS 不構成 GO。只有本次聊天
  的另一個明確 activation 決策後，才可核准 traffic-only mutation。Canonical 圖號／料號 smoke 任一失敗即恢復
  `ai-pdm-prod-29a4a765563c`，不變更 DB。
- Incident 執行期間，既有 WIF provider 只可暫時增加此 recovery workflow 的 exact `main`／`workflow_dispatch`，
  且 environment 僅限 `production`、`production-activation`；repo／owner ID 與原 release workflow 條件不可放寬。
  Terminal 成功、取消或確認不再續跑後，必須回復原始只允許正式 release workflow 的 condition 並 readback。

這是 R78 exact-artifact recovery，不取代 ordinary V3 release。後續 V3 CAPA 必須把 runtime commit binding 與兩個
authenticated workbench probes納入正常 candidate／canonical gate；在該 forward fix 完成前，不得宣稱同類回歸已永久關閉。

<a id="dev122-b23-paused-app-repair"></a>

## DEV-122 B24 CURRENT（B24 native prebuild source 修正／實際本地 QC 完成；正式 release NOT_RUN）

現行狀態 `B24_LOCAL_BEHAVIOR_QC_PASS`；同一 freeze 的實際 local acceptance：[B24-final-local-qc-binding.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B24/release/B24-final-local-qc-binding.json>)（SHA `c992695b41a78eb454f181376a9c08735453371e80b11a12a4cb1d42fca11de3`）。不構成 production release authority。

- 本輪僅修既有 native reader 的第二 historical path allowlist，加入既有 prebuild-list-readback.tf；第一 revision admission、max8、source/root 與 IAM/resource guards 保留。
- 兩份既有測試補 genuine native Git 正負向量及 v3 → retained v1 → prebuild consumer；9 產品／9 測試的 18 個 executor inputs 綁定本輪 actual hashes，ROOT 37 IDs 保留。
- 原 proof-reuse 實際 155／155、完整 ROOT 37／37；原 continuous 實際 142／142；原 QC exit0。三命令同 freeze、四項 finally PASS，fail／cancelled／skip／todo=0。
- QC 的兩個 isolated-build markers 已綁定；primary invariant `database-absent`，artifact／primary／cleanup=true。
- Luna final actual behavior 未解 P1／P2=0；static 或 modeled PASS 不抵 provider／production 接受。

本輪實際證據：
- source-freeze：[B24-r1-source-freeze.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B24/release/B24-r1-source-freeze.json>)（SHA `7660dbe686d86aeb1b97f54d58c285008c0cbae29e4008b5afd1da94c0a90cd3`）
- proof-reuse：[B24-r3-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B24/release/B24-r3-proof-reuse-check-result.json>)（SHA `ab4c5a5aaaa0cd13dfb4415e59ba3b85399078c75417214470cdd73ba3c1938a`）
- continuous：[B24-r3-continuous-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B24/release/B24-r3-continuous-check-result.json>)（SHA `31513cd3d60480620eb4fd282a66a8f00054a730e3184d7d3cdf0a0feff4089d`）
- qc：[B24-r3-qc-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B24/release/B24-r3-qc-check-result.json>)（SHA `ce38d48a803bcc0cb676c3b21a092c90548191527e4b8a4f55d3f6f4f2691368`）
- independent-qc：[B24-r3-final-independent-luna-qc-review-r1.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B24/release/B24-r3-final-independent-luna-qc-review-r1.json>)（SHA `edfba32fe6894980790fd5dcbcb6eaf08c58a752b4aa139c407edaf639d66bb4`）

B23 為不可覆寫的 HISTORY_ONLY：PR240／原 main CI 與 baseline、source-freeze、input-reuse、reuse 實際 PASS，零 worker builds；descriptor-full 實際 exit1，OPENSWX_HISTORICAL_SOURCE_SCOPE_INVALID。它們不構成本輪新 source 的 PASS。
- 原 official/main：[B23-official-source.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/B23-official-source.json>)（SHA `940143c661b5a68c1f90e44526cca6fb5a0482551a8918e6515567754830e600`）
- 原 reuse：[B23-owner-r1-reuse-owner-readback.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-owner-r1-reuse-owner-readback.json>)（SHA `6bd60b0a162fbd424220376a304a1f37f709773968a0e562c8f62681881fc47c`）
- descriptor-full FAIL：[B23-owner-r1-descriptor-full-runtime-final.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-owner-r1-descriptor-full-runtime-final.json>)（SHA `96756c270d6ccc17e725b0fa1a9a1588ca5e9467d761e9d43e43753d6e113f45`）
- 原始 stderr：[B23-owner-r1-descriptor-full-stderr.raw.log](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-owner-r1-descriptor-full-stderr.raw.log>)（SHA `19382ddf3cdfbadd5ff507c14568f2ac1e1de41025d682bb07e35e5f37079531`）

下方舊 B23 CURRENT 改標 HISTORY_ONLY，整段 body 與更早 r6–r15 PASS／FAIL、契約及 adoption 原文、原 receipt 均保留；不改寫歷史結果。

本輪 B24 正式 PR／main／official qualification 待建立；owner release 後續 `NOT_RUN`；current DB `UNKNOWN`。正式 8 CAD／正常 API／UI 尚未驗證。Repair 變體零 SQL Job，不新增 schema、migration、API、CI、權利、資源、IAM 或 Secret。
Whole DEV：7 issues／29 groups NOT_ACCEPTED；native USER_PRODUCTION_VALIDATION_PENDING；supplier DISABLED_DEFERRED。Local model 不抵正式業務／UI 或 native 使用者驗證。

## DEV-122 B23 HISTORY_ONLY（B23 r15 實際本地行為驗證／Luna QC 完成；production NOT_RUN）

現行狀態 `B23_LOCAL_BEHAVIOR_QC_PASS`；證據入口 [B23-final-local-qc-binding.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-final-local-qc-binding.json>)（SHA `3f975c5cd11d6e50082ef0ce8932394391bf7dccec33d6d9aa3e86f7c9c56248`）。這是同一 r15 freeze 的本地行為接受，不構成 production release authority。

- 九產品／九既有測試；第九產品維持既有 IAM binary .tfplan ref validator 修正。generic sealed terminal 路徑維持 profile bucket／seal；AI-only ordinary abort 與 branded evidence context 保留。
- r15 proof-reuse 原命令實際 155／155、完整 ROOT 37／37；fail／cancelled／skip／todo=0。
- r15 修正 completed-first 時間格式 guard 順序：先驗 raw execution 與 marker timestamp，再保留原 terminal validator；原 continuous 實際 142／142；原 QC 命令 exit0；四項 finally 均 PASS，ROOT 引用同 freeze 的 proof-reuse，未重跑。
- QC stdout 兩個 isolated-build markers 已綁定；primary invariant `database-absent`，artifact／primary／cleanup=true。
- Luna final actual behavior verdict：未解 P1／P2=0；static 或 modeled 正例不冒充 provider／production 接受。

實際證據：
- source-freeze：[B23-r15-source-freeze.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r15-source-freeze.json>)（SHA `c8f02408c022f453830f2843a296d586a921e3f732c72df2893e5a41f5e34896`）
- proof-reuse：[B23-r15-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r15-proof-reuse-check-result.json>)（SHA `5b17f15d3f96d6bf1fa9c6d817a79467791bf6d13d4cae2ef45d24a917745ce1`）
- continuous：[B23-r15-continuous-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r15-continuous-check-result.json>)（SHA `7ec632fbe3ae90bd9c160c3c60f522419999a064a6534069dcdd5476741faf55`）
- qc：[B23-r15-qc-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r15-qc-check-result.json>)（SHA `39eab5ebfd547d13ee40c4d3f3c3df935e0bbad07b705520b3ea0cb36dde4ec6`）
- independent-qc：[B23-r15-final-independent-luna-qc-review-r2.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r15-final-independent-luna-qc-review-r2.json>)（SHA `ee70e650ab776e980f25b38f90ac273286258969092b3aa681e0c8d0fba79851`）

九個產品（exact hash 見 final binding）：
- `scripts/lib/dev012-owner-release-runtime.mjs`
- `scripts/lib/dev012-owner-stage-executor.mjs`
- `scripts/lib/dev121-owner-release-proof.mjs`
- `scripts/lib/dev121-preactivation-abort-continuation.mjs`
- `scripts/lib/dev122-openswx-bootstrap.mjs`
- `scripts/lib/dev122-openswx-owner-release.mjs`
- `scripts/lib/dev122-openswx-readback-iam.mjs`
- `scripts/lib/dev122-openswx-worker-artifact-reuse.mjs`
- `src/lib/openswx-metadata-dispatch.ts`

九個既有測試（exact hash 見 final binding）：
- `scripts/dev012-owner-prerequisite-producer.test.mjs`
- `scripts/dev012-owner-release-runtime.test.mjs`
- `scripts/dev012-owner-stage-executor.test.mjs`
- `scripts/dev121-owner-release-proof.test.mjs`
- `scripts/dev121-principal-owner-recovery.test.mjs`
- `scripts/dev122-openswx-bootstrap.test.mjs`
- `scripts/dev122-openswx-owner-release.test.mjs`
- `scripts/dev122-openswx-worker-artifact-reuse.test.mjs`
- `src/lib/openswx-metadata-dispatch.test.ts`

r6–r10 proof-reuse、r12 原 continuous 七個、r13 診斷單一 fixture 及 r14 原 QC 真實 FAIL 均保留。r14 QC 為 205／204／1 的 malformed timestamp guard-order 失敗；四項 finally PASS，aggregate 於此停止，後續 abort／DB boundary／typecheck／isolated build 未執行。下方舊 B23 契約／adoption／partial 狀態為 HISTORY_ONLY，原始證據未覆寫：
- [B23-r6-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r6-proof-reuse-check-result.json>)（SHA `4edb16ce804a8eefa51476533935add5f02adf95e2b9e429c79bf8f843a79ced`）
- [B23-r7-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r7-proof-reuse-check-result.json>)（SHA `05714ce4e2be0ee9020a964f69513466a85aca15c7f120d12fe36163e58435c8`）
- [B23-r8-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r8-proof-reuse-check-result.json>)（SHA `baa5029696b03171e52018292e3f91c5fa2bf752d5ea4465d261f97291ea8a4d`）
- [B23-r9-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r9-proof-reuse-check-result.json>)（SHA `243aeba0e4548619f815e15f3d11555319237c68901bb96189358ceef7fb662f`）
- [B23-r10-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r10-proof-reuse-check-result.json>)（SHA `ba1489e99dbf1b81f4ee629e345324d2aacb4dd356f0da8b44a13d7be3afc8f0`）
- [B23-r12-continuous-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r12-continuous-check-result.json>)（SHA `320a91a7327c3a1aa7b30cd25d9934a86393c0be129c2612661919aa40d3b337`）
- [B23-r13-continuous-diagnostic-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r13-continuous-diagnostic-check-result.json>)（SHA `ee8befe69474682d5596dddd6f658ccfe6fa764e40a7085c3bce82f57ca23b81`）
- [B23-r14-qc-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r14-qc-check-result.json>)（SHA `e9c8fd11d9cfa63a2526c3ed783750dac67d935306c308ba01c19e556ae7311c`）

r14 full155／ROOT37 與 continuous142 實際 PASS 僅為 HISTORY_ONLY；source 已因 r15 guard-order 修正改變，這些舊 PASS 不構成 current acceptance：
- [B23-r14-proof-reuse-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r14-proof-reuse-check-result.json>)（SHA `9f5b28578eda3482550a8c8d650d68c03be5dc0470a7a11bf9ad96dedee2ab07`）
- [B23-r14-continuous-check-result.json](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-r14-continuous-check-result.json>)（SHA `ae60e8218af50a390d3a3c128659c2a487d091ed1bbf97de9edbb238033fdb48`）

Production `NOT_RUN`；current DB `UNKNOWN`。Repair migration 僅歷史輸入等價取證，此變體零 SQL Job。不新增權利、資源、schema、migration、API、CI 或授權模板。

Whole DEV：7 issues／29 groups NOT_ACCEPTED；native USER_PRODUCTION_VALIDATION_PENDING；supplier DISABLED_DEFERRED。Local modeled PASS 不抵正式 8 CAD、正常 API／UI 待驗或既有 FAIL，無 production READY 宣稱。

## DEV-122 B23 HISTORY_ONLY paused app repair（2026-10-08；additive contract／架構定案／RD Implementation Ready）

本節是§26原有app-owned V3十階段的限定修復變體，不改workflow／single immutable capsule／full_release mode／service-wide concurrency／candidate0%／exact traffic與recovery authority。成熟度為RD Implementation Ready／架構定案，獨立契約QC PASS；實作IN_PROGRESS_PARTIAL／NOT_FULLY_TESTED／NOT_SOURCE_FROZEN、archive補遺QC PASS／已採納、production NOT_RUN，契約QC不構成production authority。完整current schema與joins見[DEV-122 B23](DEV-122-ai-pdm-internal-function-issues.md)及[immutable contract](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-paused-app-repair-contract-r3.json>)（SHA-256 `4d0b0f0fecdc8c7e75c41e009cc27998935869d570fd2354ebe0f3da1e57251e`）。B22兩輪source／reuse PASS後的新pause FAIL另立B23機制，不重試或改写舊收據。

2026-10-07T21:42:20Z 已完成[獨立 Luna r3 契約 QC](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-independent-luna-contract-qc-r3.json>)（SHA `94605db85d2d3db9672cd78bbe3ea33ee1794b5704856fc5ef8da6c2ac082e54`，`CONTRACT_REVIEW_PASS`，無未解finding）及[root adoption](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-contract-adoption.json>)（SHA `997ae9471ce5be1345f2053e593c29804999e9f62ea1f46e6c195ddc91f05d5e`）。現行為 `ARCHITECTURE_FINALIZED / RD_IMPLEMENTATION_READY`；QC僅契約與delta，不是實作或provider行為證據。原r3的凍結metadata與r1／r2失敗不覆寫，成熟度以本adoption為準。Adoption當時的Product `NOT_STARTED`為歷史快照；現為 `IN_PROGRESS_PARTIAL / NOT_FULLY_TESTED / NOT_SOURCE_FROZEN`，production `NOT_RUN`、current DB `UNKNOWN`，尚非Release Ready。單一RD writer已開始獨立parser／schema部分；Archive r3及deadline／context seam的QC／adoption均已完成；依shared reader／context→consumer順序續作，remaining owner graph尚未測試，已驗局部層見下方。

唯一執行缺口補遺為[bounded archive proof r3](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-paused-app-repair-archive-proof-addendum-r3.json>)（SHA `3ee07f650fb1b7430d23e8d0b9d2f3eb51aae65635d451dfb6ca83ccc13892f3`，封存時`RD_CONTRACT_READY / QC_PENDING`，現已`ADOPTED_RD_IMPLEMENTATION_READY`）。既有proof模組內以bounded stream＋記憶體gzip/tar驗固定profile及32 SQL；prepare沿exact Git、build在paid createBuild前驗實際archive，fixed reader只讀已封存capsule與已完成build graph所綁authenticated sourceObject，避免future-ref循環。網路media與解壓各256MiB、metadata64KiB、selected每檔1MiB／合計8MiB；完整PAX／path／hash／generation／CRC與負例見補遺。八產品／九tests、20 schemas／58 refs及零migration Job不變，current DB仍UNKNOWN。2026-10-07T22:10:16Z [補遺r3獨立Luna QC](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-independent-luna-archive-contract-qc-r3.json>)（SHA `7bff67778805e1a57295ef282214492e299d9dae459a847427d6cb929a0b2976`，`CONTRACT_REVIEW_PASS`，P1／P2=0）及[root補遺adoption](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-archive-proof-addendum-adoption.json>)（SHA `45079915e960d8fda7b3979bce1d3c81987f994b688523ef5ca6789c81f12829`）已完成。`DEPENDENT_PROOF_WRITE_GO`僅開放來源實作：先完成closed bounded reader，再整合既有stage／fixed runtime／abort與worker serving-proof consumers，禁止placeholder。產品整體仍IN_PROGRESS_PARTIAL／NOT_FULLY_TESTED／NOT_SOURCE_FROZEN；契約PASS不等於behavior PASS，沒有runtime／provider／release GO。初版補遺SHA `6ec44c17ebf2c63a19959ac4479ee17b5caea0e2ca49934a981a3ac02d9f0c8a`保留，r2只更正B22 metadata的描述路徑。 補遺r2（SHA `60270bbef6c57dd835fc37b8b1f096c82553d968f47db4b0ce0e34440b2dcb12`）的[獨立Luna delta QC](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-independent-luna-archive-contract-qc-r2.json>)（SHA `3bae1b2ce4a942f5d80dcf562c71f0a1bbb9786ad2b02c51599c94ba95f652ca`）發現單一P2：verifyProvider:true的sourceObject read仍可能旁路stream上限；這是static call-chain finding，behavioral repro NOT_RUN，非RD實作失敗。r3僅補明該分支也須重用同一次observation已驗bytes或同一bounded adapter，原始response.arrayBuffer呼叫數必為0，新增under／over-cap向量；Build／Image readback與authority不變。

現行追加限定為[deadline／trusted context seam r2](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-paused-app-repair-deadline-addendum-r2.json>)（SHA `87568673e10140f69121813fa25ff91fa3499b91b017b3e3e5c46c8786f3a6f1`，封存時`RD_CONTRACT_READY / QC_PENDING`，現已`ADOPTED_RD_IMPLEMENTATION_READY`）。原archive r3 QC／adoption保存；新增gap不是RD行為失敗。歷史B14 deadline只驗原證據時序，不能要求現在仍有效；整個readonly graph用單次不可重設600秒budget，當前producer／owner另於觀察前後及動作前驗自己的sealed input／intent期限。既有proof檔窄加Node內建AsyncLocalStorage＋私有WeakMap exact brand，opaque context跨worker→serving→migration共用root hash／path visiting／leaf-only memo及累計max8，拒第9層於provider read前；plain／cloned／prototype／跨root／expired／closed context拒絕，並行branch隔離。固定readOwnerSourceProof仍四參數，沒有public ctx／deadline override、future capsule、npm／新檔／工具／權限。八產品／九tests及20 schemas／58 refs不變。2026-10-07T22:32:53Z 已完成[deadline/context獨立Luna語義QC](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-independent-luna-deadline-context-contract-qc-r2.json>)（SHA `b15af10b34e0e9d5912924bde959788c869b0cf007edbcf7ee6b79bbe81a8198`，`CONTRACT_REVIEW_PASS`，P1／P2=0）與[root採納](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-deadline-context-adoption.json>)（SHA `c75ac8824805d19f209049022607b213abfff5a500e44a7ec339becd14db01dc`）。`DEADLINE_CONTEXT_CONSUMER_WRITE_GO`僅來源實作：先完成branded shared reader／context及fixed observation，再接原stage／runtime／abort／worker consumers，禁止placeholder；此GO不含runtime／provider／release，契約PASS不冒稱behavior PASS。較早deadline-only草案SHA `7236ee23efa918dc88a3384a457f571258d2eb3ea752a54e0f350a48072060a5`留存但未QC／採納。






[Root實際局部分層證據](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-root-local-layer-results.json>)（SHA `f41ce538fd48ae086c9dc298331718a94ea86c0f5ddbef78439be77622639fc2`）：同test／fixture／clock／REST seam僅換parser的old-red／current-green因果驗證PASS，dispatch TypeScript tests28／28，該層hash未變可重用；pure archive57／57、0skip PASS僅綁原freeze輸入，portable／context變更後尚未測試，未覆蓋完整fixed observation／context／provider verifier。八個primary DB／journal前後ABSENT不變，task-owned PID／temp／governor已清理。Root harness regex誤選及freeze aggregate nullsize修正均保留原證據，不計RD failure。整體為 `IN_PROGRESS_PARTIAL / NOT_FULLY_TESTED / NOT_SOURCE_FROZEN`，完整owner／ROOT replay `NOT_RUN`，本phase未做production mutation；局部85 cases不是7 issues／29 groups的業務接受，完整候選獨立source QC仍未執行。

本次 TL 窄決策僅補錄已採納 r3 的 adapter／QA 執行方式，不新增契約revision、schema、產品scope或人類核准。Cached-build `SOURCE_GO`：固定 `readOwnerSourceProof({profile,sourceRevision,refs,verifyProvider})` 僅於 exact `refs={prepare,migrate:null,terminal:null}` 內部分派既有 `pre_migration`；缺欄／undefined／混用拒絕，非null分支仍strict。於同一live scope透過 `readAiPdmObservationInputs` 驗 current capsule→prepare/source-lock→deployment/build/provenance→bundle→bounded source archive/profile/32 SQL，再由stage比較current Git／prerequisite與historical content；返回前及dependent action前保留current sealed deadline與shared max8。結果只為 `build_only / releaseAuthority=false / migrationVerified=false`，不讀future migrate、不產生歷史migration authority，不新增public mode／source／context override，也不走raw readBytes。verifyProvider仍重用bounded authenticated source。

[Root已採納 serving/control retry interpretation r2](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-serving-control-retry-interpretation-r2.json>)（SHA `2ccdbc3ad379eea1ea78797d7269f2866a68af75893d011cf8ea877d55533f76`）僅落實原r3 recoveryConsumer，author GO不等於behavior PASS。`validateRepairBaseline` 的recorded路徑驗sealed APP_SERVICE／APP_REVISION及真正RELEASED serving graph，不把mutable control當舊capsule身分或execution authority；原protected intent、concurrency、control/CAS及phase-specific fresh guards保留。Live producer只接受原exact `FINALIZED/RELEASED`，或完整既有ordinary abort continuation所驗 `FINALIZED/PRE_ACTIVATION_ABORTED`：從fixed control releaseId取得authenticated failedRef，failed lock/deadline綁failed capsule，releasedIntentRef必等於真正servingCapsuleRef，revision／digest／serviceUID等完整join。55秒PAUSED fence後、發布或replay前重讀control與Service並驗原bytes/hash/generation及serving preimage；drift拒絕。Failed與released歷史共用原max8／deadline，禁止reset、failed冒充serving或active control進producer；普通ENABLED guard不變。routine-authority／prepare仍綁failedRef及完整preActivationAbortBasis，previousRevision仍是actual serving revision。R2於任何RD GO前只更正root原紀錄的contract SHA抄錄，原檔保留；無新authority／schema／helper／scope，source仍partial、behavior NOT_RUN。

QA雙mandatory仍為 `CI_PORTABLE`（當次shallow HEAD之profile／32 SQL/full native archive；selected33僅格式／負例）＋`ROOT_AUTHENTIC_REPLAY`。現行[authentic input manifest r3](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-authentic-B14-input-manifest-r3.json>) SHA `deaab704ad17517af14b13e8f899bb48b07e88b342333de915985fc1dfafc204` 綁68 exact GCS objects／8 actual provider raw／3 native historical Git fixtures；directly-consumed worker、IAM／R15與prepare cutover inputs已閉合。這只是data bindings延伸，仍須consumer驗sealed graph後才admit source；actual input-only不是behavior PASS、current DB或release authority。[舊manifest r2](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-authentic-B14-input-manifest-r2.json>) SHA `cb042bc97c0d52cc62dd02106b859e2c1cb99adde4ca6db8c8138600695243e2` 的17 GCS＋2 provider僅保留immutable reader-input歷史。沒有contract revision、新schema、權限或產品scope變更。

[Root執行層澄清](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-qa-execution-layer-clarification.json>) SHA `41c7b7ab2c74f56f67481b7c0973f0e8e65b3c3238f499993130988eb66bb034` 已採納：ROOT consumer suites集中既有proof.test，以有效SHA-sealed manifest額外註冊；未提供明列NOT_RUN，partial／invalid硬失敗，無network fallback／product hook。`proof-reuse`唯一承擔完整固定expected ROOT IDs全PASS、count>0、skip/todo=0與command exit0；producer／worker／stage／bootstrap／abort實際consumer正負例不縮減。continuous／QC原命令與gates各自實跑，明列 `ROOT_EXECUTION_NOT_IN_COMMAND`，引用同source/tests/inputs freeze的真proof-reuse證據，不冒抵或重跑ROOT，不改workflow／npm／wrapper。`B23-r5-checks.mjs`／launch僅prepared NOT_RUN；[獨立Luna限定prepared-controller QC r5](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-root-controller-limited-qc-r5.json>)（SHA `b0a44afd42801f88cdc8f13dac5d33138c7ed84dba876622b4108a83248408ff`）為 `LIMITED_PREPARED_CONTROLLER_QC_PASS_EXECUTION_BLOCKED`，僅controller準備與既有data review重用。Source freeze及完整expected ROOT set尚未sealed／QC pending，PENDING anchors禁止執行；不是implementation PASS，r3／r4準備歷史保留。完整owner／ROOT behavior全部 `NOT_RUN`；RD仍 `IN_PROGRESS_PARTIAL / NOT_FULLY_TESTED / NOT_SOURCE_FROZEN`，本phase未做production mutation，7 issues／29 groups、native USER_PRODUCTION_VALIDATION_PENDING、supplier DISABLED_DEFERRED及歷史FAIL保留。

r1 契約（SHA `d85df6ff2486e3a469cdd9d8cea94df6c2c097d9cb25c98edf75f99988d0cb50`）經獨立 Luna 判定 `CONTRACT_REVIEW_CHANGES_NEEDED`／P1：既有 prepare 無 fresh ledger證據，runner可套用pending；原檔與[QC失敗紀錄](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-independent-luna-contract-qc.json>)（SHA `7d8b71eda440871d5f7d4238f6c0a6eedb8d4259362f57a6b7407e5d13ef222b`）保留。r2改為historical32＋本次完整migration輸入相等、零migration Job；不是fresh current DB32證明。Actual AI-PDM minimumLedgerCount為0（非generic default15），更需禁止repair fallback到runner。r2封存時為RD Contract Ready／QC PENDING，此為歷史判定。

r3僅修正r2獨立QC的P2措辭：允許既有allowlist內fixed readonly source-proof dispatch，但runtime configuration／transport authority不變；putJson-only僅指新增migration evidence，原app stages的protected build／provider operations沿既有授權。r2 SHA `43fd82d2b38e57195c693c63674220568459bcb5da0c158df0f390931bc66ec4` 與[QC r2](<C:/VIBE CODING/AI_PDM/output/qa/dev-122/openswx-phase2/owner-checks/production/A17-B23/release/B23-independent-luna-contract-qc-r2.json>)（SHA `4033e5793d3375c7fcddcfb4751f2ddec2468c1802a2d2b0a396fdb232326046`，remainingP1=0）保留。20 closed schemas／58 refs、流程、八產品／九測試及QA門檻完全不變；r3封存時為RD_CONTRACT_READY／QC PENDING；其後已完成獨立delta QC與adoption，現行成熟度見上方。


- v3 descriptor只允許full／REUSE_VERIFIED／PAUSED_APP_REPAIR，runtime維持dispatch1及原numericSecrets。正常v1 READY ENABLED／FIRST／DAILY guards不放寬。既有reuse producer以closed v2 input／private proof context發布source-bound association與derived full v3 descriptor；沒有build_only repair或新CLI／workflow inputs。
- PAUSED baseline分開currently-serving app proof與last READY worker proof；normal actor在55秒fence驗原Job etag／generation／template／image、Secret metadata、Scheduler policy／IAM與完整無active inventory。Owner沿原fixed read權限重驗，禁止Job PATCH／Secret write／IAM或resource變更。Baseline只指向既有refs，來源publication DAG無循環；retained bootstrap用其legacy full owner驗證，current app／artifact／bootstrap三source不得混同；全graph transition最多8、pending續接最多8。
- Fresh prepare／candidate／pretraffic／finalize guard後，既有app candidate 0%→正常smoke／machineGO→exact traffic→canonical。Finalize沿原fenced finite固定Job且無override；exit1或未知在finalize前失敗走原traffic→tag→entry回復並保留PAUSED。Exit0只ACTIVATION_PENDING，不能當DBempty。
- App RELEASED後，只有既有normal actor取得actual source-bound unique stdout empty、60秒freshness、credentials／template／etag／noactive與enable latch，才resume並READY。Missing／completed／ambiguous proof維持APP_RELEASED_WORKER_PENDING／新版canonical＋PAUSED；不偽稱已finalized terminal可由原workflow自動rollback。Pending repair可由fresh capsule綁actual serving repair＋lastREADY＋immediate predecessor續接；新READY必能回到ordinary DAILY／reuse。
- Build前驗真正B14 historical32 migration receipt／capsule graph及current完整ordered entries、SQL bytes、profile／082相等；current DB ledger為UNKNOWN。Prepare發布closed prerequisite，repair migrate零Job提交且僅發布source-bound association，無runner fallback；不新增schema/data rewrite。Whole app綁reviewed official source／CI（包括已QC B18與B19–22），worker executable/resource equality保留原build provenance且零unchanged worker build。Migration／controller及worker executable等價仍必驗；實際owner prerequisite不要求preview。Proof檔屬preview Docker輸入，其current-source等價證據失效，未來使用須重新走artifact gate，B23不執行或重建preview。
- r2新增三個既有proof／abort／runtime consumer，合計八產品／九既有tests；shared validator留owner-release-proof，generic v1 proof與preview拒historical association，fixed AI-PDM唯讀reader回傳migrationVerified=false／UNKNOWN。Terminal／rollback明列HISTORICAL_EVIDENCE_REUSED，保留B23 anchor→ordinary abort/retry相容；runtime只改既有fixed source-proof dispatch，無新helper／flags。
- 授權延續依人類AGENTS；本契約與source／attempt bindings不新增人工同意。必要六DEV117 checks依actual affected inputs／missing evidence刷新或證明等價後重用；syntax不替代behavior。無observer、診斷API、新resource／IAM／Secret，未跑的provider與efficiency均pending。歷史§26 provenance與原fail receipts保留。


## DEV-134：AI 連線 migration source 綁定（2026-12-04，未執行發布）

同一 app-owned source slice 在既有 51 筆 immutable prefix 後追加 112（delegated native sessions／receipts／cursor tombstone）及 113（既有 OrgMaster definer 對 PDM v1 catalog 的最小 SELECT）。Current profile 為 53 筆；bundle verifier 精確核對兩筆 raw／applied SHA256，保留既有歷史分母，不把新 53 筆暗套到舊證據。既有 required CI、clean exact merged main、capsule、provider provenance、migration runner、candidate／traffic 與 recovery 契約不變。這次只準備 source；沒有 owner dispatch、正式 SQL、runtime／traffic／IAM／Secret／billing 變更，AI production enablement 仍須由其後明確授權的 release 綁定環境設定。

## Platform DEV-025 維護預告

一般單版本排空的 candidate 在驗證 migration admission 與執行設定後，沿用既有 builder 的不可變來源、deployer 的指定 Job 與 migrator 身分。僅允許固定 schedule、extend、cancel。Job 讀回相同來源、部署與遷移收據後，透過 121 的單一公告列寫入。runtime 僅可讀公開欄位。公告由資料庫時間起算 100 秒，候選至少留足 60 秒，必要時同一次發布以原修訂延期一次，預告中止由原發布依修訂取消。過期後不推論維護，維護頁仍由排空服務提供。程式限定的歷史基線不新增操作。第一次安裝需更新受保護的 runner 映像及完成 migration，尚無狀態讀取端的舊頁不宣稱已收到公告。無新增 IAM 或正式操作。
