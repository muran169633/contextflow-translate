// Edge 浏览器网页翻译使用的接口；没有公开文档，可能限流、变更或停用。
export const EDGE_WEB_ORIGIN = 'https://edge.microsoft.com/*';
const ENDPOINT = 'https://edge.microsoft.com/translate/translatetext';

function paragraphError(message) {
  const error = new Error(message);
  error.fatal = false;
  return error;
}

export async function translateEdgeWeb(entries, engine, fetcher = fetch) {
  if (engine.source === engine.target) throw new Error('Choose different source and target languages.');
  const lang = code => ({'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant'})[code] || code;
  const url = new URL(ENDPOINT);
  // from 留空时，服务分别识别每一段的语言。
  url.searchParams.set('from', engine.source === 'auto' ? '' : lang(engine.source));
  url.searchParams.set('to', lang(engine.target));
  url.searchParams.set('isEnterpriseClient', 'false');
  let response;
  try {
    response = await fetcher(url.href, {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(entries.map(entry => entry.text)), signal: AbortSignal.timeout(27000)});
  } catch (error) {
    throw new Error(`Microsoft Edge Translate connection failed: ${String(error?.message || error).slice(0, 160)}. Check network access; this unofficial endpoint may be unavailable.`);
  }
  if (!response.ok) {
    const message = `Microsoft Edge Translate HTTP ${response.status}; the unofficial endpoint may be unavailable or rate-limited.`;
    if ([400, 413, 422].includes(response.status)) throw paragraphError(message);
    throw new Error(message);
  }
  let data;
  try { data = await response.json(); }
  catch { throw paragraphError('Microsoft Edge Translate returned invalid data; the unofficial endpoint may have changed.'); }
  if (!Array.isArray(data) || data.length !== entries.length || data.some(item => typeof item?.translations?.[0]?.text !== 'string' || !item.translations[0].text.trim())) {
    throw paragraphError('Microsoft Edge Translate returned incomplete results.');
  }
  return Object.fromEntries(entries.map((entry, index) => [entry.id, data[index].translations[0].text]));
}
