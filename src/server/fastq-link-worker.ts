import * as Sentry from '@sentry/tanstackstart-react'
import { reconcileFastqLinks } from '../fastq-links/reconcile'
import type { FastqLinkConfig } from './config'

const RECONCILE_INTERVAL_MS = 30_000

type EnabledFastqLinkConfig = Extract<FastqLinkConfig, { enabled: true }>

let started = false

async function reconcileLoop(config: EnabledFastqLinkConfig): Promise<void> {
  try {
    await reconcileFastqLinks(config.sourcePath, config.destinationPath)
  } catch (error) {
    console.error('FASTQ link reconciliation failed', error)
    Sentry.captureException(error)
  } finally {
    const timer = setTimeout(
      () => void reconcileLoop(config),
      RECONCILE_INTERVAL_MS,
    )
    timer.unref()
  }
}

/** Start periodic FASTQ link reconciliation once for this server process. */
export function startFastqLinkWorker(config: EnabledFastqLinkConfig): void {
  if (started) return
  started = true
  void reconcileLoop(config)
}
