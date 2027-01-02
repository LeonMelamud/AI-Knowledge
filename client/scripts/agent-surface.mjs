// Postbuild step 2: the machine-readable half of the site. Everything here is
// generated from the same YAML the pages render, so a markdown twin, a schema
// feed and a page can never disagree.
//
//   /<page>.md, /<page>/index.md   markdown twin of every page (with frontmatter)
//   /<file>.md                     what each machine file is, for "append .md to anything"
//   /index.md, /llms-full.txt      homepage twin, whole knowledge base in one file
//   /<page>/llms.txt               per-section index (llms.txt spec, optional)
//   /docs/llms.txt, /api/llms.txt  scoped indexes: the knowledge base, the endpoints
//   /feeds/*.jsonl, /feeds/*.json  schema.org data, one object per line / as an array
//   /schemamap.xml                 NLWeb schema-feed map (linked from robots.txt)
//   /auth.md                       there is no authentication — say so definitively
//   /.well-known/ard.json, /.well-known/ai-catalog.json   one catalog under both names
//   /.well-known/did.json          makes did:web:ai-know.org resolve
//   /.well-known/agent-skills/index.json  agent-skills discovery index
//   /.well-known/api-catalog       RFC 9727 linkset for the JSON endpoints
//   /openapi.json                  OpenAPI 3.1 for the API
//   /api/v1/…                      the content API as static files (lib/api.mjs)
//
// Only when VITE_SERVER_SURFACE=1 (the Vercel build, see lib/flags.mjs):
//
//   /.well-known/mcp.json, /.well-known/mcp/*.json   MCP discovery and server cards
//   /.well-known/oauth-protected-resource            RFC 9728: the API takes no tokens
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import {
  DIST,
  BASE_URL,
  SITE_NAME,
  REPO_URL,
  home,
  routes,
  allRoutes,
  concepts,
  tools,
  jsonLdFor,
  mdToText,
  truncate,
  stats,
} from './lib/content.mjs'
import { SERVER } from './lib/flags.mjs'
import { API_BASE, COLLECTIONS, collections, sections, staticPage } from './lib/api.mjs'
import { agentInstructionsMd, apiLlmsTxt, authMd, docsLlmsTxt, pricingMd } from './lib/agent-docs.mjs'
import { openApi } from './lib/openapi.mjs'
import { mcpJson, protectedResource, serverCards } from './lib/server-docs.mjs'

const DOMAIN = 'ai-know.org'
const TODAY = new Date().toISOString().slice(0, 10)

const write = (rel, body) => {
  const target = path.join(DIST, rel)
  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, body)
}
const json = (rel, value) => write(rel, `${JSON.stringify(value, null, 2)}\n`)

// Digest of what actually shipped, so a catalog entry can never describe a file
// that has since changed. Callers run after the file is written.
const digestOf = (rel) => {
  const target = path.join(DIST, rel)
  return existsSync(target) ? `sha256:${createHash('sha256').update(readFileSync(target)).digest('hex')}` : undefined
}

// --- hand-written files, with the server section added -----------------------
// llms.txt and SKILL.md are copied verbatim from public/, which is right for Pages. The
// Vercel build also has an MCP server and a query API to announce.
if (SERVER) {
  const insertBefore = (rel, heading, section) => {
    const body = readFileSync(path.join(DIST, rel), 'utf8')
    if (!body.includes(`\n${heading}\n`)) throw new Error(`agent-surface: "${heading}" not found in ${rel}`)
    write(rel, body.replace(`\n${heading}\n`, () => `\n${section}\n\n${heading}\n`))
  }
  insertBefore(
    'llms.txt',
    '## Machine-readable',
    `## MCP server and search

- [MCP server](${BASE_URL}developers/): \`${BASE_URL}api/mcp\`, Streamable HTTP, no sign-in; search_ai_knowledge, get_ai_record, list_ai_sections, get_site_page
- [Documentation MCP server](${BASE_URL}.well-known/mcp/docs-server-card.json): \`${BASE_URL}api/mcp/docs\`; search_docs, get_doc
- [Search the tools](${API_BASE}/tools?q=image&limit=5): \`q\`, \`section\`, \`limit\` and \`cursor\` on /api/v1/concepts, /api/v1/tools and /api/v1/news; JSON errors; 300 requests a minute`,
  )
  insertBefore(
    'skills/ai-know-lookup/SKILL.md',
    '## How the content is shaped',
    `## Search instead of fetching

- Over MCP: connect to \`${BASE_URL}api/mcp\` (Streamable HTTP, no sign-in) and call \`search_ai_knowledge\`, then \`get_ai_record\`.
- Over HTTP: \`GET ${API_BASE}/concepts?q=transfer+learning\`. Errors are JSON. The limit is 300 requests a minute.`,
  )
}

// --- markdown twins --------------------------------------------------------
// Frontmatter first: agents read document metadata without scraping the body.
// JSON strings are valid YAML, so a colon in a title can't break the block.
const frontmatter = (route) => `---
title: ${JSON.stringify(route.titleIsFull ? route.title : `${route.title} | ${SITE_NAME}`)}
description: ${JSON.stringify(route.description)}
canonical: ${BASE_URL}${route.path ? `${route.path}/` : ''}
last-updated: ${TODAY}
site: ${SITE_NAME} (${DOMAIN})
---

`

write('index.md', frontmatter(home) + home.markdown)
for (const route of routes) {
  // Both /calculator.md and /calculator/index.md resolve, because agents guess
  // either one from the page URL. The per-section llms.txt stays frontmatter-free:
  // llms.txt files are specified to open with the H1.
  write(`${route.path}.md`, frontmatter(route) + route.markdown)
  write(path.join(route.path, 'index.md'), frontmatter(route) + route.markdown)
  write(path.join(route.path, 'llms.txt'), route.markdown)
}

write('llms-full.txt', `${allRoutes.map((r) => r.markdown.trim()).join('\n\n---\n\n')}\n`)

// --- scoped llms.txt, auth, instructions, pricing (lib/agent-docs.mjs) ------
write('docs/llms.txt', docsLlmsTxt)
write('api/llms.txt', apiLlmsTxt)
write('auth.md', authMd)
write('agent-instructions.md', agentInstructionsMd)
write('pricing.md', pricingMd)

// --- /api/v1: the content API as files --------------------------------------
for (const name of COLLECTIONS) {
  const { totalPages } = staticPage(name, 1).pagination
  for (let page = 1; page <= totalPages; page++) json(`api/v1/${name}/page/${page}.json`, staticPage(name, page))
  for (const [id, { full }] of collections[name].byId) json(`api/v1/${name}/${id}.json`, { data: full })
}
json('api/v1/sections.json', { data: sections })

// --- schema.org feeds ------------------------------------------------------
const conceptRecords = concepts.flatMap((section) =>
  section.items.map((item) => ({
    '@context': 'https://schema.org',
    '@type': 'DefinedTerm',
    '@id': `${BASE_URL}${section.id}/#${encodeURIComponent(item.name)}`,
    name: item.name,
    description: truncate(mdToText(item.shortDescription || item.fullDescription || ''), 400),
    url: `${BASE_URL}${section.id}/`,
    inLanguage: 'en',
    inDefinedTermSet: { '@type': 'DefinedTermSet', '@id': `${BASE_URL}${section.id}/#terms`, name: section.title },
  })),
)

const toolRecords = tools.flatMap((section) =>
  section.items.map((item) => ({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: item.name,
    applicationCategory: 'AI tool',
    description: truncate(mdToText(item.description || ''), 400),
    ...(item.url ? { url: item.url } : {}),
    ...(item.company ? { publisher: { '@type': 'Organization', name: item.company } } : {}),
    isPartOf: { '@type': 'CollectionPage', '@id': `${BASE_URL}${section.id}/`, name: section.title },
  })),
)

const pageRecords = allRoutes.map((route) => jsonLdFor(route))

const jsonl = (objects) => `${objects.map((o) => JSON.stringify(o)).join('\n')}\n`

// JSONL for streaming consumers, JSON array for anything that just wants to
// parse a body — same records, and the array form gets a real content type.
write('feeds/concepts.jsonl', jsonl(conceptRecords))
write('feeds/tools.jsonl', jsonl(toolRecords))
write('feeds/pages.jsonl', jsonl(pageRecords))
json('feeds/concepts.json', conceptRecords)
json('feeds/tools.json', toolRecords)
json('feeds/pages.json', pageRecords)

const FEEDS = [
  { url: `${BASE_URL}feeds/concepts.jsonl`, label: `${stats.concepts} AI concepts as schema.org DefinedTerm` },
  { url: `${BASE_URL}feeds/tools.jsonl`, label: `${stats.tools} AI tools as schema.org SoftwareApplication` },
  { url: `${BASE_URL}feeds/pages.jsonl`, label: 'every page as a schema.org graph' },
]

// NLWeb schema map: robots.txt advertises it with a `schemamap:` directive.
write(
  'schemamap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:sf="http://schema.org/schemas/schemafeed/0.1">
${FEEDS.map(
  (feed) => `  <url>
    <loc>${feed.url}</loc>
    <sf:contentType>structuredData/schema.org</sf:contentType>
  </url>`,
).join('\n')}
</urlset>
`,
)

// --- /.well-known/did.json -------------------------------------------------
// The catalog identifies the publisher as did:web:${DOMAIN}; that identifier
// has to resolve, or it is a dangling claim. This document asserts exactly one
// thing — that this DID is this domain, which is what did:web means — and
// publishes no keys, because none exist to publish.
json('.well-known/did.json', {
  '@context': ['https://www.w3.org/ns/did/v1'],
  id: `did:web:${DOMAIN}`,
  alsoKnownAs: [BASE_URL, REPO_URL, 'https://www.linkedin.com/in/leon-melamud'],
  verificationMethod: [],
  service: [
    {
      id: `did:web:${DOMAIN}#ai-catalog`,
      type: 'AICatalog',
      serviceEndpoint: `${BASE_URL}.well-known/ai-catalog.json`,
    },
    {
      id: `did:web:${DOMAIN}#llms-txt`,
      type: 'LinkedDomains',
      serviceEndpoint: `${BASE_URL}llms.txt`,
    },
  ],
})

// --- /.well-known/agent-skills/index.json ---------------------------------
// The SKILL.md itself ships from public/skills/ (Vite copies it); the digest is
// computed from what actually landed in dist, so it can never describe a stale file.
const SKILL_REL = 'skills/ai-know-lookup/SKILL.md'
if (!existsSync(path.join(DIST, SKILL_REL))) {
  throw new Error(`agent-surface: ${SKILL_REL} missing from dist — is it still in public/?`)
}

json('.well-known/agent-skills/index.json', {
  $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
  name: DOMAIN,
  description: `Skills for using the ${SITE_NAME} knowledge base (${DOMAIN}): a free, bilingual AI knowledge base with ${stats.concepts} explained concepts, ${stats.tools} curated tools, a daily news digest and a browser-side token calculator.`,
  whenToUse:
    'Use ai-know.org to define an AI term in plain language, to shortlist curated AI tools for a specific job, to cite a stable explanatory page about AI, to count the tokens in a text, or to catch up on recent AI news. Do not use it for a vendor current pricing or feature matrix, or for primary research such as papers and benchmarks — follow the vendor URL in a tool record and verify there. Everything is unauthenticated HTTP GET: start at https://ai-know.org/llms.txt, fetch https://ai-know.org/<page>.md for one page, or https://ai-know.org/feeds/concepts.json and tools.json for records to filter.',
  whenNotToUse:
    'Vendor pricing or current feature lists, primary research, anything needing an account or a write operation — this site is static and read-only.',
  skills: [
    {
      name: 'ai-know-lookup',
      type: 'skill-md',
      description:
        'Look up an AI concept or tool on ai-know.org and cite it: which markdown twin, feed or index to fetch, and how the content is structured.',
      url: `${BASE_URL}${SKILL_REL}`,
      digest: digestOf(SKILL_REL),
    },
  ],
})

// --- /.well-known/api-catalog (RFC 9727) ----------------------------------
// Extensionless file: GitHub Pages serves it as application/octet-stream rather
// than application/linkset+json. Published anyway — the document is correct, and
// the content type is the one thing static hosting cannot set (vercel.json does).
json('.well-known/api-catalog', {
  linkset: [
    {
      anchor: `${BASE_URL}.well-known/api-catalog`,
      item: [{ href: `${BASE_URL}openapi.json`, type: 'application/vnd.oai.openapi+json' }],
    },
    {
      anchor: `${BASE_URL}openapi.json`,
      'service-desc': [{ href: `${BASE_URL}openapi.json`, type: 'application/vnd.oai.openapi+json' }],
      'service-doc': [
        { href: `${BASE_URL}developers/`, type: 'text/html' },
        { href: `${BASE_URL}developers.md`, type: 'text/markdown' },
      ],
      author: [{ href: `${BASE_URL}contact/` }],
    },
  ],
})

// --- /openapi.json (lib/openapi.mjs) ---------------------------------------
json('openapi.json', openApi)

// --- what only a server can back up (lib/server-docs.mjs) --------------------
if (SERVER) {
  json('.well-known/mcp.json', mcpJson)
  json('.well-known/mcp/server-card.json', serverCards.knowledge)
  json('.well-known/mcp/docs-server-card.json', serverCards.docs)
  json('.well-known/oauth-protected-resource', protectedResource)
}

// --- markdown companions for the machine files ----------------------------
// "Append .md to any URL" should hold for the machine surface too, not just for
// pages: an agent that finds openapi.json can ask what it is in prose.
const FILE_DOCS = [
  {
    file: 'openapi.json',
    title: 'openapi.json',
    body: `OpenAPI 3.1 description of the ${SITE_NAME} API: ${stats.concepts} concepts, ${stats.tools} tools and the news digest, page by page or one record at a time. Documentation: [developers.md](${BASE_URL}developers.md).\n\nEvery operation is an unauthenticated GET — there are no write operations and no keys (see [auth.md](${BASE_URL}auth.md)). Typed response schemas live in \`components.schemas\`.`,
  },
  {
    file: 'schemamap.xml',
    title: 'schemamap.xml',
    body: `An NLWeb-style schema map: a sitemap-shaped XML file listing this site's schema.org JSON-LD feeds, each tagged \`structuredData/schema.org\`. It is advertised from [robots.txt](${BASE_URL}robots.txt) with a \`schemamap:\` directive.\n\nThe feeds it points at:\n\n${FEEDS.map((f) => `- ${f.url} — ${f.label}`).join('\n')}`,
  },
  {
    file: 'feeds/concepts.jsonl',
    title: 'feeds/concepts.jsonl',
    body: `${stats.concepts} AI concepts, one schema.org \`DefinedTerm\` per line (JSON Lines). Each record carries \`name\`, a plain-language \`description\`, the canonical page \`url\` to cite, and the section it belongs to.\n\nSame records as a JSON array: [feeds/concepts.json](${BASE_URL}feeds/concepts.json). Paged JSON with full text per record: [developers.md](${BASE_URL}developers.md).`,
  },
  {
    file: 'feeds/tools.jsonl',
    title: 'feeds/tools.jsonl',
    body: `${stats.tools} curated AI tools, one schema.org \`SoftwareApplication\` per line (JSON Lines). Each record carries \`name\`, \`publisher\`, what the tool is for, and the vendor's own \`url\` — verify current capabilities and pricing there, not here.\n\nSame records as a JSON array: [feeds/tools.json](${BASE_URL}feeds/tools.json).`,
  },
  {
    file: '.well-known/ai-catalog.json',
    title: 'ai-catalog.json',
    body: `An [AI Catalog 0.9](https://ai-catalog.io/) document, also served as [ard.json](${BASE_URL}.well-known/ard.json) for Agentic Resource Discovery: one list of every machine-readable artifact ${DOMAIN} publishes, each with a \`urn:air\` identifier, a media type, a URL, the sha256 digest of the file that shipped and a trust manifest naming who publishes it.\n\nStart here if you want to know what this site offers an agent without crawling it.`,
  },
  {
    file: 'sitemap.xml',
    title: 'sitemap.xml',
    body: `Every canonical page URL on ${DOMAIN} with a last-modified date — ${routes.length + 1} entries, regenerated on each build. Trailing slashes are canonical: \`/ai-basics\` redirects to \`/ai-basics/\`.\n\nFor the same list with summaries, read [llms.txt](${BASE_URL}llms.txt); for the pages themselves as markdown, append \`.md\` to any path.`,
  },
  {
    file: 'feeds/concepts.json',
    title: 'feeds/concepts.json',
    body: `${stats.concepts} AI concepts as a JSON array of schema.org \`DefinedTerm\` objects — the same records as [concepts.jsonl](${BASE_URL}feeds/concepts.jsonl), in a form you can hand straight to a JSON parser.`,
  },
  {
    file: 'feeds/tools.json',
    title: 'feeds/tools.json',
    body: `${stats.tools} curated AI tools as a JSON array of schema.org \`SoftwareApplication\` objects — the same records as [tools.jsonl](${BASE_URL}feeds/tools.jsonl). Each carries the vendor's own URL; verify current capabilities and pricing there rather than here.`,
  },
  {
    file: 'feeds/pages.json',
    title: 'feeds/pages.json',
    body: `Every page of ${DOMAIN} as a schema.org graph, matching the JSON-LD embedded in that page (WebPage or CollectionPage, BreadcrumbList, and a DefinedTermSet or ItemList of its contents). JSONL twin: [pages.jsonl](${BASE_URL}feeds/pages.jsonl).`,
  },
  {
    file: 'feeds/tools.jsonl',
    title: 'feeds/tools.jsonl',
    body: `${stats.tools} curated AI tools, one schema.org \`SoftwareApplication\` per line. Array form: [tools.json](${BASE_URL}feeds/tools.json).`,
  },
  {
    file: 'feeds/pages.jsonl',
    title: 'feeds/pages.jsonl',
    body: `Every page as a schema.org graph, one per line. Array form: [pages.json](${BASE_URL}feeds/pages.json).`,
  },
  {
    file: '.well-known/agent-skills/index.json',
    title: 'agent-skills/index.json',
    body: `An agent-skills discovery index: it names one skill, \`ai-know-lookup\`, points at its [SKILL.md](${BASE_URL}${SKILL_REL}) and carries that document's sha256 digest so you can verify what you fetched.\n\nThe skill explains when ${DOMAIN} is the right source, which artifact to fetch for which question, and how to cite it.`,
  },
  {
    file: '.well-known/api-catalog',
    title: 'api-catalog',
    body: `An [RFC 9727](https://www.rfc-editor.org/rfc/rfc9727.html) linkset pointing at this site's API description. ${SERVER ? '' : 'GitHub Pages cannot set a content type for an extensionless file, so it arrives as `application/octet-stream`. '}The body is a linkset JSON document.\n\nThe thing it points at: [openapi.json](${BASE_URL}openapi.json).`,
  },
  {
    file: '.well-known/did.json',
    title: 'did.json',
    body: `The DID document for \`did:web:${DOMAIN}\`, which is the publisher identity used in the [AI Catalog](${BASE_URL}.well-known/ai-catalog.json). It asserts exactly one thing — that this DID is this domain — and publishes **no** verification keys, because none exist. Trust here rests on TLS and on the sha256 digests in the catalog, not on signatures.`,
  },
  {
    file: 'data/rss.json',
    title: 'data/rss.json',
    body: `The raw publisher-feed snapshot behind the [Hot News](${BASE_URL}hot-news/) page: AI desks from several publishers, fetched and cached by a scheduled build once a day. Items older than six months are pruned, so this is a rolling window rather than an archive.`,
  },
]

for (const doc of FILE_DOCS) {
  write(
    `${doc.file}.md`,
    `---
title: ${doc.title} — ${SITE_NAME}
description: What ${BASE_URL}${doc.file} contains and how to use it.
canonical: ${BASE_URL}${doc.file}
last-updated: ${TODAY}
---

# ${doc.title}

${doc.body}

---
Site index: [${BASE_URL}llms.txt](${BASE_URL}llms.txt) · Endpoints: [${BASE_URL}api/llms.txt](${BASE_URL}api/llms.txt)
`,
  )
}

// --- /.well-known/ard.json and /.well-known/ai-catalog.json ---------------
// Written last: every entry carries the digest of the file as shipped, so each
// artifact has to exist on disk by now.
//
// The two paths hold the same entries. Agentic Resource Discovery reads both, and the
// AI Catalog standard (0.9) defines the second.
//
// Trust manifests state only what is verifiable: the contributor is the domain itself
// (did:web, resolvable via /.well-known/did.json) and the provenance is the public
// repository the files are built from. No attestations — there are no audits to point
// at — and no signature, because no signing key is published.
const PROVENANCE = [{ relation: 'publishedFrom', sourceId: REPO_URL }]
const entry = (kind, name, displayName, type, url, description, representativeQueries, file) => {
  const digest = file ? digestOf(file) : undefined
  return {
    identifier: `urn:air:${DOMAIN}:${kind}:${name}`,
    displayName,
    description,
    type,
    url,
    ...(digest ? { digest } : {}),
    representativeQueries,
    trustManifests: [{ contributor: `did:web:${DOMAIN}`, provenance: PROVENANCE }],
    extensions: {
      'https://ai-catalog.org/extensions/policy-urls': {
        privacyPolicyUrl: `${BASE_URL}privacy-policy/`,
        termsOfServiceUrl: `${BASE_URL}terms-of-service/`,
      },
    },
  }
}
const file = (kind, name, displayName, type, rel, description, queries) =>
  entry(kind, name, displayName, type, `${BASE_URL}${rel}`, description, queries, rel)

const OPENAPI_TYPE = 'application/vnd.oai.openapi+json'
const entries = [
  ...(SERVER
    ? [
        entry('server', 'knowledge', `${SITE_NAME} MCP server`, 'application/mcp-server-card+json', `${BASE_URL}.well-known/mcp/server-card.json`, 'MCP server over Streamable HTTP, no sign-in: search AI concepts, tools and news, read one record, read a page.', ['what is retrieval-augmented generation', 'AI tools for image generation', 'latest AI news'], '.well-known/mcp/server-card.json'),
        entry('server', 'docs', `${SITE_NAME} documentation MCP server`, 'application/mcp-server-card+json', `${BASE_URL}.well-known/mcp/docs-server-card.json`, 'MCP server over Streamable HTTP, no sign-in: search and read the API documentation.', ['how do I page through the Guide to AI API', 'does the Guide to AI API need a key'], '.well-known/mcp/docs-server-card.json'),
      ]
    : []),
  file('api', 'content', `${SITE_NAME} API`, OPENAPI_TYPE, 'openapi.json', `OpenAPI 3.1 for the free JSON API: ${stats.concepts} AI concepts, ${stats.tools} AI tools and the AI news digest. No key.`, ['AI concepts as JSON', 'free API for AI tools', 'AI news API without a key']),
  file('doc', 'developers', `${SITE_NAME} API documentation`, 'text/markdown', 'developers.md', 'Quickstart, endpoints, pagination, errors, versions and limits.', ['how do I use the Guide to AI API', 'ai-know.org API pagination']),
  file('doc', 'llms-txt', 'llms.txt site index', 'text/plain', 'llms.txt', 'Curated index of every section with one-line summaries. Start here.', ['what is on ai-know.org', 'index of an AI knowledge base']),
  file('doc', 'llms-full-txt', 'Full knowledge base, one document', 'text/plain', 'llms-full.txt', 'Every page concatenated as markdown, for one-shot ingestion.', ['whole AI glossary as text', 'AI concepts in one markdown file']),
  file('doc', 'markdown-twins', 'Markdown twin of any page', 'text/markdown', 'index.md', 'Append .md to any page path (e.g. /ai-basics.md) for that page as markdown with frontmatter.', ['ai-know.org page as markdown', 'AI basics explained as markdown']),
  file('doc', 'docs-llms-txt', 'Scoped index: knowledge base', 'text/plain', 'docs/llms.txt', 'The explanatory content only — concepts and tool sections.', ['list of AI concept sections', 'list of AI tool categories']),
  file('doc', 'api-llms-txt', 'Scoped index: machine endpoints', 'text/plain', 'api/llms.txt', 'The programmatic surface only — API, feeds, catalogs, descriptions.', ['ai-know.org endpoints', 'ai-know.org data feeds']),
  file('doc', 'auth-md', 'Authentication policy', 'text/markdown', 'auth.md', 'States definitively that there is no authentication: every endpoint is public, read-only and keyless.', ['does ai-know.org need an API key', 'ai-know.org authentication']),
  file('doc', 'agent-instructions', 'Instructions for AI agents', 'text/markdown', 'agent-instructions.md', 'When to use this site and when not to, and which artifact to fetch for which question.', ['when should an agent use ai-know.org', 'how to cite ai-know.org']),
  file('doc', 'pricing-md', 'Pricing policy', 'text/markdown', 'pricing.md', 'States definitively that everything is free: no paid tier, no payment protocol, nothing to buy.', ['is ai-know.org free', 'Guide to AI pricing']),
  file('dataset', 'concepts', `${stats.concepts} AI concepts`, 'application/json', 'feeds/concepts.json', 'Every explained concept as a schema.org DefinedTerm array. JSONL twin at feeds/concepts.jsonl.', ['AI glossary dataset', 'schema.org DefinedTerm AI terms']),
  file('dataset', 'tools', `${stats.tools} curated AI tools`, 'application/json', 'feeds/tools.json', 'Every curated tool as a schema.org SoftwareApplication array. JSONL twin at feeds/tools.jsonl.', ['AI tools dataset', 'list of AI coding tools as JSON']),
  file('dataset', 'pages', 'Every page as a schema.org graph', 'application/json', 'feeds/pages.json', 'One graph per page, matching the JSON-LD embedded in that page.', ['ai-know.org structured data', 'schema.org graph of an AI knowledge base']),
  file('dataset', 'news-snapshot', 'AI headlines', 'application/json', 'data/rss.json', 'Publisher-feed headlines shown on the Hot News page, rebuilt daily.', ['AI headlines today as JSON', 'latest AI news headlines']),
  file('dataset', 'schemamap', 'Schema feed map', 'application/xml', 'schemamap.xml', 'NLWeb-style map of the schema.org JSON-LD feeds published here.', ['ai-know.org schema map', 'NLWeb feeds about AI']),
  file('skill', 'ai-know-lookup', 'Agent skill: look something up here', 'text/markdown', SKILL_REL, 'How to search this knowledge base, which artifact to fetch, and how to cite it.', ['skill for looking up AI terms', 'skill for finding AI tools']),
  file('catalog', 'agent-skills-index', 'Agent skills discovery index', 'application/json', '.well-known/agent-skills/index.json', 'agent-skills index listing the skill document and its digest.', ['ai-know.org agent skills', 'skills for an AI knowledge base']),
  file('sitemap', 'pages', 'Sitemap', 'application/xml', 'sitemap.xml', 'Every canonical page URL with a last-modified date.', ['ai-know.org sitemap', 'all pages of Guide to AI']),
  entry('repo', 'source', 'Source repository', 'text/html', REPO_URL, 'The YAML/JSON content and the build pipeline that produces this site. Corrections as issues or pull requests.', ['ai-know.org source code', 'correct an error on ai-know.org']),
]
const catalog = {
  specVersion: '0.9',
  host: {
    displayName: SITE_NAME,
    identifier: `did:web:${DOMAIN}`,
    documentationUrl: `${BASE_URL}developers/`,
  },
  entries,
}
json('.well-known/ai-catalog.json', catalog)
// Readers of the earlier ARD draft look for a singular trustManifest with an identity.
// Current ones ignore it, so ard.json carries both spellings of the same claim.
json('.well-known/ard.json', {
  ...catalog,
  entries: entries.map((e) => ({
    ...e,
    trustManifest: { identity: `https://${DOMAIN}`, identityType: 'https', provenance: PROVENANCE },
  })),
})

console.log(
  `agent-surface (${SERVER ? 'server' : 'static'}): ${routes.length} markdown twins, ${COLLECTIONS.map((n) => `${collections[n].records.length} ${n}`).join(' + ')} as /api/v1 files, ` +
    `${FEEDS.length} feeds x2 formats, ${FILE_DOCS.length} file docs, catalog with ${entries.length} entries`,
)
