/**
 * Response for the Kubernetes probe routes. The Ingress exposes these paths
 * publicly, so the body contains no versions, paths or error text.
 */
export function probeResponse(status: 200 | 503): Response {
  return new Response(status === 200 ? 'ok' : 'unavailable', {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}
