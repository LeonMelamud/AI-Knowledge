// The API function: one fetch handler for the query API, the two MCP servers and the
// markdown 404. Everything else on the site is a static file and never reaches it.
import './server-flag.mjs'
import { BASE_URL } from '../scripts/lib/content.mjs'
import { API_BASE, COLLECTIONS, MAX_LIMIT, PAGE_SIZE, getRecord, search, sections } from '../scripts/lib/api.mjs'
import { RATE_LIMIT, notFoundMd, serverCards } from '../scripts/lib/server-docs.mjs'
import { handleMcp, servers } from './mcp.mjs'
import { createRateLimiter } from './rate-limit.mjs'

const POLICY = `"default";q=${RATE_LIMIT.requests};w=${RATE_LIMIT.seconds}`

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'RateLimit, RateLimit-Policy, Retry-After',
}

// The content changes only with a deployment, and a deployment starts with an empty CDN
// cache, so the CDN may keep an answer for a day. Repeated queries never run the function.
const CACHED = { 'Cache-Control': 'public, max-age=300', 'Vercel-CDN-Cache-Control': 'max-age=86400' }

class ApiError extends Error {
  constructor(status, code, message, hint, headers = {}) {
    super(message)
    Object.assign(this, { status, code, hint, headers })
  }
}

const json = (body, { status = 200, headers = CACHED } = {}) => Response.json(body, { status, headers })

const errorBody = ({ status, code, message, hint }) => ({
  error: { code, message, status, ...(hint ? { hint } : {}), documentation: `${BASE_URL}developers/` },
})

const badRequest = (message) => new ApiError(400, 'BAD_REQUEST', message)

function integer(params, name, fallback, min, max) {
  const raw = params.get(name)
  if (raw === null) return fallback
  const value = /^\d+$/.test(raw) ? Number(raw) : NaN
  if (!(value >= min && value <= max)) throw badRequest(`"${name}" must be a whole number from ${min} to ${max}.`)
  return value
}

function listRecords(name, url) {
  const params = url.searchParams
  const q = (params.get('q') ?? '').trim()
  if (q.length > 200) throw badRequest('"q" must be at most 200 characters.')
  const section = params.get('section') || undefined
  if (section && !sections.some((s) => s.collection === name && s.id === section)) {
    throw badRequest(`There is no section "${section}" in ${name}. Sections: ${API_BASE}/sections`)
  }
  const limit = integer(params, 'limit', PAGE_SIZE, 1, MAX_LIMIT)
  const start = integer(params, 'cursor', 0, 0, 1_000_000)

  const all = search([name], q, { section })
  const end = start + limit
  const hasNext = end < all.length
  let next = null
  if (hasNext) {
    const query = new URLSearchParams({ ...(q && { q }), ...(section && { section }), limit, cursor: end })
    next = `${API_BASE}/${name}?${query}`
  }
  return { data: all.slice(start, end), pagination: { limit, total: all.length, hasNext, nextCursor: hasNext ? String(end) : null, next } }
}

function api(request, url, segments) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', `${request.method} is not supported: the API is read-only.`, 'Use GET.', { Allow: 'GET, HEAD, OPTIONS' })
  }
  const [version, name, id, ...rest] = segments
  if (version === 'v1' && !rest.length) {
    if (name === 'sections' && !id) return json({ data: sections })
    if (COLLECTIONS.includes(name)) {
      if (!id) return json(listRecords(name, url))
      const record = getRecord(name, id)
      if (record) return json({ data: record })
      throw new ApiError(404, 'NOT_FOUND', `No record "${id}" in ${name}.`, `List valid ids at ${API_BASE}/${name}`)
    }
  }
  throw new ApiError(404, 'NOT_FOUND', 'There is no such endpoint.', `Endpoints: ${BASE_URL}openapi.json`)
}

const MCP = { mcp: 'knowledge', 'mcp/docs': 'docs' }

const isApi = (request) => /^\/api(\/|$)/.test(new URL(request.url).pathname)

async function route(request, limiter) {
  const url = new URL(request.url)
  const segments = url.pathname.split('/').filter(Boolean)

  // vercel.json sends only unknown paths that asked for markdown here.
  if (!isApi(request)) {
    return new Response(notFoundMd, {
      status: 404,
      headers: { 'Content-Type': 'text/markdown; charset=utf-8', Vary: 'Accept, User-Agent', 'Cache-Control': 'public, max-age=300' },
    })
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Max-Age': '86400' } })

  const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const { allowed, remaining, resetSeconds } = limiter(address)
  if (!allowed) {
    throw new ApiError(429, 'RATE_LIMITED', `More than ${RATE_LIMIT.requests} requests in a minute.`, `Wait ${resetSeconds} seconds, or read the static files, which have no limit.`, {
      'Retry-After': String(resetSeconds),
    })
  }

  const path = segments.slice(1).join('/')
  const card = /^(mcp(?:\/docs)?)\/server-card$/.exec(path)
  if (card) return json(serverCards[MCP[card[1]]])
  if (Object.hasOwn(MCP, path)) {
    const response = await handleMcp(servers[MCP[path]], request)
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('RateLimit', `"default";r=${remaining};t=${resetSeconds}`)
    return response
  }
  return api(request, url, segments.slice(1))
}

export function createApp({ limiter = createRateLimiter(RATE_LIMIT) } = {}) {
  return async function handle(request) {
    let response
    try {
      response = await route(request, limiter)
    } catch (thrown) {
      let error = thrown
      if (!(thrown instanceof ApiError)) {
        console.error(thrown)
        error = new ApiError(500, 'INTERNAL_ERROR', 'Something broke on our side.', 'Try again in a minute.')
      }
      response = json(errorBody(error), { status: error.status, headers: { 'Cache-Control': 'no-store', ...error.headers } })
    }
    for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value)
    if (isApi(request)) response.headers.set('RateLimit-Policy', POLICY)
    return response
  }
}

export const handle = createApp()
