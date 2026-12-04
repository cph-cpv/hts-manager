/**
 * API: search visible files by name. Query parameters: `q`,
 * `includeUndetermined` (`true` or `false`), `sort` (a file column, default
 * `run_date`), `dir` (`asc` or `desc`, default `desc`), `limit` (1–500) and
 * `offset`. The sort applies before pagination.
 */
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { FILE_SORT_KEYS } from '~/db/files'
import { listFiles } from '~/functions/files'
import { createApiHandler } from '~/server/api'

const listFilesQuery = z.object({
  q: z.string().optional(),
  includeUndetermined: z
    .stringbool({ truthy: ['true'], falsy: ['false'] })
    .optional(),
  sort: z.enum(FILE_SORT_KEYS).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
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
