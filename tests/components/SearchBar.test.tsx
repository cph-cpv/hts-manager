import { expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { SearchBar } from '~/components/SearchBar'

test('searches once, with trimmed text, after typing pauses', async () => {
  const onSearch = vi.fn()
  // Long enough that a slow machine makes both edits within one delay.
  const screen = await render(<SearchBar onSearch={onSearch} delayMs={1000} />)
  const input = screen.getByRole('searchbox', { name: 'Search files by name' })

  await input.fill('sam')
  await input.fill('  sample ')
  expect(onSearch).not.toHaveBeenCalled()

  await expect.poll(() => onSearch.mock.calls, { timeout: 5000 }).toEqual([['sample']])
})

test('searches only when the trimmed text changes', async () => {
  const onSearch = vi.fn()
  const screen = await render(<SearchBar onSearch={onSearch} delayMs={0} />)
  const input = screen.getByRole('searchbox', { name: 'Search files by name' })
  const waitForDebounce = () => new Promise((resolve) => setTimeout(resolve, 50))

  await waitForDebounce()
  expect(onSearch).not.toHaveBeenCalled()

  await input.fill('sample')
  await expect.poll(() => onSearch.mock.calls).toEqual([['sample']])

  await input.fill('sample ')
  await waitForDebounce()
  expect(onSearch).toHaveBeenCalledOnce()

  await input.fill('')
  await expect.poll(() => onSearch.mock.calls).toEqual([['sample'], ['']])
})
