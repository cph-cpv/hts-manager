import assert from 'node:assert/strict'
import test from 'node:test'

process.env.HTSM_PIN = 'secret-pin'
process.env.HTSM_SESSION_SECRET = 'test-session-secret'

const { createApiHandler, getBearerToken, hasValidApiPin } = await import(
  '../../src/server/api'
)

function createRequest(authorization?: string): Request {
  return new Request('http://localhost/api/status', {
    headers: authorization ? { authorization } : {},
  })
}

test('reads the token from a Bearer authorization header', () => {
  assert.equal(getBearerToken(createRequest('Bearer secret-pin')), 'secret-pin')
  assert.equal(getBearerToken(createRequest('bearer secret-pin')), 'secret-pin')
  assert.equal(getBearerToken(createRequest()), undefined)
  assert.equal(getBearerToken(createRequest('Basic c2VjcmV0')), undefined)
  assert.equal(getBearerToken(createRequest('Bearer ')), undefined)
})

test('accepts only the configured PIN', () => {
  assert.equal(hasValidApiPin(createRequest('Bearer secret-pin')), true)
  assert.equal(hasValidApiPin(createRequest('Bearer wrong')), false)
  assert.equal(hasValidApiPin(createRequest()), false)
})

test('returns 401 without calling the handler when the PIN is wrong', async () => {
  let called = false
  const handle = createApiHandler(() => {
    called = true
    return {}
  })

  const response = await handle({
    request: createRequest('Bearer wrong'),
    params: {},
  })

  assert.equal(response.status, 401)
  assert.equal(response.headers.get('www-authenticate'), 'Bearer')
  assert.deepEqual(await response.json(), { error: 'Unauthorized' })
  assert.equal(called, false)
})

test('sends the handler result as JSON when the PIN is correct', async () => {
  const handle = createApiHandler(() => ({ queued: true }))

  const response = await handle({
    request: createRequest('Bearer secret-pin'),
    params: {},
  })

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { queued: true })
})
