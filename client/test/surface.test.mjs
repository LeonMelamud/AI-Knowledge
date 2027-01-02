// The machine surface in both variants. Each one is generated into a temporary folder
// by the real script, so what is tested is what would ship.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { CLIENT_DIR, HOME_TITLE, routes } from '../scripts/lib/content.mjs'
import { RATE_LIMIT, serverCards } from '../scripts/lib/server-docs.mjs'

const SITE = 'https://ai-know.org/'
const client = (file) => readFileSync(path.join(CLIENT_DIR, file), 'utf8')

const folders = []
function generate(flag) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ai-know-surface-'))
  folders.push(dir)
  cpSync(path.join(CLIENT_DIR, 'public'), dir, { recursive: true, filter: (from) => !/\/(images|video|fonts)$/.test(from) })
  execFileSync('node', ['scripts/agent-surface.mjs'], { cwd: CLIENT_DIR, env: { ...process.env, DIST_DIR: dir, VITE_SERVER_SURFACE: flag } })
  return { dir, has: (f) => existsSync(path.join(dir, f)), text: (f) => readFileSync(path.join(dir, f), 'utf8'), json: (f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) }
}
const pages = generate('0') // GitHub Pages
const server = generate('1') // Vercel
after(() => folders.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

test('the Pages build never mentions what Pages cannot serve', () => {
  const serverOnly = /ai-know\.org\/api\/mcp|RATE_LIMITED|RateLimit|requests a minute|application\/mcp-server-card|\/api\/v1\/\w+\?/
  for (const entry of readdirSync(pages.dir, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name)
    // News items are articles about the world, not statements about this site.
    if (!entry.isFile() || file.includes('/api/v1/news/')) continue
    assert.doesNotMatch(readFileSync(file, 'utf8'), serverOnly, file)
  }
  for (const f of ['.well-known/mcp.json', '.well-known/mcp/server-card.json', '.well-known/oauth-protected-resource']) {
    assert.equal(pages.has(f), false, f)
    assert.equal(server.has(f), true, f)
  }
})

test('the Vercel build announces the MCP server and states the real limit', () => {
  for (const f of ['llms.txt', 'skills/ai-know-lookup/SKILL.md', 'api/llms.txt', 'developers.md', '.well-known/mcp.json']) {
    assert.match(server.text(f), /ai-know\.org\/api\/mcp/, f)
  }
  const claims = ['llms.txt', 'skills/ai-know-lookup/SKILL.md', 'api/llms.txt', 'developers.md', 'pricing.md', 'auth.md', 'openapi.json']
  for (const f of claims) assert.ok(server.text(f).includes(`${RATE_LIMIT.requests} `), `${f} does not state the limit of ${RATE_LIMIT.requests}`)
  for (const lang of ['en', 'he']) {
    assert.ok(JSON.parse(client('data/server_surface.json')).ui[lang].devLimitsTextServer.includes(` ${RATE_LIMIT.requests} `))
  }
  const prm = server.json('.well-known/oauth-protected-resource')
  assert.equal(prm.resource, 'https://ai-know.org')
  assert.deepEqual(prm.bearer_methods_supported, [])
  assert.equal('authorization_servers' in prm, false)
  for (const card of Object.values(serverCards)) assert.ok(card.description.length <= 100)
})

for (const [name, build] of [['Pages', pages], ['Vercel', server]]) {
  test(`${name}: ard.json is a valid catalog of files that exist`, () => {
    const ard = build.json('.well-known/ard.json')
    assert.equal(ard.specVersion, '0.9')
    const ids = ard.entries.map((e) => e.identifier)
    assert.equal(new Set(ids).size, ids.length)
    for (const e of ard.entries) {
      assert.match(e.identifier, /^urn:air:ai-know\.org:/)
      assert.ok(e.displayName && e.type && e.url)
      assert.ok(e.representativeQueries.length >= 2 && e.representativeQueries.length <= 5)
      assert.equal(e.trustManifest.identity, 'https://ai-know.org')
      assert.equal(e.trustManifests[0].contributor, 'did:web:ai-know.org')
      // sitemap.xml comes from prerender.mjs, which this test does not run.
      if (e.url.startsWith(SITE) && !e.url.endsWith('sitemap.xml')) assert.ok(build.has(e.url.slice(SITE.length)), e.url)
    }
  })

  test(`${name}: openapi.json is complete`, () => {
    const spec = build.json('openapi.json')
    for (const [, ref] of JSON.stringify(spec).matchAll(/"\$ref":"([^"]+)"/g)) {
      assert.ok(ref.slice(2).split('/').reduce((node, key) => node?.[key], spec), `dangling ${ref}`)
    }
    const ids = []
    for (const [route, { get }] of Object.entries(spec.paths)) {
      ids.push(get.operationId)
      assert.ok(get.summary && get.description, route)
      const inPath = [...route.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
      assert.deepEqual((get.parameters ?? []).filter((p) => p.in === 'path').map((p) => p.name), inPath, route)
      for (const p of get.parameters ?? []) assert.ok(p.description && p.schema.type, `${route} ${p.name}`)
    }
    assert.equal(new Set(ids).size, ids.length)
    assert.ok(Object.keys(spec.paths).some((route) => route.startsWith('/api/v1/')))
    assert.ok('nextCursor' in spec.components.schemas.Pagination.properties)
  })
}

test('only the Vercel spec promises JSON errors', () => {
  const error = '#/components/schemas/Error'
  assert.equal(JSON.stringify(pages.json('openapi.json')).includes(error), false)
  const { components } = server.json('openapi.json')
  for (const name of ['BadRequest', 'NotFound', 'RateLimited', 'InternalError']) {
    assert.equal(components.responses[name].content['application/json'].schema.$ref, error)
  }
})

test('every list page and record in the Pages spec is a file with the documented fields', () => {
  const spec = pages.json('openapi.json')
  const check = (schema, value, where) => {
    if (schema.$ref) return check(schema.$ref.slice(2).split('/').reduce((n, k) => n[k], spec), value, where)
    const types = [schema.type].flat()
    const type = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value
    assert.ok(types.includes(type), `${where}: ${type} is not ${types}`)
    if (type === 'array') value.forEach((item, i) => check(schema.items, item, `${where}[${i}]`))
    if (type === 'object') {
      for (const key of schema.required ?? []) assert.ok(key in value, `${where}.${key} is missing`)
      for (const [key, item] of Object.entries(value)) {
        assert.ok(schema.properties[key], `${where}.${key} is not documented`)
        check(schema.properties[key], item, `${where}.${key}`)
      }
    }
  }
  const schemaOf = (route) => spec.paths[route].get.responses[200].content['application/json'].schema
  for (const name of ['concepts', 'tools', 'news']) {
    const { maximum } = spec.paths[`/api/v1/${name}/page/{page}.json`].get.parameters[0].schema
    for (let page = 1; page <= maximum; page++) {
      const body = pages.json(`api/v1/${name}/page/${page}.json`)
      check(schemaOf(`/api/v1/${name}/page/{page}.json`), body, `${name} page ${page}`)
      for (const { id } of body.data) check(schemaOf(`/api/v1/${name}/{id}.json`), pages.json(`api/v1/${name}/${id}.json`), `${name}/${id}`)
    }
  }
  check(schemaOf('/api/v1/sections.json'), pages.json('api/v1/sections.json'), 'sections')
  check(schemaOf('/data/rss.json'), pages.json('data/rss.json'), 'rss')
})

test('copies that have to stay equal are equal', () => {
  const vercel = JSON.parse(client('vercel.json'))
  const negotiated = vercel.routes.filter((r) => r.src !== '^/$')
  assert.equal(negotiated.length, 3)
  for (const { src } of negotiated) {
    assert.deepEqual(/\(([^)]+)\)/.exec(src)[1].split('|').sort(), routes.map((r) => r.path).sort(), 'page list in vercel.json')
  }
  assert.ok(client('src/lib/usePageMeta.ts').includes(`'${HOME_TITLE}'`))
  assert.ok(client('index.html').includes(`<title>${HOME_TITLE}</title>`))
  const { ui } = JSON.parse(client('data/server_surface.json'))
  assert.deepEqual(Object.keys(ui.en), Object.keys(ui.he))
  for (const key of Object.keys(JSON.parse(client('data/ui_translations_en.json')))) {
    assert.ok(key in JSON.parse(client('data/ui_translations_he.json')), `${key} has no Hebrew`)
  }
})

test('markdown is chosen only when it is wanted more than HTML', () => {
  const accept = new RegExp(JSON.parse(client('vercel.json')).routes[0].has[0].value)
  for (const yes of ['text/markdown', 'text/markdown, text/html;q=0.9, */*']) assert.match(yes, accept)
  for (const no of ['text/html,application/xhtml+xml,*/*;q=0.8', 'text/html, text/markdown;q=0.5', '*/*']) assert.doesNotMatch(no, accept)
})
