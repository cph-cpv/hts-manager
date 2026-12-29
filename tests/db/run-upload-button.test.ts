import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('the Upload Run button counts exactly the files that the query queues', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'htsm-run-upload-button-'))
  process.env.HTSM_DB_PATH = join(directory, 'hts-manager.db')
  process.env.HTSM_PIN = 'test'
  process.env.HTSM_SESSION_SECRET = 'test-session-secret'

  const { getDb, migrateDatabase } = await import('../../src/db/db')
  const { getFilesForRun } = await import('../../src/db/files')
  const { requestUploadForRun } = await import('../../src/db/uploads')
  const { getRunUploadState } = await import('../../src/lib/run-upload')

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
         (run_id, path, name, size, uploaded, missing, upload_status,
          first_seen_at, last_scanned_at)
       VALUES (1, @path, @name, 100, @uploaded, @missing, @status,
               '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z')`,
    )
    // Every combination of the columns that decide whether a file is queued.
    for (const prefix of ['sample', 'Undetermined', 'undetermined', 'UndeterminedVirus']) {
      for (const status of ['idle', 'queued', 'uploading', 'uploaded', 'error']) {
        for (const uploaded of [0, 1]) {
          for (const missing of [0, 1]) {
            const name = `${prefix}_${status}_${uploaded}_${missing}.fastq.gz`
            insertFile.run({ path: `/reads/${name}`, name, uploaded, missing, status })
          }
        }
      }
    }

    for (const includeUndetermined of [false, true]) {
      const before = getFilesForRun(1)
      const counted = before
        .filter((file) => getRunUploadState([file], includeUndetermined).pending === 1)
        .map((file) => file.name)

      db.exec('BEGIN')
      const changes = requestUploadForRun(1, includeUndetermined)
      const after = new Map(getFilesForRun(1).map((file) => [file.id, file]))
      db.exec('ROLLBACK')
      const queued = before
        .filter((file) => {
          const status = after.get(file.id)?.upload_status
          return status === 'queued' && file.upload_status !== 'queued'
        })
        .map((file) => file.name)

      assert.ok(queued.length > 0)
      assert.equal(changes, queued.length)
      assert.deepEqual(counted, queued)
    }
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
