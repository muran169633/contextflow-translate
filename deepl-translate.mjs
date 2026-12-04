// DeepL 的旧版 Free 密钥以 :fx 结尾；其余密钥使用标准接口。
export function deepLOrigin(key) {
  return String(key || '').trim().endsWith(':fx') ? 'https://api-free.deepl.com/*' : 'https://api.deepl.com/*';
}

export async function translateDeepL(entries, engine, apiKey, fetcher = fetch) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('Configure the DeepL API key in Settings first.');
  if (engine.source === engine.target) throw new Error('Choose different source and target languages.');
  const source = code => ({'zh-CN':'ZH', 'zh-TW':'ZH'})[code] || code.toUpperCase();
  const target = code => ({'zh-CN':'ZH-HANS', 'zh-TW':'ZH-HANT'})[code] || code.toUpperCase();
  const body = {text: entries.map(entry => entry.text), target_lang: target(engine.target)};
  if (engine.source !== 'auto') body.source_lang = source(engine.source);
  const host = deepLOrigin(key).slice(0, -2);
  const response = await fetcher(`${host}/v2/translate`, {method:'POST',
    headers:{'Content-Type':'application/json', 'Authorization':`DeepL-Auth-Key ${key}`},
    body:JSON.stringify(body), signal:AbortSignal.timeout(27000)});
  if (!response.ok) {
    if (response.status === 456) throw new Error('DeepL quota exceeded. Check your plan and usage.');
    throw new Error(`DeepL HTTP ${response.status}. Check your key, language pair and plan.`);
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('DeepL returned invalid data.'); }
  if (!Array.isArray(data?.translations) || data.translations.length !== entries.length || data.translations.some(item => typeof item?.text !== 'string' || !item.text.trim())) {
    throw new Error('DeepL returned incomplete results.');
  }
  return Object.fromEntries(entries.map((entry,index) => [entry.id,data.translations[index].text]));
}
