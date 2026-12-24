import assert from 'node:assert/strict'
import test from 'node:test'
import type { FileWithRun } from '../../src/db/files'
import { getRunUploadState } from '../../src/lib/run-upload'

function createFile(name: string, uploaded: number): FileWithRun {
  return {
    name,
    uploaded,
    missing: 0,
    upload_status: uploaded ? 'uploaded' : 'idle',
  } as FileWithRun
}

test('ignores Undetermined files unless they are included', () => {
  const files = [
    createFile('sample_S1_R1_001.fastq.gz', 1),
    createFile('Undetermined_S0_R1_001.fastq.gz', 0),
  ]

  assert.deepEqual(getRunUploadState(files, false), { pending: 0, allUploaded: true })
  assert.deepEqual(getRunUploadState(files, true), { pending: 1, allUploaded: false })
})

test('does not report all uploaded when every file is ignored', () => {
  const files = [createFile('Undetermined_S0_R1_001.fastq.gz', 0)]

  assert.deepEqual(getRunUploadState(files, false), { pending: 0, allUploaded: false })
})
