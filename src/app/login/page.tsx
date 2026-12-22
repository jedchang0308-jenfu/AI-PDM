"use client";

import { isPdmReturnPath } from "@/lib/pdm-login-return";
import { fromPlatformLaunch } from '../../lib/platformLogout'
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { KeyRound, LockKeyhole, LogIn, X } from "lucide-react";
import { LoadingIndicator } from "@/components/loading-indicator";
import type { AuthMode, FirebaseWebConfig } from "@/lib/auth-config";
import {
  exchangeFirebaseBffSession,
  firebaseLoginErrorMessage,
  signInFirebaseGoogle,
  signInFirebasePassword,
  type FirebaseSignInResult
} from "@/lib/firebase-client-auth";

type FirebaseAuthenticatedResult = Extract<FirebaseSignInResult, { kind: "authenticated" }>;

type LoginModeState = "loading" | "ready" | "unavailable";
const AUTH_MODE_TIMEOUT_MS = 10_000;

type LoginModeResponse = {
  authMode: AuthMode;
  ssoHandoffEnabled: boolean;
  googleOAuth: { enabled: boolean };
  firebase: { config: FirebaseWebConfig | null };
  localQuickLogin: boolean;
  localPrincipalSandbox: boolean;
  localTestAdmin?: boolean;
  localHostStandalone?: boolean;
};

function isAuthMode(value: unknown): value is AuthMode {
  return value === "demo" || value === "managed" || value === "firebase_bff";
}

function isLoginModeResponse(value: unknown): value is LoginModeResponse {
  if (!value || typeof value !== "object") return false;
  const body = value as Partial<LoginModeResponse>;
  if (!isAuthMode(body.authMode) || typeof body.ssoHandoffEnabled !== "boolean"
    || typeof body.localQuickLogin !== "boolean" || typeof body.localPrincipalSandbox !== "boolean" ||
    (body.localTestAdmin !== undefined && typeof body.localTestAdmin !== "boolean") ||
    typeof body.googleOAuth?.enabled !== "boolean"
    || !body.firebase || typeof body.firebase !== "object") return false;
  const config = body.firebase.config;
  if (config !== null && (!config || typeof config !== "object"
    || ![config.apiKey, config.authDomain, config.projectId, config.appId].every((field) => typeof field === "string" && field.trim().length > 0))) return false;
  return !body.ssoHandoffEnabled || (body.authMode === "firebase_bff" && !body.googleOAuth.enabled);
}

const TEST_ACCOUNTS = [
  {
    label: "工程師",
    role: "Engineer",
    email: "engineer@example.com",
    password: "pdm-demo",
    note: "可建立與查看自己的送審資料，不可審核或調整系統設定。"
  },
  {
    label: "研發主管",
    role: "R&D Manager",
    email: "manager@example.com",
    password: "pdm-demo",
    note: "可查看送審資料並執行核准、駁回與發布流程。"
  },
  {
    label: "系統管理員",
    role: "Admin",
    email: "admin@example.com",
    password: "pdm-demo",
    note: "可審核送審資料，並可進入系統設定。"
  }
] as const;

const googleErrorMessages: Record<string, string> = {
  google_cancelled: "Google 登入已取消。",
  google_account_not_linked: "此 Google 帳號尚未連結 PDM 帳號，請先使用管理員提供的邀請連結啟用。",
  google_account_inactive: "此 PDM 帳號目前無法登入，請聯絡系統管理員。",
  google_invitation_email_mismatch: "Google 帳號與受邀電子郵件不一致，請改用受邀帳號。",
  google_invitation_unavailable: "這份邀請目前無法使用，請聯絡系統管理員重新邀請。",
  google_identity_conflict: "此 Google 身分已有其他連結，請聯絡系統管理員處理。",
  google_invalid_state: "Google 登入狀態已失效，請重新開始。",
  google_unavailable: "Google 登入尚未完成系統設定。",
  google_failed: "Google 登入未完成，請稍後再試。",
  sso_request_invalid: "登入驗證已失效，請重新登入。若再次失敗，請確認瀏覽器允許本站 Cookie。",
  sso_code_invalid: "登入驗證已失效，請重新從鉦富平台進入。",
  sso_code_expired: "登入驗證已失效，請重新從鉦富平台進入。",
  sso_code_consumed: "登入驗證已失效，請重新從鉦富平台進入。",
  sso_pkce_invalid: "登入驗證已失效，請重新從鉦富平台進入。",
  sso_reauthentication_required: "登入狀態已變更。請重新驗證 Google 帳號，完成後會回到原頁面。",
  sso_access_denied: "登入未完成，或此帳號目前沒有 AI-PDM 的使用權限。可重新登入或改用其他 Google 帳號。",
  principal_not_active: "此帳號尚未開通 PDM，請聯絡系統管理員。",
  principal_access_denied: "此帳號尚未取得 AI-PDM 的有效權限，請聯絡系統管理員。",
  sso_principal_stale: "帳號或權限已更新，請重新登入。",
  principal_login_required: "請重新從鉦富平台登入。",
  auth_token_invalid: "登入驗證未通過，請重新登入。",
  sso_dependency_unavailable: "目前無法完成登入，請稍後再試。",
  local_sandbox_unavailable: "本機測試登入服務暫時無法使用，請確認隔離環境設定與 Platform 服務。"
};

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [loginOperation, setLoginOperation] = useState<"google" | "password" | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);
  const [firebaseConfig, setFirebaseConfig] = useState<FirebaseWebConfig | null>(null);
  const [localPrincipalSandbox, setLocalPrincipalSandbox] = useState(false);
  const [localTestAdmin, setLocalTestAdmin] = useState(false);
  const [localHostPeople, setLocalHostPeople] = useState<{ id: string; label: string }[]>([]);
  const [ssoHandoffEnabled, setSsoHandoffEnabled] = useState(false);
  const [reauthenticate, setReauthenticate] = useState(false);
  const [modeState, setModeState] = useState<LoginModeState>("loading");
  const modeRequestGeneration = useRef(0);
  const modeAbortController = useRef<AbortController | null>(null);
  const modeAutoRetryUsed = useRef(false);

  function loginReturnTo() {
    const candidate = new URLSearchParams(window.location.search).get("returnTo") ?? "/";
    return isPdmReturnPath(candidate) ? candidate : "/";
  }

  const loadAuthMode = useCallback(async () => {
    const generation = ++modeRequestGeneration.current;
    modeAbortController.current?.abort();
    const controller = new AbortController();
    modeAbortController.current = controller;
    const timeout = window.setTimeout(() => {
      if (generation !== modeRequestGeneration.current) return;
      modeRequestGeneration.current += 1;
      controller.abort();
      setModeState("unavailable");
    }, AUTH_MODE_TIMEOUT_MS);
    setModeState("loading");
    setAuthMode(null);
    setGoogleOAuthEnabled(false);
    setFirebaseConfig(null);
    setLocalPrincipalSandbox(false);
    setLocalTestAdmin(false);
    setLocalHostPeople([]);
    setSsoHandoffEnabled(false);
    try {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      const response = await fetch("/api/auth/mode", { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("AUTH_MODE_UNAVAILABLE");
      const body: unknown = await response.json();
      if (!isLoginModeResponse(body)) throw new Error("AUTH_MODE_INVALID");
      if (generation !== modeRequestGeneration.current) return;
      setAuthMode(body.authMode);
      setGoogleOAuthEnabled(body.googleOAuth?.enabled === true);
      setFirebaseConfig(body.firebase?.config ?? null);
      setLocalPrincipalSandbox(body.localPrincipalSandbox === true);
      setLocalTestAdmin(body.localTestAdmin === true);
      if (body.localHostStandalone) {
        const people = await fetch("/api/auth/local-host", { cache: "no-store", signal: controller.signal });
        if (!people.ok) throw new Error("LOCAL_HOST_UNAVAILABLE");
        const payload = await people.json();
        if (generation !== modeRequestGeneration.current) return;
        setLocalHostPeople(payload.people);
      }
      if (body.localTestAdmin === true && new URLSearchParams(window.location.search).get("auth_error")?.startsWith("sso_")) setError("");
      setSsoHandoffEnabled(body.ssoHandoffEnabled === true);
      setModeState("ready");
      if (body.ssoHandoffEnabled && !body.localHostStandalone && !body.localPrincipalSandbox && !body.localTestAdmin && fromPlatformLaunch()) {
        setLoading(true);
        window.location.assign("/api/auth/jenfu-sso/start?returnTo=" + encodeURIComponent(loginReturnTo()));
      }
    } catch {
      if (generation !== modeRequestGeneration.current) return;
      setModeState("unavailable");
    } finally {
      window.clearTimeout(timeout);
      if (modeAbortController.current === controller) modeAbortController.current = null;
    }
  }, []);

  useEffect(() => {
    void loadAuthMode();
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setLoading(false);
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      modeRequestGeneration.current += 1;
      modeAbortController.current?.abort();
    };
  }, [loadAuthMode]);

  // A development route may still be compiling when its first read times out.
  // This public GET is safe to retry once; keep persistent failures bounded.
  useEffect(() => {
    if (modeState !== "unavailable" || modeAutoRetryUsed.current) return;
    const retry = window.setTimeout(() => {
      modeAutoRetryUsed.current = true;
      void loadAuthMode();
    }, 500);
    return () => window.clearTimeout(retry);
  }, [modeState, loadAuthMode]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    setReauthenticate(authError === "sso_reauthentication_required");
    if (authError) setError(googleErrorMessages[authError] ?? googleErrorMessages.google_failed);
    const key = params.get("account")?.toLowerCase();
    if (!key) return;
    const account = TEST_ACCOUNTS.find(item => item.role.toLowerCase() === key || item.email.toLowerCase() === key);
    if (account) fillTestAccount(account);
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");

    if (authMode === "firebase_bff") {
      if (!firebaseConfig) {
        setError("Firebase 登入尚未完成系統設定。");
        setLoading(false);
        setLoginOperation(null);
        return;
      }
      try {
        const identifier = email.trim();
        if (!identifier.includes("@")) {
          setLoginOperation("google");
          const response = await fetch("/api/auth/employee-login-intents", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ identifier, returnPath: loginReturnTo() })
          });
          const body = (await response.json().catch(() => ({}))) as { intentToken?: string; error?: string };
          if (!response.ok || !body.intentToken) throw new Error(body.error || "EMPLOYEE_LOGIN_INTENT_FAILED");
          await finishFirebaseSignIn(await signInFirebaseGoogle(firebaseConfig), body.intentToken);
        } else {
          setLoginOperation("password");
          await finishFirebaseSignIn(await signInFirebasePassword(firebaseConfig, identifier, password));
        }
      } catch (firebaseError) {
        const message = firebaseError instanceof Error && firebaseError.message.startsWith("登入")
          ? firebaseError.message
          : firebaseLoginErrorMessage(firebaseError);
        setError(message);
        setLoading(false);
        setLoginOperation(null);
      }
      return;
    }

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "登入失敗");
      setLoading(false);
      setLoginOperation(null);
      return;
    }
    window.location.href = "/";
  }

  async function finishFirebaseSignIn(result: FirebaseSignInResult, loginIntentToken = "") {
    await finishFirebaseBffLogin(result.user, result.auth, loginIntentToken);
  }

  async function finishFirebaseBffLogin(
    user: FirebaseAuthenticatedResult["user"],
    auth: FirebaseAuthenticatedResult["auth"],
    loginIntentToken = ""
  ) {
    const exchange = await exchangeFirebaseBffSession(user, auth, {
      loginIntentToken: loginIntentToken || undefined
    });
    if (exchange.kind === "authenticated") window.location.href = loginReturnTo();
  }

  async function submitGoogle() {
    if (!firebaseConfig) return;
    setLoading(true);
    setLoginOperation("google");
    setError("");
    setNotice("");
    try {
      await finishFirebaseSignIn(await signInFirebaseGoogle(firebaseConfig));
    } catch (firebaseError) {
      setError(firebaseLoginErrorMessage(firebaseError));
      setLoading(false);
      setLoginOperation(null);
    }
  }

  async function submitLocalTestAdmin() {
    if (loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/local-test-admin", {
        method: "POST", headers: { "content-type": "application/json" }, body: "{}",
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "本機測試登入暫時無法使用。");
      window.location.assign(loginReturnTo());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "本機測試登入暫時無法使用。");
      setLoading(false);
    }
  }

  async function submitLocalPerson(id: string) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/local-host", { method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      if (!response.ok) throw new Error("測試人員已停用或本機登入暫時無法使用。");
      window.location.assign(loginReturnTo());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "本機登入失敗。");
      setLoading(false);
    }
  }

  function fillTestAccount(account: (typeof TEST_ACCOUNTS)[number]) {
    setEmail(account.email);
    setPassword(account.password);
    setError("");
    setNotice("");
  }

  const employeeAliasLogin = authMode === "firebase_bff" && email.trim().length > 0 && !email.includes("@");

  return (
    <div className="login-page">
      <section className="login-panel">
        <div className={`login-heading ${authMode === "demo" && !localPrincipalSandbox ? "is-demo" : "is-managed"}`}>
          <h1>AI PDM 登入</h1>
          <p>{localHostPeople.length ? "選擇 PDM 本機測試人員。" : localTestAdmin ? "本機隔離測試環境" : localPrincipalSandbox ? "本機 Principal sandbox 使用鉦富平台的虛構測試身分。" : authMode === "demo" ? "請使用測試帳號登入，依角色權限檢視系統。" : "請使用公司帳號登入；若尚未有帳號，請向系統管理員索取邀請連結。"}</p>
        </div>

        {modeState === "ready" && localHostPeople.length > 0 ? (
          <div className="google-auth-choice" aria-label="PDM 本機測試人員">
            {localHostPeople.map(person => <button key={person.id} className="primary-button" type="button"
              disabled={loading} onClick={() => void submitLocalPerson(person.id)}>{person.label}</button>)}
          </div>
        ) : modeState === "ready" && localTestAdmin ? (
          <div className="google-auth-choice">
            <button className="primary-button" type="button" disabled={loading} onClick={() => void submitLocalTestAdmin()}>
              <LogIn size={16} aria-hidden="true" />
              {loading ? <LoadingIndicator>正在登入…</LoadingIndicator> : "以測試超級管理員登入"}
            </button>
          </div>
        ) : modeState === "ready" && localPrincipalSandbox ? (
          <div className="google-auth-choice" aria-label="本機 Principal sandbox 登入">
            <button className="primary-button" type="button" disabled={loading}
              onClick={() => window.location.assign("/api/auth/local-sandbox/start")}>
              <LogIn size={16} aria-hidden="true" />
              {loading ? <LoadingIndicator>正在前往本機測試登入…</LoadingIndicator> : "使用鉦富平台本機測試身分"}
            </button>
            <p className="login-provider-note">僅使用隔離 sandbox 的虛構身分與權限資料。</p>
          </div>
        ) : null}

        {modeState === "loading" ? (
          <div className="login-operation-status" role="status" aria-live="polite">
            <LoadingIndicator>正在載入登入設定…</LoadingIndicator>
          </div>
        ) : null}

        {modeState === "unavailable" ? (
          <div className="google-auth-choice">
            <div className="form-error" role="alert">登入設定暫時無法使用，請稍後再試或聯絡系統管理員。</div>
            <button className="secondary-button google-auth-button" type="button" onClick={() => void loadAuthMode()}>
              重新取得登入設定
            </button>
          </div>
        ) : null}

        {modeState === "ready" && authMode === "demo" ? <div className="test-account-card" aria-label="測試帳號">
          <div>
            <span>內建測試帳號</span>
            <strong>請選擇要測試的權限角色</strong>
          </div>
          <div className="test-account-list">
            {TEST_ACCOUNTS.map((account) => (
              <div className="test-account-option" key={account.role}>
                <div>
                  <span>角色</span>
                  <strong>
                    {account.label}
                  </strong>
                </div>
                <div>
                  <span>電子郵件</span>
                  <strong>{account.email}</strong>
                </div>
                <div>
                  <span>密碼</span>
                  <strong>{account.password}</strong>
                </div>
                <p>{account.note}</p>
                <a
                  className="secondary-button"
                  href={`/api/auth/login?account=${encodeURIComponent(account.role)}`}
                  onPointerDown={() => fillTestAccount(account)}
                  onClick={(event) => {
                    event.preventDefault();
                    fillTestAccount(account);
                  }}
                >
                  帶入此角色
                </a>
              </div>
            ))}
          </div>
        </div> : null}

        {error ? <div className="form-error" role="alert">{error}</div> : null}
        {modeState === "ready" && !localPrincipalSandbox && ssoHandoffEnabled ? (
          <div className="google-auth-choice">
            {reauthenticate ? <a className="primary-button" href={`/api/auth/jenfu-sso/start?reauth=1&returnTo=${encodeURIComponent(loginReturnTo())}`}>
              <LogIn size={16} aria-hidden="true" />
              重新驗證 Google 帳號
            </a> : <button className="primary-button" type="button" disabled={loading} onClick={() => { setLoading(true); window.location.assign(`/api/auth/jenfu-sso/start?returnTo=${encodeURIComponent(loginReturnTo())}`) }}>
              <LogIn size={16} aria-hidden="true" />
              使用 Google 登入
            </button>}
            {error && !reauthenticate && <a className="secondary-button" href={`/api/auth/jenfu-sso/start?reauth=1&returnTo=${encodeURIComponent(loginReturnTo())}`}>改用其他 Google 帳號</a>}
            <p className="login-provider-note">登入一次即可進入你有權限的 Jenfu 系統。</p>
          </div>
        ) : modeState === "ready" && !localPrincipalSandbox && authMode !== "demo" ? (
          <div className="google-auth-choice">
            {googleOAuthEnabled ? (
              authMode === "firebase_bff" ? (
                <button className="secondary-button google-auth-button" type="button" disabled={loading} onClick={submitGoogle}>
                  <KeyRound size={16} aria-hidden="true" />
                  {loginOperation === "google" ? "等待 Google 帳號選擇..." : "使用 Google 帳號登入"}
                </button>
              ) : (
                <a className="secondary-button google-auth-button" href="/api/auth/google/start">
                  <KeyRound size={16} aria-hidden="true" />
                  使用 Google 帳號登入
                </a>
              )
            ) : (
              <button
                className="secondary-button google-auth-button is-unopened"
                type="button"
                disabled
                title="未開放：Google OAuth 憑證尚未完成設定"
                aria-label="使用 Google 帳號登入，未開放：Google OAuth 憑證尚未完成設定"
              >
                <LockKeyhole size={16} aria-hidden="true" />
                使用 Google 帳號登入
                <span>未開放</span>
              </button>
            )}
            {loginOperation === "google" ? (
              <div className="login-operation-status" role="status">
                <span>Google 登入視窗已開啟，請完成公司帳號選擇。</span>
                <button className="secondary-button login-operation-cancel" type="button" onClick={() => window.location.reload()}>
                  <X size={16} aria-hidden="true" />
                  取消登入
                </button>
              </div>
            ) : null}
            <div className="auth-method-divider"><span>{authMode === "firebase_bff" ? "或輸入公司帳號／工號" : "或使用密碼"}</span></div>
          </div>
        ) : null}

        {modeState === "ready" && !localPrincipalSandbox && !ssoHandoffEnabled && <form onSubmit={submit} className="login-form">
          <>
            <label>
              {authMode === "firebase_bff" ? "公司電子郵件或工號" : "電子郵件"}
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type={authMode === "firebase_bff" ? "text" : "email"}
                placeholder={authMode === "firebase_bff" ? "name@company.com 或工號" : "you@company.com"}
                autoComplete={authMode === "firebase_bff" ? "username" : "email"}
                required
              />
            </label>
            {employeeAliasLogin ? (
              <small className="login-provider-note">工號只用來找到公司帳號；密碼與驗證由公司身分服務處理，AI PDM 不會保存。</small>
            ) : (
              <label>
                密碼
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  placeholder="請輸入密碼"
                  autoComplete="current-password"
                  required
                />
              </label>
            )}
          </>
          {notice ? <div className="form-success" role="status">{notice}</div> : null}
          <button className="primary-button" disabled={loading} type="submit">
            <LogIn size={16} aria-hidden="true" />
            {loading ? <LoadingIndicator>處理中...</LoadingIndicator> : employeeAliasLogin ? "繼續公司帳號驗證" : "登入"}
          </button>
        </form>}
        {modeState === "ready" && !localPrincipalSandbox ? (
          <div className="login-help-footer">
            <Link href="/account-recovery/request">忘記密碼</Link>
          </div>
        ) : null}
      </section>
    </div>
  );
}
