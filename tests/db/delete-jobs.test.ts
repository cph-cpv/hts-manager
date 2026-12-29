import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const OLD = '2026-01-01T00:00:00.000Z'
const OLDER = '2025-12-01T00:00:00.000Z'
const CUTOFF = '2026-02-01T00:00:00.000Z'
const RECENT = '2026-02-02T00:00:00.000Z'

test('deletes old finished jobs and keeps the rows the UI needs', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'htsm-delete-jobs-'))
  process.env.HTSM_DB_PATH = join(directory, 'test.db')
  process.env.HTSM_PIN = 'test'
  process.env.HTSM_SESSION_SECRET = 'test-session-secret'

  const { getDb, migrateDatabase } = await import('../../src/db/db')
  const { deleteFinishedJobs } = await import('../../src/db/jobs')
  const { getLastScanFinishedAt } = await import('../../src/db/scan-jobs')
  const { listAnalysesByRun, upsertSourceAnalysis } = await import(
    '../../src/db/analyses'
  )
  const { getRunState, upsertScannedRun } = await import('../../src/db/runs')

  migrateDatabase()
  const db = getDb()

  try {
    const run = upsertScannedRun({
      run_folder: '260101_NS123_0001_FLOW',
      run_date: '2026-01-01',
      instrument: 'NS123',
      run_number: '0001',
      flowcell: 'FLOW',
    })
    const analysis = upsertSourceAnalysis(run.id, '1')

    const insert = db.prepare(
      `INSERT INTO jobs
         (id, kind, target_type, target_id, payload, state,
          created_at, started_at, finished_at, error_message)
       VALUES (?, ?, ?, ?, '{}', ?, ?, ?, ?, ?)`,
    )
    function addJob(
      id: number,
      kind: string,
      state: string,
      finishedAt: string | null,
      target: [string, number] | [null, null] = [null, null],
    ): void {
      insert.run(
        id,
        kind,
        ...target,
        state,
        OLDER,
        OLDER,
        finishedAt,
        state === 'error' ? `error ${id}` : null,
      )
    }

    addJob(1, 'discover', 'complete', OLD)
    addJob(2, 'discover', 'error', OLD)
    addJob(3, 'discover', 'complete', RECENT)
    addJob(4, 'discover', 'waiting', null)
    addJob(5, 'discover', 'running', null)
    addJob(6, 'scan', 'complete', OLDER)
    addJob(7, 'scan', 'error', OLD)
    addJob(8, 'copy-analysis', 'error', OLD, ['analysis', analysis.id])
    addJob(9, 'copy-analysis', 'error', OLD, ['analysis', analysis.id])
    addJob(10, 'copy-run', 'error', OLD, ['run', run.id])
    addJob(11, 'copy-run', 'error', OLD, ['run', run.id])
    addJob(12, 'copy-run', 'complete', OLD, ['run', run.id])

    function getUiState() {
      return {
        run: getRunState(run.id),
        analyses: listAnalysesByRun(run.id),
        lastScan: getLastScanFinishedAt(),
      }
    }
    const before = getUiState()
    assert.equal(before.run?.last_blocking_reason, 'error 11')
    assert.equal(before.analyses[0]?.last_blocking_reason, 'error 9')
    assert.equal(before.lastScan, OLD)

    assert.equal(deleteFinishedJobs(CUTOFF), 6)
    assert.deepEqual(
      db.prepare('SELECT id FROM jobs ORDER BY id').pluck().all(),
      [3, 4, 5, 7, 9, 11],
    )
    assert.deepEqual(getUiState(), before)
    assert.equal(deleteFinishedJobs(CUTOFF), 0)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
