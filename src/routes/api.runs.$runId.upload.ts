/**
 * API: queue every not-yet-uploaded file in a run for upload to Virtool.
 * Returns `{ queued }`, the number of files that were newly queued.
 */
import { createFileRoute } from '@tanstack/react-router'
import { getRunRowById } from '~/db/runs'
import { requestUploadForRun } from '~/db/uploads'
import { ApiError, createApiHandler, idParam } from '~/server/api'

export const Route = createFileRoute('/api/runs/$runId/upload')({
  server: {
    handlers: {
      POST: createApiHandler(({ params }) => {
        const runId = idParam.parse(params.runId)
        if (!getRunRowById(runId)) throw new ApiError(404, 'Run not found')
        return { queued: requestUploadForRun(runId) }
      }),
    },
  },
})
