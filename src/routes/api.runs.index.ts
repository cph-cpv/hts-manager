/** API: list all runs, newest first, with file counts. */
import { createFileRoute } from '@tanstack/react-router'
import { listRunStates } from '~/db/runs'
import { createApiHandler } from '~/server/api'

export const Route = createFileRoute('/api/runs/')({
  server: {
    handlers: {
      GET: createApiHandler(() => listRunStates()),
    },
  },
})
