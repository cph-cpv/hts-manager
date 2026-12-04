import assert from 'node:assert/strict'
import test from 'node:test'
import { redactEvent } from '../../src/server/sentry'

test('removes credential headers and cookies from events', () => {
  const event = redactEvent(
    {
      request: {
        cookies: { htsm_session: 'value.signature' },
        headers: {
          Authorization: 'Bearer 1234',
          Cookie: 'htsm_session=value.signature',
          'user-agent': 'test',
        },
      },
    },
    [],
  )

  assert.equal(event.request?.cookies, undefined)
  assert.deepEqual(event.request?.headers, { 'user-agent': 'test' })
})

test('replaces secret values in all event strings', () => {
  const event = redactEvent(
    {
      message: 'PIN 1234 rejected',
      exception: { values: [{ value: 'key vt-secret failed' }] },
      breadcrumbs: [{ data: { note: ['vt-secret', 'other'] } }],
    },
    ['1234', 'vt-secret', ''],
  )

  assert.equal(event.message, 'PIN [redacted] rejected')
  assert.equal(event.exception?.values?.[0]?.value, 'key [redacted] failed')
  assert.deepEqual(event.breadcrumbs?.[0]?.data, {
    note: ['[redacted]', 'other'],
  })
})
