/**
 * File and run workflows shared by the server functions in `files.fn.ts` and
 * the HTTP API routes under `src/routes/api.*`. Authentication is the caller's
 * job: the server functions use the session cookie, the API uses the PIN.
 */
import { countFiles, getFilesForRun, searchFiles } from '../db/files'
import type { FileWithRun, SearchOptions } from '../db/files'
import { getRunState } from '../db/runs'
import type { RunState } from '../db/runs'
import { listAnalysesByRun, type AnalysisSummary } from '../db/analyses'

/** A page of files plus the total count matching the filter (for pagination). */
export type ListFilesResult = {
  files: FileWithRun[]
  total: number
}

/** Search visible files by name (paginated, newest run first) and count them. */
export function listFiles(options: SearchOptions = {}): ListFilesResult {
  return {
    files: searchFiles(options),
    total: countFiles({
      q: options.q,
      includeUndetermined: options.includeUndetermined,
    }),
  }
}

/** A single run plus its files, or `run: null` when the id is unknown. */
export type GetRunResult = {
  run: RunState | null
  analyses: AnalysisSummary[]
  files: FileWithRun[]
}

/** Get one run with its analyses and files. */
export function getRun(runId: number): GetRunResult {
  const run = getRunState(runId)
  if (!run) return { run: null, analyses: [], files: [] }
  return {
    run,
    analyses: listAnalysesByRun(runId),
    files: getFilesForRun(runId),
  }
}
