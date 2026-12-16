import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { url: "data:text/javascript,export%20%7B%7D%3B", shortCircuit: true };
  }
  if (specifier === "next/server") {
    return nextResolve("next/server.js", context);
  }
  if (specifier.startsWith(".") && context.parentURL?.startsWith("file:") && !path.extname(specifier)) {
    const file = new URL(specifier + ".ts", context.parentURL);
    if (fs.existsSync(file)) return { url: file.href, shortCircuit: true };
  }
  if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
  const basePath = path.join(process.cwd(), "src", specifier.slice(2));
  const candidates = [`${basePath}.ts`, `${basePath}.tsx`, path.join(basePath, "index.ts")];
  const match = candidates.find((candidate) => fs.existsSync(candidate));
  if (!match) throw new Error(`QC_TS_ALIAS_NOT_FOUND: ${specifier}`);
  return { url: pathToFileURL(match).href, shortCircuit: true };
}
