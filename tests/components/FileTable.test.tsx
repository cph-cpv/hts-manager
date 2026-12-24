import { useState } from 'react'
import { describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { DEFAULT_COLUMN_VISIBILITY } from '~/components/ColumnToggle'
import { DEFAULT_FILE_SORT, FileTable, sortFiles } from '~/components/FileTable'
import type { FileWithRun, UploadStatus } from '~/db/files'

function createFile(overrides: Partial<FileWithRun> = {}): FileWithRun {
  return {
    id: 1,
    run_id: 1,
    analysis_id: null,
    path: '/reads/sample.fastq.gz',
    name: 'sample.fastq.gz',
    size: 100,
    lane: 'L001',
    missing: 0,
    upload_requested: 0,
    uploaded: 0,
    upload_status: 'idle',
    upload_error: null,
    upload_attempts: 0,
    upload_next_attempt_at: null,
    virtool_upload_id: null,
    uploaded_at: null,
    first_seen_at: '2026-09-01T00:00:00.000Z',
    last_scanned_at: '2026-09-01T00:00:00.000Z',
    run_date: '2026-09-01',
    run_folder: '260901_NS123_0001_FLOW',
    instrument: 'NS123',
    run_number: '0001',
    flowcell: 'FLOW',
    ...overrides,
  }
}

function renderFile(
  file: FileWithRun,
  { onUpload = () => {}, pendingId = null }: {
    onUpload?: (id: number) => void
    pendingId?: number | null
  } = {},
) {
  return render(
    <FileTable
      files={[file]}
      sort={DEFAULT_FILE_SORT}
      onSortChange={() => {}}
      onUpload={onUpload}
      pendingId={pendingId}
      columnVisibility={DEFAULT_COLUMN_VISIBILITY}
    />,
  )
}

/** Owns the sort state, as the pages that use the table do. */
function SortableFileTable({ files }: { files: FileWithRun[] }) {
  const [sort, setSort] = useState(DEFAULT_FILE_SORT)
  return (
    <FileTable
      files={sortFiles(files, sort)}
      sort={sort}
      onSortChange={setSort}
      onUpload={() => {}}
      pendingId={null}
      columnVisibility={DEFAULT_COLUMN_VISIBILITY}
    />
  )
}

describe('upload control', () => {
  const cases: Array<{
    status: UploadStatus
    label: string
    enabled: boolean
  }> = [
    { status: 'idle', label: 'Upload', enabled: true },
    { status: 'queued', label: 'Queued', enabled: false },
    { status: 'uploading', label: 'Uploading', enabled: false },
    { status: 'uploaded', label: 'Re-upload', enabled: true },
    { status: 'error', label: 'Retry', enabled: true },
  ]

  test.each(cases)(
    'shows a fixed-width $label button when $status',
    async ({ status, label, enabled }) => {
      const screen = await renderFile(createFile({ upload_status: status }))
      const button = screen.getByRole('button', { name: label, exact: true })

      await expect.element(button).toHaveStyle({ width: '112px' })
      if (enabled) await expect.element(button).toBeEnabled()
      else await expect.element(button).toBeDisabled()
    },
  )

  test.each([
    { status: 'uploaded', label: 'Re-upload' },
    { status: 'error', label: 'Retry' },
  ] as const)('outlines the $label button', async ({ status, label }) => {
    const screen = await renderFile(createFile({ upload_status: status }))

    await expect
      .element(screen.getByRole('button', { name: label, exact: true }))
      .toHaveStyle({ borderTopWidth: '1px' })
  })

  test('shows the upload error as the title of the retry button', async () => {
    const screen = await renderFile(
      createFile({ upload_status: 'error', upload_error: 'Connection reset' }),
    )

    await expect
      .element(screen.getByRole('button', { name: 'Retry', exact: true }))
      .toHaveAttribute('title', 'Connection reset')
  })

  test('requests an upload of the clicked file', async () => {
    const onUpload = vi.fn()
    const screen = await renderFile(createFile({ id: 42 }), { onUpload })

    await screen.getByRole('button', { name: 'Upload', exact: true }).click()

    expect(onUpload).toHaveBeenCalledExactlyOnceWith(42)
  })

  test('is disabled while the upload request is pending', async () => {
    const screen = await renderFile(createFile({ id: 42 }), { pendingId: 42 })

    await expect
      .element(screen.getByRole('button', { name: 'Upload', exact: true }))
      .toBeDisabled()
  })
})

test('sorts by a clicked column and reverses on the second click', async () => {
  const screen = await render(
    <SortableFileTable
      files={[
        createFile({ id: 1, name: 'b.fastq.gz' }),
        createFile({ id: 2, name: 'a.fastq.gz' }),
      ]}
    />,
  )
  const firstName = screen.getByRole('row').nth(1).getByRole('cell').first()
  const nameHeader = screen.getByRole('button', { name: 'Name', exact: true })

  await expect.element(firstName).toHaveTextContent('b.fastq.gz')

  await nameHeader.click()
  await expect.element(firstName).toHaveTextContent('a.fastq.gz')

  await nameHeader.click()
  await expect.element(firstName).toHaveTextContent('b.fastq.gz')
})
