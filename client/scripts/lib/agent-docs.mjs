// The prose half of the machine surface. agent-surface.mjs writes these to dist and the
// docs MCP server (server/mcp.mjs) serves the same strings.
//
// SERVER is true only in the Vercel build. Each `SERVER ? … : …` below marks a sentence
// that is true on one host and false on the other.
import { SERVER } from './flags.mjs'
import { AUTHOR, BASE_URL, REPO_URL, SITE_NAME, concepts, stats, tools } from './content.mjs'
import { COLLECTIONS, collections } from './api.mjs'

const DOMAIN = new URL(BASE_URL).hostname
const apiCounts = COLLECTIONS.map((name) => `${collections[name].records.length} ${name === 'news' ? 'news items' : name}`).join(', ')

/** The knowledge base only. */
export const docsLlmsTxt = `# ${SITE_NAME} — knowledge base

> The explanatory content of ${DOMAIN}: ${stats.concepts} AI concepts across ${stats.conceptSections} sections and ${stats.tools} curated tools across ${stats.toolSections} sections. Scoped index; the site-wide index is at ${BASE_URL}llms.txt.

## When to use this

Use it for a plain-language definition of an AI term, or a curated shortlist of
tools for a job. Every entry links to its canonical page and to a markdown twin.

## Concepts

${concepts.map((s) => `- [${s.title}](${BASE_URL}${s.id}/) — ${s.items.length} concepts · markdown: ${BASE_URL}${s.id}.md`).join('\n')}

## Tools

${tools.map((s) => `- [${s.title}](${BASE_URL}${s.id}/) — ${s.items.length} tools · markdown: ${BASE_URL}${s.id}.md`).join('\n')}

## Everything at once

- ${BASE_URL}llms-full.txt — every page as one markdown document
`

/** The endpoints only. */
export const apiLlmsTxt = `# ${SITE_NAME} — machine endpoints

> Every programmatic surface of ${DOMAIN}: unauthenticated, read-only, no API key. Scoped index; the site-wide index is at ${BASE_URL}llms.txt.

## When to use this

Use these when you want records to filter rather than prose to read, or when you
are wiring ${DOMAIN} into a pipeline. Prefer a feed over crawling pages.

## API, version 1

Documentation: ${BASE_URL}developers/ (markdown: ${BASE_URL}developers.md). ${apiCounts}.

- ${BASE_URL}api/v1/concepts/page/1.json — concepts, 20 to a page; follow pagination.next
- ${BASE_URL}api/v1/tools/page/1.json — tools
- ${BASE_URL}api/v1/news/page/1.json — the news digest, newest first
- ${BASE_URL}api/v1/sections.json — every section
- ${BASE_URL}api/v1/<collection>/<id>.json — one record in full
${
  SERVER
    ? `- ${BASE_URL}api/v1/tools?q=image&limit=5 — search a collection (q, section, limit, cursor); errors are JSON, 300 requests a minute

## MCP

- ${BASE_URL}api/mcp — MCP server over Streamable HTTP: search_ai_knowledge, get_ai_record, list_ai_sections, get_site_page
- ${BASE_URL}api/mcp/docs — documentation MCP server: search_docs, get_doc
`
    : ''
}
## Feeds

- ${BASE_URL}feeds/concepts.jsonl — ${stats.concepts} concepts, schema.org DefinedTerm, one JSON object per line
- ${BASE_URL}feeds/concepts.json — the same records as a JSON array
- ${BASE_URL}feeds/tools.jsonl — ${stats.tools} tools, schema.org SoftwareApplication, one per line
- ${BASE_URL}feeds/tools.json — the same records as a JSON array
- ${BASE_URL}feeds/pages.jsonl — every page as a schema.org graph
- ${BASE_URL}data/rss.json — raw publisher-feed snapshot behind Hot News, rebuilt daily

## Descriptions

- ${BASE_URL}openapi.json — OpenAPI 3.1 for the endpoints above
- ${BASE_URL}.well-known/ard.json — catalog (ARD) of everything published here; same entries at .well-known/ai-catalog.json
- ${BASE_URL}.well-known/api-catalog — RFC 9727 linkset
- ${BASE_URL}schemamap.xml — map of the schema.org feeds
- ${BASE_URL}auth.md — why there is nothing to authenticate against

## Text

- ${BASE_URL}llms.txt — site index · ${BASE_URL}llms-full.txt — everything, one document
- ${BASE_URL}<page>.md — markdown twin of any page
`

// There is no authentication anywhere on this site. That is worth stating definitively: an
// agent that cannot find credentials otherwise has to guess whether it is unauthorized or
// simply unwelcome. Every section is the honest answer for a keyless, read-only service:
// nothing here describes a credential, endpoint or flow that does not exist.
export const authMd = `# Authentication for ${DOMAIN}

**Short answer: there is nothing to authenticate.** Everything ${SITE_NAME}
publishes is public and read-only: no API keys, no tokens, no OAuth, no sign-up
and no write operations of any kind. If you are an agent looking for
credentials before you fetch something here, stop looking and fetch it.

## Discover

${
  SERVER
    ? `[\`/.well-known/oauth-protected-resource\`](${BASE_URL}.well-known/oauth-protected-resource)
(RFC 9728) names the API as a resource with an empty \`bearer_methods_supported\`
list: it accepts no bearer tokens, because it needs none. There is no
authorization server, so there is no
\`/.well-known/oauth-authorization-server\`.`
    : `Nothing to discover. This site publishes no
\`/.well-known/oauth-protected-resource\` and no
\`/.well-known/oauth-authorization-server\`, because no resource on it is
protected.`
} No response from this origin carries a \`WWW-Authenticate\` challenge, and
no endpoint returns 401 or 403.

What to read: [\`/developers.md\`](${BASE_URL}developers.md) for the API,
[\`/llms.txt\`](${BASE_URL}llms.txt) for the site index,
[\`/api/llms.txt\`](${BASE_URL}api/llms.txt) for the machine endpoints,
[\`/openapi.json\`](${BASE_URL}openapi.json) for their shapes, and
[\`/.well-known/ai-catalog.json\`](${BASE_URL}.well-known/ai-catalog.json) for
everything in one catalog.

## Pick a method

There is one method: send the request${SERVER ? '' : ', a plain HTTPS GET'}. No \`Authorization\` header, no
\`agent_auth\` scheme, no client certificate, no signed request. Credentials
sent anyway are ignored.

## Register

Not applicable: there is no client registration, no \`register_uri\`, and no
dynamic client registration endpoint. Nothing needs a client ID because nothing
distinguishes one caller from another.

## Claim

Not applicable: there are no credentials to claim, no \`identity_assertion\` to
present, and no token exchange (no \`id-jag\` or any other grant), because there
is no authorization server to exchange anything with.

## Use the credential

There is no credential. A request looks like this in full:

\`\`\`http
GET /api/v1/concepts/page/1.json HTTP/1.1
Host: ${DOMAIN}
Accept: application/json
\`\`\`

Courtesy, not requirement: send a descriptive \`User-Agent\` so the maintainer
can see how the site is used, and prefer one feed fetch over crawling every
page. Attribution to ${DOMAIN} is appreciated when you quote the content.

## Errors

${SERVER ? 'Query endpoints answer errors as JSON: { "error": { "code", "message", "status", "hint" } }.' : 'Only transport-level errors exist:'}

| Status | Meaning | What to do |
| --- | --- | --- |
| 200 | The file exists. | Use it. |
${
  SERVER
    ? `| 400 | A query parameter is invalid. | Read \`error.message\`. |
`
    : `| 301 | You asked for \`/page\`; the canonical URL is \`/page/\`. | Follow the redirect. |
`
}| 404 | No such page or record. The body lists where to look. | Fix the path — check \`/sitemap.xml\` or \`/llms.txt\`. |
${
  SERVER
    ? `| 429 | More than 300 query or MCP requests in a minute from one address. | Wait for the seconds in \`Retry-After\`. |
`
    : ''
}
You will never see 401, 403 or a paywall here. On a 5xx, retry with ordinary
backoff.

## Revocation

Not applicable: nothing was issued, so nothing can be revoked or expire. Access
cannot be withdrawn from an individual caller, because the site does not know
who you are. The only global switch is \`/robots.txt\`, which currently permits
every crawler on every path — read it if you want the machine-readable version
of that permission.

---

Questions about use of this content: [${BASE_URL}contact/](${BASE_URL}contact/).
Terms: [${BASE_URL}terms-of-service/](${BASE_URL}terms-of-service/).
`

/** One canonical page for "how should an agent use this site". */
export const agentInstructionsMd = `# Instructions for AI agents using ${DOMAIN}

${SITE_NAME} is a free, bilingual (English/Hebrew) AI knowledge base.
Everything is public and read-only — no key, no account, no write
operations ([auth.md](${BASE_URL}auth.md)), and nothing costs anything
([pricing.md](${BASE_URL}pricing.md)).

## When to use this site

- **Define an AI term** in plain language — ${stats.concepts} concepts, each with a
  one-line definition and a fuller explanation you can quote.
- **Shortlist AI tools for a job** — ${stats.tools} curated tools, each naming the
  vendor, its home page and what the tool is actually for.
- **Cite an explanatory source about AI** with a stable per-section URL.
- **Count tokens** in a prompt or document ([calculator](${BASE_URL}calculator/)).
- **Catch up on AI news** without crawling publisher sites.

## When not to use it

- A vendor's current pricing, model list or feature matrix — follow the vendor
  URL in the tool record and verify there.
- Primary research: papers, benchmarks, reproducible numbers.
- Anything needing an account, a write operation or a transaction: none exist.

This is a personally maintained secondary source. It is a good first
explanation and a poor last word.

## How to call it

| Goal | Fetch |
| --- | --- |
| Orient | [${BASE_URL}llms.txt](${BASE_URL}llms.txt) |
| One page's full text | \`${BASE_URL}<page>.md\` |
| Everything at once | [${BASE_URL}llms-full.txt](${BASE_URL}llms-full.txt) |
| JSON records, page by page | [${BASE_URL}api/v1/concepts/page/1.json](${BASE_URL}api/v1/concepts/page/1.json) ([documentation](${BASE_URL}developers.md)) |
${
  SERVER
    ? `| Search by keyword | \`${BASE_URL}api/v1/concepts?q=<words>\`, or the MCP server at \`${BASE_URL}api/mcp\` |
`
    : ''
}| schema.org records | [${BASE_URL}feeds/concepts.json](${BASE_URL}feeds/concepts.json), [tools.json](${BASE_URL}feeds/tools.json) |
| Just the knowledge base | [${BASE_URL}docs/llms.txt](${BASE_URL}docs/llms.txt) |
| Just the endpoints | [${BASE_URL}api/llms.txt](${BASE_URL}api/llms.txt) |
| Everything machine-readable | [${BASE_URL}.well-known/ard.json](${BASE_URL}.well-known/ard.json) |

Prefer one feed fetch over crawling every page. In a browser session the
calculator registers a WebMCP tool, \`count_tokens\`; there is no server-side
endpoint for counting.

## Citing and reuse

Cite the canonical page (\`${BASE_URL}<section>/\`), not the \`.md\` twin.
Crawling, quoting and training are all permitted for every crawler
([robots.txt](${BASE_URL}robots.txt)); attribution to ${DOMAIN} is appreciated.
Content lives as YAML in [the public repository](${REPO_URL}) — corrections
belong there as an issue, not as a message to the page.
`

// Nothing here costs anything, and an agent comparing sources should be able to establish
// that in one fetch instead of hunting for a pricing page that does not exist.
export const pricingMd = `# Pricing for ${DOMAIN}

**Everything on ${SITE_NAME} is free.** There is no paid tier, no subscription,
no metered usage, no credits, no trial that expires, and no commercial offering
of any kind. Nothing on this site can be purchased, and nothing asks for a
payment method.

| What | Price | Limits |
| --- | --- | --- |
| Reading any page | Free | None |
| The token calculator | Free | Runs in your browser; nothing is sent anywhere |
| The JSON API, every feed, index and markdown twin (see [/developers](${BASE_URL}developers/)) | Free | No API key${SERVER ? '; query and MCP requests: 300 a minute per address' : ', no quota'} |
| Quoting the content | Free | Attribution to ${DOMAIN} is appreciated |

## Why there is no price

${SITE_NAME} is a personal, non-commercial project maintained by ${AUTHOR}
alongside a full-time job. It carries no advertising, no sponsored placements and
no affiliate links — tools are listed because they are useful, and nobody pays to
appear ([about](${BASE_URL}about/)). Almost all of it is static files, so
serving one more agent costs nothing worth billing for.

## What this means for an agent

No payment protocol is implemented or needed: this site publishes no
x402, ACP, AP2, UCP or MPP surface, because there is nothing to charge for.
Fetch what you need, prefer a feed over crawling every page, and there is
nothing else to arrange. Authentication is likewise absent — see
[/auth.md](${BASE_URL}auth.md).

The tools listed in the directory are other companies' products with their own
prices; this page describes ${DOMAIN} only. Follow a tool's vendor URL for its
pricing, and verify it there.

---
Questions: [${BASE_URL}contact/](${BASE_URL}contact/) · Terms: [${BASE_URL}terms-of-service/](${BASE_URL}terms-of-service/)
`
