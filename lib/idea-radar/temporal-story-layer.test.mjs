import test from 'node:test';
import assert from 'node:assert/strict';
import { ingestTemporalStories } from './temporal-story-layer.mjs';

function makeAdmin() {
  const calls = [];
  const chain = {
    select() { return this; },
    gte() { return this; },
    order() { return this; },
    limit() { return Promise.resolve({ data: [], error: null }); },
    upsert(rows) {
      calls.push(rows);
      return { select() { return Promise.resolve({ data: rows.map((row, i) => ({ id: String(i + 1), ...row })), error: null }); } };
    },
  };
  return { calls, from() { return chain; } };
}

test('ingests temporal stories with a deterministic content hash when none is supplied', async () => {
  const admin = makeAdmin();
  const result = await ingestTemporalStories(admin, [{
    title: 'How renewables can work together for cheaper power',
    snippet: 'A partnership can be a beautiful thing, especially when each member brings a different capability to the system.',
    source: 'MIT Technology Review',
    url: 'https://www.technologyreview.com/2026/12/02/1150434/wind-and-solar/',
    publishedAt: '2026-12-02T17:01:00Z',
  }]);

  assert.equal(result.ingested, 1);
  assert.equal(admin.calls.length, 1);
  assert.match(admin.calls[0][0].content_hash, /^[a-f0-9]{64}$/);
});

test('preserves an explicit upstream content hash', async () => {
  const admin = makeAdmin();
  const supplied = 'abc123';
  await ingestTemporalStories(admin, [{
    title: 'Example story',
    snippet: 'A sufficiently long summary that gives the ingestion pipeline enough evidence to classify the story.',
    source: 'Example Source',
    url: 'https://example.com/story',
    publishedAt: '2026-12-02T17:01:00Z',
    contentHash: supplied,
  }]);
  assert.equal(admin.calls[0][0].content_hash, supplied);
});
