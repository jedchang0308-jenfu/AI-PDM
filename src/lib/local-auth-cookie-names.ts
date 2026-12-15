import { createHash } from "node:crypto";

// Browser cookies share a host across ports. Only explicit, nondeployed local
// candidates use an origin namespace; production cookie contracts stay stable.
export function localAuthCookieName(name: string, env: NodeJS.ProcessEnv = process.env, canonicalOrigin = env.PDM_PUBLIC_BASE_URL) {
  if (!["development", "test"].includes(String(env.NODE_ENV)) || env.K_SERVICE || env.K_REVISION || env.FUNCTION_TARGET) return name;
  try {
    const url = new URL(String(canonicalOrigin ?? ""));
    if (!["http:", "https:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return name;
    const suffix = createHash("sha256").update(url.origin).digest("hex").slice(0, 20);
    return `ai_pdm_local_${name.replace(/^__Host-/u, "")}_${suffix}`;
  } catch { return name; }
}

export function sessionCookieNames() {
  return { session: localAuthCookieName("pdm_session"), hosting: localAuthCookieName("__session") };
}
