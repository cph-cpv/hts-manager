/**
 * Kubernetes readiness probe. Returns 503 when the SQLite database cannot
 * answer a query. Migrations run before Nitro accepts requests, so a response
 * also shows that they are complete.
 *
 * Do not add checks for the scan share or Virtool here. During an outage of
 * either, the UI must stay in the Service to show status and errors.
 *
 * This is a server route outside `_app`, so it needs no session.
 */
import { createFileRoute } from '@tanstack/react-router'
import { pingDatabase } from '~/db/db'
import { probeResponse } from '~/server/probe'

export const Route = createFileRoute('/readyz')({
  server: {
    handlers: {
      GET: () => {
        try {
          pingDatabase()
        } catch {
          return probeResponse(503)
        }
        return probeResponse(200)
      },
    },
  },
})
