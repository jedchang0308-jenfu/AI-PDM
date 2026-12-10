import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Script } from "node:vm";

// Keep source guards here only for installer/build/schema/infrastructure
// boundaries the runtime suites cannot exercise (NSIS, DPAPI, native interop).
// Worker scheduling, authentication and leases are exercised by
// windows-service/tests/worker.test.mjs and the current-device API suites via
// dev125-production-slice-windows-service.test.mjs. Do not duplicate them with
// source-text or hard-coded parser-version assertions.

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("DEV-125A schema is additive, app-owned, and device credentials are hash-only", () => {
  const sql = read("db/postgres/089_dev125_windows_service_devices.sql");
  const owner = read("db/postgres/090_dev125_windows_device_owner_principal.sql");
  assert.match(sql, /CREATE TABLE ai_pdm_core\.windows_service_devices/u);
  assert.match(sql, /CREATE TABLE ai_pdm_core\.windows_service_enrollments/u);
  assert.match(sql, /credential_hash char\(64\) NOT NULL UNIQUE/u);
  assert.doesNotMatch(sql, /credential_token|plain(?:text)?_?(?:code|token)/iu);
  assert.equal((sql.match(/worker_completion_json jsonb/gu) ?? []).length, 3);
  assert.doesNotMatch(sql, /CREATE TABLE (?!ai_pdm_core\.)/u);
  assert.doesNotMatch(sql, /\b(?:DROP|TRUNCATE|DELETE FROM)\b/iu);
  assert.match(owner, /ADD COLUMN owner_principal_id text/u);
  assert.match(owner, /SET owner_principal_id = registered_by/u);
  assert.match(owner, /ALTER COLUMN owner_principal_id SET NOT NULL/u);
  assert.match(owner, /AIPDM_WINDOWS_DEVICE_OWNER_IMMUTABLE/u);
  assert.doesNotMatch(owner, /ALTER TABLE[\s\S]+089_dev125|\b(?:DROP|TRUNCATE|DELETE FROM)\b/iu);
});

test("DEV-125A installer is pinned, low-privilege, DPAPI-protected, and does not redistribute Document Manager", () => {
  const build = read("scripts/build-dev125-windows-installer.ps1");
  const xml = read("windows-service/service/AipdmWindowsParsing.xml");
  const installer = read("windows-service/installer/AI-PDM-Windows-Setup.nsi");
  const helper = read("windows-service/tools/AipdmCredentialHelper.cs");
  const probe = read("windows-service/tools/AipdmDocumentManagerProbe.cs");
  const documentManagerRuntime = read("windows-service/tools/SolidWorksDocumentManagerRuntime.cs");
  const configurator = read("windows-service/configurator/AipdmWindowsConfigurator.cs");
  const settingsUi = read("src/components/windows-service-settings.tsx");
  const notices = read("windows-service/THIRD-PARTY-NOTICES.txt");
  assert.match(build, /WinSW-x64\.exe[\s\S]+05b82d46ad331cc16bdc00de5c6332c1ef818df8ceefcd49c726553209b3a0da/u);
  assert.match(build, /nsis-3\.11\.zip[\s\S]+c7d27f780ddb6cffb4730138cd1591e841f4b7edb155856901cdf5f214394fa1/u);
  assert.match(build, /function Assert-NativeSuccess[\s\S]+configurator-compile[\s\S]+nsis-compile/u);
  assert.match(xml, /<serviceaccount>[\s\S]+<domain>NT AUTHORITY<\/domain>[\s\S]+<user>LocalService<\/user>[\s\S]+<\/serviceaccount>/u);
  assert.doesNotMatch(xml, /<username>/u);
  assert.doesNotMatch(xml, /LocalSystem/u);
  assert.match(installer, /SwDocumentMgr\.SwDMClassFactory\\CLSID/u);
  assert.match(installer, /sc\.exe" sidtype AipdmWindowsParsing unrestricted/u);
  assert.match(installer, /NT SERVICE\\AipdmWindowsParsing:\(OI\)\(CI\)\(M\)/u);
  const programDirectoryAcl = installer.match(/nsExec::ExecToLog '[^\r\n]*icacls\.exe" "\$INSTDIR" ([^'\r\n]*)'/u)?.[1] ?? "";
  assert.ok(programDirectoryAcl, "the installed program directory has an explicit ACL contract");
  assert.match(programDirectoryAcl, /\/inheritance:r/u);
  const programUsersGrants = [...programDirectoryAcl.matchAll(/"(?:BUILTIN\\)?Users:([^"]+)"/giu)];
  assert.equal(programUsersGrants.length, 1);
  assert.equal(programUsersGrants[0][1], "(OI)(CI)(RX)");
  assert.doesNotMatch(programDirectoryAcl, /Everyone:/iu);
  const credentialDataDirectoryAcl = installer.match(/nsExec::ExecToLog '[^\r\n]*icacls\.exe" "\$APPDATA\\AI-PDM Windows Service" ([^'\r\n]*)'/u)?.[1] ?? "";
  assert.ok(credentialDataDirectoryAcl, "the credential/data directory has a separate ACL contract");
  assert.match(credentialDataDirectoryAcl, /\/inheritance:r/u);
  assert.doesNotMatch(credentialDataDirectoryAcl, /(?:BUILTIN\\)?Users:|Everyone:/iu);
  assert.match(installer, /WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AI-PDM Windows Parsing Service" "DisplayName"/u);
  assert.match(installer, /WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AI-PDM Windows Parsing Service" "UninstallString"/u);
  assert.match(installer, /DeleteRegKey HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AI-PDM Windows Parsing Service"/u);
  assert.match(installer, /Section "Uninstall"[\s\S]+SetShellVarContext all[\s\S]+SetRegView 64/u);
  assert.match(installer, /sc\.exe" query AipdmWindowsParsing[\s\S]+\$ServiceResult == 0[\s\S]+Abort[\s\S]+\$ServiceResult != 1060[\s\S]+Abort/u);
  assert.match(installer, /IfSilent pairing_done 0\s+ExecShell "runas" "\$INSTDIR\\AipdmWindowsConfigurator\.exe"/u);
  assert.doesNotMatch(installer, /IfFileExists "\$APPDATA\\AI-PDM Windows Service\\credential\.bin" pairing_done/u);
  assert.doesNotMatch(installer, /MUI_PAGE_DIRECTORY|InstallDirRegKey/u);
  assert.doesNotMatch(installer, /RMDir \/r "\$SMPROGRAMS\\AI-PDM"/u);
  assert.match(helper, /ProtectedData\.Unprotect\([\s\S]+DataProtectionScope\.LocalMachine/u);
  assert.match(configurator, /ProtectedData\.Protect\([\s\S]+DataProtectionScope\.LocalMachine/u);
  assert.match(configurator, /CheckExistingCredentialAsync\(\)[\s\S]+\/api\/windows-service\/self/u);
  assert.match(configurator, /ExistingCredentialStatus\.Active[\s\S]+覆蓋安裝已保留原裝置身分/u);
  assert.match(configurator, /Unauthorized[\s\S]+Forbidden[\s\S]+426[\s\S]+MissingOrRejected/u);
  assert.ok(configurator.indexOf("CheckExistingCredentialAsync()") < configurator.indexOf("new TcpListener(IPAddress.Loopback, 0)"));
  assert.match(configurator, /TcpListener\(IPAddress\.Loopback, 0\)/u);
  assert.match(configurator, /\/settings\/windows-service\?pair=1&port=/u);
  assert.match(configurator, /連結這台電腦/u);
  assert.doesNotMatch(configurator, /TextBox|註冊 ID|單次註冊碼|貼上註冊/u);
  assert.match(settingsUi, /公司 Google 帳號[\s\S]+連結這台電腦/u);
  assert.match(settingsUi, /127\.0\.0\.1/u);
  assert.match(settingsUi, /ownedByCurrentUser|canManageAll/u);
  assert.doesNotMatch(settingsUi, /註冊 ID|單次註冊碼|貼上註冊/u);
  assert.match(documentManagerRuntime, /SwDocumentMgr\.SwDMClassFactory/u);
  assert.match(documentManagerRuntime, /SolidWorks\.Interop\.swdocumentmgr\.dll[\s\S]+e52dfa2d3a1e978a/u);
  assert.match(documentManagerRuntime, /Assembly\.LoadFrom\(interopPath\)[\s\S]+ISwDMClassFactory/u);
  for (const requiredInterface of [
    "ISwDMApplication", "ISwDMDocument3", "ISwDMDocument10", "ISwDMDocument11",
    "ISwDMConfigurationMgr2", "ISwDMConfiguration4", "ISwDMConfiguration9", "ISwDMSheet2",
  ]) assert.match(documentManagerRuntime, new RegExp(`ValidateRequiredInteropContract[\\s\\S]+${requiredInterface}`, "u"));
  assert.match(probe, /serverVersion[\s\S]+serverSha256[\s\S]+interopVersion[\s\S]+interopSha256[\s\S]+runtime-loaded-official-interop[\s\S]+runtimeMajor/u);
  assert.match(documentManagerRuntime, /Activator\.CreateInstance\(factoryType\)/u);
  assert.match(build, /solidworksDocumentManager[\s\S]+runtime-loaded-official-interop[\s\S]+not-bundled/u);
  assert.doesNotMatch(build, /SolidWorks\.Interop\.sw(?:documentmgr|const)\.dll/u);
  assert.match(notices, /Document Manager is not redistributed/u);
  assert.doesNotMatch(build, /swdocumentmgr\.dll[^\r\n]+(?:https?:\/\/|Invoke-WebRequest)/iu);
});

test("DEV-125A exact-source installer is admitted into the immutable app image", () => {
  const owner = read(".github/workflows/deploy-ai-pdm-independent-production.yml");
  const principalOwner = read(".github/workflows/deploy-ai-pdm-principal-migrations-production.yml");
  const dockerfile = read("Dockerfile");
  const release = read("scripts/dev117-ai-pdm-continuous-release.mjs");
  const executor = read("scripts/lib/dev012-owner-stage-executor.mjs");
  const affected = read("scripts/run-production-slice-tests.mjs");
  for (const workflow of [owner, principalOwner]) {
    assert.match(workflow, /runs-on: windows-latest/u);
    assert.match(workflow, /permissions: \{ contents: read \}/u);
    assert.match(workflow, /build-dev125-windows-installer\.ps1 -SourceRevision \$sourceRevision -Version \$version/u);
    assert.match(workflow, /dev125-verify-windows-installer-artifact\.mjs[^\r\n]+--source-revision \$sourceRevision[^\r\n]+--require-build-evidence/u);
    assert.doesNotMatch(workflow.match(/\n  installer:\n([\s\S]*?)(?=\n  (?:build|migrate):\n)/u)?.[1] ?? "", /actions: read|gh run (?:list|download)|GH_TOKEN:/u);
    assert.match(workflow, /actions\/upload-artifact@v4/u);
    assert.match(workflow, /actions\/download-artifact@v4/u);
    assert.match(workflow, /DEV125_INSTALLER_ROOT=\$GITHUB_WORKSPACE/u);
  }
  const ownerBinder = owner.match(/\n  installer:\n([\s\S]*?)(?=\n  build:\n)/u)?.[1] ?? "";
  const ownerBuild = owner.match(/\n  build:\n([\s\S]*?)(?=\n  migrate:\n)/u)?.[1] ?? "";
  const principalBinder = principalOwner.match(/\n  installer:\n([\s\S]*?)(?=\n  migrate:\n)/u)?.[1] ?? "";
  const principalBuild = principalOwner.match(/\n  migrate:\n([\s\S]*)/u)?.[1] ?? "";
  for (const binder of [ownerBinder, principalBinder]) {
    assert.doesNotMatch(binder, /environment: production|id-token: write/u);
  }
  for (const protectedJob of [ownerBuild, principalBuild]) {
    assert.doesNotMatch(protectedJob.match(/permissions:[^\r\n]*/u)?.[0] ?? "", /actions: read/u);
    assert.doesNotMatch(protectedJob, /gh run (?:list|download)/u);
  }
  assert.match(dockerfile, /COPY --from=builder --chown=65532:65532 \/app\/worker-downloads \.\/worker-downloads/u);
  assert.match(dockerfile, /PDM_WINDOWS_INSTALLER_REQUIRED=\$\{DEV125_INSTALLER_REQUIRED\}/u);
  assert.match(dockerfile, /DEV125_INSTALLER_DIGEST_INVALID/u);
  const imageVerification = dockerfile.split(/\r?\n/u).find(line => line.startsWith('RUN ["/nodejs/bin/node", "-e",'));
  assert.ok(imageVerification);
  const imageVerificationArgs = JSON.parse(imageVerification.slice(4));
  assert.equal(imageVerificationArgs[0], '/nodejs/bin/node');
  assert.doesNotThrow(() => new Script(imageVerificationArgs[2]));
  assert.match(release, /createGitArchiveWithDev125Installer\(root, sourceRevision, process\.env\.DEV125_INSTALLER_ROOT\)/u);
  assert.match(release, /windowsInstallerRequired: true/u);
  assert.match(executor, /windowsInstallerRequired[\s\S]+DEV125_INSTALLER_BUILD_READBACK_MISMATCH/u);
  assert.match(executor, /const installerEvidence = windowsInstaller \? \{ windowsInstaller \} : \{\}/u);
  assert.match(affected, /dev125-windows-installer-artifact\.test\.mjs/u);
  assert.match(affected, /dev125-production-slice-windows-service\.test\.mjs/u);
});

test("DEV-125 installer waits for teardown and refuses an incomplete overwrite", () => {
  const installer = read("windows-service/installer/AI-PDM-Windows-Setup.nsi");
  const teardown = installer.match(/!macro DefineRemoveExistingService Prefix([\s\S]*?)!macroend/u)?.[1] ?? "";
  assert.match(teardown, /stopwait --no-elevate'\s+Pop \$ServiceResult\s+\$\{If\} \$ServiceResult != 0[\s\S]+Abort/u);
  assert.doesNotMatch(installer, / stop --no-elevate/u);
  assert.match(teardown, /uninstall --no-elevate'\s+Pop \$ServiceResult\s+\$\{If\} \$ServiceResult != 0[\s\S]+Abort/u);
  assert.match(teardown, /\$ServiceResult != 1060[\s\S]+Abort/u);
  assert.match(teardown, /\$ServiceResult == 1072[\s\S]+\$ServiceRemoveAttempts < 40[\s\S]+Sleep 250[\s\S]+Goto service_remove_wait/u);
  assert.match(teardown, /CreateFileW\(w "\$INSTDIR\\AipdmWindowsParsing\.exe", i 0x40000000, i 7, p 0, i 3, i 0, p 0\)/u);
  assert.match(teardown, /Pop \$WrapperOpenError[\s\S]+CloseHandle/u);
  assert.match(teardown, /StrCmp \$0 "-1" wrapper_busy/u);
  assert.match(teardown, /\$WrapperOpenAttempts >= 40[\s\S]+DEV125_WRAPPER_NOT_WRITABLE[\s\S]+Abort[\s\S]+Sleep 250/u);
  assert.match(installer, /Call RemoveExistingService[\s\S]+ClearErrors\s+File \/r[\s\S]+IfErrors 0 payload_ready[\s\S]+Abort/u);
  assert.match(installer, /Section "Uninstall"[\s\S]+Call un\.RemoveExistingService/u);
  assert.match(installer, /^AllowSkipFiles off$/mu);
  assert.match(installer, / start --no-elevate'\s+Pop \$ServiceResult\s+\$\{If\} \$ServiceResult != 0[\s\S]+Abort[\s\S]+ExecShell/u);
  assert.doesNotMatch(teardown, /taskkill|SetFileAttributes|icacls|RMDir/u);
});



test("shared prebuild readback retains deletion protection and its existing role", () => {
  const sharedPrebuildReadback = read("infra/google-cloud/dev-122-openswx-release-readback/prebuild-list-readback.tf");
  assert.equal((sharedPrebuildReadback.match(/prevent_destroy\s*=\s*true/gu) ?? []).length, 2);
  assert.match(sharedPrebuildReadback, /role_id\s*=\s*"aipdmDev122PrebuildList"/u);
});
