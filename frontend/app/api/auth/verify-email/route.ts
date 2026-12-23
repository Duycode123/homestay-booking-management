// Mail links often open in a new browser context. Pair a fresh Spring token
// with its own cookie, never with a visitor's login or refresh cookies.
const backend = process.env.BACKEND_API_URL || 'http://localhost:8080'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json'
    || request.headers.get('sec-fetch-site') === 'cross-site') {
    return new Response(null, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  if (typeof body?.token !== 'string' || !uuid.test(body.token)) {
    return new Response(null, { status: 400 })
  }
  const options = { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45000) } as const
  try {
    const csrf = await fetch(`${backend}/api/auth/csrf`, options)
    if (!csrf.ok) throw new Error()
    const { token, headerName } = await csrf.json()
    const cookie = csrf.headers.getSetCookie()
      .find(value => value.startsWith('HOMESTAY-XSRF-TOKEN='))?.split(';')[0]
    if (!cookie || !token || headerName !== 'X-XSRF-TOKEN') throw new Error()
    const response = await fetch(`${backend}/api/auth/verify-email`, {
      ...options,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ token: body.token }),
    })
    if (response.status === 200 && response.headers.get('content-type')?.includes('application/json')) {
      return Response.json({ verified: true })
    }
    return new Response(null, { status: [400, 409, 410, 422].includes(response.status) ? 400 : 503 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
