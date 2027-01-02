// Documents that are true only where the API function runs. agent-surface.mjs writes them
// in the Vercel build, and the function serves the same objects.
import { BASE_URL, SITE_NAME, concepts, tools } from './content.mjs'

export const MCP_URL = `${BASE_URL}api/mcp`
export const DOCS_MCP_URL = `${BASE_URL}api/mcp/docs`
export const SERVER_VERSION = '1.0.0'
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
export const RATE_LIMIT = { requests: 300, seconds: 60 }

const icons = [{ src: `${BASE_URL}favicon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] }]

// Descriptions stay within the 100 characters the server-card schema allows.
const card = (name, title, description, url) => ({
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name,
  title,
  version: SERVER_VERSION,
  description,
  websiteUrl: `${BASE_URL}developers/`,
  icons,
  remotes: [{ type: 'streamable-http', url, supportedProtocolVersions: PROTOCOL_VERSIONS }],
})

export const serverCards = {
  knowledge: card('org.ai-know/knowledge', SITE_NAME, 'Search AI concepts, curated AI tools and AI news in a free knowledge base. Read-only, no key.', MCP_URL),
  docs: card('org.ai-know/docs', `${SITE_NAME} Docs`, 'Search and read the Guide to AI API documentation. Read-only, no key.', DOCS_MCP_URL),
}

export const mcpJson = {
  name: SITE_NAME,
  description: serverCards.knowledge.description,
  url: BASE_URL,
  mcpServers: {
    'ai-know': { type: 'streamable-http', url: MCP_URL, serverCard: `${BASE_URL}.well-known/mcp/server-card.json` },
    'ai-know-docs': { type: 'streamable-http', url: DOCS_MCP_URL, serverCard: `${BASE_URL}.well-known/mcp/docs-server-card.json` },
  },
}

// RFC 9728. The empty list is the RFC's own way to say that no bearer method is supported;
// there is no authorization server and there are no scopes, so neither is listed.
export const protectedResource = {
  resource: BASE_URL.replace(/\/$/, ''),
  resource_name: `${SITE_NAME} API`,
  resource_documentation: `${BASE_URL}auth.md`,
  resource_policy_uri: `${BASE_URL}privacy-policy/`,
  resource_tos_uri: `${BASE_URL}terms-of-service/`,
  bearer_methods_supported: [],
}

/** Body of a 404 for a client that asked for markdown. */
export const notFoundMd = `# 404: no such page on ai-know.org

This address does not exist. Recover from one of these:

- [Site index for LLMs](${BASE_URL}llms.txt)
- [API documentation](${BASE_URL}developers.md)
- [Every page](${BASE_URL}sitemap.xml)
- [Home](${BASE_URL}index.md)

## Sections

${[...concepts, ...tools].map((s) => `- [${s.title}](${BASE_URL}${s.id}.md)`).join('\n')}
`
