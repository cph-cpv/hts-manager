import type { FileWithRun } from '~/db/files'

/** What Upload Run would do for a run's files. */
export type RunUploadState = {
  /** Number of files that Upload Run would queue. */
  pending: number
  /** True when there are files to consider and all of them are uploaded. */
  allUploaded: boolean
}

/**
 * Summarize a run's files for the Upload Run button. Matches the filter in
 * `requestUploadForRun`: a file is pending when it is not uploaded, present on
 * disk, and not already queued or uploading. `Undetermined_*` files are ignored
 * unless `includeUndetermined` is true.
 */
export function getRunUploadState(
  files: FileWithRun[],
  includeUndetermined: boolean,
): RunUploadState {
  // Case-insensitive, like SQLite's LIKE.
  const considered = includeUndetermined
    ? files
    : files.filter((f) => !/^undetermined_/i.test(f.name))

  return {
    pending: considered.filter(
      (f) =>
        !f.uploaded &&
        !f.missing &&
        f.upload_status !== 'queued' &&
        f.upload_status !== 'uploading',
    ).length,
    allUploaded: considered.length > 0 && considered.every((f) => f.uploaded),
  }
}
