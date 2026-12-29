import { mkdir, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'

const origin = 'https://jenfu-platform-stg-1055054506544.asia-east1.run.app'

// Pin just the identity fields before any lock acquisition or asynchronous lookup.
const identityFields = ['principalId','employeeId','identityIssuer','identitySubject']
const snapshotIdentity = source => Object.fromEntries(identityFields.map(k => [k,source?.[k]]))

// Keep an orphan lock if the process dies or remote cleanup cannot be verified.
export async function withStagingAccount({ account, portal, chromium, expected: roster, identify, cleanup, sites = [] }, run) {
  const expected = snapshotIdentity(roster)
  const external = account === 'EXTERNAL-01'
  if (typeof account !== "string" || (!external && !/^TEST-0[1-5]$/.test(account)) || portal !== origin ||
      !identityFields.every(
        k => external && k === 'employeeId' ? expected[k] === null : typeof expected[k] === 'string' && expected[k].trim()) ||
      typeof cleanup !== 'function' || typeof identify !== 'function') throw Error('TEST_ACCOUNT_INVALID')
  const allowed = new Set()
  if (!Array.isArray(sites)) throw Error('TEST_SITE_INVALID')
  for (const site of sites) {
    if (!['orgmaster','projed','ai-pdm'].includes(site)) throw Error('TEST_SITE_INVALID')
    allowed.add('https://' + site + '-stg-1055054506544.asia-east1.run.app')
  }
  let verified = false
  const root = join(homedir(), '.jenfu-dev026')
  await mkdir(root,{recursive:true, mode:0o700})
  // A roster mistake must not let two slots share an employee, principal or login.
  const locks = []
  const key = (...fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex')
  const release = async () => {
    for (const path of locks.reverse()) await rmdir(path)
  }
  try {
    const names = [account, key(expected.principalId), key(expected.identityIssuer,expected.identitySubject)]
    if (!external) names.push('employee-' + key(expected.employeeId))
    for (const name of names) {
      const path = join(root,name)
      await mkdir(path,{mode:0o700})
      locks.push(path)
    }
  } catch (error) {
    await release()
    throw error
  }
  let browser, context, cleared = false
  try {
    browser = await chromium.launch({ channel:'msedge', headless:true })
    context = await browser.newContext({ acceptDownloads:false, serviceWorkers:'block' })
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      return (url.origin === 'https://www.googleapis.com' && url.pathname.startsWith('/identitytoolkit/v3/relyingparty/')) ||
        url.origin === origin || (verified && allowed.has(url.origin)) || ['https://accounts.google.com','https://jenfu-platform-nonprod.firebaseapp.com',
        'https://identitytoolkit.googleapis.com','https://securetoken.googleapis.com','https://www.gstatic.com',
        'https://apis.google.com','https://www.google.com'].includes(url.origin)
        ? route.continue() : route.abort()
    })
    const actual = await identify(context)
    if (!actual || actual.active !== true || actual.admin !== false ||
        !identityFields.every(k => actual[k] === expected[k]))
      throw Error('TEST_ACCOUNT_MISMATCH')
    verified = true
    return await run(context)
  } finally {
    try {
      cleared = !context || await cleanup(context, verified ? [...allowed] : []) === true
    } finally {
      await browser?.close()
      if (cleared) await release()
      else throw Error('TEST_ACCOUNT_RECOVERY_REQUIRED')
    }
  }
}

// Use an already connected STG client in a read-only transaction, never a pool.
export function stagingProJetBinding(client, roster) {
  const expected = snapshotIdentity(roster)
  return async (principalId, employeeId) => {
    try {
      if (!principalId || principalId !== expected.principalId || employeeId !== expected.employeeId ||
          !expected.identityIssuer || !expected.identitySubject) throw Error()
      const guard = await client.query("SELECT current_database() AS db, current_setting('transaction_read_only') AS mode")
      if (guard.rows.length !== 1 || guard.rows[0].db !== 'jenfu_stg' || guard.rows[0].mode !== 'on') throw Error()
      const {rows} = await client.query(`
        SELECT p.principal_id, p.employee_id, p.principal_issuer, p.principal_subject,
               p.principal_kind, p.contract_version, p.mapping_revision, p.google_subject,
               p.published_at IS NOT NULL AS published,
               s.contract_version AS state_contract, s.administration_version,
               s.initialized_by_command_id IS NOT NULL AND NULLIF(trim(s.published_policy_id::text),'') IS NOT NULL
                 AND s.published_at IS NOT NULL AS initialized,
               EXISTS (SELECT 1 FROM orgmaster_contract.v_platform_administrator_grants_v1 g
                       WHERE g.principal_id = $1 OR g.employee_id = $2) AS admin
        FROM orgmaster_contract.v_projed_principal_admissions_v1 p
        CROSS JOIN orgmaster_contract.read_administration_state_v1() s
        WHERE p.principal_issuer = $3
          AND (p.principal_id = $1 OR p.employee_id = $2 OR p.principal_subject = $4)
        FETCH FIRST 2 ROWS ONLY`, [principalId, employeeId, expected.identityIssuer, expected.identitySubject])
      const row = rows[0]
      if (rows.length !== 1 || row.contract_version !== 'orgmaster.projed-principal.v1' ||
          row.state_contract !== 'orgmaster.administration-state.v1' || row.initialized !== true ||
          ![row.mapping_revision,row.administration_version].every(v => /^[1-9]\d*$/.test(String(v))) ||
          row.published !== true || row.admin !== false || !row.google_subject?.trim() ||
          row.principal_kind !== (employeeId === null ? 'personal' : 'employee') ||
          row.principal_id !== principalId || row.employee_id !== employeeId ||
          row.principal_issuer !== expected.identityIssuer || row.principal_subject !== expected.identitySubject) throw Error()
      return {principalId, employeeId, identityIssuer:row.principal_issuer,
        identitySubject:row.principal_subject, active:true, admin:row.admin}
    } catch {
      throw Error('TEST_BINDING_UNCONFIRMED')
    }
  }
}

// /me exposes the two internal IDs only. Resolve the Google binding independently.
const sharedUrl = origin + '/login?returnTo=%2Fai-connections&agent=shared'
export const nativeEnrollmentUrl = origin + '/login?returnTo=%2Fai-connections&agent=projed'
const personal = origin + '/api/auth/projed/session'

export function portalSessionHooks({ login, resolveBinding, shared = false, external = false }) {
  if (external && !shared) throw Error('TEST_SHARED_REQUIRED')
  const me = origin + '/api/auth/me'
  const options = { maxRedirects: 0, timeout: 15000, headers: { 'X-Jenfu-Session-Probe': '1' } }
  return {
    async identify(context) {
      const page = await context.newPage()
      await page.goto(shared ? sharedUrl : origin + '/login', {waitUntil:'domcontentloaded'})
      if (new URL(page.url()).origin !== origin) throw Error('TEST_LOGIN_ORIGIN')
      await login(page)
      if (shared) {
        const other = await context.request.get(external ? me : personal, options)
        if (other.status() !== 401) throw Error('TEST_SESSION_AMBIGUOUS')
      }
      const response = await context.request.get(external ? personal : me, options)
      if (response.status() !== 200) throw Error('TEST_LOGIN_UNCONFIRMED')
      const {user,session} = await response.json()
      if (!user?.principalId || (external ? user.employeeId !== null : !user.employeeId || user.administration?.dataState !== 'current' ||
          user.administration.role !== null) || !(Date.parse(session?.expiresAt) > Date.now()))
        throw Error('TEST_ACCOUNT_NOT_ORDINARY')
      const binding = await resolveBinding(user.principalId, user.employeeId)
      if (binding?.active !== true || binding.admin !== false ||
          binding.principalId !== user.principalId || binding.employeeId !== user.employeeId)
        throw Error('TEST_BINDING_UNCONFIRMED')
      return binding
    },
    async cleanup(context, sites = []) {
      let sitesClosed = true
      for (const site of sites) {
        try {
          if (site === origin.replace("jenfu-platform-", "orgmaster-") || site === origin.replace("jenfu-platform-", "ai-pdm-")) {
            const probe = () => context.request.get(site + "/api/auth/me", {
              ...options, headers: { "X-Jenfu-Session-Probe":"v1" }
            })
            const before = await probe()
            if (before.status() === 401) continue
            if (before.status() !== 200) { sitesClosed = false; continue }
            const result = await context.request.post(site + "/api/auth/logout", {
              ...options, headers: {Origin:site}, data:{}
            })
            if (result.status() !== 200 || (await result.json()).status !== "completed" ||
                (await probe()).status() !== 401) sitesClosed = false
          } else if (site === origin.replace("jenfu-platform-", "projed-")) {
            const endpoint = site + "/api/v1/session"
            const probe = () => context.request.get(endpoint, {maxRedirects:0, timeout:15000})
            const before = await probe()
            if (before.status() === 401) continue
            if (before.status() !== 200) { sitesClosed = false; continue }
            const {localUserId, authContextId} = (await before.json()).data
            if (!localUserId || !authContextId) { sitesClosed = false; continue }
            const result = await context.request.post(endpoint + "/logout", {
              ...options, headers: {Origin:site, "x-projed-expected-account-id":localUserId,
                "x-projed-expected-context-id":authContextId}, data:{}
            })
            if (result.status() !== 200 || (await result.json()).data !== null ||
                (await probe()).status() !== 401) sitesClosed = false
          } else sitesClosed = false
        } catch { sitesClosed = false }
      }
      if (shared) {
        try {
          const before = await context.request.get(personal, options)
          if (before.status() === 200) {
            // Use the browser's own same-origin fetch metadata, as required by ProJet.
            const page = context.pages().find(p=>new URL(p.url()).origin === origin)
            const closed = page && await page.evaluate(async endpoint=>{
              if (location.origin !== new URL(endpoint).origin) return false
              const out = await fetch(endpoint,{method:'DELETE',credentials:'same-origin',
                redirect:'error',headers:{'Content-Type':'application/json'},body:'{}',
                signal:AbortSignal.timeout(15000)})
              return out.status === 200 && (await out.json()).status === 'completed'
            },personal)
            if (!closed ||
                (await context.request.get(personal, options)).status() !== 401) sitesClosed = false
          } else if (before.status() !== 401) sitesClosed = false
        } catch { sitesClosed = false }
      }
      const result = await context.request.post(origin + '/api/auth/logout', {
        ...options, headers:{ Origin:origin }, data:{}
      })
      if (result.status() !== 200 || (await result.json()).status !== 'completed') return false
      return (await context.request.get(me, options)).status() === 401 && sitesClosed
    }
  }
}

// The credential provider owns the protected store. Do not log Playwright errors
// from the sign-in form: they can include field contents and navigation URLs.
export function matchesStagingConsent(url, text, email) {
  const page = new URL(url)
  if (page.origin !== 'https://accounts.google.com' || !/\/signin\/oauth(?:\/|$)/.test(page.pathname)) return false
  const host = 'jenfu-platform-nonprod.firebaseapp.com'
  const lines = text.split('\n').map(line=>line.trim()).filter(Boolean)
  if (lines[0] === '載入中') lines.shift()
  return lines[0] === '使用 Google 帳戶登入' && lines[1] === '登入「'+host+'」' &&
    lines[2] === email && lines[3] === 'Google 將允許「'+host+'」存取以下個人資訊：' &&
    !!lines[4] && lines[5] === '名稱和個人資料相片' && lines[6] === email &&
    lines[7] === '電子郵件地址' && lines[8]?.startsWith('詳閱「'+host+'」') === true &&
    lines[9] === '您隨時可以前往 Google 帳戶變更相關設定。' &&
    lines[10] === '進一步瞭解「使用 Google 帳戶登入」功能。' &&
    lines[11] === '取消' && lines[12] === '繼續' && lines.slice(13).join('|') === '繁體中文|說明|隱私權|條款'
}

export function googleEmployeeLogin(readCredential, { externalEmail, approvedConsentEmail, nativeEnrollment = false } = {}) {
  return async page => {
    let failure = 'TEST_LOGIN_ORIGIN'
    try {
      const url = new URL(page.url())
      const shared = url.href === sharedUrl
      if (nativeEnrollment ? url.href !== nativeEnrollmentUrl || externalEmail !== undefined :
        (!shared && url.href !== origin + '/login') || (externalEmail !== undefined && !shared)) throw Error()
      failure = 'TEST_LOGIN_POPUP_UNAVAILABLE'
      const [popup] = await Promise.all([
        page.waitForEvent('popup', {timeout:20000}),
        page.getByRole('button',{name:/^使用(?:公司)?\s*Google 帳號登入$/}).click({timeout:20000})
      ])
      const googleOnly = () => {
        if (popup.isClosed() || new URL(popup.url()).origin !== 'https://accounts.google.com') {
          failure = 'TEST_LOGIN_UNTRUSTED_OR_CLOSED'
          throw Error()
        }
      }
      failure = 'TEST_LOGIN_IDENTIFIER_UNAVAILABLE'
      const identifier = popup.locator('#identifierId')
      await identifier.waitFor({state:'visible',timeout:15000})
      googleOnly()
      failure = 'TEST_CREDENTIAL_UNAVAILABLE'
      const {email,password:secret} = await readCredential()
      if ((externalEmail === undefined ? !/^[^@\s]+@jenfu\.com\.tw$/i.test(email)
          : !/^[^@\s]+@gmail\.com$/i.test(externalEmail) || email !== externalEmail) ||
          typeof secret !== 'string' || !secret) throw Error()
      failure = 'TEST_LOGIN_IDENTIFIER_SUBMISSION_FAILED'
      googleOnly()
      await identifier.fill(email)
      googleOnly()
      await popup.locator('#identifierNext').click()
      failure = 'TEST_LOGIN_PASSWORD_FORM_UNAVAILABLE'
      const password = popup.locator('input[type=password]:visible')
      await password.waitFor({state:'visible',timeout:15000})
      const verifySelection = async () => {
        googleOnly()
        failure = 'TEST_LOGIN_ACCOUNT_MISMATCH'
        if (!await popup.getByText(email,{exact:true}).isVisible()) throw Error()
        googleOnly()
        failure = 'TEST_LOGIN_PASSWORD_SUBMISSION_FAILED'
      }
      await verifySelection()
      await password.fill(secret)
      await verifySelection()
      const continuation = shared && externalEmail !== undefined ? page.waitForResponse(
        response => response.url() === personal && response.request().method() === 'POST',
        {timeout:45000}).catch(()=>null) : null
      const exchange = page.waitForResponse(response =>
        response.url() === (nativeEnrollment ? personal : origin + '/api/auth/firebase/session') &&
        response.request().method() === 'POST', {timeout:45000}).catch(()=>null)
      await popup.locator('#passwordNext').click()
      if (shared && !externalEmail && approvedConsentEmail === email && !popup.isClosed() && await popup.waitForURL(
        u=>u.origin==='https://accounts.google.com' && /\/signin\/oauth(?:\/|$)/.test(u.pathname),
        {timeout:10000}).then(()=>true,()=>false)) {
        failure = 'TEST_LOGIN_CONSENT_UNCONFIRMED'
        const next = popup.getByRole('button',{name:'繼續',exact:true})
        await next.waitFor({timeout:5000})
        const body = await popup.locator('body').innerText()
        if (!matchesStagingConsent(popup.url(),body,email)) throw Error()
        googleOnly()
        await next.click({timeout:5000})
      }
      if (!popup.isClosed()) {
        failure = 'TEST_LOGIN_POPUP_NOT_COMPLETED'
        try {
          await popup.waitForEvent('close',{timeout:30000})
        } catch {
          if (!popup.isClosed()) {
            const current = new URL(popup.url())
            if (current.origin === 'https://accounts.google.com' &&
                /\/challenge\/(?!pwd(?:\/|$))[^/]+/.test(current.pathname)) {
              failure = 'TEST_LOGIN_INTERACTIVE_REQUIRED'
            }
            throw Error()
          }
        }
      }
      failure = 'TEST_LOGIN_CANCELLED_OR_UNCONFIRMED'
      let result = await exchange
      if (!result) throw Error()
      failure = 'TEST_LOGIN_DENIED'
      if (continuation) {
        if (result.status() !== 409 || (await result.json()).code !== 'login_personal_continuation') throw Error()
        result = await continuation
      }
      if (!result?.ok()) throw Error()
      await result.finished()
    } catch {
      throw Error(failure)
    }
  }
}
