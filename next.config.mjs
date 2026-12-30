import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function localHostDevelopmentEntries(env = process.env) {
  const url = URL.parse(env.PDM_PUBLIC_BASE_URL ?? "");
  if (env.NODE_ENV !== "development" || !["integrated", "standalone"].includes(env.PDM_LOCAL_HOST_MODE) ||
      env.JENFU_LOCAL_HOST_MODE !== env.PDM_LOCAL_HOST_MODE || url?.origin !== env.PDM_PUBLIC_BASE_URL ||
      url?.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url?.hostname) ||
      ["K_SERVICE", "K_REVISION", "FUNCTION_TARGET", "FIREBASE_CONFIG"].some(key => env[key])) return undefined;
  // This config must remain self-contained for isolated build source copies.
  return { maxInactiveAge: 5 * 60 * 1000, pagesBufferLength: env.PDM_LOCAL_HOST_MODE === "standalone" ? 8 : 4 };
}

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const distDir = process.env.PDM_NEXT_DIST_DIR?.trim() || ".next";
const outputFileTracingExcludes = ["./data/**/*", "./output/**/*", "./backups/**/*", "./tmp/**/*", "./.tmp/**/*"];
const entries = localHostDevelopmentEntries();

function resolveNextTsconfigPath() {
  const explicit = process.env.PDM_NEXT_TSCONFIG_PATH?.trim();
  if (explicit || distDir === ".next") return explicit || "tsconfig.next.json";
  const tmp = path.resolve(projectRoot, ".tmp");
  if (!path.resolve(projectRoot, distDir).startsWith(`${tmp}${path.sep}`)) {
    throw new Error("Custom PDM_NEXT_DIST_DIR must stay under .tmp or provide PDM_NEXT_TSCONFIG_PATH.");
  }

  const configDir = path.join(tmp, "next-tsconfig");
  const key = crypto.createHash("sha256").update(distDir).digest("hex").slice(0, 16);
  const configPath = path.join(configDir, `${key}.json`);
  const dir = distDir.replaceAll("\\", "/");
  const config = {
    extends: "../../tsconfig.next.json",
    compilerOptions: { incremental: false },
    include: [
      "../../next-env.d.ts",
      "../../src/**/*.ts",
      "../../src/**/*.tsx",
      `../../${dir}/types/**/*.ts`,
      `../../${dir}/dev/types/**/*.ts`
    ],
    exclude: ["../../node_modules", "../../output", "../../backups"]
  };

  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return path.relative(projectRoot, configPath).replaceAll("\\", "/");
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir,
  ...(entries && { onDemandEntries: entries }),
  ...(entries && process.env.PDM_LOCAL_HOST_MODE === "integrated" && {
    webpack(config, { isServer }) {
      const maps = !isServer && config.plugins.find(p => p?.constructor?.name === "EvalSourceMapDevToolPlugin");
      if (maps?.options && !maps.options.exclude) maps.options.exclude = /[\\/]node_modules[\\/]/;
      return config;
    }
  }),
  // The Node PDF parser loads its sibling worker dynamically. Preserve that
  // package boundary instead of bundling it into each server route.
  serverExternalPackages: ["pdfjs-dist"],
  typescript: { tsconfigPath: resolveNextTsconfigPath() },
  devIndicators: false,
  output: "standalone",
  poweredByHeader: false,
  // Keep SSO codes and transaction state out of automatic development request logs.
  logging: { incomingRequests: { ignore: [/^\/api\/(?:auth|sso)(?:\/|\?|$)/] } },
  async headers() {
    return [
      {
        source: "/generated/dev-082-ocr/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" }
        ]
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "Vary", value: "Cookie, Authorization" }
        ]
      }
    ];
  },
  outputFileTracingExcludes: {
    "/*": outputFileTracingExcludes,
    "/api/*": outputFileTracingExcludes
  },
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      // PDF.js uses createRequire at runtime for DOMMatrix, invisible to file tracing.
      "./node_modules/@napi-rs/canvas/**/*",
      "./node_modules/@napi-rs/canvas-*/**/*",
      "./node_modules/gcp-metadata/**/*",
      "./node_modules/gaxios/**/*",
      "./node_modules/google-logging-utils/**/*",
      "./node_modules/json-bigint/**/*",
      "./node_modules/bignumber.js/**/*"
    ]
  }
};

export default nextConfig;
