/**
 * Helpers for the JSON HTTP API under `/api`. API clients send the shared PIN
 * as `Authorization: Bearer <HTSM_PIN>`. The API does not use the session
 * cookie, so the server functions' `authMiddleware` does not apply here.
 */
import { z } from 'zod'
import { checkPin } from './auth'

/** An error with an HTTP status, sent to the client as `{ error }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** Return the token from an `Authorization: Bearer <token>` header, if any. */
export function getBearerToken(request: Request): string | undefined {
  const header = request.headers.get('authorization')
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i)
  return match?.[1]
}

/** True if the request carries the correct PIN as a Bearer token. */
export function hasValidApiPin(request: Request): boolean {
  const token = getBearerToken(request)
  return token !== undefined && checkPin(token)
}

/** JSON response that clients and proxies must not cache. */
export function createJsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  })
}

/** The parts of a server-route handler context that API handlers use. */
export type ApiHandlerContext = {
  request: Request
  params: Record<string, string>
}

/**
 * Wrap an API handler. The wrapper checks the PIN, sends the handler's result
 * as JSON with status 200, and turns `ApiError` and `ZodError` into JSON error
 * responses.
 */
export function createApiHandler(
  handler: (ctx: ApiHandlerContext) => unknown,
): (ctx: ApiHandlerContext) => Promise<Response> {
  return async (ctx) => {
    if (!hasValidApiPin(ctx.request)) {
      return createJsonResponse(
        401,
        { error: 'Unauthorized' },
        { 'www-authenticate': 'Bearer' },
      )
    }

    try {
      return createJsonResponse(200, await handler(ctx))
    } catch (err) {
      if (err instanceof ApiError) {
        return createJsonResponse(err.status, { error: err.message })
      }
      if (err instanceof z.ZodError) {
        return createJsonResponse(400, {
          error: 'Invalid request',
          issues: err.issues,
        })
      }
      throw err
    }
  }
}

/** Positive integer id from a path parameter. */
export const idParam = z.coerce.number().int().positive()

/** Boolean query parameter: exactly `true` or `false`. */
export const booleanParam = z.stringbool({ truthy: ['true'], falsy: ['false'] })
