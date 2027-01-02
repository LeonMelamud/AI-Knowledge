// Two MCP servers over stateless Streamable HTTP (JSON-RPC 2.0, one JSON answer per POST):
// `knowledge` searches the site's content, `docs` answers questions about the API itself.
// Every tool only reads. Written by hand rather than with the SDK so that the Pages build
// gains no dependency; test/server.test.mjs covers the protocol.
import './server-flag.mjs'
import { BASE_URL, SITE_NAME, allRoutes, stats } from '../scripts/lib/content.mjs'
import { COLLECTIONS, getRecord, search, sections } from '../scripts/lib/api.mjs'
import { agentInstructionsMd, apiLlmsTxt, authMd, pricingMd } from '../scripts/lib/agent-docs.mjs'
import { openApi } from '../scripts/lib/openapi.mjs'
import { PROTOCOL_VERSIONS, SERVER_VERSION } from '../scripts/lib/server-docs.mjs'

const MAX_BATCH = 20

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const string = (description, extra = {}) => ({ type: 'string', description, ...extra })
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required })
const input = (properties, required) => ({ ...object(properties, required), additionalProperties: false })
const list = (items) => ({ type: 'array', items })

/** Thrown by a tool when the arguments are well-formed but match nothing. */
class ToolError extends Error {}

const pages = new Map(allRoutes.map((route) => [route.path || 'index', route]))
const pageUrl = (route) => `${BASE_URL}${route.path ? `${route.path}/` : ''}`

const recordOutput = object(
  {
    id: string('Pass to get_ai_record.'),
    type: string('concept, tool or news.'),
    name: string('Name or headline.'),
    summary: string('Plain text, up to about 300 characters.'),
    url: string('The page to cite.'),
  },
  ['id', 'type', 'name', 'summary', 'url'],
)

const knowledge = {
  info: { name: 'ai-know', title: SITE_NAME, version: SERVER_VERSION },
  instructions:
    `${SITE_NAME} (ai-know.org) is a free AI knowledge base: ${stats.concepts} AI concepts explained in plain language, ` +
    `${stats.tools} curated AI tools and a weekly AI news digest. Start with search_ai_knowledge, then read a result in full with ` +
    'get_ai_record. Use list_ai_sections to browse, and get_site_page for a whole page as markdown. Everything is read-only, in ' +
    'English, and needs no sign-in. Cite the url of a record. It is a secondary source: check a vendor\'s current features and ' +
    'prices on the website given in the tool record.',
  tools: [
    {
      name: 'search_ai_knowledge',
      title: 'Search AI concepts, tools and news',
      description:
        'Find AI concepts, AI tools or AI news items by keyword. Use it to define an AI term, shortlist tools for a job or see what ' +
        'happened in AI. Returns the best matches with a short summary, an id for get_ai_record and the page to cite.',
      inputSchema: input(
        {
          query: string('Words to look for, for example "transfer learning" or "image". A match contains all of them.', { minLength: 1, maxLength: 200 }),
          collection: string('Search only this collection. Leave out to search all three.', { enum: COLLECTIONS }),
          limit: { type: 'integer', minimum: 1, maximum: 20, default: 10, description: 'Results to return.' },
        },
        ['query'],
      ),
      outputSchema: object({ total: { type: 'integer', description: 'Matches found, before the limit.' }, results: list(recordOutput) }),
      run({ query, collection, limit = 10 }) {
        const results = search(collection ? [collection] : COLLECTIONS, query)
        return { total: results.length, results: results.slice(0, limit) }
      },
    },
    {
      name: 'get_ai_record',
      title: 'Read one record in full',
      description:
        'Read one AI concept, AI tool or news item in full: the whole explanation, common questions, vendor website or news sources. ' +
        'Use it after search_ai_knowledge, with the type and id of a result.',
      inputSchema: input({
        collection: string('Where the record is: concepts, tools or news.', { enum: COLLECTIONS }),
        id: string('The id from search_ai_knowledge, for example "transfer-learning".', { minLength: 1, maxLength: 200 }),
      }),
      outputSchema: object({ record: recordOutput }),
      run({ collection, id }) {
        const record = getRecord(collection, id)
        if (!record) throw new ToolError(`No record "${id}" in ${collection}. Find valid ids with search_ai_knowledge.`)
        return { record }
      },
    },
    {
      name: 'list_ai_sections',
      title: 'List the sections',
      description: 'List the concept and tool sections of the knowledge base, with how many records each one holds and the address of its page. Use it to browse instead of searching.',
      inputSchema: input({}),
      outputSchema: object({
        sections: list(
          object({
            id: string('Section id; also the page name for get_site_page.'),
            title: string('Section title.'),
            collection: string('concepts or tools.'),
            items: { type: 'integer', description: 'Records in the section.' },
            url: string('The page.'),
          }),
        ),
      }),
      run: () => ({ sections }),
    },
    {
      name: 'get_site_page',
      title: 'Read a page as markdown',
      description: 'Read a whole page of ai-know.org as markdown, for example every concept of a section at once. For a single concept or tool, get_ai_record is shorter.',
      inputSchema: input({ page: string('Page name, for example "ai-basics". "index" is the home page.', { enum: [...pages.keys()] }) }),
      outputSchema: object({ url: string('The page to cite.'), title: string('Page title.'), markdown: string('The page.') }),
      run({ page }) {
        const route = pages.get(page)
        return { url: pageUrl(route), title: route.title, markdown: route.markdown }
      },
    },
  ],
  resources: allRoutes.map((route) => ({
    uri: `${BASE_URL}${route.path || 'index'}.md`,
    name: route.path || 'index',
    title: route.title,
    description: route.description,
    mimeType: 'text/markdown',
    read: () => route.markdown,
  })),
}

const markdownOf = (page) => pages.get(page).markdown
const docPages = [
  { id: 'developers.md', title: 'API documentation', read: () => markdownOf('developers') },
  { id: 'openapi.json', title: 'OpenAPI 3.1 description', mimeType: 'application/json', read: () => JSON.stringify(openApi, null, 2) },
  { id: 'agent-instructions.md', title: 'Instructions for AI agents', read: () => agentInstructionsMd },
  { id: 'api/llms.txt', title: 'Index of the endpoints', read: () => apiLlmsTxt },
  { id: 'auth.md', title: 'Authentication policy', read: () => authMd },
  { id: 'pricing.md', title: 'Pricing policy', read: () => pricingMd },
  { id: 'about.md', title: 'About the site', read: () => markdownOf('about') },
  { id: 'privacy-policy.md', title: 'Privacy policy', read: () => markdownOf('privacy-policy') },
  { id: 'terms-of-service.md', title: 'Terms of service', read: () => markdownOf('terms-of-service') },
]
const docById = new Map(docPages.map((doc) => [doc.id, doc]))

// One entry per "## " heading of every prose document.
const docSections = docPages
  .filter((doc) => doc.mimeType !== 'application/json')
  .flatMap((doc) =>
    doc
      .read()
      .split(/^## /m)
      .map((part, i) => {
        const [first, ...rest] = part.split('\n')
        return { doc: doc.id, heading: i ? first.trim() : doc.title, text: (i ? rest.join('\n') : part).trim(), url: `${BASE_URL}${doc.id}` }
      }),
  )

function searchDocs(query, limit) {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return docSections
    .map((section) => {
      const heading = section.heading.toLowerCase()
      const text = section.text.toLowerCase()
      const score = words.reduce((n, word) => n + (heading.includes(word) ? 3 : 0) + (word.length > 2 && text.includes(word) ? 1 : 0), 0)
      return { section, score }
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((hit) => hit.section)
}

const docs = {
  info: { name: 'ai-know-docs', title: `${SITE_NAME} Docs`, version: SERVER_VERSION },
  instructions:
    `Documentation of the ${SITE_NAME} API and MCP server (ai-know.org): endpoints, pagination, errors, versions, limits, authentication and terms. ` +
    'Use search_docs for a question and get_doc for a whole document. To search the AI content itself, connect to ' +
    `${BASE_URL}api/mcp instead. Read-only, no sign-in.`,
  tools: [
    {
      name: 'search_docs',
      title: 'Search the API documentation',
      description: 'Find the parts of the API documentation that answer a question, for example "how does pagination work" or "rate limit". Returns the matching sections with their text.',
      inputSchema: input(
        {
          query: string('A question or keywords about using the API.', { minLength: 1, maxLength: 200 }),
          limit: { type: 'integer', minimum: 1, maximum: 10, default: 5, description: 'Sections to return.' },
        },
        ['query'],
      ),
      outputSchema: object({
        sections: list(
          object({
            doc: string('Document id; pass to get_doc.'),
            heading: string('Section heading.'),
            text: string('The section as markdown.'),
            url: string('Address of the document.'),
          }),
        ),
      }),
      run: ({ query, limit = 5 }) => ({ sections: searchDocs(query, limit) }),
    },
    {
      name: 'get_doc',
      title: 'Read one document',
      description: 'Read one documentation file in full, for example developers.md for the API guide or openapi.json for the typed endpoints.',
      inputSchema: input({ doc: string('Document id.', { enum: [...docById.keys()] }) }),
      outputSchema: object({ url: string('Address of the document.'), title: string('Title.'), text: string('The document.') }),
      run({ doc }) {
        const { title, read } = docById.get(doc)
        return { url: `${BASE_URL}${doc}`, title, text: read() }
      },
    },
  ],
  resources: docPages.map((doc) => ({
    uri: `${BASE_URL}${doc.id}`,
    name: doc.id,
    title: doc.title,
    description: `${doc.title} of ai-know.org.`,
    mimeType: doc.mimeType ?? 'text/markdown',
    read: doc.read,
  })),
}

export const servers = { knowledge, docs }

/** The problem with the arguments, or null. Covers exactly the JSON Schema keywords used above. */
function invalidArguments(schema, args) {
  for (const key of schema.required) if (args[key] === undefined) return `"${key}" is required.`
  for (const [key, value] of Object.entries(args)) {
    const rule = Object.hasOwn(schema.properties, key) ? schema.properties[key] : null
    if (!rule) return `Unknown argument "${key}". Allowed: ${Object.keys(schema.properties).join(', ') || 'none'}.`
    if (rule.type === 'integer') {
      if (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum) return `"${key}" must be a whole number from ${rule.minimum} to ${rule.maximum}.`
    } else if (typeof value !== 'string') {
      return `"${key}" must be a string.`
    } else if (rule.enum && !rule.enum.includes(value)) {
      return `"${key}" must be one of: ${rule.enum.join(', ')}.`
    } else if (rule.minLength && !value.trim()) {
      return `"${key}" must not be empty.`
    } else if (rule.maxLength && value.length > rule.maxLength) {
      return `"${key}" must be at most ${rule.maxLength} characters.`
    }
  }
  return null
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const failure = (id, code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } })
const toolFailure = (text) => ({ content: [{ type: 'text', text }], isError: true })

function callTool(server, params) {
  const tool = server.tools.find((t) => t.name === params.name)
  if (!tool) return null
  const args = params.arguments ?? {}
  // Bad arguments are a tool result, not a protocol error, so the model can read and fix them.
  const problem = isObject(args) ? invalidArguments(tool.inputSchema, args) : '"arguments" must be an object.'
  if (problem) return toolFailure(`Invalid arguments for ${tool.name}: ${problem}`)
  try {
    const result = tool.run(args)
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result }
  } catch (error) {
    if (error instanceof ToolError) return toolFailure(error.message)
    throw error
  }
}

/** Answer one JSON-RPC message; null for a notification, which gets no answer. */
function answer(server, message) {
  if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return failure(null, -32600, 'Invalid request: expected a JSON-RPC 2.0 message with a method.')
  }
  const { id, method } = message
  if (id === undefined) return null
  const params = isObject(message.params) ? message.params : {}
  const ok = (result) => ({ jsonrpc: '2.0', id, result })

  switch (method) {
    case 'initialize':
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
        serverInfo: server.info,
        instructions: server.instructions,
      })
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({
        tools: server.tools.map(({ run: _run, ...tool }) => ({ ...tool, annotations: { title: tool.title, ...READ_ONLY } })),
      })
    case 'tools/call': {
      const result = callTool(server, params)
      if (result) return ok(result)
      return failure(id, -32602, `Unknown tool "${params.name}".`, { tools: server.tools.map((t) => t.name) })
    }
    case 'resources/list':
      return ok({ resources: server.resources.map(({ read: _read, ...resource }) => resource) })
    case 'resources/templates/list':
      return ok({ resourceTemplates: [] })
    case 'resources/read': {
      const resource = server.resources.find((r) => r.uri === params.uri)
      if (!resource) return failure(id, -32002, `No resource "${params.uri}". Call resources/list for valid addresses.`)
      return ok({ contents: [{ uri: resource.uri, mimeType: resource.mimeType, text: resource.read() }] })
    }
    default:
      return failure(id, -32601, `Method "${method}" is not supported.`, {
        methods: ['initialize', 'ping', 'tools/list', 'tools/call', 'resources/list', 'resources/read'],
      })
  }
}

const reply = (body, status = 200, headers = {}) => Response.json(body, { status, headers })

/** The HTTP side: one POST in, one JSON body (or 202) out. */
export async function handleMcp(server, request) {
  if (request.method !== 'POST') {
    // No session and no server-to-client stream, so GET and DELETE have nothing to do here.
    return reply(failure(null, -32000, `Send JSON-RPC messages with POST. Documentation: ${BASE_URL}developers/`), 405, { Allow: 'POST, OPTIONS' })
  }
  const version = request.headers.get('mcp-protocol-version')
  if (version && !PROTOCOL_VERSIONS.includes(version)) {
    return reply(failure(null, -32000, `Unsupported protocol version "${version}".`, { supported: PROTOCOL_VERSIONS, requested: version }), 400)
  }
  let body
  try {
    body = JSON.parse(await request.text())
  } catch {
    return reply(failure(null, -32700, 'The body is not valid JSON.'), 400)
  }
  if (Array.isArray(body)) {
    if (!body.length || body.length > MAX_BATCH) return reply(failure(null, -32600, `A batch holds 1 to ${MAX_BATCH} messages.`), 400)
    const answers = body.map((message) => answer(server, message)).filter(Boolean)
    return answers.length ? reply(answers) : new Response(null, { status: 202 })
  }
  const result = answer(server, body)
  if (!result) return new Response(null, { status: 202 })
  return reply(result, result.error?.code === -32600 ? 400 : 200)
}
