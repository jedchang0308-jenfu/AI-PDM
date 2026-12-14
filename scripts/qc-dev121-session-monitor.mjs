/** Node preload for the disposable, loopback-only DEV-121 Next fixture. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const built = process.env.DEV121_COMPILED_PAIR === "1";
assert.ok(!process.env.K_SERVICE && !process.env.K_REVISION && !process.env.FUNCTION_TARGET);
if (!built) assert.equal(process.env.PDM_DEV121_ISOLATED_IDENTITY, "1");
assert.equal(process.env.NODE_ENV, built ? "production" : "development");
const task = built ? path.dirname(process.env.PDM_DATA_DIR) : path.resolve(".tmp/dev121-shared-target");
const owner = JSON.parse(fs.readFileSync(path.join(task, "owner.json")));
assert.equal(owner.root, built ? path.dirname(path.dirname(task)) : process.cwd());
assert.equal(process.env.PDM_PUBLIC_BASE_URL, (built ? "https:" : "http:") + "//127.0.0.1:" + owner.app);
const tracked = new WeakSet();
const pools = new Set();
const connect = pg.Pool.prototype.connect;
pg.Pool.prototype.connect = function (...args) {
  if (!tracked.has(this)) {
    tracked.add(this);
    pools.add(new WeakRef(this));
  }
  return connect.apply(this, args);
};
function sample() {
  const live = [];
  for (const ref of pools) {
    const pool = ref.deref();
    if (!pool || pool.ended) pools.delete(ref);
    else live.push({ connections: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount });
  }
  const { rss, heapUsed } = process.memoryUsage();
  fs.appendFileSync(
    path.join(task, "processes.jsonl"),
    JSON.stringify({
      at: Date.now(),
      pid: process.pid,
      ppid: process.ppid,
      cpuMicroseconds: process.cpuUsage(),
      rss,
      heapUsed,
      pools: live,
    }) + "\n",
  );
}
sample();
setInterval(sample, 15000).unref();
