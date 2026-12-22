// The installer state is not an SSO state. Only retain its exact loopback request.
export function installerPairing(query: URLSearchParams) {
  const port = Number(query.get("port")), state = query.get("state") ?? "";
  if (query.get("pair") !== "1" || [...query.keys()].length !== 3 ||
      !/^[0-9]{5}$/u.test(query.get("port") ?? "") || port < 49152 || port > 65535 ||
      !/^[A-Za-z0-9_-]{43}$/u.test(state)) return null;
  return { port, state };
}

export function isPdmReturnPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1024 || !value.startsWith("/") ||
      value.startsWith("//") || /[\\\u0000-\u001f\u007f]/u.test(value)) return false;
  try {
    const url = new URL(value, "https://pdm.invalid");
    // Validate the decoded path, but preserve escaping inside business queries.
    const path = decodeURIComponent(value.split(/[?#]/u, 1)[0]);
    if (url.origin !== "https://pdm.invalid" || path.startsWith("//") ||
        /^\/(?:login|api)(?:\/|$)/iu.test(path) || path.split("/").some(part => part === "." || part === "..") ||
        /[\\?#\u0000-\u001f\u007f]|%[a-f0-9]{2}/iu.test(path)) return false;
    const reserved = /^(?:code|state|iss|auth_error|access_token|id_token|refresh_token)$/iu;
    if ([...new URLSearchParams(url.hash.slice(1)).keys()].some(key => reserved.test(key))) return false;
    if (path === "/settings/windows-service" && url.searchParams.has("pair")) {
      return !url.hash && Boolean(installerPairing(url.searchParams));
    }
    return ![...url.searchParams.keys()].some(key => reserved.test(key));
  } catch { return false; }
}
