/**
 * API: queue a scan of `HTSM_SCAN_PATH`. Returns `{ queued, reason? }`, the
 * same result as the "Scan now" button.
 */
import { createFileRoute } from '@tanstack/react-router'
import { createApiHandler } from '~/server/api'
import { requestScan } from '~/server/jobs/scanner'

export const Route = createFileRoute('/api/scan')({
  server: {
    handlers: {
      POST: createApiHandler(() => requestScan()),
    },
  },
})
