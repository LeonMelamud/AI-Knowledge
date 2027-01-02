# ai-know

Official SDK and command line for [Guide to AI](https://ai-know.org), a free AI knowledge base:
AI concepts explained in plain language, curated AI tools and an AI news digest.

Free, read-only, no account or API key. The records are in English.

## Command line

```sh
npx ai-know search "retrieval augmented generation"
npx ai-know search image --in tools --limit 5
npx ai-know concept transfer-learning
npx ai-know news --limit 5
npx ai-know --help
```

Commands: `search`, `concept`, `tool`, `news`, `sections`, `page`. Add `--json` for
machine-readable output.

## SDK

```sh
npm install ai-know
```

```js
import { AiKnow } from 'ai-know';

const aiKnow = new AiKnow();

// Search concepts, tools and news, or one collection
for (const tool of await aiKnow.search('image', { collection: 'tools', limit: 5 })) {
  console.log(tool.name, tool.website);
}

// One record in full
const concept = await aiKnow.getConcept('transfer-learning');
console.log(concept.description, concept.url);

// A whole collection
const news = await aiKnow.listAll('news');
```

| Method | Returns |
| --- | --- |
| `search(query, { collection, section, limit })` | Matching records, best first |
| `listPage(collection, page)` | `{ data, pagination }`, 20 records |
| `listAll(collection)` | Every record of `concepts`, `tools` or `news` |
| `getConcept(id)`, `getTool(id)`, `getNewsItem(id)` | One record in full |
| `listSections()` | The sections, with their pages and sizes |
| `getPage(name)` | A page of the site as markdown |

Errors throw `AiKnowError` with the HTTP `status`. Types are included. Works in Node 18+, Deno,
Bun and browsers, with no dependencies.

`search` runs on your side: the first call downloads the lists it needs (about 40 KB compressed
for all three) and the client keeps them. Create a new client to read fresh data. The content
changes at most a few times a week.

## More

- [API documentation](https://ai-know.org/developers/) and [OpenAPI 3.1](https://ai-know.org/openapi.json)
- [llms.txt](https://ai-know.org/llms.txt)
- [Source and issues](https://github.com/LeonMelamud/AI-Knowledge/tree/main/sdk)

Guide to AI is a secondary source. Cite a record's `url`, and check a vendor's current features
and prices on the tool's own `website`.

## License

MIT, for this package. Built by [Leon Melamud](https://ai-know.org/about/).
