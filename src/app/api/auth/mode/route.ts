import { NextResponse } from "next/server";
import { localHostMode } from "@/lib/local-host";
import { getAuthMode, getFirebaseWebConfig, getJenfuSsoHandoffEntryState } from "@/lib/auth-config";
import { getGoogleOAuthPublicStatus } from "@/lib/google-oauth";
import { isLocalQuickLoginAvailable } from "@/lib/local-quick-login";
import { isLocalPrincipalSandboxRequested } from "@/lib/local-sandbox-principal-runtime";
import { isLocalTestAdminAvailable } from "@/lib/local-test-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (localHostMode() === "standalone") return NextResponse.json({
    authMode: "firebase_bff", ssoHandoffEnabled: false, accountInvitations: false,
    localQuickLogin: false, localPrincipalSandbox: true, localHostStandalone: true,
    googleOAuth: { enabled: false }, firebase: { config: null }
  }, { headers: { "cache-control": "no-store" } });
  if (isLocalTestAdminAvailable(request)) {
    return NextResponse.json({
      authMode: "firebase_bff", ssoHandoffEnabled: false, accountInvitations: false,
      localQuickLogin: false, localPrincipalSandbox: true, localTestAdmin: true,
      googleOAuth: { enabled: false, provider: "local-test" },
      firebase: { enabled: false, config: null },
    }, { headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }
  let localPrincipalSandbox = false;
  let authMode: ReturnType<typeof getAuthMode> = "demo";
  try {
    localPrincipalSandbox = isLocalPrincipalSandboxRequested();
    authMode = getAuthMode();
  } catch {
    return NextResponse.json({ code: "local_sandbox_unavailable" }, { status: 503,
      headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }
  const firebaseConfig = authMode === "firebase_bff" ? getFirebaseWebConfig() : null;
  const ssoState = authMode === "firebase_bff" ? getJenfuSsoHandoffEntryState() : "off";
  if (ssoState === "invalid") {
    return NextResponse.json({ code: "sso_dependency_unavailable" }, { status: 503, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }
  return NextResponse.json({
    authMode,
    ssoHandoffEnabled: ssoState === "on",
    accountInvitations: authMode !== "firebase_bff",
    localQuickLogin: isLocalQuickLoginAvailable(request),
    localPrincipalSandbox,
    googleOAuth: ssoState === "on" ? { enabled: false, provider: "firebase" } : authMode === "firebase_bff" ? { enabled: Boolean(firebaseConfig), provider: "firebase" } : getGoogleOAuthPublicStatus(),
    firebase: firebaseConfig ? { enabled: true, config: firebaseConfig } : { enabled: false, config: null }
  }, { headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
