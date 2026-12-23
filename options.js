import {DEFAULT_SETTINGS} from "./core.mjs";
import {FREE_MODEL_PRESETS, MODEL_BASE_URLS, buildModelRequest, modelPermission, providerBase, providerName} from "./model-adapters.mjs";
import {setupLanguage, translate} from "./ui-language.mjs";
import {localizeError} from "./i18n.mjs";
import {DEFAULT_ENGINE, isValidMyMemoryEmail} from "./free-translate.mjs";
let language = "en";
const t = (key, values) => translate(language, key, values);
const $ = id => document.getElementById(id);
let currentProvider = "compatible";
let connections = {};

function rememberConnection() {
  connections[currentProvider] = {
    endpoint: $("endpoint").value.trim(), model: $("model").value.trim(), apiKey: $("apiKey").value.trim()
  };
}
function showConnection(provider) {
  currentProvider = provider;
  const draft = connections[provider] || {};
  $("aiProvider").value = provider;
  $("endpoint").readOnly = provider !== "compatible";
  $("endpoint").value = provider === "compatible" ? (draft.endpoint || MODEL_BASE_URLS.compatible) : MODEL_BASE_URLS[provider];
  $("model").value = draft.model || "";
  $("apiKey").value = draft.apiKey || "";
  $("endpointHelp").textContent = t(provider === "compatible" ? "endpointHelp" : "nativeEndpointHelp");
}

function status(text, kind = "info") {
  $("message").textContent = text;
  $("message").className = `message ${kind === "info" ? "" : kind}`;
}
function settingsFromForm() {
  const maxBlocks = Number.parseInt($("maxBlocks").value, 10);
  const mymemoryEmail = $("mymemoryEmail").value.trim();
  if (!isValidMyMemoryEmail(mymemoryEmail)) throw new Error(t("freeEmailInvalid"));
  rememberConnection();
  return {
    aiProvider: currentProvider,
    connections,
    mymemoryEmail,
    googleTranslateKey: $("googleTranslateKey").value.trim(),
    deeplKey: $("deeplKey").value.trim(),
    youdaoAppKey: $("youdaoAppKey").value.trim(),
    youdaoAppSecret: $("youdaoAppSecret").value.trim(),
    baiduAppId: $("baiduAppId").value.trim(),
    baiduAppSecret: $("baiduAppSecret").value.trim(),
    microsoftKey: $("microsoftKey").value.trim(),
    microsoftRegion: $("microsoftRegion").value.trim(),
    endpoint: $("endpoint").value.trim(),
    model: $("model").value.trim(),
    apiKey: $("apiKey").value.trim(),
    source: $("source").value,
    target: $("target").value.trim() || DEFAULT_SETTINGS.target,
    style: $("style").value,
    glossary: $("glossary").value,
    review: $("review").checked,
    cache: $("cache").checked,
    dynamic: $("dynamic").checked,
    maxBlocks: Math.max(1, Math.min(150, Number.isFinite(maxBlocks) ? maxBlocks : 50))
  };
}
const serviceFields = {
  mymemory: ["mymemoryEmail"], deepl: ["deeplKey"], google: ["googleTranslateKey"], microsoft: ["microsoftKey"],
  youdao: ["youdaoAppKey", "youdaoAppSecret"], baidu: ["baiduAppId", "baiduAppSecret"]
};
function renderServiceBadges(settings) {
  for (const [service, fields] of Object.entries(serviceFields)) {
    $(`badge-${service}`).hidden = !fields.every(field => String(settings?.[field] || "").trim());
  }
}
async function restore() {
  const data = await chrome.storage.local.get("settings");
  const s = {...DEFAULT_SETTINGS, ...(data.settings || {})};
  currentProvider = providerName(s);
  connections = {...(s.connections || {})};
  connections[currentProvider] = {endpoint: s.endpoint, model: s.model, apiKey: s.apiKey};
  showConnection(currentProvider);
  for (const name of ["mymemoryEmail", "googleTranslateKey", "deeplKey", "youdaoAppKey", "youdaoAppSecret", "baiduAppId", "baiduAppSecret", "microsoftKey", "microsoftRegion", "source", "target", "style", "glossary", "maxBlocks"]) {
    $(name).value = s[name];
  }
  $("review").checked = !!s.review;
  $("cache").checked = !!s.cache;
  $("dynamic").checked = !!s.dynamic;
  renderServiceBadges(s);
}
async function saveAndMaybeTest(test, activate = false) {
  const save = $("save");
  const testButton = $("test");
  const useButton = $("saveAndUseApi");
  const connectionStatus = $("apiConnectionStatus");
  const report = activate ? (message, kind) => {
    connectionStatus.hidden = false;
    connectionStatus.textContent = message;
    connectionStatus.className = `message ${kind}`;
  } : status;
  connectionStatus.hidden = true;
  save.disabled = testButton.disabled = useButton.disabled = true;
  try {
    const data = settingsFromForm();
    if (activate && !data.model) throw new Error(t("needModel"));
    if (!test && !data.model) {
      await chrome.storage.local.set({settings: data});
      status(t("preferencesSaved"), "success");
      return;
    }
    if (activate) buildModelRequest([], data);
    const endpoint = providerBase(data);
    const pattern = modelPermission(data);
    if (test && !data.model) throw new Error(t("needTestModel"));
    // Request exactly one origin, even though optional patterns cover HTTPS broadly.
    // Request directly from this button's user gesture.
    const permitted = await chrome.permissions.request({origins: [pattern]});
    if (!permitted) throw new Error(t("permissionDenied"));
    if (activate) {
      const {translationEngine} = await chrome.storage.local.get("translationEngine");
      await chrome.storage.local.set({settings: data, translationEngine: {...DEFAULT_ENGINE, ...translationEngine, provider: "ai"}});
      report(t("customApiActive"), "success");
      return;
    }
    await chrome.storage.local.set({settings: data});
    if (!test) {
      status(t("saved", {endpoint}), "success");
      return;
    }
    status(t("testing"), "info");
    const response = await chrome.runtime.sendMessage({type: "CF_TEST"});
    if (!response?.ok) throw new Error(response?.error || t("testError"));
    status(t("connected", {sample: response.sample, reviewed: response.reviewed ? t("reviewed") : ""}), "success");
  } catch (error) {
    report(localizeError(language, error), "error");
  } finally {
    save.disabled = testButton.disabled = useButton.disabled = false;
  }
}
$("save").addEventListener("click", () => saveAndMaybeTest(false));
$("test").addEventListener("click", () => saveAndMaybeTest(true));
$("saveAndUseApi").addEventListener("click", () => saveAndMaybeTest(false, true));
$("saveMyMemoryEmail").addEventListener("click", async () => {
  try {
    const email = $("mymemoryEmail").value.trim();
    if (!isValidMyMemoryEmail(email)) throw new Error(t("freeEmailInvalid"));
    const data = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({settings: {...(data.settings || {}), mymemoryEmail: email}});
    status(t(email ? "freeEmailSaved" : "freeEmailCleared"), "success");
  } catch (error) { status(String(error?.message || error), "error"); }
});
$("saveDeepLKey").addEventListener("click", async () => {
  try {
    const data = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({settings: {...(data.settings || {}), deeplKey: $("deeplKey").value.trim()}});
    status(t("deeplKeySaved"), "success");
  } catch (error) { status(String(error?.message || error), "error"); }
});
$("saveGoogleKey").addEventListener("click", async () => {
  try {
    const data = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({settings: {...(data.settings || {}), googleTranslateKey: $("googleTranslateKey").value.trim()}});
    status(t("googleKeySaved"), "success");
  } catch (error) { status(String(error?.message || error), "error"); }
});
$("saveYoudaoKey").addEventListener("click", async () => {
  try {
    const data = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({settings: {...(data.settings || {}), youdaoAppKey: $("youdaoAppKey").value.trim(), youdaoAppSecret: $("youdaoAppSecret").value.trim()}});
    status(t("youdaoKeySaved"), "success");
  } catch (error) { status(String(error?.message || error), "error"); }
});
$("saveMicrosoftKey").addEventListener("click", async () => {
  try {
    const data = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({settings: {...(data.settings || {}), microsoftKey: $("microsoftKey").value.trim(), microsoftRegion: $("microsoftRegion").value.trim()}});
    status(t("microsoftKeySaved"), "success");
  } catch (error) { status(String(error?.message || error), "error"); }
});
$("saveBaiduKey").addEventListener("click", async () => {
  try {
    const data = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({settings: {...(data.settings || {}), baiduAppId: $("baiduAppId").value.trim(), baiduAppSecret: $("baiduAppSecret").value.trim()}});
    status(t("baiduKeySaved"), "success");
  } catch (error) { status(String(error?.message || error), "error"); }
});
$("aiProvider").addEventListener("change", () => {
  rememberConnection();
  showConnection($("aiProvider").value);
});
function applyPreset(preset) {
  rememberConnection();
  const draft = connections[preset.aiProvider] || {};
  // 更换服务商时清空旧密钥，避免把它发送给另一家服务。
  const sameService = preset.aiProvider !== "compatible" || draft.endpoint === preset.endpoint;
  connections[preset.aiProvider] = {endpoint: preset.endpoint, model: preset.model, apiKey: sameService ? draft.apiKey || "" : ""};
  showConnection(preset.aiProvider);
  const link = $("presetKeyLink");
  link.hidden = false;
  link.href = preset.keyUrl;
  link.textContent = t("presetGetKey", {name: preset.name});
  $("apiKey").focus();
}
$("freePresets").append(...FREE_MODEL_PRESETS.map(preset => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button";
  button.textContent = preset.name;
  button.addEventListener("click", () => applyPreset(preset));
  return button;
}));
$("clearCache").addEventListener("click", async () => {
  try {
    await chrome.storage.local.remove("translationCache");
    status(t("cacheCleared"), "success");
  } catch (error) { status(String(error?.message || error), "error"); }
});
chrome.storage.onChanged?.addListener((changes, area) => {
  if (area === "local" && changes.settings) renderServiceBadges(changes.settings.newValue);
});
void restore().then(() => {
  $("saveAndUseApi").disabled = false;
  if (globalThis.location?.hash === "#model-connection") $("model-connection").scrollIntoView();
}).catch(error => status(String(error?.message || error), "error"));

void setupLanguage(next => {
  language = next;
  $("endpointHelp").textContent = t(currentProvider === "compatible" ? "endpointHelp" : "nativeEndpointHelp");
}).catch(error => status(String(error?.message || error), "error"));
