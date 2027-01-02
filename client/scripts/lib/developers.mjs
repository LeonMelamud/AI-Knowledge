// The developers page for everything that does not run React. Same strings
// (ui_translations_en.json) and same data (developers.json, server_surface.json) as src/pages/Developers.tsx.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { SERVER } from './flags.mjs'

export function developersPage({ dataDir, ui, baseUrl, repoUrl, html }) {
  const read = (file) => JSON.parse(readFileSync(path.join(dataDir, file), 'utf8'))
  const docs = read('developers.json')
  const server = read('server_surface.json')
  ui = { ...ui, ...server.ui.en }
  const { sdkOnNpm } = read('site_flags.json')
  const { escapeHtml, p, list, link } = html

  // A block is [markdown, html]; the page is a list of titled sections of blocks.
  const text = (s) => [s, p(s)]
  const code = (s, lang = '') => [`\`\`\`${lang}\n${s}\n\`\`\``, `<pre><code>${escapeHtml(s)}</code></pre>`]
  const bullets = (items) => [items.map(([md]) => `- ${md}`).join('\n'), list(items.map(([, h]) => h))]
  const endpoints = (items) =>
    bullets(items.map((e) => [`\`GET ${e.path}\`: ${e.en}`, `<code>GET ${escapeHtml(e.path)}</code>: ${escapeHtml(e.en)}`]))
  const anchors = (items) => bullets(items.map(([href, label]) => [`[${href}](${href}): ${label}`, `${link(href, href)}: ${escapeHtml(label)}`]))

  const sections = [
    [
      ui.devStartTitle,
      text(ui.devStartText),
      code(docs.examples.curl, 'sh'),
      text(ui.devResponseText),
      code(docs.examples.response, 'json'),
      text(ui.devLoopText),
      code(docs.examples.javascript, 'js'),
    ],
    [ui.devAuthTitle, text(ui.devAuthText)],
    [
      ui.devEndpointsTitle,
      text(ui.devEndpointsText),
      endpoints(docs.endpoints),
      ...(SERVER ? [text(ui.devQueryText), endpoints(server.queryEndpoints), code(server.examples.query, 'sh')] : []),
    ],
    [ui.devPagingTitle, text(ui.devPagingText)],
    [ui.devErrorsTitle, ...(SERVER ? [text(ui.devErrorsTextServer), code(server.examples.error, 'json')] : [text(ui.devErrorsText)])],
    [ui.devVersionTitle, text(ui.devVersionText), ...(SERVER ? [text(ui.devVersionTextServer)] : [])],
    [ui.devLimitsTitle, text(ui.devLimitsText), ...(SERVER ? [text(ui.devLimitsTextServer)] : [])],
    ...(SERVER
      ? [
          [
            ui.devMcpTitle,
            text(ui.devMcpText),
            code(server.examples.mcp, 'json'),
            bullets(server.mcpTools.map((t) => [`\`${t.name}\`: ${t.en}`, `<code>${t.name}</code>: ${escapeHtml(t.en)}`])),
            text(ui.devMcpDocsText),
          ],
        ]
      : []),
    [
      ui.devSdkTitle,
      ...(sdkOnNpm
        ? [text(ui.devSdkTextNpm), code(docs.examples.sdk, 'js'), code(docs.examples.cli, 'sh'), anchors([['https://www.npmjs.com/package/ai-know', 'npm']])]
        : [text(ui.devSdkText)]),
      anchors([[`${repoUrl}/tree/main/sdk`, 'source']]),
    ],
    [ui.devBrowserTitle, text(ui.devBrowserText)],
    [
      ui.devFilesTitle,
      anchors([
        [`${baseUrl}openapi.json`, ui.devFilesOpenapi],
        [`${baseUrl}.well-known/ard.json`, ui.devFilesCatalog],
        [`${baseUrl}llms.txt`, ui.devFilesLlms],
        [`${baseUrl}feeds/concepts.jsonl`, ui.devFilesFeeds],
      ]),
    ],
    [ui.devHelpTitle, text(ui.devHelpText), anchors([[`${repoUrl}/issues`, 'issues']])],
  ]

  return {
    body: `<h1>${escapeHtml(ui.devTitle)}</h1>
    ${p(ui.devIntro)}
    ${sections.map(([title, ...blocks]) => `<h2>${escapeHtml(title)}</h2>\n    ${blocks.map(([, h]) => h).join('\n    ')}`).join('\n    ')}`,
    markdown: `# ${ui.devTitle}

> ${ui.devDescription} Canonical page: ${baseUrl}developers/

${ui.devIntro}

${sections.map(([title, ...blocks]) => `## ${title}\n\n${blocks.map(([md]) => md).join('\n\n')}`).join('\n\n')}

---
Site index: ${baseUrl}llms.txt
`,
  }
}
