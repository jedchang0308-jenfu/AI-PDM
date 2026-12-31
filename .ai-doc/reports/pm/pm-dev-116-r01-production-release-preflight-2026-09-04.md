# DEV-116-R R01 Production Release Preflight

日期：2026-09-04
Release ID：`REL-116-20260904`
狀態：`Historical R01 / Legacy 063 Complete / Neutral release split to DEV-117 / Neutral candidate blocked`

## 2026-09-07 independent deployment amendment（current authority）

本報告保留2026-09-04 R01歷史；後續部署authority已由使用者明確拆成AI_PDM與Jenfu-Platform兩條獨立lane。AI_PDM的新current開發契約是[DEV-117](../../specs/SPEC-PDM-INDEPENDENT-PRODUCTION-DEPLOYMENT-001-app-owned-release-adapter.md)：本repo只擁有AI_PDM artifact、`ai-pdm-prod` candidate／traffic、`pdm.jenfu.com.tw` canonical smoke、rollback與`jenfu.app.release-receipt.v1`；Platform DEV-010只供應shared database／IAM／capacity／migration evidence，Platform DEV-011自行擁有Platform release。

Legacy 063已於2026-09-07完成backup `1788770085021`、restore rehearsal apply／rerun、Production apply `ai-pdm-prod-migration-runner-gdz2d`、idempotent rerun `ai-pdm-prod-migration-runner-r8mhm`與readback `ai-pdm-prod-migration-runner-js6lw`；ledger=54、highest=063，root／part／drawing=`59／59／50`，constraints／index／columns均成立，invalid sequence／audit=0。這不代表neutral DEV-010 062或shared foundation已完成。

Current legacy service仍是`jenfu-ai-pdm-prod / ai-pdm-prod` revision `ai-pdm-prod-gh-bb30682c-33729286511`承接100%流量；`jenfu-platform-prod` provider readback仍為`billingEnabled=false`。現行legacy workflow不得冒充neutral candidate；DEV-117 117-S1已完成本機實作與`12/12 PASS`，但current source preflight因非clean main為`INVALIDATED / BLOCKED`，provider-attested neutral artifact、0% candidate、DEV-116 R02、canonical promotion與live receipt仍均`NOT_RUN`。因此下一步是先收斂clean `origin/main` source lock並解除shared provider blockers，不是直接部署或切流量。

## 2026-09-04 Follow-up amendment（current authority）

本報告下方原有`2A REGIONAL_DEDICATED`與「exact REGIONAL tier／cost未核定」描述是R01執行當時的歷史快照，現已由使用者後續成本決策有意取代。Current DEV-010 production target為`db-custom-1-3840 / ZONAL_DEDICATED / USD 100 alerts-only budget（TWD 3,200）`；保留automatic backups、PITR、deletion protection、private IP、IAM DB auth及app schema／role隔離，不提供automatic cross-zone failover，也不得宣稱HA。

R01仍為`BLOCKED`。舊REGIONAL machine config缺口已關閉：Platform capacity／preflight／release-adapter已前向更新為current ZONAL方案；R1-11 receipt contract、release binding與guarded provider executor source亦已完成，current capacity contract=`7/7 PASS`、provider executor=`9/9 PASS`。Migration plan現由執行器與測試共用，逐檔驗證locked HEAD存在，並已排除只存在其他dirty worktree的未提交DEV-046 migration。Current preflight仍列9項blocker：neutral project identity、正整數RTO、非負整數RPO、budget／restore／incident／maintenance owners、maintenance window與`db-custom-1-3840` R1-11兩輪數值容量；正式capacity run及DEV-010 production 15案仍未執行。R1-04 read-only candidate verifier、三repo package與R1-04A／F／B guarded producer source已完成；B 7＋F 8＋IaC 7=`22/22 PASS`，但A／必要時F／B provider execution與reviewed runtime manifest均未開始。AI-PDM已補`QA-116-R02` hash-bound receipt verifier `5/5 PASS`，與Platform `QA-010-R1-07`形成同receipt co-gate；authenticated browser executor source雖已完成，真實COMMIT＋reload仍未執行。上述條件未完成前不得production write、live migration、deploy或promotion。

Platform `46d1819`另已完成`QA-010-R1-02`專用decision receipt gate：target identity、RTO／RPO、四owner、ZONAL限制、alerts-only budget與雙target bounded overlap須同release且可驗章；unit=`8/8 PASS`、focused QC=`3/3 PASS`。這只完成source，current仍為`BLOCKED / receiptWritten=false / actual NOT_RUN`，未減少上述9項preflight blocker。

## 2026-09-05 Owner evidence waiver amendment（current authority）

使用者明確豁免四份獨立owner證據，其餘項目授權依既有release gate繼續。Platform以v2 `CONSOLIDATED_USER_WAIVER` receipt有意取代四份email evidence：單一accountable authority hash承接budget／restore／incident／maintenance四項責任，任何owner email與waiver混用都會FAIL。RTO=`240分鐘`、RPO=`15分鐘`、maintenance=`60分鐘`、restore drill、incident route、rollback與15案分母不變。

Fresh operations／R1-02／R1-15／release／foundation unit合計`46／46 PASS`，release／preflight／foundation／R1-15 focused QC PASS。Current preflight精確只剩`DEV010_R1_TARGET_IDENTITY_AMBIGUOUS`與`DEV010_R1_PRODUCTION_CAPACITY_NOT_PASS`；foundation只剩target identity，capacity仍為candidate後deferred blocker。Provider target producer已實際重跑但回`AUTH_REQUIRED`，因此沒有建立Cloud資源、push artifact、寫DB、部署candidate或切traffic，R01／R02維持`NOT_RUN`。

2026-09-05後續再完成`QA-010-R1-01` guarded live inventory source：Platform `0a3f902／882a155／f03f79b／8352c83`與OrgMaster `8b0a39f／46b92bb`把legacy Cloud SQL全部非system schema／objects／owners／ACL／ledger／exact row counts、Cloud Run direct consumers，以及OrgMaster local-json artifacts／media／legacy residue納入同一source-lock-bound discovery與逐項分類。Unit=`7/7 PASS`、release-adapter=`12/12 PASS`；目前只可標`IMPLEMENTED_NOT_EXECUTED`，尚無provider discovery或reviewed classification receipt，actual R1-01仍`NOT_RUN`。此executor無Cloud mutation或production write能力，沒有新增固定SKU。

2026-09-05 RD技術主管再審R1-04，確認不能以「三個Dockerfile＋deploy script」直接解鎖candidate：Cloud Run新service第一個revision不能預設為0% traffic，OrgMaster runtime也仍依賴repo-relative assets且必須排除production local writable fallback。開發契約因此拆成`R1-04A` exact frozen source／lockfile immutable OCI build、必要時`R1-04F`無DB／無business route／無canonical入口的scale-to-zero holding revision，以及`R1-04B` digest-only neutral candidate revision；另要求SBOM、provenance、secret scan、runtime manifest與R1-04↔R02 exact AI-PDM candidate join。三repo container package source、R1-04A local packaging與Platform guarded provider artifact producer source現已完成；A producer commit=`6c54439`、unit=`6/6 PASS`。Platform `38506b5／8889e47／287da0f`後續完成R1-04F source、gen2 512 MiB及zero direct invoker hardening。R1-04B source commit=`bc79bc662799bf5d28e8fe83bf6160918935ded2`再加入A／F／runtime exact join、五個獨立numeric secret versions、passwordless IAM DB identity、service baseline unchanged、startup readiness與0% traffic；tag／authorized domain／migration／business write／promotion均無能力。B 7＋F 8＋IaC 7=`22/22 PASS`。Current 8項foundation blocker與A／F／runtime evidence缺件使工具在provider auth前停止；provider-attested artifact、正式scan receipt、必要時F、B及provider verifier仍未開始。

2026-09-05 Platform `3a3a3e9`另關閉release adapter的P0 false-PASS缺口：`R1-05／06／08／09／10／12／13／14／15`現在不能以`caseEvidence=null`通過，必須提供同release／preflight／source lock／neutral target／R1-04 candidate manifest的typed、self-hashed、逐check evidence。Release unit=`19/19 PASS`，fresh release／preflight／foundation QC均PASS；但九案provider executors與actual receipts仍未完成，所以此結果不增加15案分子，也不解鎖DEV-116 R01／R02。

2026-09-05 Platform `9b1bd5f`再完成R1-05 canonical reconciliation assembler：12組canonical groups、legacy DB＋OrgMaster frozen JSON、neutral DB＋object storage、same migration cursor／R1-04 candidate、≤300秒snapshot skew、audit／file／history／domain與approved-resolved repair都成為machine gate。Unit=`9/9 PASS`、含release adapter focused QC=`28/28 PASS`。這只關閉對帳input／comparison source gap；四類provider snapshot producers與actual receipts仍未完成，current preflight在讀input前`BLOCKED 9`，R1-05及DEV-116 R01／R02仍`NOT_RUN`。

## 結論

DEV-116可以依序解鎖，但不能從local foundation直接跳到Production write smoke。正式Cloud SQL唯讀盤點證明目前仍是第一版legacy topology；`062`所需的neutral schemas、roles與Platform／OrgMaster contracts均不存在。使用者已完成1A classified source commit授權、後續選定`db-custom-1-3840 / ZONAL_DEDICATED / USD 100`取代原2A REGIONAL方向，並以3A授權「15案全PASS後才live migration」；尚未套用`063`、建立smoke principal、部署candidate或切換流量。

RD技術主管結論為`有條件通過`，沒有違背初衷。成本修改只把三系統shared database的automatic cross-zone failover延後，沒有回到legacy AI-PDM target、測試寫入`company-jenfu`後刪除、rollback-only或降低15案門檻。接受的單一技術債為Platform `TD-010-ZONAL-01`：zone outage可能使三系統等待人工restore；backup／PITR、private IAM、named owners、RTO／RPO與separate-target restore仍是release blocker。Restore超出核准RTO／RPO、發生zone-attributable P0／P1 DB outage或Business Owner不再接受單區停機時，下一個一般production release前必須重開REGIONAL成本／availability決策；舊ZONAL Level 4與cost evidence不得沿用。

正確順序固定為：

1. `DEV-010 R1-04A`：三repo只從source lock的exact commit／tree與tracked lockfile建置一次，產生digest-addressed images、SBOM／provenance／secret-scan receipt；後續candidate與promotion不得rebuild。
2. `DEV-116 legacy 063`：使用現有AI-PDM migration identity在legacy `public` layout完成backup／restore rehearsal後套用location-aware 063。
3. `DEV-010 R1 database foundation`：由三系統release orchestrator依producer-first graph建立neutral roles/contracts並移動三app schema；不得由AI-PDM legacy runner執行062。
4. `DEV-010 R1-04F／B`：neutral service不存在時先建立無DB／無business route的fail-closed holding revision；其後只由R1-04A exact digest建立0% canonical traffic candidate並完成provider readback。
5. `DEV-116 R01`：讀回candidate、`company-smoke`、專用corporate principal、single membership、active OrgMaster mapping、sequence/audit/read-model zero leak與三個side-effect flags。
6. `DEV-116 R02`：對zero-traffic candidate的受限exact tag走正常Production登入與UI，以`company-smoke`真實commit一個root＋part＋drawing bundle並reload/readback；同一machine receipt必須被Platform `QA-010-R1-07`引用，只有兩邊co-gate一致PASS才可稱AI-PDM Production Level 4。
7. `DEV-116 R03`：Product Owner另行GO後才promotion，完成canonical smoke；失敗則traffic-only rollback。

## Production唯讀證據

Cloud Run Job execution：`ai-pdm-prod-migration-runner-mcmxs`。執行內容只有`BEGIN READ ONLY` catalog／ledger查詢與`ROLLBACK`，沒有DDL／DML。

| Readback | 結果 |
|---|---|
| Production project／region | `jenfu-ai-pdm-prod / asia-east1` |
| Cloud SQL | `ai-pdm-prod-postgres / PostgreSQL 17 / db-f1-micro / ZONAL` |
| Backup／PITR／private IP | enabled／enabled／public IPv4 disabled |
| Serving revision／traffic | `ai-pdm-prod-gh-bb30682c-33729286511 / 100%` |
| Migration ledger | `public.pdm_schema_migrations / 53 rows / highest 056` |
| 062／063 | both absent |
| `ai_pdm_core`／neutral ledger | absent／absent |
| `platform_contract`／`orgmaster_contract` | absent／absent |
| DEV-010 app roles | `jenfu_platform_runtime`、`jenfu_orgmaster_runtime`、`jenfu_ai_pdm_migrator`、`jenfu_ai_pdm_runtime` all absent |
| Required principal／entitlement contract views | all absent |

Machine summary：`output/production-release/REL-116-20260904/r01-readonly-preflight.json`。

## DEV-010三repo可執行性盤點

權威QA plan第7節原本只凍結`QA-010-R1-01～15`。Platform現已補上`010-R1A` preflight、兩段式foundation gate、R1-11 receipt binding與guarded capacity provider executor；後者只可在machine-derived foundation READY、exact source lock、`--execute`及exact acknowledgement同時成立後，對隔離temporary database執行兩輪rehearsal，不能連`jenfu_prod`或改traffic。其餘14案與live migration executor仍不得用臨場shell命令替代。

| Component | Initial branch／HEAD snapshot | Initial dirty entries | Initial N2 freeze first failure | R1 runner |
|---|---|---:|---|---|
| Platform | `main / 487e135f39d1` | 1556 files | `ALLOWLIST_DRIFT: config/dev-010/n1b-managed-nonprod.json` | local preflight present；production runner absent |
| OrgMaster | `master / c8cc16f515f0` | 185 files | `ALLOWLIST_DRIFT: AGENTS.md` | production runner absent |
| AI-PDM | `持續優化2 / 80770f2db257` | 59 files | `HASH_MISMATCH: db/postgres/001_initial_schema.sql` | production runner absent |

`gcloud projects describe jenfu-platform-prod`只得到`permission denied or project may not exist`，因此preferred neutral project ID仍是ambiguous，不可宣稱已保留或可用。Machine evidence：`output/production-release/REL-116-20260904/r01-cross-repo-readiness.json`。

R1A source classifier初始盤點：Platform=`185 release + 28 governance + 1343 generated`、OrgMaster=`164 + 17 + 4`、AI-PDM=`39 + 10 + 10`；unknown=0、secret-local=0。1A後只有release／governance source進commit，generated-local排除；post-commit lock再以exact HEAD＋tree封存，避免tracked config自我參照。Evidence=`../Jenfu-Management-system/output/dev-010/r1/REL-116-20260904/source-classification.json`與`release-source-lock.json`。

2026-09-04 closure readback：三repo已從generated source lock建立clean worktrees，最終N2 aggregate=`../Jenfu-Management-system/output/dev-010/n2/aggregate/AGGREGATE-20260904T130541293Z-12084/aggregate-report.json`，結果`48 PASS / 0 FAIL / 0 NOT_RUN / 0 PARTIAL`。Windows clean checkout曾把canonical financial catalog轉為CRLF並觸發正確的fail-closed；已用`.gitattributes eol=lf`修復來源位元組，沒有放寬catalog驗證。Container、volume、55430與browser runtimes全部清理，`productionWrites=false`。

## Release adapter correction

- Workflow改為三個獨立dispatch：`prepare → candidate → promote`。Prepare只建置一次並輸出immutable app/migration digests與manifest hash；candidate不得重建artifact。
- Candidate需要manifest-bound migration evidence、DEV-010 R1 evidence、dedicated smoke-principal evidence與current cost evidence，缺一即停止。
- Cloud Run candidate／promotion均逐項讀回`PDM_SMOKE_GCS_WRITER`、`PDM_SMOKE_OUTBOX_CONSUMER`、`PDM_SMOKE_EXTERNAL_NOTIFICATION`為`disabled`；Terraform也保存同一基線，避免後續apply移除。
- Legacy Cloud SQL package明確排除`062_dev010_neutral_schema_boundary.sql`；該migration屬三系統DEV-010 release orchestrator，不可由`pdm_migration` runner冒充。Current legacy package為54支：既有53支＋location-aware 063，最高063。
- Production verify納入DEV-116與DEV-010 N2D gate。後續source drift已由三repo重新freeze並以clean worktree完成48／48 aggregate；未修改expected hash，也未用開發工作目錄冒充release candidate。

## R04成本結果

新增`config/production-smoke-cost-policy.json`與`production:smoke-cost-gate`。價格snapshot日期為2026-09-04，來源只允許Google Cloud官方頁，超過30日即NO-GO；計算刻意不扣free tier。

| 項目 | Upper bound |
|---|---:|
| 單次完整write smoke | USD 0.020812 |
| 每月最多10次 | USD 0.208120 |
| 新固定SKU | 0 |
| 核准界線 | USD 0.10/run；USD 1/month |

此值只涵蓋例行DEV-116 smoke增量，不把DEV-010 shared production topology成本混入。Current決策已選ZONAL dedicated-core；未來若另行升級REGIONAL，增加的是三系統production architecture固定成本，不是company-smoke造成的成本。

`USD 100`是告警線而非費用上限：30日forecast／actual達80%時先做用量歸因；預估達100%或capacity／availability證據要求升級時，必須調整拓樸、tier或由owner明確提高budget，不能靠停用backup／PITR、降低隔離或放寬R1／R02驗收維持表面數字。

## R1-04A本機封裝結果

三個detached exact commits已建出local linux/amd64 OCI：Platform `f5caab3`→`sha256:2142b9674c5c67ab98fff04223c5129a26d6622538623cf0449ce7bd54d8f8fe`、OrgMaster `e9bf565`→`sha256:f80a8b82b8aa40418a20bb6db4e41952f167581c15938f81e341f92b9bfb8d18`、AI-PDM `49e1760`→`sha256:4399639605a9c506e5acd36b126d068cc3d30f1b31572309e8823f4681984d75`。三者nonroot、runtime asset與bounded app secret scan PASS；OrgMaster不含`/app/data`，AI-PDM primary SQLite前後hash不變。

OrgMaster第一次build因pinned npm 11.13.0發現lockfile缺`@floating-ui/dom@1.8.0`而fail closed；已用同一builder版本重生lock metadata並以前向commit `e9bf565`修正，沒有放寬成`npm install`。SPDX SBOM三份皆已建立；production dependency audit為Platform 6 moderate、OrgMaster 37 moderate、AI-PDM 0，三者high／critical為0。Moderate仍需release owner處置，且local SBOM／bounded scan不能代替provider-native max-mode provenance、attested SBOM與正式secret scan。

本次GCP費用、Production writes、deploy與traffic change均為0。`USD 65～80／月`正常估計與`USD 100` alerts-only budget不變；R1-04 Cloud Build／Artifact Registry未執行，未來實費須進R1-02 transition receipt。Current=`LOCAL_PACKAGE_BUILD_PASS / RELEASE_ARTIFACT_GATE_BLOCKED`，詳見Platform [R1-04A QC](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/99f37e82ee1c72a6c7b8525d4567c50d8b8785c0/ai-doc/qc/qc-dev-010-r1-04a-local-container-package-2026-09-05.md)。

## Gate結果

- Static／package gates：migration package `15/15 PASS`、production pipeline `24/24 PASS`、DEV-095 `20/20 PASS`、DEV-106 `25/25 PASS`、workflow YAML parse PASS。
- R01 adapter regression：`DEV116-R01-ADAPTER-20260904-R1`固定`31/31 PASS`，含正常瀏覽器登入／建立／commit／reload、response-loss同key收斂、雙tenant zero-leak、side-effect disabled readback與六種mutant；證據仍明確為`claimLevel=local-foundation`、`productionLevel4Claimed=false`，所有task-owned browser／Next／PostgreSQL runtime與ports均已清理。
- DEV-010 R1 preflight：current capacity v2 unit `5/5 PASS`、preflight v3 unit `15/15 PASS`、release-adapter v2 unit `11/11 PASS`，三項focused QC均PASS。Tampered lock／tree drift／post-lock staged drift／untracked required source、舊REGIONAL、R1-07 receipt drift與R1-11 numeric overrun皆有fail-closed coverage；current preflight列9項human／target／capacity blocker。Production／cloud／traffic mutations均為0。Evidence=`../Jenfu-Management-system/output/dev-010/r1/REL-116-20260904/`。
- DEV-010 R1A source classification：unit `5/5 PASS`；classified commits、N2 clean requalification與post-commit HEAD＋tree lock完成，generated-local不進release source；並另有preflight unit `14/14 PASS`。
- R04 cost policy precheck：以current source revision `80770f2db257374725414456efeb0f0d0302da0f`計算為PASS；這不是最終release commit綁定證據，source freeze後必須重新產生。
- AI-PDM R02 receipt gate：schema／hash／redaction／candidate／actor／company／commit-readback／Jenfu invariant／side-effect verifier與Platform projection已實作，unit `5/5 PASS`；既有generic production smoke明確不得輸出Level 4 claim。這不是authenticated candidate execution，R02仍`NOT_RUN`。
- R01：`BLOCKED`。N2 source requalification、ZONAL machine contract focused QC、三repo R1-04A local packaging及A／F／B guarded provider producer source已完成；current阻塞為neutral project identity、RTO／RPO、owners／maintenance、R1-11 numeric capacity、actual provider-attested artifacts、R1-04F／B provider execution、reviewed runtime manifest，以及DEV-010 R1 15案provider execution。
- DEV-010 R1 executable gate：`PARTIAL`。R1A exact source已freeze、current machine contract、strict receipt validators、R1-01 live inventory executor與R1-11 provider executor source已完成；R1-01 provider discovery／classification、正式foundation apply、R1-11 provider run及其餘13案仍未執行，neutral project identity仍ambiguous。
- R02／R03：`NOT_RUN`。
- Production data writes：`0`；deploy：`0`；traffic change：`0`；principal provisioning：`0`。

## Human re-entry

下一個有風險動作不是DEV-116 candidate，而是先把跨`Jenfu-Management-system / OrgMaster / AI_PDM`的DEV-010 R1補成可重現release contract。恢復條件為：

1. Machine contract／schema／tests前向更新與focused QC已完成；下一步驗證preferred neutral project identity，補正整數RTO、非負整數RPO、budget／restore／incident／maintenance owners及maintenance window。Current legacy `db-f1-micro`不得被誤當neutral production end state。
2. Platform的R1-01、R1-11與R1-04 read-only verifier source及獨立QC，以及三repo`R1-04A` local packaging和guarded artifact producer source已完成；producer commit=`6c54439`，post-commit source lock=`FROZEN`且exact hash只看Platform generated receipt。下一步先關閉8項foundation blocker，再以明確two-key approval產生provider-attested artifacts與正式scan；只有neutral service確實不存在時才執行`R1-04F`，其後由exact digest執行`R1-04B`。不可用dirty tree、mutable tag、legacy target或臨場shell替代；本機QC完成仍不授權Cloud build／push／deploy。
3. R1-01可先在exact source lock與明確read-only acknowledgement下執行discover，但每個DB／OrgMaster object與direct consumer都完成owner／處置分類、且full prepare READY前不得finalize PASS；在8項foundation blocker清零並另行明確建立零流量candidate後，才執行R1-11兩輪數值容量。`QA-010-R1-03～15`其餘case executors／receipts仍由Platform owner逐案完成；R1-07的AI-PDM子流程須與`QA-116-R02`共用exact `company-smoke` receipt。AI-PDM receipt verifier與authenticated browser executor source已完成，但actual browser execution仍缺。
4. 15案rehearsal全PASS後才可依3A執行live migration；任一案未PASS即停止。
5. Traffic promotion不在3A內，仍須Product Owner獨立GO。

上述決策完成前，本文件禁止用opaque evidence ref手動繞過candidate gate。

使用思考習慣：#風險優先、#底層依賴、#證據閉環、#可回復性設計
