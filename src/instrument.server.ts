/**
 * The Sentry Vite plugin finds this file by name and loads it before the
 * production server starts.
 */
import { getConfig } from './server/config'
import { initServerSentry } from './server/sentry'

initServerSentry(getConfig())
