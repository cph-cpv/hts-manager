import { createRoute } from '@tanstack/react-router'
import { expect, test } from 'vitest'
import { RunsTable } from '~/components/RunsTable'
import type { RunSummary } from '~/db/runs'
import { createRun, renderRoutes } from './utils'

function renderRuns(runs: RunSummary[]) {
  return renderRoutes(
    (rootRoute) => [
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: () => <RunsTable runs={runs} />,
      }),
    ],
    '/',
  )
}

test('explains how to add runs when there are none', async () => {
  const screen = await renderRuns([])

  await expect.element(screen.getByText(/^No runs found\./)).toBeVisible()
  await expect.element(screen.getByRole('table')).not.toBeInTheDocument()
})

test('links each run to its detail page', async () => {
  const screen = await renderRuns([createRun({ id: 7, run_folder: 'run-7' })])

  await expect
    .element(screen.getByRole('link', { name: 'run-7' }))
    .toHaveAttribute('href', '/runs/7')
})

test('shows the newest run first and sorts by a clicked column', async () => {
  const screen = await renderRuns([
    createRun({ id: 1, run_folder: 'old', run_date: '2026-01-01', file_count: 10 }),
    createRun({ id: 2, run_folder: 'new', run_date: '2026-03-01', file_count: 9 }),
    createRun({ id: 3, run_folder: 'middle', run_date: '2026-02-01', file_count: 100 }),
  ])

  async function expectOrder(folders: string[]) {
    await expect
      .poll(() => screen.getByRole('link').elements().map((link) => link.textContent))
      .toEqual(folders)
  }

  await expectOrder(['new', 'middle', 'old'])

  const filesHeader = screen.getByRole('button', { name: 'Files', exact: true })
  await filesHeader.click()
  await expectOrder(['new', 'old', 'middle'])

  await filesHeader.click()
  await expectOrder(['middle', 'old', 'new'])
})

test.each([
  { blocked: 1, active: 0, message: '1 analysis needs attention' },
  { blocked: 2, active: 0, message: '2 analyses need attention' },
  {
    blocked: 1,
    active: 1,
    message: 'Processing another analysis · 1 analysis needs attention',
  },
])('shows "$message" on a ready run', async ({ blocked, active, message }) => {
  const screen = await renderRuns([
    createRun({
      status: 'transferred',
      indexed_analysis_count: 1,
      blocked_analysis_count: blocked,
      active_transfer_count: active,
    }),
  ])

  await expect.element(screen.getByText('Ready', { exact: true })).toBeVisible()
  await expect.element(screen.getByText(message, { exact: true })).toBeVisible()
})
