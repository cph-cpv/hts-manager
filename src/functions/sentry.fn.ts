import { createServerFn } from '@tanstack/react-start'
import type { ClientSentryConfig } from '../lib/sentry'
import { getConfig } from '../server/config'

/**
 * Return the browser Sentry settings, or `null` when Sentry is off. This needs
 * no session: the login page reports errors too, and a Sentry DSN is public.
 */
export const getClientSentryConfig = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ClientSentryConfig | null> => {
    const { dsn, environment } = getConfig().sentry
    return dsn ? { dsn, environment } : null
  },
)
