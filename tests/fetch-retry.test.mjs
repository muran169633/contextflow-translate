import test from 'node:test';
import assert from 'node:assert/strict';
import {createRetryFetch} from '../fetch-retry.mjs';

function setup(steps, options = {}) {
  const waits = [], signals = [];
  const run = createRetryFetch({...options, sleep: async ms => { waits.push(ms); }, fetcher: async (_url, init) => {
    signals.push(init.signal);
    const step = steps[Math.min(signals.length - 1, steps.length - 1)];
    if (step instanceof Error) throw step;
    return step();
  }});
  return {run: () => run('https://example.test/', {method: 'POST'}), waits, signals};
}
const reply = (status, body = {}, headers) => () => new Response(JSON.stringify(body), {status, headers});

test('临时故障等待后重试，每次使用新的超时信号', async () => {
  const f = setup([reply(429), reply(503), reply(200)]);
  assert.equal((await f.run()).status, 200);
  assert.deepEqual(f.waits, [1000, 3000]);
  assert.equal(new Set(f.signals).size, 3);
});

test('持续故障最多请求三次，密钥错误不重试', async () => {
  const busy = setup([reply(503)]);
  assert.equal((await busy.run()).status, 503);
  assert.equal(busy.signals.length, 3);
  const denied = setup([reply(401)]);
  assert.equal((await denied.run()).status, 401);
  assert.equal(denied.signals.length, 1);
});

test('遵守 Retry-After，等待过长或免密钥服务限流时直接返回', async () => {
  const short = setup([reply(429, {}, {'retry-after': '5'}), reply(200)]);
  await short.run();
  assert.deepEqual(short.waits, [5000]);
  const long = setup([reply(429, {}, {'retry-after': '60'}), reply(200)]);
  assert.equal((await long.run()).status, 429);
  const free = setup([reply(429), reply(200)], {retryRateLimit: false});
  assert.equal((await free.run()).status, 429);
  assert.equal(free.signals.length, 1);
});

test('连接失败会重试；超时仅在允许时重试一次', async () => {
  const offline = setup([new TypeError('fetch failed'), reply(200)]);
  assert.equal((await offline.run()).status, 200);
  const timeout = new DOMException('timed out', 'TimeoutError');
  const model = setup([timeout]);
  await assert.rejects(model.run(), /timed out/);
  assert.equal(model.signals.length, 1);
  const machine = setup([timeout], {retryTimeout: true});
  await assert.rejects(machine.run(), /timed out/);
  assert.equal(machine.signals.length, 2);
});

test('识别以 HTTP 200 返回的限流错误码，且不消耗响应正文', async () => {
  const f = setup([reply(200, {error_code: '54003'}), reply(200, {trans_result: []})], {busyCodes: ['54003']});
  assert.deepEqual(await (await f.run()).json(), {trans_result: []});
  assert.equal(f.signals.length, 2);
});
