/**
 * Server-side Sentry setup. Sentry is off when `HTSM_SENTRY_DSN` is not set:
 * `initServerSentry` then does nothing, and `Sentry.captureException` calls in
 * the workers have no effect.
 */
import * as Sentry from '@sentry/tanstackstart-react'
import { isNotFound, isRedirect } from '@tanstack/react-router'
import packageMetadata from '../../package.json' with { type: 'json' }
import type { Config } from './config'

const REDACTED = '[redacted]'

const SENSITIVE_HEADERS = ['authorization', 'cookie', 'set-cookie']

/**
 * Collect no request bodies, cookies, user data, or stack-frame variables.
 * Login requests carry the PIN, and local variables can hold the Virtool API
 * key.
 */
const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpBodies: [],
  httpHeaders: { deny: SENSITIVE_HEADERS },
  stackFrameVariables: false,
}

/**
 * Start the server SDK once. The Sentry Vite plugin calls this from
 * `src/instrument.server.ts` before the production server starts. The Nitro
 * startup plugin calls it again, which starts the SDK in `vite dev`.
 */
export function initServerSentry(config: Config): void {
  const { dsn, environment } = config.sentry
  if (!dsn || Sentry.getClient()) return

  const secrets = getSecrets(config)

  Sentry.init({
    dsn,
    environment,
    release: packageMetadata.version,
    dataCollection: SENTRY_DATA_COLLECTION,
    beforeSend(event, hint) {
      if (isControlFlow(hint.originalException)) return null
      return redactEvent(event, secrets)
    },
  })
}

/**
 * Remove cookies and credential headers from an event, and replace each secret
 * value with a placeholder in all of the event's strings.
 */
export function redactEvent<T extends Sentry.Event>(event: T, secrets: string[]): T {
  const { request } = event
  if (request) {
    delete request.cookies
    for (const name of Object.keys(request.headers ?? {})) {
      if (SENSITIVE_HEADERS.includes(name.toLowerCase())) delete request.headers![name]
    }
  }
  return redactSecrets(event, secrets.filter((secret) => secret.length > 0))
}

function getSecrets(config: Config): string[] {
  return [
    config.auth.pin,
    config.auth.sessionSecret,
    config.upload.apiKey,
  ].filter((secret): secret is string => Boolean(secret))
}

/** TanStack redirects and not-found errors are control flow, not failures. */
function isControlFlow(error: unknown): boolean {
  return isRedirect(error) || isNotFound(error)
}

function redactSecrets<T>(value: T, secrets: string[]): T {
  if (typeof value === 'string') {
    return secrets.reduce(
      (text, secret) => text.replaceAll(secret, REDACTED),
      value as string,
    ) as T
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, secrets)) as T
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redactSecrets(item, secrets)]),
    ) as T
  }
  return value
}
