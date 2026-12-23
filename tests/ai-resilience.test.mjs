import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const script = await readFile(new URL('../content.js', import.meta.url), 'utf8');
async function run(count, respond, concurrency) {
  let listener;
  const requests = [], rendered = new Map();
  const element = () => ({dataset: {}, classList: {add() {}}, children: [], isConnected: true, setAttribute() {},
    append(...children) { this.children.push(...children); }, addEventListener() {}, remove() { this.isConnected = false; }});
  const paragraphs = Array.from({length: count}, (_, i) => ({tagName: 'P', textContent: `Paragraph ${i + 1}`, isConnected: true,
    closest: () => null, querySelector: () => null, getClientRects: () => [1],
    insertAdjacentElement(_position, node) { rendered.set(this.textContent, node.children[1].textContent); }}));
  const document = {title: 'Demo', body: {appendChild() {}}, getElementById: () => null, createElement: element, querySelectorAll: () => [],
    querySelector: selector => selector === 'article' ? {querySelectorAll: () => paragraphs} : null};
  const chrome = {runtime: {onMessage: {addListener: fn => { listener = fn; }}, sendMessage: async message => {
    const texts = Array.from(message.entries, entry => entry.text);
    requests.push(texts);
    return await respond(texts) || {ok: true, translations: Object.fromEntries(message.entries.map(entry => [entry.id, `译 ${entry.text}`]))};
  }}};
  vm.runInNewContext(script, {document, chrome, getComputedStyle: () => ({visibility: 'visible', display: 'inline'})});
  listener({type: 'CF_START', preferences: {maxBlocks: 50, concurrency, messages: {}, engine: {provider: 'ai', source: 'en', target: 'zh-CN'}}}, {}, () => {});
  let status;
  do {
    await new Promise(resolve => setImmediate(resolve));
    listener({type: 'CF_PING'}, {}, value => { status = value; });
  } while (status.running);
  return {requests, rendered};
}

test('AI 密钥失效时只发送一次请求', async () => {
  const {requests} = await run(300, () => ({ok: false, fatal: true, error: 'HTTP 401'}));
  assert.equal(requests.length, 1);
});

test('AI 批次漏译时逐段重试，仅问题段落失败，后续批次继续', async () => {
  const {requests, rendered} = await run(10, texts => texts.includes('Paragraph 3') ? {ok: false, fatal: false, error: 'omitted'} : null);
  assert.deepEqual(requests.map(texts => texts.length), [5, 1, 1, 1, 1, 1, 5]);
  assert.match(rendered.get('Paragraph 3'), /requestFailed/);
  for (const number of [1, 2, 4, 5, 6, 10]) assert.equal(rendered.get(`Paragraph ${number}`), `译 Paragraph ${number}`);
});

test('AI 连续三段失败后停止，避免持续计费', async () => {
  const {requests} = await run(300, () => ({ok: false, fatal: false, error: 'HTTP 400'}));
  assert.deepEqual(requests.map(texts => texts.length), [5, 1, 1, 1]);
});

test('远程 AI 接口最多三批并行，段落与译文保持对应', async () => {
  let active = 0, peak = 0;
  const {requests, rendered} = await run(50, () => {
    peak = Math.max(peak, ++active);
    return new Promise(resolve => setTimeout(() => { active--; resolve(null); }, 5));
  }, 3);
  assert.equal(peak, 3);
  assert.equal(requests.length, 10);
  for (let number = 1; number <= 50; number++) assert.equal(rendered.get(`Paragraph ${number}`), `译 Paragraph ${number}`);
});

test('扩展重新加载后，旧页面只尝试一次并提示刷新', async () => {
  const {requests, rendered} = await run(20, () => { throw new Error('Extension context invalidated.'); });
  assert.equal(requests.length, 1);
  assert.match(rendered.get('Paragraph 1'), /requestFailed|refreshPage/);
});
