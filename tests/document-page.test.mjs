import test from 'node:test';
import assert from 'node:assert/strict';

const elements = new Map();
function element() {
  return {listeners: {}, dataset: {}, files: [], textContent: '', disabled: false, append() {}, replaceChildren() {},
    toggleAttribute() {}, setAttribute() {}, addEventListener(type, fn) { this.listeners[type] = fn; }};
}
const $ = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
globalThis.document = {documentElement: {}, getElementById: $, createElement: element, createDocumentFragment: element, querySelectorAll: () => []};
const requests = [];
let broken = true;
globalThis.chrome = {
  storage: {local: {get: async () => ({uiLanguage: 'en', settings: {model: 'demo'}, translationEngine: {provider: 'ai'}})}},
  permissions: {request: async () => true},
  runtime: {sendMessage: async ({entries}) => {
    requests.push(entries.map(entry => entry.id));
    if (entries.length > 1 && entries.some(entry => entry.id === 'cf-2')) return {ok: false, fatal: false, error: 'Model omitted 1 translation(s).'};
    if (broken && entries[0].id === 'cf-4') return {ok: false, fatal: false, error: 'Paragraph failed.'};
    return {ok: true, translations: Object.fromEntries(entries.map(entry => [entry.id, `译 ${entry.text}`]))};
  }}
};
await import('../document.js');
const settle = async condition => { for (let i = 0; i < 200 && !condition(); i++) await new Promise(resolve => setImmediate(resolve)); assert.ok(condition()); };

test('文档批量结果不完整时逐段重试，失败后可从问题段落继续', async () => {
  await settle(() => !$('file').disabled);
  const text = Array.from({length: 12}, (_, i) => `Paragraph ${i + 1}`).join('\n\n');
  $('file').files = [{name: 'demo.txt', size: text.length, text: async () => text}];
  $('file').listeners.change();
  await settle(() => !$('translate').disabled);
  $('translate').listeners.click();
  await settle(() => $('stop').disabled && requests.length);
  assert.deepEqual(requests.map(ids => ids.length), [5, 1, 1, 1, 1]);
  assert.equal($('progress').value, 3);
  broken = false; requests.length = 0;
  $('translate').listeners.click();
  await settle(() => $('progress').value === 12);
  assert.deepEqual(requests, [['cf-4', 'cf-5', 'cf-6', 'cf-7', 'cf-8'], ['cf-9', 'cf-10', 'cf-11', 'cf-12']]);
});
