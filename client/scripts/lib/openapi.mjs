// OpenAPI 3.1 for the public API. The Pages build describes the static files; the Vercel
// build describes the query endpoints that read the same records (server/app.mjs).
// The two differ in what they can promise: only the query API has typed JSON errors,
// because GitHub Pages answers an unknown path with an HTML page.
import { SERVER } from './flags.mjs'
import { AUTHOR, BASE_URL, SITE_NAME, routes, stats } from './content.mjs'
import { COLLECTIONS, MAX_LIMIT, PAGE_SIZE, collections, sections } from './api.mjs'

export const ERROR_CODES = ['BAD_REQUEST', 'NOT_FOUND', 'METHOD_NOT_ALLOWED', 'RATE_LIMITED', 'INTERNAL_ERROR']

const str = (description, extra = {}) => ({ type: 'string', description, ...extra })
const uri = (description) => str(description, { format: 'uri' })
const nullable = (schema) => ({ ...schema, type: [schema.type, 'null'] })
const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
const arrayOf = (items) => ({ type: 'array', items })

const question = {
  type: 'object',
  required: ['question', 'answer'],
  properties: { question: { type: 'string' }, answer: { type: 'string' } },
}

const common = {
  id: str('Stable id, used in the record address.'),
  summary: str('Plain text, up to about 300 characters.'),
  section: {
    type: 'object',
    required: ['id', 'title'],
    properties: { id: { type: 'string' }, title: { type: 'string' } },
  },
  url: uri('The page to cite.'),
  recordUrl: uri('The full record as JSON.'),
}
const record = (description, properties) => ({
  type: 'object',
  description,
  required: ['id', 'type', 'name', 'summary', 'section', 'url', 'recordUrl'],
  properties,
})

const conceptProps = {
  ...common,
  type: { type: 'string', const: 'concept' },
  name: str('The concept, for example "Transfer Learning".'),
}
const toolProps = {
  ...common,
  type: { type: 'string', const: 'tool' },
  name: str('The tool.'),
  vendor: nullable(str('The company behind it.')),
  website: nullable(uri("The vendor's own page. Check current features and prices there.")),
}
const newsProps = {
  ...common,
  type: { type: 'string', const: 'news' },
  name: str('The headline.'),
  date: str('Day of the digest, YYYY-MM-DD.', { format: 'date' }),
  sources: {
    ...arrayOf({ type: 'object', properties: { name: { type: 'string' }, url: { type: 'string', format: 'uri' } } }),
    description: 'Where the item comes from. Cite these for news.',
  },
}

const markdown = str('Full text as markdown.')
const schemas = {
  Concept: record('An AI concept, as it appears in a list.', conceptProps),
  ConceptDetail: record('An AI concept in full.', {
    ...conceptProps,
    description: markdown,
    questions: arrayOf(question),
    relatedConcepts: arrayOf({ type: 'string' }),
    codeExample: nullable(str('Example code, when there is one.')),
  }),
  Tool: record('A curated AI tool, as it appears in a list.', toolProps),
  ToolDetail: record('A curated AI tool in full.', {
    ...toolProps,
    description: markdown,
    recentUpdates: nullable(str('What changed lately, as markdown.')),
  }),
  NewsItem: record('An item of the AI news digest, as it appears in a list.', newsProps),
  NewsItemDetail: record('An item of the AI news digest in full.', {
    ...newsProps,
    description: markdown,
    questions: arrayOf(question),
  }),
  Section: {
    type: 'object',
    required: ['id', 'title', 'collection', 'items', 'url', 'markdownUrl'],
    properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      collection: { type: 'string', enum: ['concepts', 'tools'] },
      items: { type: 'integer', description: 'How many records the section holds.' },
      url: uri('The page.'),
      markdownUrl: uri('The page as markdown.'),
    },
  },
  Pagination: {
    type: 'object',
    description: 'Follow `next`, or pass `nextCursor` on, until it is null.',
    required: ['total', 'hasNext', 'nextCursor', 'next'],
    properties: {
      ...(SERVER
        ? { limit: { type: 'integer', description: 'Records asked for.' } }
        : {
            page: { type: 'integer', minimum: 1 },
            pageSize: { type: 'integer', description: 'Records on a full page.' },
            totalPages: { type: 'integer', minimum: 1 },
          }),
      total: { type: 'integer', description: 'Records in the whole result.' },
      hasNext: { type: 'boolean' },
      nextCursor: nullable(str(SERVER ? 'Pass as `cursor` for the next page.' : 'Number of the next page, for the `page` path parameter.')),
      next: nullable(uri('Address of the next page.')),
    },
  },
  Headline: {
    type: 'object',
    description: 'A headline from a publisher feed, written by that publisher.',
    required: ['title', 'link'],
    properties: {
      title: { type: 'string' },
      link: { type: 'string', format: 'uri' },
      pubDate: str('As the publisher sent it: RFC 822 or ISO 8601.'),
      source: str('The publisher.'),
    },
  },
  ...(SERVER
    ? {
        Error: {
          type: 'object',
          description: 'Every 4xx and 5xx body.',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message', 'status'],
              properties: {
                code: { type: 'string', enum: ERROR_CODES, description: 'Machine-readable code.' },
                message: str('What went wrong, for a person.'),
                status: { type: 'integer', description: 'The HTTP status.' },
                hint: str('What to do next.'),
                documentation: uri('The API documentation.'),
              },
            },
          },
        },
      }
    : {}),
}

const listOf = (name) => ({
  type: 'object',
  required: ['data', 'pagination'],
  properties: { data: arrayOf(ref(name)), pagination: ref('Pagination') },
})
Object.assign(schemas, { ConceptList: listOf('Concept'), ToolList: listOf('Tool'), NewsList: listOf('NewsItem') })

const wrapped = (schema) => ({ type: 'object', required: ['data'], properties: { data: schema } })
const jsonBody = (description, schema, headers) => ({
  description,
  ...(headers ? { headers } : {}),
  content: { 'application/json': { schema } },
})

const errors = (...names) => Object.fromEntries(names.map(([status, name]) => [status, { $ref: `#/components/responses/${name}` }]))
const serverErrors = [[429, 'RateLimited'], [500, 'InternalError']]
const policyHeader = SERVER ? { 'RateLimit-Policy': { $ref: '#/components/headers/RateLimitPolicy' } } : undefined

const names = {
  concepts: { one: 'Concept', list: 'ConceptList', detail: 'ConceptDetail', noun: 'AI concepts', single: 'concept' },
  tools: { one: 'Tool', list: 'ToolList', detail: 'ToolDetail', noun: 'curated AI tools', single: 'tool' },
  news: { one: 'NewsItem', list: 'NewsList', detail: 'NewsItemDetail', noun: 'AI news items, newest first', single: 'news item' },
}

const idParameter = (name) => ({
  name: 'id',
  in: 'path',
  required: true,
  description: `Record id from the list, for example ${collections[name].records[0].list.id}.`,
  schema: { type: 'string', pattern: '^[a-z0-9-]+$' },
})

const queryParameters = (name) => [
  { name: 'q', in: 'query', description: 'Words to look for; a record must contain all of them. Without it, the whole collection is listed.', schema: { type: 'string', maxLength: 200 } },
  ...(name === 'news'
    ? []
    : [
        {
          name: 'section',
          in: 'query',
          description: 'Only this section.',
          schema: { type: 'string', enum: sections.filter((s) => s.collection === name).map((s) => s.id) },
        },
      ]),
  { name: 'limit', in: 'query', description: 'Records to return.', schema: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: PAGE_SIZE } },
  { name: 'cursor', in: 'query', description: '`pagination.nextCursor` of the previous answer. Keep the other parameters the same.', schema: { type: 'string', pattern: '^[0-9]+$' } },
]

const collectionPaths = (name) => {
  const { one, list, detail, noun, single } = names[name]
  const plural = one === 'NewsItem' ? 'NewsItems' : `${one}s`
  const suffix = SERVER ? '' : '.json'
  const listPath = SERVER ? `/api/v1/${name}` : `/api/v1/${name}/page/{page}.json`
  return {
    [listPath]: {
      get: {
        operationId: SERVER ? `search${plural}` : `list${plural}`,
        summary: `${SERVER ? 'Search or list' : 'List'} ${noun}`,
        description: SERVER
          ? `The ${collections[name].records.length} ${noun}, filtered by words and returned a page at a time.`
          : `The ${collections[name].records.length} ${noun}, ${PAGE_SIZE} to a page. Start at page 1 and follow \`pagination.next\`.`,
        tags: [name],
        parameters: SERVER
          ? queryParameters(name)
          : [
              {
                name: 'page',
                in: 'path',
                required: true,
                description: 'Page number, starting at 1.',
                schema: { type: 'integer', minimum: 1, maximum: Math.max(1, Math.ceil(collections[name].records.length / PAGE_SIZE)) },
              },
            ],
        responses: {
          200: jsonBody('A page of records', ref(list), policyHeader),
          ...(SERVER ? errors([400, 'BadRequest'], ...serverErrors) : errors([404, 'NoSuchFile'])),
        },
      },
    },
    [`/api/v1/${name}/{id}${suffix}`]: {
      get: {
        operationId: `get${one}`,
        summary: `Read one ${single} in full`,
        description: `One ${single} with its full text.`,
        tags: [name],
        parameters: [idParameter(name)],
        responses: {
          200: jsonBody('The record', wrapped(ref(detail)), policyHeader),
          ...(SERVER ? errors([404, 'NotFound'], ...serverErrors) : errors([404, 'NoSuchFile'])),
        },
      },
    },
  }
}

const errorResponse = (description, headers) => ({
  description,
  ...(headers ? { headers } : {}),
  content: { 'application/json': { schema: ref('Error') } },
})

export const openApi = {
  openapi: '3.1.0',
  info: {
    title: `${SITE_NAME} API`,
    version: '1.0.0',
    summary: `Free JSON API for the ${stats.concepts} AI concepts, ${stats.tools} AI tools and AI news of ${new URL(BASE_URL).hostname}.`,
    description: [
      `Read-only and public: no account, no API key, no write operations. Documentation: ${BASE_URL}developers/.`,
      SERVER
        ? 'Lists are paged with a cursor. Errors are JSON with a machine-readable `code`. Limit: 300 requests a minute from one IP address, counted on each server instance and stated in the `RateLimit-Policy` header; over it you get 429 with `Retry-After`. Every record is also a static file without a limit: `/api/v1/concepts/page/1.json`, `/api/v1/concepts/{id}.json`.'
        : 'The API is a set of static files. Lists are paged: follow `pagination.next`. An unknown path answers 404 with an HTML page, so check the status before parsing.',
      `Versioning: the version is in the path (\`/api/v1/\`). Within a version, fields and endpoints are only added. A breaking change ships as \`/api/v2/\`. Before version 1 is retired, its operations are marked \`deprecated\` here and the date is given in the documentation${SERVER ? ', and responses carry `Deprecation` and `Sunset` headers' : ''}.`,
    ].join('\n\n'),
    contact: { name: AUTHOR, url: `${BASE_URL}contact/` },
    termsOfService: `${BASE_URL}terms-of-service/`,
  },
  externalDocs: { description: 'API documentation', url: `${BASE_URL}developers/` },
  servers: [{ url: BASE_URL.replace(/\/$/, ''), description: 'Production' }],
  security: [],
  tags: [
    { name: 'concepts', description: 'AI concepts explained' },
    { name: 'tools', description: 'Curated AI tools' },
    { name: 'news', description: 'AI news' },
    { name: 'pages', description: 'The site itself' },
  ],
  paths: {
    ...Object.assign({}, ...COLLECTIONS.map(collectionPaths)),
    [SERVER ? '/api/v1/sections' : '/api/v1/sections.json']: {
      get: {
        operationId: 'listSections',
        summary: 'List the sections',
        description: 'Every concept and tool section, with its page and how many records it holds.',
        tags: ['pages'],
        responses: {
          200: jsonBody('All sections', wrapped(arrayOf(ref('Section'))), policyHeader),
          ...(SERVER ? errors(...serverErrors) : {}),
        },
      },
    },
    '/data/rss.json': {
      get: {
        operationId: 'listHeadlines',
        summary: 'List the latest publisher headlines',
        description: 'AI headlines from several publishers, rebuilt once a day.',
        tags: ['news'],
        responses: { 200: jsonBody('Headlines, newest first', arrayOf(ref('Headline'))) },
      },
    },
    '/{page}.md': {
      get: {
        operationId: 'getPageMarkdown',
        summary: 'Read a page of the site as markdown',
        description: 'The page with YAML frontmatter: title, description, canonical address and date.',
        tags: ['pages'],
        parameters: [
          {
            name: 'page',
            in: 'path',
            required: true,
            description: 'Page path, for example ai-basics.',
            schema: { type: 'string', enum: routes.map((r) => r.path) },
          },
        ],
        responses: { 200: { description: 'The page', content: { 'text/markdown': { schema: { type: 'string' } } } }, ...errors([404, 'NoSuchFile']) },
      },
    },
  },
  components: {
    schemas,
    responses: {
      NoSuchFile: {
        description: 'No such page. The body is a page for people that lists the sections of the site.',
        content: { 'text/html': { schema: { type: 'string' } } },
      },
      ...(SERVER
        ? {
            BadRequest: errorResponse('A parameter is invalid (`BAD_REQUEST`)'),
            NotFound: errorResponse('No such record (`NOT_FOUND`)'),
            RateLimited: errorResponse('Too many requests (`RATE_LIMITED`)', {
              'Retry-After': { description: 'Seconds to wait.', schema: { type: 'integer', minimum: 1 } },
              ...policyHeader,
            }),
            InternalError: errorResponse('Something broke on our side (`INTERNAL_ERROR`)'),
          }
        : {}),
    },
    ...(SERVER
      ? { headers: { RateLimitPolicy: { description: 'The limit, in the IETF RateLimit format.', schema: { type: 'string', examples: ['"default";q=300;w=60'] } } } }
      : {}),
  },
}
