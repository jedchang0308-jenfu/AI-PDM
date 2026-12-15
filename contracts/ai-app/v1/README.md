# AI-PDM / jenfu.ai-app.v1

Owner AIPDM/DEV-134, cross-reference JENFU/DEV-023. App key `ai_pdm`. The shared Platform owner contract defines the five endpoints mounted at `/api/ai/v1`: `sessions`, `describe`, `invoke`, `operations/readback`, `connections/revoke`.

`local-workload.mjs` is the exact shared Ed25519 helper supplied by Platform owner on 2026-12-04. It binds method/path/body digest, exact loopback origin, subject, audience and 30-second expiry. Local trust requires development, `PORTAL_AI_ENVIRONMENT=local`, a configured peer key, and no deployed-runtime markers. Production reuses the existing exact Platform workload OIDC verifier. External tool OAuth credentials never reach this app.

Native requests are created in process, bound through a private WeakMap, and run on the same pinned native PostgreSQL transaction as the AI operation receipt. No caller header/cookie/Principal/email can create this binding. The original native handler still owns resource/field/preview/download/action checks and version CAS. General operations use the native permission snapshot; original central session revocation remains authoritative.

Generate or check the complete route-method denominator with `node scripts/dev134-build-ai-native-catalog.mjs [--check]`. The generated catalog retains pending native/retired/service/model-proxy entries. Discoverable operations use stable `native.*` names and native path, query/body/form/file/header input schemas. `available` records adapter coverage, not acceptance evidence. Field/state validation remains native.

Commands require UUID `operationId`; the app pins it to Principal + canonical intent and the native idempotency key. Ambiguous outcomes return `operation_unknown` with the original ID. Readback checks the current native session, returns only that Principal's command status, and never executes the command. Same-intent replay returns the original result only after current native authority checks; resource commands lacking a safe native read use status-only readback.

Opaque cursor snapshots bind the app session, Principal, operation/query/page size and snapshot; native authority/content are checked before continuation. Complete/page/partial and native source URLs/versions/timestamps remain explicit. Preview never falls back to original bytes. Original/preview bytes use session-bound cursors and at most 1 MiB chunks; each chunk rechecks native authority and the whole-object SHA256. No per-file 8 MiB ceiling is imposed. One-shot native multipart uploads beyond the shared request envelope still need resumable staging and remain an explicit coverage gap.

Full owner scope, local launch, evidence and remaining gaps: `.ai-doc/specs/DEV-134-platform-ai-native-connection.md`. No production authority is implied by this contract or local fixture.
