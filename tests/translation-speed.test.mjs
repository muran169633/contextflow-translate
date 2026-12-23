import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {contentMessages} from '../i18n.mjs';

const script = await readFile(new URL('../content.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function page(provider, count, visibleIndexes, maxBlocks = count, paragraphText = i => `Paragraph ${i} has words.`, source = 'en') {
  const pending = [];
  let listener, toast;
  const paragraphs = Array.from({length:count}, (_, i) => ({tagName:'P', textContent:paragraphText(i), isConnected:true,
    getBoundingClientRect:() => visibleIndexes.includes(i) ? {top:100, bottom:120} : {top:-500, bottom:-480},
    closest:() => null, querySelector:() => null, getClientRects:() => [1], insertAdjacentElement(_position, node) {this.translated = node;}}));
  function element() { return {dataset:{}, classList:{add() {}}, children:[], setAttribute() {}, append(...items) {this.children.push(...items);}, addEventListener() {}}; }
  const document = {title:'Test', querySelector: selector => selector === 'article' ? {querySelectorAll:() => paragraphs} : null,
    querySelectorAll:() => [], getElementById:() => toast, createElement:element, body:{appendChild(node) {toast = node;}}};
  const chrome = {runtime:{onMessage:{addListener:fn => {listener = fn;}}, sendMessage:message => new Promise(resolve => pending.push({message, resolve}))}};
  vm.runInNewContext(script, {document, chrome, innerHeight:600, getComputedStyle:() => ({visibility:'visible', display:'block'})});
  let result;
  listener({type:'CF_START', preferences:{engine:{provider, source, target:'zh-CN'}, maxBlocks, messages:contentMessages('en')}}, {}, value => {result=value;});
  return {pending, paragraphs, listener, result, getToast:() => toast};
}
function finish(job) {job.resolve({ok:true, translations:Object.fromEntries(job.message.entries.map(entry => [entry.id, `译文 ${entry.text}`]))});}

test('长页面段落上限优先包含屏幕内内容并立即开始翻译', async () => {
  const fixture = page('google-web', 12, [9,10], 4);
  await tick();
  assert.equal(fixture.result.truncated, true);
  assert.equal(fixture.result.found, 4);
  assert.equal(fixture.pending.length, 1);
  assert.deepEqual(Array.from(fixture.pending[0].message.entries, entry => entry.text), ['Paragraph 9 has words.', 'Paragraph 10 has words.', 'Paragraph 0 has words.', 'Paragraph 1 has words.']);
  finish(fixture.pending[0]);
  await tick();
  assert.match(fixture.paragraphs[9].translated.children[1].textContent, /Paragraph 9/);
  assert.equal(fixture.pending.length,2);
  finish(fixture.pending[1]); await tick();
  assert.equal(fixture.pending.length,3);
  finish(fixture.pending[2]); await tick();
  assert.match(fixture.getToast().textContent,/12 translated, 0 failed/);
});

test('Google 网页批量按 UTF-8 字节数限长，并保持最多三个批次并发', async () => {
  const fixture = page('google-web', 7, [], 7, i => `段落${i} ${'量'.repeat(900)}`);
  await tick();
  assert.equal(fixture.pending.length, 3);
  assert.ok(fixture.pending.every(job => Buffer.byteLength(job.message.entries.map(entry => entry.text).join('\n\n'), 'utf8') <= 3600));
  assert.ok(fixture.pending.every(job => job.message.entries.length === 1));
  fixture.listener({type:'CF_STOP'}, {}, () => {});
  for (const job of fixture.pending) finish(job);
  await tick();
  assert.equal(fixture.pending.length, 3);
});

test('微软批次最多两个并行，完成顺序不影响段落对应关系', async () => {
  const fixture = page('microsoft', 22, [8]);
  await tick();
  assert.equal(fixture.pending.length, 2);
  assert.equal(fixture.pending[0].message.entries.length, 4);
  assert.equal(fixture.pending[0].message.entries[0].text, 'Paragraph 8 has words.');
  finish(fixture.pending[1]);
  await tick();
  assert.equal(fixture.pending.length, 3);
  // 首批较小以便尽快显示，后续使用大批次。
  assert.equal(fixture.pending[2].message.entries.length, 10);
  finish(fixture.pending[2]);
  await tick();
  assert.equal(fixture.pending.length, 4);
  finish(fixture.pending[3]);
  finish(fixture.pending[0]);
  await tick();
  assert.match(fixture.paragraphs[8].translated.children[1].textContent, /Paragraph 8/);
  assert.match(fixture.getToast().textContent, /22 translated, 0 failed/);
});

test('停止微软翻译后不再启动剩余批次，进行中结果不写回页面', async () => {
  const fixture = page('microsoft', 12, []);
  await tick();
  fixture.listener({type:'CF_STOP'}, {}, () => {});
  for (const job of fixture.pending.slice()) finish(job);
  await tick();
  assert.equal(fixture.pending.length, 2);
  assert.equal(fixture.paragraphs.filter(item => item.translated).length, 0);
});

test('AI 仍逐批发送并优先翻译屏幕内批次，保留前后上下文', async () => {
  const fixture = page('ai', 12, [8]);
  await tick();
  assert.equal(fixture.pending.length, 1);
  assert.equal(fixture.pending[0].message.entries[0].text, 'Paragraph 5 has words.');
  assert.match(fixture.pending[0].message.context.before, /Paragraph 4/);
  finish(fixture.pending[0]);
  await tick();
  assert.equal(fixture.pending.length, 2);
  finish(fixture.pending[1]);
  await tick();
  finish(fixture.pending[2]);
  await tick();
  assert.match(fixture.getToast().textContent, /12 translated, 0 failed/);
});

test('Google 批次文本错误只拆分该批次，其他段落继续翻译', async () => {
  const fixture=page('google-web', 4, []);
  await tick();
  fixture.pending[0].resolve({ok:false,fatal:false,error:'HTTP 400'});
  await tick();
  assert.equal(fixture.pending.length,2);
  assert.equal(fixture.pending[1].message.entries.length,1);
  fixture.pending[1].resolve({ok:false,fatal:false,error:'Invalid paragraph'});
  await tick();
  finish(fixture.pending[2]); await tick();
  finish(fixture.pending[3]); await tick();
  finish(fixture.pending[4]);
  await tick();
  assert.match(fixture.getToast().textContent,/3 translated, 1 failed/);
  assert.match(fixture.paragraphs[1].translated.children[1].textContent,/Paragraph 1/);
});

test('百度按标准版限速串行批量处理，优先处理可见段落', async () => {
  const fixture=page('baidu', 12, [8]);
  await tick();
  assert.equal(fixture.pending.length,1);
  assert.equal(fixture.pending[0].message.entries.length,5);
  assert.equal(fixture.pending[0].message.entries[0].text,'Paragraph 8 has words.');
  finish(fixture.pending[0]); await tick();
  assert.equal(fixture.pending.length,2);
  finish(fixture.pending[1]); await tick();
  finish(fixture.pending[2]); await tick();
  assert.match(fixture.getToast().textContent,/12 translated, 0 failed/);
});

test('百度自动识别逐段发送，并在停止后不继续排队', async () => {
  const fixture=page('baidu', 4, [], 4, i => `Paragraph ${i} has words.`, 'auto');
  assert.equal(fixture.pending[0].message.entries.length,1);
  fixture.listener({type:'CF_STOP'}, {}, () => {});
  for (const job of fixture.pending.slice()) finish(job);
  await tick();
  assert.equal(fixture.pending.length,1);
});

test('Google 超长段落最多三片并发，乱序返回后按原顺序显示', async () => {
  const text='A'.repeat(1600)+'B'.repeat(1600)+'C'.repeat(1600)+'D'.repeat(1600);
  const fixture=page('google-web',1,[0],1,()=>text);
  await tick();
  assert.equal(fixture.pending.length,3);
  const complete=(index,translation)=>fixture.pending[index].resolve({ok:true,translations:{[fixture.pending[index].message.entries[0].id]:translation}});
  complete(2,'第三'); await tick();
  assert.equal(fixture.pending.length,4);
  complete(3,'第四'); complete(1,'第二'); complete(0,'第一');
  await tick();
  assert.equal(fixture.paragraphs[0].translated.children[1].textContent,'第一第二第三第四');
  assert.match(fixture.getToast().textContent,/1 translated, 0 failed/);
});

test('停止时 Google 超长段落不再启动后续分片，也不显示已完成结果', async () => {
  const fixture=page('google-web',1,[0],1,()=>('long text '.repeat(800)));
  await tick();
  assert.equal(fixture.pending.length,3);
  fixture.listener({type:'CF_STOP'}, {}, () => {});
  for (const request of fixture.pending) finish(request);
  await tick();
  assert.equal(fixture.pending.length,3);
  assert.equal(fixture.paragraphs[0].translated,undefined);
});

test('Google 超长段落分片出错后不启动剩余分片', async () => {
  const fixture=page('google-web',1,[0],1,()=>('long text '.repeat(800)));
  await tick();
  fixture.pending[0].resolve({ok:false,fatal:true,error:'HTTP 429'});
  await tick();
  finish(fixture.pending[1]); finish(fixture.pending[2]);
  await tick();
  assert.equal(fixture.pending.length,3);
  assert.match(fixture.getToast().textContent,/429/);
});
