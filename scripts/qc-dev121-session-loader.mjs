import { existsSync } from "node:fs";
import { resolve as resolveAlias } from "./qc-ts-path-loader.mjs";

export function resolve(specifier, context, nextResolve) {
  if (
    specifier.startsWith(".") &&
    context.parentURL?.endsWith(".ts") &&
    existsSync(new URL(specifier + ".ts", context.parentURL))
  ) {
    return nextResolve(specifier + ".ts", context);
  }
  return resolveAlias(specifier, context, nextResolve);
}
