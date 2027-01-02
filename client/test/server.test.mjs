// The API function, called the way Vercel calls it: a Request in, a Response out. No network.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import app from '../api/index.js'
import { createApp } from '../server/app.mjs'
import { createRateLimiter } from '../server/rate-limit.mjs'
import { ERROR_CODES } from '../scripts/lib/openapi.mjs'
import { PROTOCOL_VERSIONS, RATE_LIMIT } from '../scripts/lib/server-docs.mjs'

const unlimited = createApp({ limiter: () => ({ allowed: true, remaining: 1, resetSeconds: 1 }) })
const call = (path, init) => unlimited(new Request(`https://ai-know.org${path}`, init))
const getJson = async (path) => (await call(path)).json()

const rpc = async (path, method, params, headers = {}) => {
  const response = await call(path, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  return { status: response.status, ...(await response.json()) }
}
const tool = async (path, name, args) => (await rpc(path, 'tools/call', { name, arguments: args })).result

test('the Vercel entry point answers', async () => {
  const response = await app.fetch(new Request('https://ai-know.org/api/v1/sections'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('ratelimit-policy'), `"default";q=${RATE_LIMIT.requests};w=${RATE_LIMIT.seconds}`)
  assert.match(response.headers.get('vercel-cdn-cache-control'), /max-age=\d+/)
})

for (const name of ['concepts', 'tools', 'news']) {
  test(`${name}: following pagination.next returns every record once`, async () => {
    const ids = []
    let path = `/api/v1/${name}?limit=7`
    let total
    while (path) {
      const { data, pagination } = await getJson(path)
      assert.ok(data.length <= 7)
      ids.push(...data.map((record) => record.id))
      total = pagination.total
      path = pagination.next?.replace('https://ai-know.org', '')
    }
    assert.equal(ids.length, total)
    assert.equal(new Set(ids).size, total)
    const { data } = await getJson(`/api/v1/${name}/${ids.at(-1)}`)
    assert.equal(data.id, ids.at(-1))
    assert.ok(data.description.length > 0)
  })
}

test('search matches whole words from their start and ranks names first', async () => {
  const { data } = await getJson('/api/v1/concepts?q=rag')
  assert.match(data[0].name, /^RAG/)
  assert.ok(data.length < 10, 'substring matches such as "leverage" leaked in')
  const next = (await getJson('/api/v1/tools?q=ai&section=graphics&limit=1')).pagination.next
  assert.match(next, /q=ai&section=graphics&limit=1&cursor=1$/)
  assert.deepEqual((await getJson('/api/v1/tools?q=zzzzqq')).data, [])
  assert.equal((await call('/api/v1/tools?q=%5B(*')).status, 200)
})

test('errors are JSON with a documented code', async () => {
  const cases = [
    ['/api/v1/concepts/nope', 404, 'NOT_FOUND'],
    ['/api', 404, 'NOT_FOUND'],
    ['/api/v2/concepts', 404, 'NOT_FOUND'],
    ['/api/v1/constructor', 404, 'NOT_FOUND'],
    ['/api/v1/concepts?limit=0', 400, 'BAD_REQUEST'],
    ['/api/v1/concepts?cursor=-1', 400, 'BAD_REQUEST'],
    ['/api/v1/concepts?section=graphics', 400, 'BAD_REQUEST'],
  ]
  for (const [path, status, code] of cases) {
    const response = await call(path)
    assert.equal(response.status, status, path)
    assert.match(response.headers.get('content-type'), /^application\/json/)
    const { error } = await response.json()
    assert.equal(error.code, code)
    assert.equal(error.status, status)
    assert.ok(ERROR_CODES.includes(error.code) && error.message)
  }
  const post = await call('/api/v1/tools', { method: 'POST', body: '{}' })
  assert.equal(post.status, 405)
  assert.match(post.headers.get('allow'), /GET/)
})

test('a caller over the limit gets 429 with Retry-After, others do not', async () => {
  let clock = 0
  const limited = createApp({ limiter: createRateLimiter({ requests: 2, seconds: 60 }, () => clock) })
  const from = (address) => limited(new Request('https://ai-know.org/api/v1/sections', { headers: { 'x-real-ip': address } }))
  assert.equal((await from('1.1.1.1')).status, 200)
  assert.equal((await from('1.1.1.1')).status, 200)
  const blocked = await from('1.1.1.1')
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get('retry-after'), '60')
  assert.equal((await blocked.json()).error.code, 'RATE_LIMITED')
  assert.equal((await from('2.2.2.2')).status, 200)
  clock = 60_000
  assert.equal((await from('1.1.1.1')).status, 200)
})

test('an unknown page asked for as markdown gets a markdown 404', async () => {
  const response = await call('/no/such/page', { headers: { accept: 'text/markdown' } })
  assert.equal(response.status, 404)
  assert.match(response.headers.get('content-type'), /^text\/markdown/)
  assert.match(response.headers.get('vary'), /Accept/)
  assert.match(await response.text(), /llms\.txt/)
})

for (const path of ['/api/mcp', '/api/mcp/docs']) {
  test(`${path}: initialize, list and describe`, async () => {
    const { result } = await rpc(path, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    assert.equal(result.protocolVersion, '2025-06-18')
    assert.ok(result.instructions.length > 100 && result.serverInfo.version)
    const newer = await rpc(path, 'initialize', { protocolVersion: '2099-01-01' })
    assert.equal(newer.result.protocolVersion, PROTOCOL_VERSIONS[0])

    const { tools } = (await rpc(path, 'tools/list')).result
    for (const t of tools) {
      assert.ok(t.description.length >= 60, t.name)
      assert.equal(t.inputSchema.type, 'object')
      assert.equal(t.outputSchema.type, 'object')
      assert.equal(t.annotations.readOnlyHint, true)
      for (const property of Object.values(t.inputSchema.properties)) assert.ok(property.description)
      assert.ok(!('run' in t))
    }
    const { resources } = (await rpc(path, 'resources/list')).result
    for (const { uri, mimeType } of resources) {
      const [content] = (await rpc(path, 'resources/read', { uri })).result.contents
      assert.equal(content.mimeType, mimeType)
      assert.ok(content.text.length > 200, uri)
    }
  })
}

test('the knowledge tools return structured records', async () => {
  const found = await tool('/api/mcp', 'search_ai_knowledge', { query: 'transfer learning', limit: 1 })
  const [hit] = found.structuredContent.results
  assert.equal(hit.id, 'transfer-learning')
  assert.deepEqual(JSON.parse(found.content[0].text), found.structuredContent)
  const read = await tool('/api/mcp', 'get_ai_record', { collection: 'concepts', id: hit.id })
  assert.equal(read.structuredContent.record.name, 'Transfer Learning')
  assert.match((await tool('/api/mcp', 'get_site_page', { page: 'ai-basics' })).structuredContent.markdown, /^# /)
  assert.ok((await tool('/api/mcp', 'list_ai_sections', {})).structuredContent.sections.length > 10)
})

test('the docs tools find the section that answers', async () => {
  const { sections } = (await tool('/api/mcp/docs', 'search_docs', { query: 'how does pagination work' })).structuredContent
  assert.equal(sections[0].heading, 'Pagination')
  const doc = (await tool('/api/mcp/docs', 'get_doc', { doc: 'openapi.json' })).structuredContent
  assert.equal(JSON.parse(doc.text).openapi, '3.1.0')
})

test('bad arguments are tool errors the model can read', async () => {
  const cases = [{}, { query: '' }, { query: 5 }, { query: 'x', limit: 99 }, { query: 'x', collection: 'nope' }, { query: 'x', constructor: 1 }, []]
  for (const args of cases) {
    const result = await tool('/api/mcp', 'search_ai_knowledge', args)
    assert.equal(result.isError, true, JSON.stringify(args))
    assert.match(result.content[0].text, /Invalid arguments/)
  }
  assert.equal((await tool('/api/mcp', 'get_ai_record', { collection: 'tools', id: 'nope' })).isError, true)
})

test('protocol errors use JSON-RPC codes', async () => {
  assert.equal((await rpc('/api/mcp', 'tools/call', { name: 'nope' })).error.code, -32602)
  assert.equal((await rpc('/api/mcp', 'nope')).error.code, -32601)
  assert.equal((await rpc('/api/mcp', 'resources/read', { uri: 'x' })).error.code, -32002)
  const wrongVersion = await rpc('/api/mcp', 'tools/list', {}, { 'mcp-protocol-version': '1999-01-01' })
  assert.equal(wrongVersion.status, 400)

  const post = (body) => call('/api/mcp', { method: 'POST', body })
  const broken = await post('{')
  assert.equal(broken.status, 400)
  assert.equal((await broken.json()).error.code, -32700)
  const notification = await post('{"jsonrpc":"2.0","method":"notifications/initialized"}')
  assert.equal(notification.status, 202)
  assert.equal(await notification.text(), '')
  const batch = await post('[{"jsonrpc":"2.0","id":1,"method":"ping"},{"jsonrpc":"2.0","method":"notifications/x"}]')
  assert.equal((await batch.json()).length, 1)
  assert.equal((await call('/api/mcp')).status, 405)
})
