// The content API, version 1: one record model with two front ends.
//
//   Static files (both hosts)   /api/v1/<collection>/page/<n>.json, /api/v1/<collection>/<id>.json
//   Query API (Vercel only)     /api/v1/<collection>?q=&section=&limit=&cursor=, /api/v1/<collection>/<id>
//
// agent-surface.mjs writes the files and server/app.mjs answers the queries, both from
// the functions below, so the two can't drift.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { load } from 'js-yaml'
import { BASE_URL, DATA_DIR, concepts, tools, mdToText, truncate } from './content.mjs'

export const API_BASE = `${BASE_URL}api/v1`
export const PAGE_SIZE = 20
export const MAX_LIMIT = 50
export const NEWS_MAX_AGE_MONTHS = 6 // same window the app shows (src/lib/data.ts)

/** ASCII id, stable while the name is: "Few-Shot Learning" -> "few-shot-learning". */
export const slug = (name) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '')

// Same rule as slugify() in src/components/SectionRail.tsx: the anchor a browser scrolls to.
const anchor = (name) => name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '')

const summaryOf = (markdown) => truncate(mdToText(markdown || ''), 300)
const questionsOf = (item) => (item.commonQuestions ?? item.questions ?? []).map(({ question, answer }) => ({ question, answer }))

/** Give every record a unique id, and keep the list form (summary) next to the full one. */
function collection(name, entries) {
  const byId = new Map()
  for (const { baseId, summary, detail } of entries) {
    let id = baseId
    for (let n = 2; byId.has(id); n++) id = `${baseId}-${n}`
    const list = { id, ...summary, recordUrl: `${API_BASE}/${name}/${id}.json` }
    byId.set(id, { list, full: { ...list, ...detail } })
  }
  return { name, byId, records: [...byId.values()] }
}

const sectionRef = (section) => ({ id: section.id, title: section.title })

const newsSections = () => {
  const cutoff = new Date()
  cutoff.setMonth(cutoff.getMonth() - NEWS_MAX_AGE_MONTHS)
  return load(readFileSync(path.join(DATA_DIR, 'news_en.yaml'), 'utf8'))
    .hot_news.filter((section) => section.date && new Date(section.date) >= cutoff)
    .sort((a, b) => b.date.localeCompare(a.date))
}

export const collections = {
  concepts: collection(
    'concepts',
    concepts.flatMap((section) =>
      section.items.map((item) => ({
        baseId: slug(item.name),
        summary: {
          type: 'concept',
          name: item.name,
          summary: summaryOf(item.shortDescription || item.fullDescription),
          section: sectionRef(section),
          url: `${BASE_URL}${section.id}/#${anchor(item.name)}`,
        },
        detail: {
          description: item.fullDescription ?? item.shortDescription ?? '',
          questions: questionsOf(item),
          relatedConcepts: item.relatedConcepts ?? [],
          codeExample: item.codeExample ?? null,
        },
      })),
    ),
  ),
  tools: collection(
    'tools',
    tools.flatMap((section) =>
      section.items.map((item) => ({
        baseId: slug(item.name),
        summary: {
          type: 'tool',
          name: item.name,
          vendor: item.company ?? null,
          website: item.url ?? null,
          summary: summaryOf(item.description),
          section: sectionRef(section),
          url: `${BASE_URL}${section.id}/#${anchor(item.name)}`,
        },
        detail: { description: item.description ?? '', recentUpdates: item.recentUpdates ?? null },
      })),
    ),
  ),
  news: collection(
    'news',
    newsSections().flatMap((section) =>
      section.topics.map((topic) => ({
        baseId: `${section.date}-${slug(topic.title)}`,
        summary: {
          type: 'news',
          name: topic.title,
          date: section.date,
          summary: summaryOf(topic.description),
          section: { id: slug(section.section), title: section.section },
          sources: topic.links ?? [],
          url: `${BASE_URL}hot-news/`,
        },
        detail: { description: topic.description ?? '', questions: questionsOf(topic) },
      })),
    ),
  ),
}

export const COLLECTIONS = Object.keys(collections)

/** Concept and tool sections. News is grouped by date, not by section, so it has none to list. */
export const sections = [
  ...concepts.map((s) => ({ kind: 'concepts', section: s })),
  ...tools.map((s) => ({ kind: 'tools', section: s })),
].map(({ kind, section }) => ({
  id: section.id,
  title: section.title,
  collection: kind,
  items: section.items.length,
  url: `${BASE_URL}${section.id}/`,
  markdownUrl: `${BASE_URL}${section.id}.md`,
}))

/** One static list page, 1-indexed. */
export function staticPage(name, page) {
  const { records } = collections[name]
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE))
  const hasNext = page < totalPages
  return {
    data: records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => r.list),
    pagination: {
      page,
      pageSize: PAGE_SIZE,
      total: records.length,
      totalPages,
      hasNext,
      nextCursor: hasNext ? String(page + 1) : null,
      next: hasNext ? `${API_BASE}/${name}/page/${page + 1}.json` : null,
    },
  }
}

export const getRecord = (name, id) => collections[name]?.byId.get(id)?.full ?? null

// Words match from their start, so "rag" finds "RAG" and not "leverage".
const wordStart = (word) => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu')

/**
 * Records matching every word of the query, best match first: the whole name, then the
 * start of the name, then a word of the name, then the text. No query keeps list order.
 */
export function search(names, query = '', { section } = {}) {
  const q = query.toLowerCase().trim()
  const words = q.split(/\s+/).filter(Boolean).map(wordStart)
  const hits = []
  for (const name of names) {
    for (const { list, full } of collections[name].records) {
      if (section && list.section.id !== section) continue
      const title = list.name.toLowerCase()
      const text = `${title} ${list.vendor ?? ''} ${list.summary} ${full.description}`
      if (!words.every((word) => word.test(text))) continue
      const score = !q ? 0 : title === q ? 4 : title.startsWith(q) ? 3 : words.every((word) => word.test(title)) ? 2 : 1
      hits.push({ list, score })
    }
  }
  return hits.sort((a, b) => b.score - a.score).map((hit) => hit.list)
}
