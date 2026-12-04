import * as Sentry from '@sentry/tanstackstart-react'
import { ErrorComponent, type ErrorComponentProps } from '@tanstack/react-router'
import { useEffect } from 'react'

/**
 * Router error boundary. Errors that a boundary catches do not reach Sentry's
 * global handlers, so report them here.
 */
export function RouteError({ error }: ErrorComponentProps) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return <ErrorComponent error={error} />
}
