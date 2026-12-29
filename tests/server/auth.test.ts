import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { isRedirect } from '@tanstack/react-router'
import {
  createServerEntry,
  getResponseHeaders,
} from '@tanstack/react-start/server'
import { tsImport } from 'tsx/esm/api'

const SECRET = 'test-session-secret'

process.env.HTSM_PIN = 'secret-pin'
process.env.HTSM_SESSION_SECRET = SECRET
delete process.env.HTSM_SECURE

type Auth = typeof import('../../src/server/auth')

const { clearSession, hasValidSession, issueSession }: Auth = await import(
  '../../src/server/auth'
)
const { authMiddleware } = await import('../../src/server/auth-middleware')

/**
 * Load a separate copy of the auth module under different environment
 * variables. Config is parsed once per module instance, so changing
 * `process.env` does not affect a copy that has already read it.
 */
async function loadAuthWithEnv(env: Record<string, string>): Promise<Auth> {
  const original = { ...process.env }
  Object.assign(process.env, env)
  try {
    const auth: Auth = await tsImport(
      '../../src/server/auth.ts',
      import.meta.url,
    )
    // Force the copy to parse and cache its config before the restore.
    auth.checkPin('')
    return auth
  } finally {
    process.env = original
  }
}

/**
 * Run `callback` in a real Start request context. Returns its result and the
 * `Set-Cookie` headers that it added to the response.
 */
async function runInRequest<T>(
  callback: () => T | Promise<T>,
  cookie?: string,
): Promise<{ result: T; setCookies: string[] }> {
  let outcome:
    | { result: T; setCookies: string[] }
    | { error: unknown }
    | undefined
  const entry = createServerEntry({
    async fetch() {
      // Start turns thrown errors into responses, so keep them for the test.
      try {
        const result = await callback()
        const setCookies = getResponseHeaders().getSetCookie()
        outcome = { result, setCookies }
      } catch (error) {
        outcome = { error }
      }
      return new Response()
    },
  })

  await entry.fetch(
    new Request('http://localhost/', { headers: cookie ? { cookie } : {} }),
  )

  assert.ok(outcome, 'the request handler did not run')
  if ('error' in outcome) throw outcome.error
  return outcome
}

/** Split the only `Set-Cookie` header into its pair and attributes. */
function getSetCookieParts(setCookies: string[]): string[] {
  assert.equal(setCookies.length, 1)
  return setCookies[0]!.split('; ')
}

/** Issue a session and return the `name=value` pair a browser would send. */
async function issueCookie(issue = issueSession): Promise<string> {
  const { setCookies } = await runInRequest(issue)
  return getSetCookieParts(setCookies)[0]!
}

async function isAccepted(cookie?: string): Promise<boolean> {
  return (await runInRequest(hasValidSession, cookie)).result
}

function signValue(value: string, secret = SECRET): string {
  return createHmac('sha256', secret).update(value).digest('base64url')
}

function replaceFirstCharacter(value: string): string {
  return (value.startsWith('A') ? 'B' : 'A') + value.slice(1)
}

test('accepts an issued session cookie on a later request', async () => {
  const cookie = await issueCookie()

  assert.match(cookie, /^htsm_session=[\w-]+\.[\w-]+$/)
  assert.equal(await isAccepted(cookie), true)
  assert.equal(await isAccepted(`theme=dark; ${cookie}`), true)
})

test('issues a Secure, httpOnly, week-long cookie by default', async () => {
  const { setCookies } = await runInRequest(issueSession)

  assert.deepEqual(getSetCookieParts(setCookies).slice(1).sort(), [
    'HttpOnly',
    'Max-Age=604800',
    'Path=/',
    'SameSite=Lax',
    'Secure',
  ])
})

for (const secure of [true, false]) {
  test(`${secure ? 'sets' : 'omits'} Secure when HTSM_SECURE is ${secure}`, async () => {
    const auth = await loadAuthWithEnv({ HTSM_SECURE: String(secure) })
    const { setCookies } = await runInRequest(auth.issueSession)
    const attributes = getSetCookieParts(setCookies).slice(1)

    assert.equal(attributes.includes('Secure'), secure)
    assert.ok(attributes.includes('HttpOnly'))
  })
}

test('rejects missing, malformed and tampered session cookies', async (t) => {
  const cookie = await issueCookie()
  const token = cookie.slice('htsm_session='.length)
  const [value, signature] = token.split('.') as [string, string]

  // The cases below fail for the intended reason only if this one is accepted.
  assert.equal(
    await isAccepted(`htsm_session=${value}.${signValue(value)}`),
    true,
  )

  const cases: Record<string, string | undefined> = {
    'no cookie': undefined,
    'a different cookie name': `other=${token}`,
    'an empty cookie': 'htsm_session=',
    'a tampered value': `htsm_session=${replaceFirstCharacter(value)}.${signature}`,
    'a tampered signature': `htsm_session=${value}.${replaceFirstCharacter(signature)}`,
    'a shorter signature': `htsm_session=${value}.${signature.slice(0, -1)}`,
    'a longer signature': `htsm_session=${value}.${signature}A`,
    'no dot': `htsm_session=${value}${signature}`,
    // Correctly signed, so only the empty-value check can reject it.
    'an empty value': `htsm_session=.${signValue('')}`,
    'an empty signature': `htsm_session=${value}.`,
  }

  for (const [name, header] of Object.entries(cases)) {
    await t.test(name, async () => {
      assert.equal(await isAccepted(header), false)
    })
  }
})

test('rejects a cookie issued with a different secret', async () => {
  const other = await loadAuthWithEnv({ HTSM_SESSION_SECRET: 'other-secret' })
  const cookie = await issueCookie(other.issueSession)

  assert.equal((await runInRequest(other.hasValidSession, cookie)).result, true)
  assert.equal(await isAccepted(cookie), false)
})

test('clearSession expires the session cookie', async () => {
  const { setCookies } = await runInRequest(clearSession, await issueCookie())
  const [pair, ...attributes] = getSetCookieParts(setCookies)

  assert.equal(pair, 'htsm_session=')
  assert.ok(attributes.includes('Max-Age=0'))
  // The browser removes the cookie only if the path matches the issued one.
  assert.ok(attributes.includes('Path=/'))
})

/** Run the middleware's server callback and count the calls to `next`. */
async function runAuthMiddleware(cookie?: string) {
  const nextResult = { context: { fromNext: true } }
  let nextCalls = 0
  const server = authMiddleware.options.server as unknown as (options: {
    next: () => Promise<typeof nextResult>
  }) => Promise<unknown>

  const { result } = await runInRequest(async () => {
    try {
      const returned = await server({
        next: async () => {
          nextCalls += 1
          return nextResult
        },
      })
      return { returned }
    } catch (thrown) {
      return { thrown }
    }
  }, cookie)

  return { ...result, nextCalls, nextResult }
}

test('authMiddleware redirects to login without a valid session', async () => {
  for (const cookie of [undefined, 'htsm_session=forged.signature']) {
    const { thrown, nextCalls } = await runAuthMiddleware(cookie)

    assert.ok(isRedirect(thrown))
    assert.equal(thrown.options.to, '/login')
    assert.equal(nextCalls, 0)
  }
})

test('authMiddleware returns the result of next with a valid session', async () => {
  const { returned, thrown, nextCalls, nextResult } = await runAuthMiddleware(
    await issueCookie(),
  )

  assert.equal(thrown, undefined)
  assert.equal(returned, nextResult)
  assert.equal(nextCalls, 1)
})
