import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { app } from './index.js';

let appServer;
let upstreamServer;
let appUrl;
let upstreamUrl;
const upstreamRequests = [];

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
  });
}

before(async () => {
  upstreamServer = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    upstreamRequests.push({
      url: req.url,
      headers: req.headers,
      body: JSON.parse(Buffer.concat(chunks).toString()),
    });
    res.setHeader('Content-Type', 'application/json');
    if (req.url.endsWith('/models/gemini-test:generateContent')) {
      res.end(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          title: 'Cykl wody',
          content: 'Parowanie przenosi wodę do atmosfery.',
          citations: [],
        }) }] } }],
      }));
      return;
    }
    res.end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ title: 'Notatka OpenAI', content: 'Treść notatki.', citations: [] }) } }],
    }));
  });
  upstreamUrl = await listen(upstreamServer);
  appServer = app.listen(0, '127.0.0.1');
  appUrl = await new Promise((resolve) => appServer.once('listening', () => resolve(`http://127.0.0.1:${appServer.address().port}`)));
});

after(async () => {
  await fetch(`${appUrl}/api/config`, { method: 'DELETE' });
  await Promise.all([appServer, upstreamServer].map((server) => new Promise((resolve) => server.close(resolve))));
});

test('Gemini uses the native API and OpenAI-compatible settings remain supported', async () => {
  const statusResponse = await fetch(`${appUrl}/api/status`);
  const initialStatus = await statusResponse.json();
  assert.equal(initialStatus.provider, 'openai-compatible');
  assert.equal(initialStatus.canReuseKey, true);
  assert.equal(upstreamRequests.length, 0);

  const geminiConfigResponse = await fetch(`${appUrl}/api/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: 'gemini-test-secret',
      provider: 'gemini',
      baseUrl: `${upstreamUrl}/v1beta`,
      model: 'gemini-test',
    }),
  });
  const geminiConfig = await geminiConfigResponse.json();
  assert.equal(geminiConfig.provider, 'gemini');
  assert.equal(geminiConfig.configured, true);
  assert.equal(JSON.stringify(geminiConfig).includes('gemini-test-secret'), false);
  assert.equal(upstreamRequests.length, 0);

  const geminiResponse = await fetch(`${appUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'notes', source: 'Parowanie przenosi wodę do atmosfery.' }),
  });
  const geminiResult = await geminiResponse.json();
  assert.equal(geminiResponse.status, 200);
  assert.equal(geminiResult.result.title, 'Cykl wody');

  const geminiRequest = upstreamRequests.at(-1);
  assert.equal(geminiRequest.url, '/v1beta/models/gemini-test:generateContent');
  assert.equal(geminiRequest.headers['x-goog-api-key'], 'gemini-test-secret');
  assert.equal(geminiRequest.headers.authorization, undefined);
  assert.equal(geminiRequest.body.generationConfig.responseMimeType, 'application/json');
  assert.match(geminiRequest.body.systemInstruction.parts[0].text, /Respond in Polish/);
  assert.match(geminiRequest.body.contents[0].parts[0].text, /Parowanie przenosi/);

  const updateConfigResponse = await fetch(`${appUrl}/api/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: '',
      provider: 'gemini',
      baseUrl: `${upstreamUrl}/v1beta`,
      model: 'gemini-test',
    }),
  });
  const updatedConfig = await updateConfigResponse.json();
  assert.equal(updatedConfig.configured, true);
  assert.equal(JSON.stringify(updatedConfig).includes('gemini-test-secret'), false);

  const generateAfterUpdate = await fetch(`${appUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'notes', source: 'Parowanie przenosi wodę do atmosfery.' }),
  });
  assert.equal(generateAfterUpdate.status, 200);
  assert.equal(upstreamRequests.at(-1).headers['x-goog-api-key'], 'gemini-test-secret');

  const unsupportedResponse = await fetch(`${appUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'translate', source: 'Treść materiału.' }),
  });
  assert.equal(unsupportedResponse.status, 400);
  assert.equal(upstreamRequests.length, 2);

  const openAiConfigResponse = await fetch(`${appUrl}/api/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: 'openai-test-secret', baseUrl: `${upstreamUrl}/v1`, model: 'gpt-test' }),
  });
  assert.equal((await openAiConfigResponse.json()).provider, 'openai-compatible');

  const openAiResponse = await fetch(`${appUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'notes', source: 'Treść materiału.' }),
  });
  assert.equal(openAiResponse.status, 200);
  assert.equal((await openAiResponse.json()).result.title, 'Notatka OpenAI');
  assert.equal(upstreamRequests.at(-1).url, '/v1/chat/completions');
  assert.equal(upstreamRequests.at(-1).headers.authorization, 'Bearer openai-test-secret');
});
