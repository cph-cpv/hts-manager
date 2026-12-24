/** Database operations for the file upload lifecycle. */
import { getDb } from './db'
import { undeterminedClause, type FileRow } from './files'
import { nowIso } from './utils'

/** Live queue depth for the upload indicator. */
export type UploadCounts = {
  /** Files requested and waiting, not yet started and not errored. */
  queued: number
  /** Files whose last upload attempt failed (retryable). */
  errors: number
}

/**
 * Cheap counts for the upload indicator, read fresh on each status poll so the
 * numbers stay accurate across restarts (the uploader's in-memory state does
 * not). The currently-`uploading` row is in neither bucket — it is surfaced
 * separately by the worker as the "current" file.
 */
export function getUploadCounts(): UploadCounts {
  return getDb()
    .prepare(
      `SELECT
         COALESCE(SUM(upload_status = 'queued'), 0) AS queued,
         COALESCE(SUM(upload_status = 'error'), 0) AS errors
       FROM files`,
    )
    .get() as UploadCounts
}

/**
 * Queue a file for upload (button press): mark it requested + `queued` and clear
 * any prior error and retry state. Previously uploaded rows retain their success
 * history while a new attempt runs. No-op while already queued/uploading or when
 * the file is missing from disk. Returns whether a row changed.
 */
export function requestUpload(id: number): boolean {
  const info = getDb()
    .prepare(
      `UPDATE files
          SET upload_requested = 1, upload_status = 'queued', upload_error = NULL,
              upload_attempts = 0, upload_next_attempt_at = NULL
        WHERE id = ?
          AND missing = 0
          AND upload_status NOT IN ('queued', 'uploading')`,
    )
    .run(id)
  return info.changes > 0
}

/**
 * Queue every not-yet-uploaded file in a run for upload (whole-run upload button):
 * mark them requested + `queued` and clear any prior error and retry state.
 * Already-uploaded, queued, uploading, and missing rows are left alone, and so are
 * `Undetermined_*` reads unless explicitly included. Returns the number of files
 * newly queued.
 */
export function requestUploadForRun(
  runId: number,
  includeUndetermined = false,
): number {
  const info = getDb()
    .prepare(
      `UPDATE files
          SET upload_requested = 1, upload_status = 'queued', upload_error = NULL,
              upload_attempts = 0, upload_next_attempt_at = NULL
        WHERE run_id = ?
          AND uploaded = 0
          AND missing = 0
          AND upload_status NOT IN ('queued', 'uploading')${undeterminedClause(includeUndetermined)}`,
    )
    .run(runId)
  return info.changes
}

/**
 * Claim the next file for the serial uploader. An interrupted `uploading` row
 * (from a previous process that died mid-flight) wins, since Virtool has no
 * resumable upload and it must be re-POSTed whole. Otherwise the oldest `queued`
 * row is taken, then the oldest `error` row whose retry time has passed, so a
 * failing file never delays files that wait for their first attempt. Missing
 * files are skipped. Returns `undefined` when there is nothing to do.
 */
export function claimNext(): FileRow | undefined {
  const db = getDb()

  const interrupted = db
    .prepare(
      `SELECT * FROM files
        WHERE upload_status = 'uploading'
        ORDER BY id ASC
        LIMIT 1`,
    )
    .get() as FileRow | undefined
  if (interrupted) return interrupted

  return db
    .prepare(
      `SELECT * FROM files
        WHERE upload_requested = 1
          AND missing = 0
          AND (
            upload_status = 'queued'
            OR (
              upload_status = 'error'
              AND (upload_next_attempt_at IS NULL OR upload_next_attempt_at <= ?)
            )
          )
        ORDER BY upload_status = 'error' ASC, first_seen_at ASC, id ASC
        LIMIT 1`,
    )
    .get(nowIso()) as FileRow | undefined
}

/** Mark a claimed row as actively uploading and clear any prior error. */
export function setUploading(id: number): void {
  getDb()
    .prepare(
      `UPDATE files
          SET upload_status = 'uploading', upload_error = NULL
        WHERE id = ?`,
    )
    .run(id)
}

/**
 * Mark a row uploaded: set the success flags, stamp `uploaded_at`, record the
 * Virtool upload ID, and clear retry state.
 */
export function markUploaded(id: number, virtoolUploadId: number): void {
  getDb()
    .prepare(
      `UPDATE files
          SET uploaded = 1, upload_status = 'uploaded', upload_error = NULL,
              uploaded_at = @uploaded_at, virtool_upload_id = @virtool_upload_id,
              upload_attempts = 0, upload_next_attempt_at = NULL
        WHERE id = @id`,
    )
    .run({ id, uploaded_at: nowIso(), virtool_upload_id: virtoolUploadId })
}

/**
 * Mark a row's upload as errored, record the message, and count the attempt.
 * With a `retryAt` time, the uploader retries the row at or after that time.
 * With `null`, the row stops retrying (`upload_requested = 0`) until the
 * operator requests it again.
 */
export function markError(id: number, message: string, retryAt: string | null): void {
  getDb()
    .prepare(
      `UPDATE files
          SET upload_status = 'error', upload_error = @message,
              upload_attempts = upload_attempts + 1,
              upload_next_attempt_at = @retry_at,
              upload_requested = CASE WHEN @retry_at IS NULL THEN 0 ELSE upload_requested END
        WHERE id = @id`,
    )
    .run({ id, message, retry_at: retryAt })
}
