import type { NextResponse } from "next/server";
import {
  FIREBASE_BFF_SESSION_COOKIE_MAX_AGE_SECONDS,
  isSecureCookieEnabled
} from "@/lib/auth";

import { sessionCookieNames } from "@/lib/local-auth-cookie-names";

const httpOnlyCookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: isSecureCookieEnabled(),
  path: "/"
});

function assertPlatformCookieToken(token: string, code: string) {
  if (!/^[A-Za-z0-9_.-]+$/u.test(token)) throw new Error(code);
}

export function setFirebaseBffSessionResponseCookie(response: NextResponse, token: string) {
  assertPlatformCookieToken(token, "SESSION_V2_COOKIE_TOKEN_INVALID");
  response.cookies.set(sessionCookieNames().hosting, token, {
    ...httpOnlyCookieOptions(),
    maxAge: FIREBASE_BFF_SESSION_COOKIE_MAX_AGE_SECONDS
  });
  response.cookies.set(sessionCookieNames().session, token, {
    ...httpOnlyCookieOptions(),
    maxAge: FIREBASE_BFF_SESSION_COOKIE_MAX_AGE_SECONDS
  });
}

export function setJenfuPlatformSessionResponseCookie(response: NextResponse, token: string) {
  assertPlatformCookieToken(token, "JENFU_SESSION_COOKIE_TOKEN_INVALID");
  response.cookies.set(sessionCookieNames().hosting, token, {
    ...httpOnlyCookieOptions(),
    maxAge: FIREBASE_BFF_SESSION_COOKIE_MAX_AGE_SECONDS
  });
  response.cookies.set(sessionCookieNames().session, token, {
    ...httpOnlyCookieOptions(),
    maxAge: FIREBASE_BFF_SESSION_COOKIE_MAX_AGE_SECONDS
  });
}

export function clearFirebaseBffSessionResponseCookies(response: NextResponse) {
  response.cookies.set(sessionCookieNames().hosting, "", {
    ...httpOnlyCookieOptions(),
    maxAge: 0
  });
  response.cookies.set(sessionCookieNames().session, "", {
    ...httpOnlyCookieOptions(),
    maxAge: 0
  });
}
