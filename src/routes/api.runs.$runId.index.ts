/** API: get one run with its analyses and files. */
import { createFileRoute } from '@tanstack/react-router'
import { getRun } from '~/functions/files'
import { ApiError, createApiHandler, idParam } from '~/server/api'

export const Route = createFileRoute('/api/runs/$runId/')({
  server: {
    handlers: {
      GET: createApiHandler(({ params }) => {
        const result = getRun(idParam.parse(params.runId))
        if (!result.run) throw new ApiError(404, 'Run not found')
        return result
      }),
    },
  },
})
