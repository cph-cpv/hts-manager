/**
 * API: queue every not-yet-uploaded file in a run for upload to Virtool.
 * `Undetermined_*` files are ignored unless the query parameter
 * `includeUndetermined` is `true`. Returns `{ queued }`, the number of files that
 * were newly queued.
 */
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { getRunRowById } from '~/db/runs'
import { requestUploadForRun } from '~/db/uploads'
import { ApiError, booleanParam, createApiHandler, idParam } from '~/server/api'

const runUploadQuery = z.object({
  includeUndetermined: booleanParam.optional(),
})

export const Route = createFileRoute('/api/runs/$runId/upload')({
  server: {
    handlers: {
      POST: createApiHandler(({ request, params }) => {
        const runId = idParam.parse(params.runId)
        const { searchParams } = new URL(request.url)
        const { includeUndetermined } = runUploadQuery.parse(
          Object.fromEntries(searchParams),
        )
        if (!getRunRowById(runId)) throw new ApiError(404, 'Run not found')
        return { queued: requestUploadForRun(runId, includeUndetermined) }
      }),
    },
  },
})
