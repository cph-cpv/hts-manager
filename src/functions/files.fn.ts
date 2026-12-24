/**
 * File-list server functions. `listFiles` powers the searchable, paginated table;
 * `requestUpload` queues a single file when its row button is pressed. Both gate on
 * {@link authMiddleware}. See plan.md (step 8).
 */
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { authMiddleware } from '../server/auth-middleware'
import { FILE_SORT_KEYS } from '../db/files'
import { listRunStates } from '../db/runs'
import {
  requestUpload as requestUploadRow,
  requestUploadForRun as requestUploadForRunRows,
} from '../db/uploads'
import type { RunSummary } from '../db/runs'
import {
  getRun as getRunWorkflow,
  listFiles as listFilesWorkflow,
  type GetRunResult,
  type ListFilesResult,
} from './files'

const listInput = z
  .object({
    q: z.string().optional(),
    includeUndetermined: z.boolean().optional(),
    sort: z.enum(FILE_SORT_KEYS).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
    limit: z.number().int().min(1).max(500).optional(),
    offset: z.number().int().min(0).optional(),
  })
  .optional()

/** Search visible files by name (sorted, then paginated) and report the total. */
export const listFiles = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator((data: unknown) => listInput.parse(data))
  .handler(async ({ data }): Promise<ListFilesResult> => listFilesWorkflow(data ?? {}))

/** All runs ordered newest-first with file counts. */
export const listRuns = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async (): Promise<RunSummary[]> => listRunStates())

const runInput = z.object({ runId: z.number().int().positive() })

/** Fetch one run and its files for the run detail page. */
export const getRun = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator((data: unknown) => runInput.parse(data))
  .handler(async ({ data }): Promise<GetRunResult> => getRunWorkflow(data.runId))

const runUploadInput = runInput.extend({
  includeUndetermined: z.boolean().optional(),
})

/**
 * Queue every not-yet-uploaded file in a run (whole-run upload), ignoring
 * `Undetermined_*` files unless `includeUndetermined` is set. Returns how many
 * files were newly queued. The startup plugin runs the uploader that drains them.
 */
export const requestRunUpload = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((data: unknown) => runUploadInput.parse(data))
  .handler(async ({ data }) => ({
    queued: requestUploadForRunRows(data.runId, data.includeUndetermined),
  }))

const requestUploadInput = z.object({ id: z.number().int().positive() })

/**
 * Queue or re-queue a file for upload. Returns whether a row changed (false if it
 * is already queued/uploading or does not exist). The startup plugin runs the
 * uploader that drains the queue.
 */
export const requestUpload = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((data: unknown) => requestUploadInput.parse(data))
  .handler(async ({ data }) => ({ ok: requestUploadRow(data.id) }))
