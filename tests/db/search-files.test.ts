import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('sorts all matching files before pagination', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'htsm-search-files-'))
  process.env.HTSM_DB_PATH = join(directory, 'hts-manager.db')
  process.env.HTSM_PIN = 'test'
  process.env.HTSM_SESSION_SECRET = 'test-session-secret'

  const { getDb, migrateDatabase } = await import('../../src/db/db')
  const { searchFiles } = await import('../../src/db/files')

  migrateDatabase()
  const db = getDb()

  try {
    const insertRun = db.prepare(
      `INSERT INTO runs
         (id, run_folder, status, run_date, instrument, run_number, flowcell,
          first_seen_at, last_scanned_at)
       VALUES (@id, @run_folder, 'manually_copied', @run_date, 'NS123', '0001',
               'FLOW', '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z')`,
    )
    insertRun.run({ id: 1, run_folder: '260901_NS123_0001_OLD', run_date: '2026-09-01' })
    insertRun.run({ id: 2, run_folder: '261001_NS123_0002_NEW', run_date: '2026-10-01' })

    const insertFile = db.prepare(
      `INSERT INTO files
         (run_id, path, name, size, lane, first_seen_at, last_scanned_at)
       VALUES
         (@run_id, @path, @name, @size, @lane,
          '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z')`,
    )
    const files = [
      { run_id: 2, name: 'b.fastq.gz', size: 300, lane: 'L002' },
      { run_id: 2, name: 'd.fastq.gz', size: 100, lane: null },
      { run_id: 1, name: 'a.fastq.gz', size: 400, lane: 'L001' },
      { run_id: 1, name: 'c.fastq.gz', size: 200, lane: 'L003' },
    ]
    for (const file of files) {
      insertFile.run({ ...file, path: `/reads/${file.run_id}/${file.name}` })
    }

    const getNames = (options: Parameters<typeof searchFiles>[0]) =>
      searchFiles(options).map((file) => file.name)

    // Default: newest run first, then name.
    assert.deepEqual(getNames({}), [
      'b.fastq.gz',
      'd.fastq.gz',
      'a.fastq.gz',
      'c.fastq.gz',
    ])

    // The first page has the smallest names of all runs, not only of the newest run.
    assert.deepEqual(getNames({ sort: 'name', dir: 'asc', limit: 2 }), [
      'a.fastq.gz',
      'b.fastq.gz',
    ])
    assert.deepEqual(getNames({ sort: 'name', dir: 'asc', limit: 2, offset: 2 }), [
      'c.fastq.gz',
      'd.fastq.gz',
    ])

    assert.deepEqual(getNames({ sort: 'size', dir: 'desc', limit: 2 }), [
      'a.fastq.gz',
      'b.fastq.gz',
    ])

    // Files without a lane are last in both directions.
    assert.deepEqual(getNames({ sort: 'lane', dir: 'asc' }).at(-1), 'd.fastq.gz')
    assert.deepEqual(getNames({ sort: 'lane', dir: 'desc' }).at(-1), 'd.fastq.gz')

    assert.deepEqual(getNames({ sort: 'run_folder', dir: 'asc', limit: 2 }), [
      'a.fastq.gz',
      'c.fastq.gz',
    ])
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
