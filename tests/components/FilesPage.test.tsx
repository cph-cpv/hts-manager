import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { SearchOptions } from '~/db/files'
import { listFiles, requestUpload } from '~/functions/files.fn'
import { Route } from '~/routes/_app.files'
import { createFile, renderRoutes } from './utils'

vi.mock('~/functions/files.fn', () => ({
  listFiles: vi.fn(),
  requestUpload: vi.fn(),
}))

/** Make the server hold `total` files and return the requested page of them. */
function serveFiles(total: number) {
  vi.mocked(listFiles).mockImplementation(async (options) => {
    const { limit = 100, offset = 0 } = (options?.data ?? {}) as SearchOptions
    const count = Math.max(0, Math.min(limit, total - offset))
    return {
      total,
      files: Array.from({ length: count }, (_, index) => {
        const id = offset + index + 1
        return createFile({ id, name: `file-${id}.fastq.gz` })
      }),
    }
  })
}

function renderFilesPage() {
  return renderRoutes(
    (rootRoute) => [
      Route.update({
        id: '/_app/files',
        path: '/files',
        getParentRoute: () => rootRoute,
      } as never),
    ],
    '/files',
  )
}

beforeEach(() => {
  vi.resetAllMocks()
})

test('pages through the files and stops at each end', async () => {
  serveFiles(250)
  const screen = await renderFilesPage()
  const previous = screen.getByRole('button', { name: 'Previous' })
  const next = screen.getByRole('button', { name: 'Next' })

  await expect.element(screen.getByText('Showing 1–100 of 250')).toBeVisible()
  await expect.element(previous).toBeDisabled()

  await next.click()
  await expect.element(screen.getByText('Showing 101–200 of 250')).toBeVisible()
  await expect.element(previous).toBeEnabled()

  await next.click()
  await expect.element(screen.getByText('Showing 201–250 of 250')).toBeVisible()
  await expect.element(screen.getByText('file-250.fastq.gz')).toBeInTheDocument()
  await expect.element(next).toBeDisabled()

  await previous.click()
  await expect.element(screen.getByText('Showing 101–200 of 250')).toBeVisible()
})

test('hides the page buttons when all files fit on one page', async () => {
  serveFiles(100)
  const screen = await renderFilesPage()

  await expect.element(screen.getByText('Showing 1–100 of 100')).toBeVisible()
  await expect
    .element(screen.getByRole('button', { name: 'Next' }))
    .not.toBeInTheDocument()
})

test('says when there are no files', async () => {
  serveFiles(0)
  const screen = await renderFilesPage()

  await expect.element(screen.getByText(/^No files match\./)).toBeVisible()
  await expect.element(screen.getByText('No files', { exact: true })).toBeVisible()
})

describe('returns to the first page', () => {
  type Screen = Awaited<ReturnType<typeof renderFilesPage>>

  const cases: Array<{
    action: string
    act: (screen: Screen) => Promise<void>
    data: Record<string, unknown>
  }> = [
    {
      action: 'searching',
      act: (screen) => screen.getByRole('searchbox').fill('sample'),
      data: { q: 'sample' },
    },
    {
      action: 'including undetermined files',
      act: (screen) => screen.getByRole('button', { name: 'Undetermined' }).click(),
      data: { includeUndetermined: true },
    },
    {
      action: 'sorting',
      act: (screen) => screen.getByRole('button', { name: 'Name', exact: true }).click(),
      data: { sort: 'name', dir: 'asc' },
    },
  ]

  test.each(cases)('after $action', async ({ act, data }) => {
    serveFiles(250)
    const screen = await renderFilesPage()
    await screen.getByRole('button', { name: 'Next' }).click()
    await expect.element(screen.getByText('Showing 101–200 of 250')).toBeVisible()

    await act(screen)

    await expect.element(screen.getByText('Showing 1–100 of 250')).toBeVisible()
    expect(listFiles).toHaveBeenLastCalledWith({
      data: {
        q: '',
        includeUndetermined: false,
        sort: 'run_date',
        dir: 'desc',
        limit: 100,
        offset: 0,
        ...data,
      },
    })
  })
})

test('shows a column selected in the column menu', async () => {
  serveFiles(1)
  const screen = await renderFilesPage()
  const laneHeader = screen.getByRole('button', { name: 'Lane', exact: true })
  await expect.element(screen.getByRole('table')).toBeVisible()
  await expect.element(laneHeader).not.toBeInTheDocument()

  await screen.getByRole('button', { name: 'Columns' }).click()
  await screen.getByRole('checkbox', { name: 'Lane' }).click()

  await expect.element(laneHeader).toBeVisible()
})

test('uploads the clicked file and refreshes the list', async () => {
  vi.mocked(listFiles).mockResolvedValue({
    total: 1,
    files: [createFile({ id: 42 })],
  })
  vi.mocked(requestUpload).mockImplementation(async () => {
    vi.mocked(listFiles).mockResolvedValue({
      total: 1,
      files: [createFile({ id: 42, upload_status: 'queued' })],
    })
    return { ok: true }
  })
  const screen = await renderFilesPage()

  await screen.getByRole('button', { name: 'Upload', exact: true }).click()

  await expect.element(screen.getByRole('button', { name: 'Queued' })).toBeDisabled()
  expect(requestUpload).toHaveBeenCalledExactlyOnceWith({ data: { id: 42 } })
})
