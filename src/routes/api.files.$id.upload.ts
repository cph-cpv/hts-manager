/**
 * API: queue or re-queue one file for upload to Virtool. Returns `{ ok }`,
 * which is false when the file is already queued or uploading.
 */
import { createFileRoute } from '@tanstack/react-router'
import { getFileById } from '~/db/files'
import { requestUpload } from '~/db/uploads'
import { ApiError, createApiHandler, idParam } from '~/server/api'

export const Route = createFileRoute('/api/files/$id/upload')({
  server: {
    handlers: {
      POST: createApiHandler(({ params }) => {
        const id = idParam.parse(params.id)
        if (!getFileById(id)) throw new ApiError(404, 'File not found')
        return { ok: requestUpload(id) }
      }),
    },
  },
})
