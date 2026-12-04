import type { Migration } from './types'

/** Record the Virtool upload ID of each file's last successful upload. */
export const addVirtoolUploadId: Migration = {
  version: 7,
  name: 'add virtool upload id',
  up(db) {
    db.exec(`ALTER TABLE files ADD COLUMN virtool_upload_id INTEGER;`)
  },
}
