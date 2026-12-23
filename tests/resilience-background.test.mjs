import test from 'node:test';
import assert from 'node:assert/strict';

let listener, requests = [];
const store = {};
globalThis.chrome = {runtime: {id: 'test', onMessage: {addListener: fn => { listener = fn; }}},
  storage: {local: {setAccessLevel: async () => {}, get: async key => structuredClone({[key]: store[key]}), set: async data => Object.assign(store, structuredClone(data))}},
  permissions: {contains: async () => true}};
await import('../background.js?resilience-test');
const send = (engine, entries) => new Promise(resolve => listener({type: 'CF_TRANSLATE', engine, entries}, {id: 'test', tab: {id: 1}}, resolve));
const microsoft = {provider: 'microsoft', source: 'en', target: 'zh-CN'};
const ai = {provider: 'ai', source: 'en', target: 'zh-CN'};
const one = [{id: 'cf-1', text: 'Hello.'}];
const answer = () => new Response(JSON.stringify({choices: [{message: {content: '{"translations":[{"id":"cf-1","text":"你好。"}]}'}}]}));

test('300 段的长页面再次打开时全部命中缓存', async () => {
  for (const key of Object.keys(store)) delete store[key];
  store.settings = {microsoftKey: 'key', cache: true};
  let sent = 0;
  globalThis.fetch = async (_url, init) => {
    const rows = JSON.parse(init.body); sent += rows.length;
    return new Response(JSON.stringify(rows.map(row => ({translations: [{text: `译 ${row.Text}`}]}))));
  };
  const open = async () => {
    for (let i = 0; i < 300; i += 5) {
      const result = await send(microsoft, Array.from({length: 5}, (_, j) => ({id: `cf-${i + j + 1}`, text: `Paragraph ${i + j}`})));
      assert.equal(result.ok, true);
    }
  };
  await open(); assert.equal(sent, 300);
  await open(); assert.equal(sent, 300);
});

test('缓存按总字符数限制，优先保留最新译文', async () => {
  const now = Date.now();
  store.translationCache = Object.fromEntries(Array.from({length: 300}, (_, i) => [`old-${i}`, {time: now - 1000 - i, values: ['x'.repeat(10000)]}]));
  await send(microsoft, [{id: 'cf-1', text: 'Newest paragraph.'}]);
  const entries = Object.entries(store.translationCache);
  assert.ok(JSON.stringify(store.translationCache).length < 2100000);
  assert.ok(entries.some(([, value]) => value.values[0] === '译 Newest paragraph.'));
  assert.ok(store.translationCache['old-0'] && !store.translationCache['old-299']);
});

test('AI 密钥错误标记为停止，内容相关错误允许逐段重试', async () => {
  store.settings = {model: 'demo', apiKey: 'bad', cache: false};
  for (const [status, fatal] of [[401, true], [402, true], [403, true], [404, true], [400, false]]) {
    globalThis.fetch = async () => new Response('{"error":{"message":"denied"}}', {status});
    const result = await send(ai, one);
    assert.equal(result.ok, false);
    assert.equal(result.fatal, fatal, `HTTP ${status}`);
  }
});

test('兼容接口拒绝 temperature 时去掉该参数重试', async () => {
  requests = [];
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(init.body));
    return requests.length === 1 ? new Response(JSON.stringify({error: {message: "Unsupported value: 'temperature'"}}), {status: 400}) : answer();
  };
  assert.equal((await send(ai, one)).translations['cf-1'], '你好。');
  assert.equal(requests[0].temperature, 0.1);
  assert.equal('temperature' in requests[1], false);
});

test('Claude 请求不包含 temperature', async () => {
  store.settings = {aiProvider: 'anthropic', model: 'claude-opus-5-6', apiKey: 'key', cache: false};
  globalThis.fetch = async (_url, init) => {
    assert.equal('temperature' in JSON.parse(init.body), false);
    return new Response(JSON.stringify({content: [{type: 'text', text: '{"translations":[{"id":"cf-1","text":"你好。"}]}'}]}));
  };
  assert.equal((await send(ai, one)).ok, true);
});
