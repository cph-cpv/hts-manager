# hts-manager

hts-manager is an internal tool for managing Illumina sequencing output. It
indexes compressed FASTQ files, provides searchable run and file views, and
supports downloads and uploads to Virtool. It can also copy completed runs from
sequencer storage and maintain a stable FASTQ view for CLC users.

## Getting started

hts-manager requires Node.js 24 and pnpm.

```bash
pnpm install
cp .env.example .env
pnpm dev
```

Fill in the required values in `.env`, then open <http://localhost:3000>. Set
`HTSM_SECURE=false` when developing over plain HTTP.

For production:

```bash
pnpm build
pnpm start
```

### Docker test environment

To run the app with local fixture data and temporary storage:

```bash
docker compose -f compose.test.yaml up --build
```

Open <http://localhost:3000> and log in with the PIN `test`. Data is discarded
when the container stops.

## Configuration

Configuration is provided through environment variables. Copy
[`.env.example`](./.env.example) to `.env` for a complete template.

| Variable | Default | Description |
| --- | --- | --- |
| `HTSM_PIN` | Required | Shared access PIN. |
| `HTSM_SESSION_SECRET` | Required | Secret used to protect login sessions. Use a long random value. |
| `HTSM_SECURE` | `true` | Set to `false` only when serving over plain HTTP. |
| `HTSM_DB_PATH` | `./hts-manager.db` | SQLite database path. |
| `HTSM_SCAN_PATH` | — | Directory containing Illumina runs. |
| `HTSM_FASTQ_SYMLINK_PATH` | — | Optional absolute directory for the CLC FASTQ view. Requires `HTSM_SCAN_PATH`. |
| `HTSM_TRANSFER_SOURCE_PATH` | — | Optional absolute sequencer-output directory. Enables automatic transfer into `HTSM_SCAN_PATH`. |
| `VT_UPLOAD_URL` | `https://preview.virtool.ca/api/v1/uploads` | Virtool upload endpoint. |
| `VT_UPLOAD_USER_HANDLE` | — | Virtool username. Required for uploads. |
| `VT_UPLOAD_API_KEY` | — | Virtool personal access token. Required for uploads. |
| `VT_UPLOAD_FILE_TYPE` | `reads` | Virtool upload type. |
| `HTSM_SENTRY_DSN` | — | Sentry DSN. Sentry is off when this is not set. |
| `HTSM_SENTRY_ENVIRONMENT` | `production` | Environment name on Sentry events. |

## Scanning and transfer

When `HTSM_SCAN_PATH` is configured, hts-manager scans it automatically and
provides a **Scan now** action for on-demand updates.

Set `HTSM_TRANSFER_SOURCE_PATH` to copy completed runs from sequencer output
into `HTSM_SCAN_PATH`. The source and destination directories must already
exist, must not overlap, and must both be mounted into the container when using
Docker. Transfers resume after restarts, and source data is retained. Problems
that need operator attention are shown as **Blocked**.

Set `HTSM_FASTQ_SYMLINK_PATH` to maintain a CLC-compatible view of the FASTQ
files in `HTSM_SCAN_PATH`. The view is updated automatically as runs and
analyses change.

## Error reporting

Set `HTSM_SENTRY_DSN` to send errors to Sentry. hts-manager reports errors
from server functions, API routes, background jobs (scan and transfer), the
FASTQ link worker, and the browser. It reports an upload failure only after
the last retry. The release on each event is the version in `package.json`.

hts-manager does not send request bodies, cookies, or credential headers. It
replaces the PIN, the session secret, and the Virtool API key in each event.

To upload source maps, set these variables when you build. The upload occurs
only when all three are set:

| Variable | Description |
| --- | --- |
| `SENTRY_AUTH_TOKEN` | Sentry auth token. In Docker, give it as the build secret `sentry_auth_token`. |
| `SENTRY_ORG` | Sentry organization slug. In Docker, give it as a build argument. |
| `SENTRY_PROJECT` | Sentry project slug. In Docker, give it as a build argument. |

In GitHub Actions, the release image build reads the `SENTRY_AUTH_TOKEN`
secret and the `SENTRY_ORG` and `SENTRY_PROJECT` variables.

## Health probes

hts-manager has two probe endpoints for Kubernetes. They need no session.

| Path | Returns 200 when | Returns 503 when |
| --- | --- | --- |
| `/livez` | The server responds. It checks nothing else. | — |
| `/readyz` | The SQLite database answers a query. | The database query fails. |

`/readyz` does not check `HTSM_SCAN_PATH` or Virtool. During an outage of
either, the UI stays available to show status and errors.

Example probe configuration (set the timings for your deployment):

```yaml
livenessProbe:
  httpGet:
    path: /livez
    port: 3000
  periodSeconds: 30
  failureThreshold: 3
readinessProbe:
  httpGet:
    path: /readyz
    port: 3000
  periodSeconds: 10
  failureThreshold: 3
```

## HTTP API

Scripts and other tools can use the JSON API under `/api`. The API uses the
same workflows as the web UI, so the results are the same.

### Authentication

Send the PIN (`HTSM_PIN`) in the `Authorization` header of each request:

```bash
curl -H "Authorization: Bearer $HTSM_PIN" http://localhost:3000/api/status
```

The API does not use the session cookie. If the PIN is missing or incorrect,
the API returns `401`.

### Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/status` | Gets the scan and upload status and the file counts. |
| `POST` | `/api/scan` | Queues a scan of `HTSM_SCAN_PATH`. Returns `{ "queued": boolean, "reason"?: "already-waiting" \| "no-scan-path" }`. |
| `GET` | `/api/runs` | Lists all runs, newest first, with file counts. |
| `GET` | `/api/runs/{runId}` | Gets one run with its analyses and files. |
| `POST` | `/api/runs/{runId}/upload` | Queues all files in the run that are not uploaded. Ignores `Undetermined_*` files by default. Returns `{ "queued": number }`. |
| `GET` | `/api/files` | Searches files. Returns `{ "files": [...], "total": number }`. |
| `POST` | `/api/files/{id}/upload` | Queues one file for upload. Returns `{ "ok": boolean }`. `ok` is `false` when the file is already queued or uploading. |

`POST /api/runs/{runId}/upload` accepts this query parameter:

| Parameter | Default | Description |
| --- | --- | --- |
| `includeUndetermined` | `false` | Set to `true` to also queue `Undetermined_*` files. |

`GET /api/files` accepts these query parameters:

| Parameter | Default | Description |
| --- | --- | --- |
| `q` | — | Text to find in the file name. Case is ignored. |
| `includeUndetermined` | `false` | Set to `true` to include `Undetermined_*` files. |
| `sort` | `run_date` | Column to sort by: `name`, `size`, `run_folder`, `run_date`, `instrument`, `flowcell`, `lane` or `upload_status`. The sort applies before `limit` and `offset`. |
| `dir` | `desc` | Sort direction: `asc` or `desc`. Empty values are always last. |
| `limit` | `100` | Number of files to return, from 1 to 500. |
| `offset` | `0` | Number of files to skip. |

### Errors

Errors have a JSON body with an `error` message:

| Status | Cause |
| --- | --- |
| `400` | A path or query parameter is not valid. The body also has `issues`. |
| `401` | The PIN is missing or incorrect. |
| `404` | The run or file does not exist. |

## Development

```bash
pnpm typecheck
pnpm test
pnpm test:components
pnpm build && pnpm test:smoke
```

`pnpm test` runs the server and database tests on the Node.js test runner.
`pnpm test:components` runs the component tests in `tests/components/` with
[Vitest Browser Mode](https://vitest.dev/guide/browser/) in headless Chromium.
Install the browser once before the first run, and again when the Playwright
version changes:

```bash
pnpm exec playwright install --only-shell chromium
```

`pnpm test:smoke` starts the production build with temporary data and checks
sign-in, the file list, downloads and the health probes in the same browser.
Run `pnpm build` first. To test a Docker image instead, set `HTSM_SMOKE_IMAGE`:

```bash
docker build --target runner -t hts-manager:smoke .
HTSM_SMOKE_IMAGE=hts-manager:smoke pnpm test:smoke
```
