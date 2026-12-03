/**
 * Kubernetes liveness probe. Checks nothing: a response shows that the event
 * loop is not blocked. A dependency check here would make the kubelet restart
 * the pod for a problem that a restart does not fix.
 *
 * This is a server route outside `_app`, so it needs no session.
 */
import { createFileRoute } from '@tanstack/react-router'
import { probeResponse } from '~/server/probe'

export const Route = createFileRoute('/livez')({
  server: {
    handlers: {
      GET: () => probeResponse(200),
    },
  },
})
