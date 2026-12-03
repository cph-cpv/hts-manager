/** API: get the scanner, uploader and file-count status snapshot. */
import { createFileRoute } from '@tanstack/react-router'
import { createApiHandler } from '~/server/api'
import { getStatus } from '~/server/status'

export const Route = createFileRoute('/api/status')({
  server: {
    handlers: {
      GET: createApiHandler(() => getStatus()),
    },
  },
})
