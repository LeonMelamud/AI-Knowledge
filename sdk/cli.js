#!/usr/bin/env node
/**
 * ai-know: command line for Guide to AI (https://ai-know.org).
 * Run `ai-know --help`.
 */

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { AiKnow, AiKnowError, VERSION } from './index.js';

const HELP = `ai-know ${VERSION}: read the Guide to AI knowledge base from the terminal

Usage: ai-know <command> [arguments] [options]

Commands:
  search <words>        Search concepts, tools and news
  concept <id>          One concept in full
  tool <id>             One tool in full
  news                  The newest AI news
  news <id>             One news item in full
  sections              The concept and tool sections
  page <name>           A page of the site as markdown, e.g. ai-basics

Options:
  --in <collection>     search: only concepts, tools or news
  --section <id>        search: only this section (see \`ai-know sections\`)
  --limit <n>           How many results (default 10)
  --json                Print the raw JSON
  --base-url <url>      Site to read (default https://ai-know.org)
  -h, --help            Show this help
  -v, --version         Show the version

Examples:
  ai-know search "retrieval augmented generation"
  ai-know search image --in tools --limit 5
  ai-know concept transfer-learning

Free, no API key. Docs: https://ai-know.org/developers/`;

const FLAGS_WITH_VALUES = new Set(['in', 'section', 'limit', 'base-url']);
const FLAGS = new Set(['json', 'help', 'version']);

export function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h') options.help = true;
    else if (arg === '-v') options.version = true;
    else if (arg.startsWith('--')) {
      const [name, inline] = arg.slice(2).split(/=(.*)/s, 2);
      if (FLAGS.has(name)) options[name] = true;
      else if (FLAGS_WITH_VALUES.has(name)) {
        const value = inline ?? argv[++i];
        if (value === undefined) throw new Error(`--${name} needs a value`);
        options[name] = value;
      } else throw new Error(`Unknown option --${name}. Run ai-know --help.`);
    } else positional.push(arg);
  }
  return { command: positional[0], args: positional.slice(1), options };
}

function line(record) {
  const meta = [record.type, record.date, record.vendor, record.section.title].filter(Boolean).join(' · ');
  return `${record.name}\n  ${meta}\n  ${record.website ?? record.url}\n  id: ${record.id}`;
}

function full(record) {
  const sources = (record.sources ?? []).map(source => `${source.name}: ${source.url}`);
  return [line(record), record.description, record.recentUpdates, record.codeExample, sources.length ? `Sources:\n${sources.join('\n')}` : null, `Cite: ${record.url}`]
    .filter(Boolean)
    .join('\n\n');
}

export async function run(argv, { client, out = console.log } = {}) {
  const { command, args, options } = parseArgs(argv);
  if (options.version) return out(VERSION);
  if (options.help || !command) return out(HELP);

  const limit = Number(options.limit ?? 10);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit must be a whole number from 1');
  const api = client ?? new AiKnow({ baseUrl: options['base-url'] });
  const print = (value, text) => out(options.json ? JSON.stringify(value, null, 2) : text(value));
  const records = list => list.map(line).join('\n\n') || 'Nothing found.';
  const id = () => {
    if (!args[0]) throw new Error(`${command} needs an id. Find one with: ai-know search <words>`);
    return args[0];
  };

  switch (command) {
    case 'search':
      if (!args.length) throw new Error('search needs at least one word');
      return print(await api.search(args.join(' '), { collection: options.in, section: options.section, limit }), records);
    case 'concept':
      return print(await api.getConcept(id()), full);
    case 'tool':
      return print(await api.getTool(id()), full);
    case 'news':
      if (args[0]) return print(await api.getNewsItem(args[0]), full);
      return print((await api.listAll('news')).slice(0, limit), records);
    case 'sections':
      return print(await api.listSections(), list => list.map(s => `${s.id}\t${s.collection}\t${s.items}\t${s.title}`).join('\n'));
    case 'page':
      return out(await api.getPage(args[0]));
    default:
      throw new Error(`Unknown command "${command}". Run ai-know --help.`);
  }
}

function isMain() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  run(process.argv.slice(2)).catch(error => {
    const prefix = error instanceof AiKnowError && error.status ? `HTTP ${error.status}: ` : '';
    console.error(`ai-know: ${prefix}${error.message}`);
    process.exitCode = 1;
  });
}
