/**
 * Browser-side Sentry setup. The server gives the DSN to the browser at run
 * time, so one image can run with or without Sentry.
 */
import * as Sentry from '@sentry/tanstackstart-react'
import { version } from '../../package.json'

export type ClientSentryConfig = {
  dsn: string
  environment: string
}

/** Start the browser SDK once. Call this only in the browser. */
export function initClientSentry({ dsn, environment }: ClientSentryConfig): void {
  if (Sentry.getClient()) return

  Sentry.init({
    dsn,
    environment,
    release: version,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpBodies: [],
      stackFrameVariables: false,
    },
  })
}
