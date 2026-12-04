import type { Migration } from './types'

/** Track upload attempts so failed files retry on a schedule without blocking the queue. */
export const addUploadRetry: Migration = {
  version: 6,
  name: 'add upload retry',
  up(db) {
    db.exec(`
      ALTER TABLE files ADD COLUMN upload_attempts INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE files ADD COLUMN upload_next_attempt_at TEXT;
    `)
  },
}
