import {normalizeEndpoint} from './core.mjs';

export const MODEL_PROVIDERS = Object.freeze(['compatible', 'gemini', 'anthropic']);
export const MODEL_BASE_URLS = Object.freeze({
  compatible: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  anthropic: 'https://api.anthropic.com/v1'
});

export function providerName(settings) {
  const provider = settings.aiProvider || 'compatible';
  if (!MODEL_PROVIDERS.includes(provider)) throw new Error('Unsupported model API provider.');
  return provider;
}

export function providerBase(settings) {
  const provider = providerName(settings);
  return provider === 'compatible' ? normalizeEndpoint(settings.endpoint) : MODEL_BASE_URLS[provider];
}

export function modelPermission(settings) {
  const url = new URL(providerBase(settings));
  return `${url.protocol}//${url.hostname}/*`;
}

// 本机模型通常逐个处理请求，并发只会让排队的请求超时。
export function modelConcurrency(settings) {
  try { return new URL(providerBase(settings)).protocol === 'http:' ? 1 : 3; }
  catch { return 1; }
}

export function modelEndpoint(settings) {
  const provider = providerName(settings);
  if (provider === 'compatible') return providerBase(settings);
  if (provider === 'anthropic') return `${MODEL_BASE_URLS.anthropic}/messages`;
  const model = String(settings.model || '').trim().replace(/^models\//, '');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(model)) throw new Error('Enter a valid Gemini model ID.');
  return `${MODEL_BASE_URLS.gemini}/models/${model}:generateContent`;
}

// 提供免费额度的接口；模型和额度由服务商决定，用户仍需自行申请密钥。
export const FREE_MODEL_PRESETS = Object.freeze([
  {id: 'zhipu', name: '智谱 · GLM-4.7-Flash', aiProvider: 'compatible', endpoint: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.7-flash', keyUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys'},
  {id: 'gemini', name: 'Gemini 3.5 Flash-Lite', aiProvider: 'gemini', endpoint: '', model: 'gemini-3.5-flash-lite', keyUrl: 'https://aistudio.google.com/apikey'},
  {id: 'groq', name: 'Groq · GPT-OSS 20B', aiProvider: 'compatible', endpoint: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-20b', keyUrl: 'https://console.groq.com/keys'},
  {id: 'openrouter', name: 'OpenRouter · Free', aiProvider: 'compatible', endpoint: 'https://openrouter.ai/api/v1', model: 'openrouter/free', keyUrl: 'https://openrouter.ai/settings/keys'}
]);

// 翻译不需要长时间推理；仅对文档明确支持的接口和模型降低推理量，避免超时。
function reasoningOptions(settings, model) {
  const {hostname} = new URL(providerBase(settings));
  if (hostname === 'open.bigmodel.cn' && model === 'glm-4.7-flash') return {thinking: {type: 'disabled'}};
  if (hostname === 'api.groq.com' && model.startsWith('openai/gpt-oss-')) return {reasoning_effort: 'low'};
  return {};
}

export function buildModelRequest(messages, settings) {
  const provider = providerName(settings);
  const model = String(settings.model || '').trim();
  const apiKey = String(settings.apiKey || '').trim();
  if (!model) throw new Error('Set a model ID in Settings first.');
  if (provider !== 'compatible' && !apiKey) throw new Error(`${provider === 'gemini' ? 'Gemini' : 'Claude'} requires an API key.`);
  const system = messages.filter(message => message.role === 'system').map(message => message.content).join('\n\n');
  const user = messages.filter(message => message.role !== 'system');
  const headers = {'Content-Type': 'application/json'};
  let body;
  if (provider === 'gemini') {
    headers['x-goog-api-key'] = apiKey;
    body = {systemInstruction: {parts: [{text: system}]}, contents: user.map(message => ({role: message.role === 'assistant' ? 'model' : 'user', parts: [{text: message.content}]})), generationConfig: {temperature: 0.1, responseMimeType: 'application/json'}};
  } else if (provider === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    // 当前 Claude 模型会拒绝 temperature 等采样参数，因此使用服务默认值。
    body = {model, max_tokens: 8192, system, messages: user.map(message => ({role: message.role, content: message.content}))};
  } else {
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    body = {model, messages, temperature: 0.1, stream: false, ...reasoningOptions(settings, model)};
  }
  return {url: modelEndpoint(settings), headers, body};
}

export function parseModelResponse(data, settings) {
  const provider = providerName(settings);
  if (provider === 'gemini') {
    const candidate = data?.candidates?.[0];
    if (candidate?.finishReason && candidate.finishReason !== 'STOP') throw new Error(`Gemini response stopped: ${candidate.finishReason}`);
    const text = candidate?.content?.parts?.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('');
    if (!text) throw new Error('Gemini returned no text; check model access and safety settings.');
    return text;
  }
  if (provider === 'anthropic') {
    if (data?.stop_reason === 'max_tokens') throw new Error('Claude response exceeded its output limit.');
    const text = data?.content?.filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('');
    if (!text) throw new Error('Claude returned no text.');
    return text;
  }
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text) throw new Error('API response is missing choices[0].message.content.');
  return text;
}
