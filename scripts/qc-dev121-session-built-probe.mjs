/** Preload only in the local, compiled comparison lane. Never contact Google. */
import { GoogleAuth } from "google-auth-library";
import fs from "node:fs";
import assert from "node:assert/strict";
import path from "node:path";
import pg from "pg";
import "./qc-dev121-session-monitor.mjs";
const env = process.env;
assert.ok(!env.K_SERVICE && !env.K_REVISION && !env.FUNCTION_TARGET && !env.GOOGLE_APPLICATION_CREDENTIALS);
assert.equal(env.DEV121_COMPILED_PAIR, "1");
assert.equal(env.PDM_PUBLIC_BASE_URL, "https://127.0.0.1:21321");
assert.equal(env.PDM_JENFU_SSO_BROKER_ORIGIN, "https://127.0.0.1:21322");
const dir = path.dirname(env.PDM_DATA_DIR);
const owner = JSON.parse(fs.readFileSync(path.join(dir, "owner.json")));
assert.equal(owner.root, path.dirname(path.dirname(dir)));
assert.equal(
  env.PDM_POSTGRES_URL,
  "postgresql://dev122_runtime@127.0.0.1:" + owner.port + "/" + owner.database,
);
GoogleAuth.prototype.getIdTokenClient = async function (audience) {
  assert.equal(audience, env.PDM_JENFU_SSO_BROKER_ORIGIN);
  return {
    idTokenProvider: {
      async fetchIdToken(target) {
        assert.equal(target, audience);
        return "fixture-ai-pdm";
      },
    },
  };
};
const query = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  const sql = typeof args[0] === "string" ? args[0] : args[0]?.text;
  if (sql)
    fs.appendFileSync(
      path.join(dir, "pdm-query-events.jsonl"),
      JSON.stringify({
        at: Date.now(),
        upstream: /\b(?:orgmaster|platform)_contract\b/.test(sql),
        registry: /principal_session_records/.test(sql),
      }) + "\n",
    );
  return query.apply(this, args);
};
