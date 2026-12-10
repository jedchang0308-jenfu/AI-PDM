import { it } from "vitest";
import path from "node:path";
import { pathToFileURL } from "node:url";

it.skipIf(process.env.DEV129_REFERENCE_NATIVE !== "1")("restores a missing reference with the actual native CAD reader and fixed package bytes", async () => {
  await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/qc-dev129-reference-native.mjs")).href);
}, 120000);
