/**
 * Smoke test for the built app. Runs `.output/`, or the Docker image named in
 * `HTSM_SMOKE_IMAGE`, against a temporary run folder and database.
 */
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { chromium, type Browser, type Request } from 'playwright'

const PIN = 'smoke-pin'
const FASTQ_NAME = 'Smoke_S1_L001_R1_001.fastq.gz'
const FASTQ_BYTES = gzipSync('@read1\nACGT\n+\nIIII\n')
const SERVER_ENTRY = fileURLToPath(
  new URL('../../.output/server/index.mjs', import.meta.url),
)

const image = process.env.HTSM_SMOKE_IMAGE

type Server = {
  hasExited: () => boolean
  getOutput: () => string
  stop: () => Promise<void>
}

async function waitUntil(
  check: () => Promise<boolean>,
  describeFailure: () => string,
): Promise<void> {
  const deadline = Date.now() + 20_000
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(describeFailure())
    await delay(50)
  }
}

async function getFreePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve, reject) => {
    probe.once('error', reject).listen(0, '127.0.0.1', resolve)
  })
  const { port } = probe.address() as AddressInfo
  await new Promise((resolve) => probe.close(resolve))
  return port
}

/** Start the server with only the variables below, so no real config leaks in. */
function startServer(dir: string, port: number): Server {
  const runsPath = join(dir, 'runs')
  const env = {
    NODE_ENV: 'production',
    HTSM_PIN: PIN,
    HTSM_SESSION_SECRET: 'smoke-session-secret',
    HTSM_SECURE: 'false',
    HTSM_DB_PATH: image ? '/state/smoke.db' : join(dir, 'smoke.db'),
    HTSM_SCAN_PATH: image ? '/runs' : runsPath,
    VT_UPLOAD_URL: 'http://127.0.0.1:9/uploads',
  }
  const container = `htsm-smoke-${randomUUID()}`

  // The container runs as root. A tmpfs database leaves no root-owned files in
  // the temporary directory, which would make its removal fail.
  const child = image
    ? spawn('docker', [
        ...['run', '--rm', '--init', '--pull=never', '--name', container],
        ...['--publish', `127.0.0.1:${port}:3000`, '--tmpfs', '/state'],
        ...['--volume', `${runsPath}:/runs:ro`],
        ...Object.entries(env).flatMap(([k, v]) => ['--env', `${k}=${v}`]),
        image,
      ])
    : spawn(process.execPath, [SERVER_ENTRY], {
        cwd: dir,
        env: { ...env, HOST: '127.0.0.1', PORT: String(port) },
      })

  let output = ''
  let exited = false
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  const closed = new Promise<void>((resolve) => {
    child.on('error', (error) => (output += error.message))
    child.on('close', () => {
      exited = true
      resolve()
    })
  })

  return {
    hasExited: () => exited,
    getOutput: () => output,
    async stop() {
      if (exited) return
      if (image) {
        await promisify(execFile)('docker', ['rm', '--force', container])
      } else {
        child.kill('SIGKILL')
      }
      await closed
    },
  }
}

async function waitUntilReady(server: Server, baseUrl: string): Promise<void> {
  await waitUntil(
    async () => {
      if (server.hasExited()) {
        throw new Error(`Server exited during startup:\n${server.getOutput()}`)
      }
      const response = await fetch(`${baseUrl}/readyz`, {
        signal: AbortSignal.timeout(1_000),
      }).catch(() => null)
      return response?.status === 200
    },
    () => `Server was not ready in time:\n${server.getOutput()}`,
  )
}

test('built app', { timeout: 90_000 }, async (t) => {
  assert.ok(
    image || existsSync(SERVER_ENTRY),
    `${SERVER_ENTRY} does not exist. Run \`pnpm build\` first.`,
  )

  const dir = await mkdtemp(join(tmpdir(), 'htsm-smoke-'))
  let server: Server | undefined
  let browser: Browser | undefined
  t.after(async () => {
    await Promise.allSettled([browser?.close()])
    try {
      await server?.stop()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  const runPath = join(dir, 'runs', '230615_A00123_0456_BHGV7DSX3')
  await mkdir(runPath, { recursive: true })
  await writeFile(join(runPath, FASTQ_NAME), FASTQ_BYTES)

  const port = await getFreePort()
  const baseUrl = `http://127.0.0.1:${port}`
  server = startServer(dir, port)
  await waitUntilReady(server, baseUrl)

  browser = await chromium.launch()
  const context = await browser.newContext({ baseURL: baseUrl })
  await context.route(
    (url) => url.origin !== baseUrl,
    (route) => route.abort(),
  )
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)

  const serverFnRequests: Request[] = []
  page.on('request', (request) => {
    if (request.headers()['x-tsr-serverfn']) serverFnRequests.push(request)
  })

  async function submitPin(pin: string): Promise<void> {
    const input = page.getByLabel('Enter access PIN')
    const button = page.getByRole('button', { name: 'Sign in' })
    // React ignores input that arrives before hydration, so repeat until the
    // button, which needs a PIN in React state, is enabled.
    await waitUntil(
      async () => {
        await input.fill('')
        await input.fill(pin)
        return button.isEnabled()
      },
      () => 'The sign-in button stayed disabled',
    )
    await button.click()
  }

  async function getSessionCookie(): Promise<string | undefined> {
    const cookies = await context.cookies()
    const session = cookies.find(({ name }) => name === 'htsm_session')
    return session && `${session.name}=${session.value}`
  }

  await t.test('answers health probes', async () => {
    for (const path of ['/livez', '/readyz']) {
      assert.equal((await fetch(baseUrl + path)).status, 200, path)
    }
  })

  await t.test('sends a visitor without a session to login', async () => {
    await page.goto('/files')
    await page.waitForURL('/login')
  })

  await t.test('rejects a wrong PIN', async () => {
    await submitPin('wrong-pin')
    await page.getByText('Incorrect PIN.').waitFor()
    assert.equal(new URL(page.url()).pathname, '/login')
    assert.equal(await getSessionCookie(), undefined)
  })

  const row = page.getByRole('row').filter({ hasText: FASTQ_NAME })

  await t.test('signs in and lists the scanned file', async () => {
    serverFnRequests.length = 0
    await submitPin(PIN)
    await page.waitForURL((url) => url.pathname !== '/login')
    assert.ok(await getSessionCookie())
    await page.goto('/files')
    await row.waitFor({ timeout: 20_000 })
    // The top bar shows this after it receives the status.
    await page.getByText('Last scan:').waitFor()
  })

  await t.test('gates server functions', async () => {
    const cookie = await getSessionCookie()
    assert.ok(cookie)

    async function replay(request: Request, withSession: boolean) {
      const { cookie: _, host: __, ...headers } = await request.allHeaders()
      const response = await fetch(request.url(), {
        headers: withSession ? { ...headers, cookie: cookie! } : headers,
      })
      return { status: response.status, body: await response.text() }
    }

    const requests = new Map(
      serverFnRequests
        .filter((request) => request.method() === 'GET')
        .map((request) => [request.url(), request]),
    )
    // Function ids are hashes, so find each function by the data it returns.
    const markers = { listFiles: FASTQ_NAME, getStatus: 'lastResult' }
    const gated = new Map<string, Request>()
    for (const request of requests.values()) {
      const { body } = await replay(request, true)
      for (const [name, marker] of Object.entries(markers)) {
        if (body.includes(marker)) gated.set(name, request)
      }
    }
    assert.deepEqual([...gated.keys()].sort(), Object.keys(markers).sort())

    for (const [name, request] of gated) {
      const { status, body } = await replay(request, false)
      // Start sends a server function redirect as JSON for the client router.
      assert.equal(status, 200, `${name}: ${body}`)
      const redirect = JSON.parse(body)
      assert.equal(redirect.isSerializedRedirect, true, `${name}: ${body}`)
      assert.equal(redirect.to, '/login', name)
      for (const marker of Object.values(markers)) {
        assert.ok(!body.includes(marker), `${name} returned data`)
      }
    }
  })

  await t.test('downloads the file only with a session', async () => {
    const href = await row.getByRole('link', { name: 'Download' }).getAttribute('href')
    const cookie = await getSessionCookie()
    assert.ok(href && cookie)

    const response = await fetch(baseUrl + href, { headers: { cookie } })
    assert.equal(response.status, 200)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), FASTQ_BYTES)

    assert.equal((await fetch(baseUrl + href)).status, 401)
  })
})
