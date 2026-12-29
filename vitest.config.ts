import tailwindcss from '@tailwindcss/vite'
import viteReact from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Separate from `vite.config.ts` because the Start, Nitro and Sentry plugins
// build the full app, and component tests need only React and Tailwind.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [tailwindcss(), viteReact()],
  // Tests mock the server function modules, which import Start. Start fails to
  // load without its plugin, so do not pre-bundle or pre-transform it.
  optimizeDeps: {
    exclude: ['@tanstack/react-start'],
  },
  server: {
    preTransformRequests: false,
  },
  test: {
    include: ['tests/components/**/*.test.tsx'],
    setupFiles: ['./tests/components/setup.ts'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
})
