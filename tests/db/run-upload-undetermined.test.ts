import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('run upload ignores Undetermined files unless they are included', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'htsm-run-upload-'))
  process.env.HTSM_DB_PATH = join(directory, 'hts-manager.db')
  process.env.HTSM_PIN = 'test'
  process.env.HTSM_SESSION_SECRET = 'test-session-secret'

  const { getDb, migrateDatabase } = await import('../../src/db/db')
  const { requestUploadForRun } = await import('../../src/db/uploads')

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
      `INSERT INTO files (id, run_id, path, name, size, first_seen_at, last_scanned_at)
       VALUES (?, 1, ?, ?, 100, '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z')`,
    )
    const names = [
      'sample_S1_R1_001.fastq.gz',
      'Undetermined_S0_R1_001.fastq.gz',
      // Only the `Undetermined_` prefix marks unassigned reads.
      'UndeterminedVirus_S2_R1_001.fastq.gz',
    ]
    names.forEach((name, i) => insertFile.run(i + 1, `/reads/${name}`, name))

    const status = db.prepare('SELECT upload_status FROM files WHERE id = ?').pluck()

    assert.equal(requestUploadForRun(1), 2)
    assert.equal(status.get(2), 'idle')

    assert.equal(requestUploadForRun(1, true), 1)
    assert.equal(status.get(2), 'queued')
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
