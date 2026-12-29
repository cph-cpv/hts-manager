import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  type AnyRoute,
} from '@tanstack/react-router'
import { render } from 'vitest-browser-react'
import type { FileWithRun } from '~/db/files'
import type { RunSummary } from '~/db/runs'

export function createFile(overrides: Partial<FileWithRun> = {}): FileWithRun {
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

export function createRun(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    id: 1,
    run_folder: '260901_NS123_0001_FLOW',
    source_path: null,
    status: 'manually_copied',
    run_date: '2026-09-01',
    instrument: 'NS123',
    run_number: '0001',
    flowcell: 'FLOW',
    first_seen_at: '2026-09-01T00:00:00.000Z',
    last_scanned_at: '2026-09-01T00:00:00.000Z',
    analysis_count: 0,
    indexed_analysis_count: 0,
    blocked_analysis_count: 0,
    active_transfer_count: 0,
    last_blocking_reason: null,
    file_count: 1,
    ...overrides,
  }
}

/**
 * Render `url` in a router that holds only the routes `createRoutes` returns.
 * The generated route tree also imports server routes, which cannot load in
 * the browser.
 */
export function renderRoutes(
  createRoutes: (rootRoute: AnyRoute) => AnyRoute[],
  url: string,
) {
  const rootRoute = createRootRoute()
  const router = createRouter({
    routeTree: rootRoute.addChildren(createRoutes(rootRoute)),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}
