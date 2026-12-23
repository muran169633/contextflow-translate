import test from 'node:test';
import assert from 'node:assert/strict';
import {translateEdgeWeb} from '../edge-web-translate.mjs';
import {translationOrigin} from '../translation-access.mjs';
import {MACHINE_PROVIDERS, normalizeEngine} from '../free-translate.mjs';

const entries = [{id: 'cf-1', text: 'Hello.'}, {id: 'cf-2', text: 'Bonjour.'}];
const ok = texts => ({ok: true, json: async () => texts.map(text => ({translations: [{text}]}))});

test('Edge 免密钥翻译一次发送多段，自动检测时不指定源语言', async () => {
  const requests = [];
  const fetcher = async (url, init) => { requests.push({url: new URL(url), body: JSON.parse(init.body)}); return ok(['你好。', '您好。']); };
  assert.deepEqual(await translateEdgeWeb(entries, {source: 'auto', target: 'zh-CN'}, fetcher), {'cf-1': '你好。', 'cf-2': '您好。'});
  assert.deepEqual(requests[0].body, ['Hello.', 'Bonjour.']);
  assert.equal(requests[0].url.searchParams.get('from'), '');
  assert.equal(requests[0].url.searchParams.get('to'), 'zh-Hans');
  await translateEdgeWeb(entries, {source: 'zh-TW', target: 'en'}, fetcher);
  assert.equal(requests[1].url.searchParams.get('from'), 'zh-Hant');
});

test('Edge 限流时停止，结果不完整时允许逐段重试', async () => {
  const run = fetcher => translateEdgeWeb(entries, {source: 'en', target: 'ja'}, fetcher);
  await assert.rejects(run(async () => ({ok: false, status: 429})), error => /429/.test(error.message) && error.fatal !== false);
  await assert.rejects(run(async () => ok(['一'])), error => error.fatal === false);
  await assert.rejects(run(async () => ({ok: false, status: 400})), error => error.fatal === false);
});

test('每个机器翻译服务都有对应的访问权限', () => {
  for (const provider of MACHINE_PROVIDERS) {
    assert.match(translationOrigin(provider, {}), /^https?:\/\/[^*]+\/\*$/, provider);
    assert.equal(normalizeEngine({provider}).provider, provider);
  }
});
