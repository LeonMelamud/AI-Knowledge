export declare const DEFAULT_BASE_URL: 'https://ai-know.org';
export declare const VERSION: string;

export type Collection = 'concepts' | 'tools' | 'news';
export declare const COLLECTIONS: readonly Collection[];

interface RecordBase {
  /** Stable id, used by get(). */
  id: string;
  name: string;
  /** Plain text, up to about 300 characters. */
  summary: string;
  section: { id: string; title: string };
  /** The page to cite. */
  url: string;
  recordUrl: string;
}

export interface Question {
  question: string;
  answer: string;
}

export interface Concept extends RecordBase {
  type: 'concept';
}
export interface ConceptDetail extends Concept {
  /** Markdown. */
  description: string;
  questions: Question[];
  relatedConcepts: string[];
  codeExample: string | null;
}

export interface Tool extends RecordBase {
  type: 'tool';
  vendor: string | null;
  website: string | null;
}
export interface ToolDetail extends Tool {
  /** Markdown. */
  description: string;
  /** Markdown. */
  recentUpdates: string | null;
}

export interface NewsItem extends RecordBase {
  type: 'news';
  /** YYYY-MM-DD */
  date: string;
  sources: { name: string; url: string }[];
}
export interface NewsItemDetail extends NewsItem {
  /** Markdown. */
  description: string;
  questions: Question[];
}

export interface Records {
  concepts: Concept;
  tools: Tool;
  news: NewsItem;
}
export interface Details {
  concepts: ConceptDetail;
  tools: ToolDetail;
  news: NewsItemDetail;
}

export interface Section {
  id: string;
  title: string;
  collection: 'concepts' | 'tools';
  items: number;
  url: string;
  markdownUrl: string;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  nextCursor: string | null;
  next: string | null;
}

export interface SearchOptions<C extends Collection = Collection> {
  /** Search only this collection. */
  collection?: C;
  /** Only records of this section id. */
  section?: string;
  limit?: number;
}

export interface AiKnowOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
}

export declare class AiKnowError extends Error {
  status?: number;
  url?: string;
}

export declare class AiKnow {
  constructor(options?: AiKnowOptions);
  readonly baseUrl: string;
  listPage<C extends Collection>(collection: C, page?: number): Promise<{ data: Records[C][]; pagination: Pagination }>;
  listAll<C extends Collection>(collection: C): Promise<Records[C][]>;
  get<C extends Collection>(collection: C, id: string): Promise<Details[C]>;
  getConcept(id: string): Promise<ConceptDetail>;
  getTool(id: string): Promise<ToolDetail>;
  getNewsItem(id: string): Promise<NewsItemDetail>;
  listSections(): Promise<Section[]>;
  search<C extends Collection = Collection>(query: string, options?: SearchOptions<C>): Promise<Records[C][]>;
  getPage(name?: string): Promise<string>;
}

export default AiKnow;
