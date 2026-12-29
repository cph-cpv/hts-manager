import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { startFastqLinkWorker } from '../../src/server/fastq-link-worker'

test('reconciles immediately and schedules non-overlapping retries', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'htsm-fastq-link-worker-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))

  const sourcePath = join(directory, 'source')
  const destinationPath = join(directory, 'destination')
  const fastqPath = join(sourcePath, 'run', 'fastq')
  const firstRead = join(fastqPath, 'first.fastq.gz')
  const secondRead = join(fastqPath, 'second.fastq.gz')
  mkdirSync(fastqPath, { recursive: true })
  writeFileSync(firstRead, '')

  const scheduled: Array<{ callback: () => void; delayMs: number }> = []
  t.mock.method(
    globalThis,
    'setTimeout',
    (callback: () => void, delayMs: number) => {
      scheduled.push({ callback, delayMs })
      return { unref() {} }
    },
  )
  const logError = t.mock.method(console, 'error', () => {})

  async function waitForScheduled(count: number): Promise<void> {
    while (scheduled.length < count) await setImmediate()
    assert.equal(scheduled.length, count)
    assert.equal(scheduled[count - 1]?.delayMs, 30_000)
  }

  const config = { enabled: true as const, sourcePath, destinationPath }
  startFastqLinkWorker(config)
  startFastqLinkWorker(config)

  // The next cycle is not scheduled while reconciliation is in progress.
  assert.equal(scheduled.length, 0)
  await waitForScheduled(1)
  assert.equal(
    readlinkSync(join(destinationPath, 'run', 'first.fastq.gz')),
    firstRead,
  )

  rmSync(sourcePath, { recursive: true })
  scheduled[0]?.callback()
  assert.equal(scheduled.length, 1)
  await waitForScheduled(2)
  assert.equal(logError.mock.callCount(), 1)
  assert.match(String(logError.mock.calls[0]?.arguments[1]), /ENOENT/)

  // A failed cycle does not stop later cycles.
  mkdirSync(fastqPath, { recursive: true })
  writeFileSync(secondRead, '')
  scheduled[1]?.callback()
  await waitForScheduled(3)
  assert.equal(
    readlinkSync(join(destinationPath, 'run', 'second.fastq.gz')),
    secondRead,
  )
  assert.equal(existsSync(join(destinationPath, 'run', 'first.fastq.gz')), false)
  assert.equal(logError.mock.callCount(), 1)
})
