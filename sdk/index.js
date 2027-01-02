/**
 * Guide to AI SDK: a small client for the public API of https://ai-know.org.
 *
 * Read-only, free, no account or API key. Zero dependencies; works in Node 18+, Deno, Bun
 * and browsers (anything with fetch). It reads the static version 1 files, so it needs no
 * server beyond the website itself.
 */

export const DEFAULT_BASE_URL = 'https://ai-know.org';
export const VERSION = '1.0.0';
export const COLLECTIONS = Object.freeze(['concepts', 'tools', 'news']);

/** Error for any answer that is not the JSON that was asked for, with the HTTP status. */
export class AiKnowError extends Error {
  constructor(message, { status, url } = {}) {
    super(message);
    this.name = 'AiKnowError';
    this.status = status;
    this.url = url;
  }
}

function trimTrailingSlashes(url) {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

function checkCollection(name) {
  if (!COLLECTIONS.includes(name)) throw new TypeError(`Unknown collection "${name}". Use one of: ${COLLECTIONS.join(', ')}`);
}

// Words match from their start, so "rag" finds "RAG" and not "leverage".
const wordStart = word => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu');

export class AiKnow {
  #lists = new Map();

  /**
   * @param {{ baseUrl?: string, fetch?: typeof fetch }} [options]
   */
  constructor(options = {}) {
    this.baseUrl = trimTrailingSlashes(options.baseUrl ?? DEFAULT_BASE_URL);
    this.fetch = options.fetch ?? globalThis.fetch?.bind(globalThis);
    if (typeof this.fetch !== 'function') throw new Error('No fetch available: pass options.fetch or use Node 18+');
  }

  async #get(path, accept) {
    const url = `${this.baseUrl}${path}`;
    const headers = { Accept: accept };
    // Browsers set their own User-Agent, and a custom one would trigger a CORS preflight.
    if (typeof window === 'undefined') headers['User-Agent'] = `ai-know-sdk/${VERSION} (+https://ai-know.org/developers/)`;
    const response = await this.fetch(url, { headers });
    if (!response.ok) {
      const message = response.status === 404 ? `Not found: ${path}` : `ai-know.org answered HTTP ${response.status} for ${path}`;
      throw new AiKnowError(message, { status: response.status, url });
    }
    return response;
  }

  async #json(path) {
    const response = await this.#get(path, 'application/json');
    try {
      return await response.json();
    } catch {
      throw new AiKnowError(`Expected JSON from ${path}`, { status: response.status, url: `${this.baseUrl}${path}` });
    }
  }

  /** One page of a collection, 20 records: `{ data, pagination }`. Pages start at 1. */
  async listPage(collection, page = 1) {
    checkCollection(collection);
    if (!Number.isInteger(page) || page < 1) throw new TypeError('page must be a whole number from 1');
    return this.#json(`/api/v1/${collection}/page/${page}.json`);
  }

  /** Every record of a collection, fetched once per client. News comes newest first. */
  listAll(collection) {
    checkCollection(collection);
    if (!this.#lists.has(collection)) {
      const load = async () => {
        const first = await this.listPage(collection);
        const rest = Array.from({ length: first.pagination.totalPages - 1 }, (_, i) => this.listPage(collection, i + 2));
        return [first, ...(await Promise.all(rest))].flatMap(page => page.data);
      };
      // A failure must not stick, or every later call would fail too.
      this.#lists.set(
        collection,
        load().catch(error => {
          this.#lists.delete(collection);
          throw error;
        })
      );
    }
    return this.#lists.get(collection);
  }

  /** One record in full. Throws AiKnowError with status 404 when there is none. */
  async get(collection, id) {
    checkCollection(collection);
    if (!id) throw new TypeError('get needs a record id');
    return (await this.#json(`/api/v1/${collection}/${encodeURIComponent(id)}.json`)).data;
  }

  getConcept(id) {
    return this.get('concepts', id);
  }

  getTool(id) {
    return this.get('tools', id);
  }

  getNewsItem(id) {
    return this.get('news', id);
  }

  /** The concept and tool sections, with their pages and sizes. */
  async listSections() {
    return (await this.#json('/api/v1/sections.json')).data;
  }

  /**
   * Records whose name, vendor or summary contain every word, best match first. The search
   * runs here, over the lists; the first one downloads them.
   */
  async search(query, { collection, section, limit } = {}) {
    if (collection !== undefined) checkCollection(collection);
    const text = String(query ?? '').toLowerCase().trim();
    const words = text.split(/\s+/).filter(Boolean).map(wordStart);
    if (!words.length) throw new TypeError('search needs at least one word');

    const lists = await Promise.all((collection ? [collection] : COLLECTIONS).map(name => this.listAll(name)));
    const hits = [];
    for (const record of lists.flat()) {
      if (section && record.section.id !== section) continue;
      const name = record.name.toLowerCase();
      if (!words.every(word => word.test(`${name} ${record.vendor ?? ''} ${record.summary}`))) continue;
      const score = name === text ? 4 : name.startsWith(text) ? 3 : words.every(word => word.test(name)) ? 2 : 1;
      hits.push({ record, score });
    }
    return hits
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(hit => hit.record);
  }

  /** A page of the site as markdown, for example "ai-basics". */
  async getPage(name = 'index') {
    return (await this.#get(`/${encodeURIComponent(name)}.md`, 'text/markdown')).text();
  }
}

export default AiKnow;
