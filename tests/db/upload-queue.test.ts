import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('failed and missing files do not block the upload queue', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'htsm-upload-queue-'))
  process.env.HTSM_DB_PATH = join(directory, 'hts-manager.db')
  process.env.HTSM_PIN = 'test'
  process.env.HTSM_SESSION_SECRET = 'test-session-secret'

  const { getDb, migrateDatabase } = await import('../../src/db/db')
  const { claimNext, markError, requestUpload, requestUploadForRun, setUploading } =
    await import('../../src/db/uploads')

  migrateDatabase()
  const db = getDb()

  try {
    db.prepare(
      `INSERT INTO runs
         (id, run_folder, status, run_date, instrument, run_number, flowcell,
          first_seen_at, last_scanned_at)
       VALUES (1, '260901_NS123_0001_FLOW', 'manually_copied', '2026-09-01', 'NS123',
               '0001', 'FLOW', '2026-09-01T00:00:00.000Z',
               '2026-09-01T00:00:00.000Z')`,
    ).run()

    const insertFile = db.prepare(
      `INSERT INTO files
         (id, run_id, path, name, size, missing, first_seen_at, last_scanned_at)
       VALUES
         (@id, 1, @path, @path, 100, @missing, @first_seen_at,
          '2026-09-01T00:00:00.000Z')`,
    )
    insertFile.run({ id: 1, path: 'failing.fastq.gz', missing: 0, first_seen_at: '2026-09-01T00:00:00.000Z' })
    insertFile.run({ id: 2, path: 'later.fastq.gz', missing: 0, first_seen_at: '2026-09-02T00:00:00.000Z' })
    insertFile.run({ id: 3, path: 'missing.fastq.gz', missing: 1, first_seen_at: '2026-08-01T00:00:00.000Z' })

    // Missing files cannot be queued, individually or by run.
    assert.equal(requestUpload(3), false)
    assert.equal(requestUploadForRun(1), 2)
    const status = db.prepare('SELECT upload_status FROM files WHERE id = ?').pluck()
    assert.equal(status.get(3), 'idle')

    // Upload Run leaves queued and uploading rows alone and counts nothing.
    setUploading(1)
    assert.equal(requestUploadForRun(1), 0)
    assert.equal(status.get(1), 'uploading')
    assert.equal(status.get(2), 'queued')

    // A failed row waiting for its retry time does not delay a queued row.
    markError(1, 'failed', new Date(Date.now() + 60_000).toISOString())
    assert.equal(claimNext()?.id, 2)
    setUploading(2)
    db.prepare(`UPDATE files SET upload_status = 'uploaded', uploaded = 1 WHERE id = 2`).run()
    assert.equal(claimNext(), undefined)

    // A due retry is claimed, but queued rows still go first.
    db.prepare(`UPDATE files SET upload_next_attempt_at = '2000-01-01T00:00:00.000Z' WHERE id = 1`).run()
    assert.equal(requestUpload(2), true)
    assert.equal(claimNext()?.id, 2)
    db.prepare(`UPDATE files SET upload_status = 'uploaded' WHERE id = 2`).run()
    assert.equal(claimNext()?.id, 1)

    // A row with no retry time has stopped retrying until it is requested again.
    markError(1, 'gave up', null)
    assert.deepEqual(
      db
        .prepare(
          `SELECT upload_requested, upload_status, upload_attempts, upload_next_attempt_at
             FROM files WHERE id = 1`,
        )
        .get(),
      {
        upload_requested: 0,
        upload_status: 'error',
        upload_attempts: 2,
        upload_next_attempt_at: null,
      },
    )
    assert.equal(claimNext(), undefined)

    assert.equal(requestUpload(1), true)
    assert.deepEqual(
      db
        .prepare(
          `SELECT upload_status, upload_attempts, upload_next_attempt_at
             FROM files WHERE id = 1`,
        )
        .get(),
      { upload_status: 'queued', upload_attempts: 0, upload_next_attempt_at: null },
    )
    assert.equal(claimNext()?.id, 1)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
