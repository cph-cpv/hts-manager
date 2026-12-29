import { createRoute } from '@tanstack/react-router'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { AnalysisSummary } from '~/db/analyses'
import type { FileWithRun } from '~/db/files'
import type { RunSummary } from '~/db/runs'
import { me } from '~/functions/auth.fn'
import { getRun, requestRunUpload, requestUpload } from '~/functions/files.fn'
import { Route } from '~/routes/runs.$runId'
import { createFile, createRun, renderRoutes } from './utils'

vi.mock('~/functions/auth.fn', () => ({ me: vi.fn(), logout: vi.fn() }))
vi.mock('~/functions/files.fn', () => ({
  getRun: vi.fn(),
  requestRunUpload: vi.fn(),
  requestUpload: vi.fn(),
}))
// The page imports `TopBar` for its query key.
vi.mock('~/functions/status.fn', () => ({
  getStatus: vi.fn(),
  requestScan: vi.fn(),
}))

function serveRun({
  run = {},
  analyses = [],
  files = [],
}: {
  run?: Partial<RunSummary>
  analyses?: AnalysisSummary[]
  files?: FileWithRun[]
}) {
  vi.mocked(getRun).mockResolvedValue({ run: createRun(run), analyses, files })
}

function createAnalysis(overrides: Partial<AnalysisSummary> = {}): AnalysisSummary {
  return {
    id: 1,
    run_id: 1,
    analysis_folder: 'Analysis-1',
    status: 'indexed',
    display_status: 'Ready',
    first_seen_at: '2026-09-01T00:00:00.000Z',
    indexed_file_count: 4,
    last_blocking_reason: null,
    ...overrides,
  }
}

function renderRunPage() {
  return renderRoutes(
    (rootRoute) => [
      Route.update({
        id: '/runs/$runId',
        path: '/runs/$runId',
        getParentRoute: () => rootRoute,
      } as never),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/login',
        component: () => <p>Login page</p>,
      }),
    ],
    '/runs/1',
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(me).mockResolvedValue({ authenticated: true })
})

test('redirects to login without a session', async () => {
  vi.mocked(me).mockResolvedValue({ authenticated: false })
  const screen = await renderRunPage()

  await expect.element(screen.getByText('Login page')).toBeVisible()
  expect(getRun).not.toHaveBeenCalled()
})

test('shows a loading message until the run arrives', async () => {
  vi.mocked(getRun).mockReturnValue(new Promise(() => {}))
  const screen = await renderRunPage()

  await expect.element(screen.getByText('Loading run…')).toBeVisible()
})

test('says when the run does not exist', async () => {
  vi.mocked(getRun).mockResolvedValue({ run: null, analyses: [], files: [] })
  const screen = await renderRunPage()

  await expect.element(screen.getByText('Run not found.')).toBeVisible()
})

test('summarizes the number and total size of the files', async () => {
  serveRun({
    files: [createFile({ id: 1, size: 1024 }), createFile({ id: 2, size: 512 })],
  })
  const screen = await renderRunPage()

  await expect.element(screen.getByText('2 files · 1.5 KB')).toBeVisible()
})

describe('run upload button', () => {
  const uploaded = { uploaded: 1, upload_status: 'uploaded' } as const

  test.each([
    { state: 'idle', file: {} },
    { state: 'failed', file: { upload_status: 'error' } },
  ] as const)('is enabled when a file is $state', async ({ file }) => {
    serveRun({
      files: [createFile({ id: 1, ...uploaded }), createFile({ id: 2, ...file })],
    })
    const screen = await renderRunPage()

    await expect
      .element(screen.getByRole('button', { name: 'Upload Run' }))
      .toBeEnabled()
  })

  // These are the files that `requestUploadForRun` leaves alone.
  test.each([
    { state: 'queued', file: { upload_status: 'queued' } },
    { state: 'uploading', file: { upload_status: 'uploading' } },
    { state: 'missing', file: { missing: 1 } },
  ] as const)(
    'is disabled when the only file left is $state',
    async ({ file }) => {
      serveRun({
        files: [createFile({ id: 1, ...uploaded }), createFile({ id: 2, ...file })],
      })
      const screen = await renderRunPage()
      const button = screen.getByRole('button', { name: 'Upload Run' })

      await expect.element(button).toBeDisabled()
      await expect.element(button).toHaveAttribute('title', 'No files to queue')
    },
  )

  test('says when all files are uploaded', async () => {
    serveRun({ files: [createFile(uploaded)] })
    const screen = await renderRunPage()
    const button = screen.getByRole('button', { name: 'All uploaded' })

    await expect.element(button).toBeDisabled()
    await expect.element(button).toHaveAttribute('title', 'All files uploaded')
  })

  test('is hidden when the run has no files', async () => {
    serveRun({ files: [] })
    const screen = await renderRunPage()

    await expect.element(screen.getByText('0 files · 0 B')).toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: /upload/i }))
      .not.toBeInTheDocument()
  })

  test('queues the run and refreshes its files', async () => {
    serveRun({ files: [createFile()] })
    vi.mocked(requestRunUpload).mockImplementation(async () => {
      serveRun({ files: [createFile({ upload_status: 'queued' })] })
      return { queued: 1 }
    })
    const screen = await renderRunPage()
    const button = screen.getByRole('button', { name: 'Upload Run' })

    await button.click()

    await expect
      .element(screen.getByRole('button', { name: 'Queued', exact: true }))
      .toBeVisible()
    await expect.element(button).toBeDisabled()
    expect(requestRunUpload).toHaveBeenCalledExactlyOnceWith({
      data: { runId: 1, includeUndetermined: false },
    })
  })

  test('includes undetermined files only when they are selected', async () => {
    serveRun({ files: [createFile({ name: 'Undetermined_S0_L001_R1_001.fastq.gz' })] })
    vi.mocked(requestRunUpload).mockResolvedValue({ queued: 1 })
    const screen = await renderRunPage()
    const button = screen.getByRole('button', { name: 'Upload Run' })
    await expect.element(button).toBeDisabled()

    await screen.getByRole('button', { name: 'Undetermined', exact: true }).click()
    await button.click()

    expect(requestRunUpload).toHaveBeenCalledExactlyOnceWith({
      data: { runId: 1, includeUndetermined: true },
    })
  })
})

test('uploads one file from its row', async () => {
  serveRun({ files: [createFile({ id: 42 })] })
  vi.mocked(requestUpload).mockResolvedValue({ ok: true })
  const screen = await renderRunPage()

  await screen.getByRole('button', { name: 'Upload', exact: true }).click()

  expect(requestUpload).toHaveBeenCalledExactlyOnceWith({ data: { id: 42 } })
})

test('shows why a run is blocked', async () => {
  serveRun({ run: { status: 'blocked', last_blocking_reason: 'Disk is full' } })
  const screen = await renderRunPage()

  await expect.element(screen.getByText('Blocked', { exact: true })).toBeVisible()
  await expect.element(screen.getByText('Disk is full')).toBeVisible()
})

test('shows a reason only for blocked analyses', async () => {
  const blocked = { status: 'blocked', display_status: 'Blocked' } as const
  serveRun({
    analyses: [
      createAnalysis({ id: 1, analysis_folder: 'ready', last_blocking_reason: 'Old error' }),
      createAnalysis({
        id: 2,
        analysis_folder: 'explained',
        ...blocked,
        last_blocking_reason: 'Checksum mismatch',
      }),
      createAnalysis({ id: 3, analysis_folder: 'unexplained', ...blocked }),
    ],
  })
  const screen = await renderRunPage()
  const getRow = (name: string) => screen.getByRole('row').filter({ hasText: name })

  await expect.element(getRow('Checksum mismatch')).toMatchTextContent(/^explained/)
  await expect
    .element(getRow('unexplained'))
    .toMatchTextContent(/Needs operator attention$/)
  await expect.element(getRow('ready')).toMatchTextContent(/—$/)
  await expect.element(screen.getByText('Old error')).not.toBeInTheDocument()
})
