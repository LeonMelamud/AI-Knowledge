# AGENTS.md — working in this repository

Static bilingual (English/Hebrew) AI knowledge base published at
**https://ai-know.org** (GitHub Pages). React 19 + TypeScript + Vite 8 +
Tailwind 4 + react-router 7. Content is data, not components: it lives as YAML
and JSON under `client/data/`.

## Commands

Everything runs from `client/` — there is no root `package.json`.

```bash
cd client
npm ci
npm run dev      # vite dev server
npm run lint     # oxlint
npm run build    # tsc -b && vite build && postbuild (prerender + agent surface)
npm run preview  # serve dist/ exactly as GitHub Pages will
npm test         # node:test: the API function, OpenAPI, catalogs, both build variants
```

`npm run build` is the gate for content: it type-checks, bundles, and then
regenerates every derived file. Run it before proposing a change, and run
`npm test` too when you touch `scripts/`, `server/`, `vercel.json` or a UI string.
The SDK has its own tests: `cd sdk && npm test`.

## Layout

```
client/data/            content — edit here, not in components
  concepts_{en,he}.yaml   explained AI concepts (sections → items)
  links_{en,he}.yaml      curated tool directory (sections → items)
  news_{en,he}.yaml       AI news digest (weekly, Saturdays, local Hermes cron)
  ui_translations_{en,he}.json   every UI string, both languages
  developers.json         endpoints and examples of the /developers page
  server_surface.json     strings only the Vercel build shows (see Two hosts)
  site_flags.json         sdkOnNpm: set to true once the ai-know package is published
client/src/             app: pages/, components/, lib/ (data.ts, i18n.tsx, webmcp.ts)
client/public/          served verbatim: robots.txt, llms.txt, skills/, images/
client/scripts/         build pipeline (see below)
client/api/, client/server/   the one Vercel Function: query API and MCP servers
client/vercel.json      routing, headers and build command for Vercel
client/test/            node:test, no dependencies
sdk/                    the ai-know npm package (SDK and CLI)
.github/workflows/      static.yml deploys on push to main + daily
```

## The build pipeline

`npm run build` ends with two postbuild scripts, both fed by
`client/scripts/lib/content.mjs` — the single route model derived from the YAML:

- `prerender.mjs` writes real HTML for every route: per-route title/description/
  OG/canonical, per-route JSON-LD, and the page's content inside `#root`.
  Without it the shipped HTML has ~35 characters of body text, because the app
  renders client-side; crawlers and AI agents see the prerendered copy and
  browsers replace it on load.
- `agent-surface.mjs` writes the machine-readable half: markdown twin of every
  page (`/<page>.md`), `llms-full.txt`, JSONL schema.org feeds, `schemamap.xml`,
  the `/api/v1/` JSON files (`lib/api.mjs`), `/.well-known/ard.json` and
  `/.well-known/ai-catalog.json`, the agent-skills index, `/.well-known/api-catalog`
  and `openapi.json`.

What each generated file is for, what was deliberately left out, and what is
still worth doing: [`docs/agent-readiness.md`](docs/agent-readiness.md).

**If you add or rename a route or a section, change it in four places**:
`client/src/App.tsx` (the SPA route; sections need none), `client/scripts/lib/content.mjs`
(title, description, body and markdown), `client/public/llms.txt` (the curated index)
and the page list in `client/vercel.json` (`npm test` compares it). The sitemap, feeds
and catalogs follow automatically.

## Two hosts

The live site is on GitHub Pages. The same commit also builds for Vercel, where one
function adds MCP servers, a query API and content negotiation. `VITE_SERVER_SURFACE=1`,
set only by the build command in `client/vercel.json`, switches those on
(`scripts/lib/flags.mjs`, `__SERVER__` in the client).

**Never describe a server feature outside that flag.** On Pages it would be a false claim,
and `test/surface.test.mjs` fails. Moving the domain is a decision for the owner:
[`docs/hosting-move.md`](docs/hosting-move.md).

## Conventions

- **Content in data files.** New concepts and tools are YAML entries. Both the
  `_en` and `_he` file get the entry — `scripts/check-content-parity.py` checks
  the two languages line up.
- **UI strings go through i18n.** `t('key')` / `tList('key')` from
  `src/lib/i18n.tsx`, with the key added to both `ui_translations_*.json`. Never
  hardcode user-visible English in a component.
- **RTL is real.** Hebrew is the default language and sets `dir="rtl"` on
  `<html>`. Use logical Tailwind utilities (`ps-`/`pe-`, `ms-`/`me-`), not
  `pl-`/`pr-`.
- **No runtime data fetching** beyond `public/data/*.json`. YAML is imported at
  build time via `@rollup/plugin-yaml` and typed in `src/lib/data.ts`.
- **Markdown content is rendered through `components/Markdown.tsx`** (escapes
  HTML). Never introduce `dangerouslySetInnerHTML`.
- **External links** carry `target="_blank" rel="noreferrer"`.
- Comments explain constraints, not mechanics. Match the surrounding density.

## Things that will bite you

- The prerendered body lives inside `#root` and is replaced by
  `createRoot().render()`, not hydrated. Do not add `hydrateRoot` — the
  prerendered markup is deliberately not a React tree.
- `client/public/` files are copied verbatim: a change to `robots.txt` or
  `llms.txt` ships to production as written.
- Pushing to `main` deploys. `.github/workflows/static.yml` also rebuilds daily,
  so an unmerged local fix does not stop yesterday's content from redeploying.
- Status ledger: `NEXT-STEPS.md` is the source of truth for open work; update it
  in the same commit when you finish, verify or drop an item (commit/PR/date). The
  content crons push straight to `main`, so `git fetch` and read `origin/main`
  before judging content freshness; a local checkout can lag weeks.
- The site is served from a custom domain at the root (`vite.config.ts` sets
  `base: '/'`); relative asset paths break on GitHub's `*.github.io/repo` URL by
  design.
- Content is agent-facing on purpose. When you change a page's meaning, the
  markdown twin and feeds regenerate automatically — but the hand-curated
  `llms.txt` summary does not.

## Definition of done

`npm run lint` clean, `npm run build` green, `npm test` passing, and — for anything touching content
or the pipeline — `npm run verify:agents`, which checks `dist/` the way a crawler
or an agent-readiness scanner does: every page has an `<h1>` and real body text,
its `.md` twin exists with frontmatter, every `<script type="application/ld+json">`
block parses, and every catalog digest matches the file it names.
