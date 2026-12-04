import { definePlugin } from 'nitro'
import { migrateDatabase } from '../db/db'
import { ensureWorkersStarted } from './bootstrap'
import { getConfig } from './config'
import { initServerSentry } from './sentry'

/** Prepare storage and start background workers before Nitro accepts requests. */
export default definePlugin(() => {
  const config = getConfig()
  initServerSentry(config)
  migrateDatabase()
  ensureWorkersStarted(config)
})
