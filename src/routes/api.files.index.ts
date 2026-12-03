/**
 * API: search visible files by name, newest run first. Query parameters:
 * `q`, `includeUndetermined` (`true` or `false`), `limit` (1–500) and `offset`.
 */
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { listFiles } from '~/functions/files'
import { createApiHandler } from '~/server/api'

const listFilesQuery = z.object({
  q: z.string().optional(),
  includeUndetermined: z
    .stringbool({ truthy: ['true'], falsy: ['false'] })
    .optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
})

export const Route = createFileRoute('/api/files/')({
  server: {
    handlers: {
      GET: createApiHandler(({ request }) => {
        const { searchParams } = new URL(request.url)
        return listFiles(listFilesQuery.parse(Object.fromEntries(searchParams)))
      }),
    },
  },
})
