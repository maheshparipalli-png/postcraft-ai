import test from 'node:test';
import assert from 'node:assert/strict';
import { getYouTubeTranscript, extractYouTubeVideoId } from './youtube-transcript.ts';

const videoUrl = 'https://www.youtube.com/watch?v=gd4m-zLY2sI';
const transcript = 'This is a sufficiently long transcript used to verify the extraction pipeline. '.repeat(5);
function playerHtml(tracks = []) {
  return `ytInitialPlayerResponse = ${JSON.stringify({ captions: { playerCaptionsTracklistRenderer: { captionTracks: tracks } } })};`;
}
function response(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

test('extracts a video ID from supported YouTube URL forms', () => {
  assert.equal(extractYouTubeVideoId(videoUrl), 'gd4m-zLY2sI');
  assert.equal(extractYouTubeVideoId('https://youtu.be/gd4m-zLY2sI'), 'gd4m-zLY2sI');
  assert.equal(extractYouTubeVideoId('https://example.com/watch?v=gd4m-zLY2sI'), '');
});

test('tries another advertised caption language when English caption response is empty', async () => {
  process.env.YOUTUBE_TRANSCRIPT_API_KEY = '';
  let calls = 0;
  const fetchSource = async () => {
    calls += 1;
    return new Response(calls === 1 ? '' : `<transcript><text>${transcript}</text></transcript>`, { status: 200 });
  };
  try {
    const result = await getYouTubeTranscript(videoUrl, playerHtml([
      { languageCode: 'en', baseUrl: 'https://captions.example/en' },
      { languageCode: 'hi', baseUrl: 'https://captions.example/hi' },
    ]), fetchSource);
    assert.equal(result.status, 'available');
    assert.equal(result.method, 'captions');
    assert.equal(result.language, 'hi');
    assert.ok((result.text || '').length >= 200);
    assert.equal(calls, 2);
  } finally { }
});

test('uses provider immediate transcript response after caption failure', async () => {
  process.env.YOUTUBE_TRANSCRIPT_API_KEY = 'test-key';
  const calls = [];
  const fetchSource = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || 'GET', body: init?.body });
    if (String(url).includes('captions.example')) return new Response('', { status: 200 });
    return response({ status: 'completed', data: { transcript: { text: transcript, language: 'en', source: 'manual' } } });
  };
  try {
    const result = await getYouTubeTranscript(videoUrl, playerHtml([{ languageCode: 'en', baseUrl: 'https://captions.example/en' }]), fetchSource);
    assert.equal(result.status, 'available');
    assert.equal(result.method, 'provider');
    assert.equal(calls.length, 2);
    assert.match(calls[1].url, /api\/v2\/transcribe$/);
    assert.equal(JSON.parse(calls[1].body).mode, 'auto');
  } finally { delete process.env.YOUTUBE_TRANSCRIPT_API_KEY; }
});

test('polls asynchronous ASR job and returns completed transcript', async () => {
  process.env.YOUTUBE_TRANSCRIPT_API_KEY = 'test-key';
  let polls = 0;
  const fetchSource = async (url) => {
    if (String(url).includes('captions.example')) return new Response('', { status: 200 });
    if (String(url).endsWith('/transcribe')) return response({ status: 'processing', job_id: 'job-123' }, 202);
    polls += 1;
    return response({ status: 'completed', data: { transcript: { text: transcript, language: 'en', source: 'asr' } } });
  };
  try {
    const result = await getYouTubeTranscript(videoUrl, playerHtml([{ languageCode: 'en', baseUrl: 'https://captions.example/en' }]), fetchSource);
    assert.equal(result.status, 'available');
    assert.equal(result.method, 'asr');
    assert.equal(result.jobId, 'job-123');
    assert.equal(polls, 1);
  } finally { delete process.env.YOUTUBE_TRANSCRIPT_API_KEY; }
});

test('returns a clear unavailable state when provider key is absent', async () => {
  delete process.env.YOUTUBE_TRANSCRIPT_API_KEY;
  const fetchSource = async () => new Response('', { status: 200 });
  try {
    const result = await getYouTubeTranscript(videoUrl, playerHtml([{ languageCode: 'en', baseUrl: 'https://captions.example/en' }]), fetchSource);
    assert.equal(result.status, 'unavailable');
    assert.match(result.error || '', /YOUTUBE_TRANSCRIPT_API_KEY/);
  } finally { }
});

test('captions-only mode never calls the configured transcript provider', async () => {
  process.env.YOUTUBE_TRANSCRIPT_API_KEY = 'must-not-be-used-in-captions-only-test';
  let calls = 0;
  const fetchSource = async () => { calls += 1; return new Response('', { status: 200 }); };
  try {
    const result = await getYouTubeTranscript(videoUrl, playerHtml([{ languageCode: 'en', baseUrl: 'https://captions.example/en' }]), fetchSource, { allowProviderFallback: false });
    assert.equal(result.status, 'unavailable');
    assert.match(result.error || '', /paid transcript provider was not called/i);
    assert.equal(calls, 1);
  } finally { delete process.env.YOUTUBE_TRANSCRIPT_API_KEY; }
});
