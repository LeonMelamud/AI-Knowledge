import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseArgs, run } from '../cli.js';
import { AiKnow, AiKnowError, VERSION } from '../index.js';
import pkg from '../package.json' with { type: 'json' };

const section = { id: 'techniques', title: 'Techniques' };
const concept = (id, name, summary) => ({ id, type: 'concept', name, summary, section, url: `https://ai-know.org/techniques/#${id}`, recordUrl: '' });
const pages = {
  1: [concept('rag', 'RAG (Retrieval-Augmented Generation)', 'Grounds answers in documents.'), concept('few-shot', 'Few-Shot Learning', 'Learns with leverage from examples.')],
  2: [concept('transfer-learning', 'Transfer Learning', 'Reuses a trained model, often with RAG.')],
};

function fakeFetch(routes = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ url, path, init });
    const list = /^\/api\/v1\/concepts\/page\/(\d+)\.json$/.exec(path);
    const body = routes[path] ?? (list && { data: pages[list[1]], pagination: { total: 3, totalPages: 2, hasNext: list[1] === '1' } });
    if (!body) return { ok: false, status: 404, json: async () => JSON.parse('<html>') };
    return { ok: true, status: 200, json: async () => body, text: async () => body };
  };
  return { fetch, calls };
}

describe('AiKnow', () => {
  it('reads every page of a collection once', async () => {
    const { fetch, calls } = fakeFetch();
    const api = new AiKnow({ fetch, baseUrl: 'https://ai-know.org//' });
    assert.deepEqual((await api.listAll('concepts')).map(r => r.id), ['rag', 'few-shot', 'transfer-learning']);
    await api.listAll('concepts');
    assert.deepEqual(calls.map(c => c.url), ['https://ai-know.org/api/v1/concepts/page/1.json', 'https://ai-know.org/api/v1/concepts/page/2.json']);
  });

  it('ranks names first and matches from the start of a word', async () => {
    const api = new AiKnow(fakeFetch());
    const ids = async (...args) => (await api.search(...args)).map(r => r.id);
    assert.deepEqual(await ids('rag', { collection: 'concepts' }), ['rag', 'transfer-learning']);
    assert.deepEqual(await ids('rag', { collection: 'concepts', limit: 1 }), ['rag']);
    assert.deepEqual(await ids('rag', { collection: 'concepts', section: 'other' }), []);
    assert.deepEqual(await ids('c++ (', { collection: 'concepts' }), []);
    await assert.rejects(api.search('  '), TypeError);
    await assert.rejects(api.search('x', { collection: 'nope' }), /Unknown collection/);
  });

  it('turns an HTML 404 into AiKnowError and retries after a failure', async () => {
    const routes = {};
    const api = new AiKnow(fakeFetch(routes));
    await assert.rejects(api.getConcept('missing'), error => error instanceof AiKnowError && error.status === 404);
    await assert.rejects(api.listAll('tools'), AiKnowError);
    routes['/api/v1/tools/page/1.json'] = { data: [], pagination: { totalPages: 1 } };
    assert.deepEqual(await api.listAll('tools'), []);
  });

  it('encodes ids and unwraps data', async () => {
    const { fetch, calls } = fakeFetch({ '/api/v1/concepts/a%2Fb.json': { data: { id: 'a/b' } } });
    assert.equal((await new AiKnow({ fetch }).getConcept('a/b')).id, 'a/b');
    assert.equal(calls[0].init.headers.Accept, 'application/json');
  });

  it('states the version it ships as', () => assert.equal(VERSION, pkg.version));
});

describe('cli', () => {
  const print = async (argv, routes) => {
    const lines = [];
    await run(argv, { client: new AiKnow(fakeFetch(routes)), out: s => lines.push(s) });
    return lines.join('\n');
  };

  it('parses commands, values and flags', () => {
    assert.deepEqual(parseArgs(['search', 'a', 'b', '--limit', '5', '--json', '--in=tools']), {
      command: 'search',
      args: ['a', 'b'],
      options: { limit: '5', json: true, in: 'tools' },
    });
    assert.throws(() => parseArgs(['search', '--limit']), /needs a value/);
    assert.throws(() => parseArgs(['search', '--nope']), /Unknown option/);
  });

  it('prints results as text or JSON', async () => {
    assert.match(await print(['search', 'rag', '--in', 'concepts']), /^RAG .*\n {2}concept · Techniques\n {2}https:\/\/ai-know\.org\/techniques\/#rag\n {2}id: rag/);
    assert.equal(JSON.parse(await print(['search', 'rag', '--in', 'concepts', '--json']))[0].id, 'rag');
    const detail = { '/api/v1/concepts/rag.json': { data: { ...pages[1][0], description: 'Full text' } } };
    assert.match(await print(['concept', 'rag'], detail), /Full text\n\nCite: https/);
  });

  it('shows help and refuses what it does not know', async () => {
    assert.match(await print([]), /Usage: ai-know <command>/);
    await assert.rejects(print(['nope']), /Unknown command/);
    await assert.rejects(print(['concept']), /needs an id/);
    await assert.rejects(print(['search', 'x', '--limit', 'many']), /whole number/);
  });
});
