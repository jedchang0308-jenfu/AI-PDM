import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { relayToken, verifyRelay } from "../contracts/local-host-handoff/v1/relay.mjs";

test("relay accepts explicitly bound legacy and new identifiers without aliasing credentials", () => {
  const dir = mkdtempSync(join(tmpdir(), "pdm-projet-relay-"));
  try {
    const file = join(dir, "bindings.json");
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const binding = { sourceApp: "projed", targetApp: "ai-pdm", sourceOrigin: "http://localhost:1001",
      targetOrigin: "http://localhost:1002", path: "/api/internal/test", token, tokenHash };
    const env = { NODE_ENV: "development", JENFU_LOCAL_HOST_MODE: "integrated", JENFU_LOCAL_HOST_RELAY_FILE: file };
    const save = bindings => writeFileSync(file, JSON.stringify({ contractVersion: "jenfu.local-host-relay.v1", bindings }));
    for (const sourceApp of ["projed", "projet"]) {
      save([{ ...binding, sourceApp }]);
      assert.equal(relayToken({ ...binding, sourceApp }, env), token);
      const request = new Request(binding.targetOrigin + binding.path, { method: "POST", headers: {
        host: "localhost:1002", authorization: "Bearer " + token, "x-jenfu-local-relay": "jenfu.local-host-relay.v1" } });
      assert.equal(verifyRelay(request, { sourceApp, targetApp: "ai-pdm", targetOrigin: binding.targetOrigin }, env), true);
      assert.throws(() => verifyRelay(request, { sourceApp: sourceApp === "projet" ? "projed" : "projet",
        targetApp: "ai-pdm", targetOrigin: binding.targetOrigin }, env));
      assert.throws(() => relayToken({ ...binding, sourceApp }, { ...env, K_SERVICE: "production" }));
    }
    save([{ ...binding, sourceApp: "projet", targetApp: "projed" }]);
    assert.throws(() => relayToken({ ...binding, sourceApp: "projet" }, env));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
