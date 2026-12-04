import { sentryTanstackStart } from '@sentry/tanstackstart-react/vite'
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { nitro } from 'nitro/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { version } from './package.json'

export default defineConfig({
  server: {
    port: 3000,
  },
  resolve: {
    // Resolve the `~/*` alias from tsconfig.json natively (Vite 8+).
    tsconfigPaths: true,
  },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    // Nitro builds the production server to `.output/server/index.mjs` and
    // traces native deps (better-sqlite3) into `.output`. Without it, Start
    // emits a bare `{ fetch }` handler to `dist/` that can't listen on a port.
    nitro({
      plugins: ['./src/server/database-plugin.ts'],
    }),
    // react's vite plugin must come after start's vite plugin
    viteReact(),
    // Must be last. Bundles `src/instrument.server.ts` into the server build.
    // Uploads source maps only when SENTRY_AUTH_TOKEN, SENTRY_ORG, and
    // SENTRY_PROJECT are set at build time.
    sentryTanstackStart({
      release: { name: version },
      telemetry: false,
      // On, it rewrites `.middleware([...])` calls in server functions, and
      // server-only imports (better-sqlite3, config) then leak into the
      // client bundle. It only adds tracing spans, which are not used.
      autoInstrumentMiddleware: false,
    }),
  ],
})
