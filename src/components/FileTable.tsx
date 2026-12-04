import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  DownloadIcon,
  UploadIcon,
} from 'lucide-react'
import { Button } from '~/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table'
import { StatusBadge } from '~/components/StatusBadge'
import { humanFileSize, formatDate } from '~/lib/format'
import type {
  FileRow,
  FileSortKey,
  FileWithRun,
  SortDirection,
} from '~/db/files'
import type { ColumnVisibility } from '~/components/ColumnToggle'

export type FileSortState = { key: FileSortKey; dir: SortDirection }

/** The initial file-table sort: newest run first. */
export const DEFAULT_FILE_SORT: FileSortState = { key: 'run_date', dir: 'desc' }

type UploadActionPresentation = {
  label: string
  variant: 'default' | 'outline' | 'secondary'
  disabled: boolean
  showIcon: boolean
}

/**
 * Sort files in the browser. Use this only when all files are loaded. A
 * paginated list must sort on the server.
 */
export function sortFiles(files: FileWithRun[], { key, dir }: FileSortState): FileWithRun[] {
  return [...files].sort((a, b) => {
    const av = a[key] ?? null
    const bv = b[key] ?? null
    if (av === null && bv === null) return 0
    if (av === null) return 1
    if (bv === null) return -1
    const cmp = av < bv ? -1 : av > bv ? 1 : 0
    return dir === 'asc' ? cmp : -cmp
  })
}

function SortableHead({
  label,
  sortKey,
  current,
  onSort,
  className,
}: {
  label: string
  sortKey: FileSortKey
  current: FileSortState
  onSort: (key: FileSortKey) => void
  className?: string
}) {
  const active = current.key === sortKey
  const Icon = active
    ? current.dir === 'asc'
      ? ChevronUp
      : ChevronDown
    : ChevronsUpDown
  return (
    <TableHead className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="flex items-center gap-1 hover:text-foreground transition-colors"
      >
        {label}
        <Icon className="size-3.5 shrink-0" />
      </button>
    </TableHead>
  )
}

function getUploadActionPresentation(
  status: FileRow['upload_status'],
): UploadActionPresentation {
  switch (status) {
    case 'queued':
      return {
        label: 'Queued',
        variant: 'secondary',
        disabled: true,
        showIcon: false,
      }
    case 'uploading':
      return {
        label: 'Uploading',
        variant: 'secondary',
        disabled: true,
        showIcon: false,
      }
    case 'uploaded':
      return {
        label: 'Re-upload',
        variant: 'outline',
        disabled: false,
        showIcon: true,
      }
    case 'error':
      return {
        label: 'Retry',
        variant: 'outline',
        disabled: false,
        showIcon: true,
      }
    case 'idle':
      return {
        label: 'Upload',
        variant: 'default',
        disabled: false,
        showIcon: true,
      }
  }
}

/** The upload action shown per row, keyed off the row's lifecycle state. */
function UploadAction({
  file,
  onUpload,
  pending,
}: {
  file: FileRow
  onUpload: (id: number) => void
  pending: boolean
}) {
  const presentation = getUploadActionPresentation(file.upload_status)

  return (
    <Button
      type="button"
      size="sm"
      variant={presentation.variant}
      className="w-28"
      onClick={() => onUpload(file.id)}
      disabled={pending || presentation.disabled || Boolean(file.missing)}
      title={
        file.missing
          ? 'File is no longer present on disk'
          : file.upload_status === 'error'
            ? file.upload_error ?? 'Upload failed — retry'
            : undefined
      }
    >
      {presentation.showIcon ? <UploadIcon /> : null}
      {presentation.label}
    </Button>
  )
}

/**
 * Download link for a row. A plain anchor rather than a fetch: the session is a
 * cookie, so the browser streams the file straight to disk without the app ever
 * holding a multi-gigabyte body in memory.
 */
function DownloadAction({ file }: { file: FileRow }) {
  // The route answers 410 for a missing file — don't offer a link that can't work.
  if (file.missing) return null

  return (
    <Button asChild size="sm" variant="ghost" title={`Download ${file.name}`}>
      <a href={`/api/files/${file.id}/download`} download={file.name}>
        <DownloadIcon />
        <span className="sr-only">Download</span>
      </a>
    </Button>
  )
}

/**
 * The file table: one row per indexed FASTQ with its upload control. Rows show
 * in the order of `files`. The caller sorts them and owns the sort state.
 */
export function FileTable({
  files,
  sort,
  onSortChange,
  onUpload,
  pendingId,
  columnVisibility,
}: {
  files: FileWithRun[]
  sort: FileSortState
  onSortChange: (sort: FileSortState) => void
  onUpload: (id: number) => void
  pendingId: number | null
  columnVisibility: ColumnVisibility
}) {
  const onSort = (key: FileSortKey) => {
    onSortChange(
      sort.key === key
        ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    )
  }

  if (files.length === 0) {
    return (
      <div className="rounded-md border p-8 text-center text-sm text-muted-foreground">
        No files match. Run a scan or adjust your search.
      </div>
    )
  }

  const { run, instrument, flowcell, lane } = columnVisibility

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <SortableHead label="Name" sortKey="name" current={sort} onSort={onSort} />
            <SortableHead label="Size" sortKey="size" current={sort} onSort={onSort} />
            {run && (
              <SortableHead label="Run" sortKey="run_folder" current={sort} onSort={onSort} />
            )}
            <SortableHead label="Run date" sortKey="run_date" current={sort} onSort={onSort} />
            {instrument && (
              <SortableHead label="Instrument" sortKey="instrument" current={sort} onSort={onSort} />
            )}
            {flowcell && (
              <SortableHead label="Flowcell" sortKey="flowcell" current={sort} onSort={onSort} />
            )}
            {lane && (
              <SortableHead label="Lane" sortKey="lane" current={sort} onSort={onSort} />
            )}
            <SortableHead label="Status" sortKey="upload_status" current={sort} onSort={onSort} />
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {files.map((file) => (
            <TableRow key={file.id}>
              <TableCell className="font-medium">{file.name}</TableCell>
              <TableCell className="text-muted-foreground">
                {humanFileSize(file.size)}
              </TableCell>
              {run && (
                <TableCell className="text-muted-foreground">
                  {file.run_folder}
                </TableCell>
              )}
              <TableCell>{formatDate(file.run_date)}</TableCell>
              {instrument && (
                <TableCell className="text-muted-foreground">
                  {file.instrument ?? '—'}
                </TableCell>
              )}
              {flowcell && (
                <TableCell className="text-muted-foreground">
                  {file.flowcell}
                </TableCell>
              )}
              {lane && (
                <TableCell className="text-muted-foreground">
                  {file.lane ?? '—'}
                </TableCell>
              )}
              <TableCell>
                <StatusBadge status={file.upload_status} />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  <DownloadAction file={file} />
                  <UploadAction
                    file={file}
                    onUpload={onUpload}
                    pending={pendingId === file.id}
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
