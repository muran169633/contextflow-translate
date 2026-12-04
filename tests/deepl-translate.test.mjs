import test from 'node:test';
import assert from 'node:assert/strict';
import {deepLOrigin, translateDeepL} from '../deepl-translate.mjs';

const entries = [{id:'a',text:'Hello.'},{id:'b',text:'How are you?'}];
test('DeepL 支持批量翻译、自动识别与简繁语言代码，并按密钥选择接口', async()=>{
  let request;
  const result=await translateDeepL(entries,{source:'auto',target:'zh-CN'},'example:fx',async (url,init)=>{
    request={url,init};return {ok:true,json:async()=>({translations:[{text:'你好。'},{text:'你好吗？'}]})};
  });
  assert.equal(request.url,'https://api-free.deepl.com/v2/translate');
  assert.equal(request.init.headers.Authorization,'DeepL-Auth-Key example:fx');
  assert.deepEqual(JSON.parse(request.init.body),{text:['Hello.','How are you?'],target_lang:'ZH-HANS'});
  assert.deepEqual(result,{a:'你好。',b:'你好吗？'});
  assert.equal(deepLOrigin('developer-key'),'https://api.deepl.com/*');
  await translateDeepL(entries,{source:'zh-TW',target:'en'},'developer-key',async(url,init)=>{
    assert.equal(url,'https://api.deepl.com/v2/translate');
    assert.equal(JSON.parse(init.body).source_lang,'ZH');
    return {ok:true,json:async()=>({translations:[{text:'A'},{text:'B'}]})};
  });
});
test('DeepL 额度耗尽、权限错误及响应缺失时明确失败，不泄露密钥',async()=>{
  await assert.rejects(translateDeepL(entries,{source:'en',target:'zh-CN'},'secret',async()=>({ok:false,status:456})),/quota exceeded/i);
  await assert.rejects(translateDeepL(entries,{source:'en',target:'zh-CN'},'secret',async()=>({ok:false,status:403})),e=>/403/.test(e.message)&&!e.message.includes('secret'));
  await assert.rejects(translateDeepL(entries,{source:'en',target:'zh-CN'},'secret',async()=>({ok:true,json:async()=>({translations:[]})})),/incomplete/);
});
