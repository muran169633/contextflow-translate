import {DEFAULT_SETTINGS} from "./core.mjs";
import {normalizeEngine} from "./free-translate.mjs";
import {applyTranslations, localizeError, resolveLanguage, translate} from "./i18n.mjs";
import {translationOrigin} from "./translation-access.mjs";
import {DOCUMENT_LIMITS, pdfPageText, splitDocumentText} from "./document-core.mjs";

const $ = id => document.getElementById(id);
const fileInput = $("file");
const start = $("translate");
const progress = $("progress");
const results = $("results");
const pages = $("pages");

const providers = {
  mymemory: "freeProvider", "google-web": "googleWebProvider", "edge-web": "edgeWebProvider", google: "Google Cloud Translation",
  "libre-local": "libreProvider", youdao: "youdaoProvider", microsoft: "microsoftProvider",
  deepl: "deeplProvider", baidu: "baiduProvider", ai: "aiProvider"
};
const requiredSettings = {
  ai: ["needModel", "model"], google: ["googleNeedKey", "googleTranslateKey"],
  microsoft: ["microsoftNeedKey", "microsoftKey"], deepl: ["deeplNeedKey", "deeplKey"],
  baidu: ["baiduNeedKey", "baiduAppId", "baiduAppSecret"],
  youdao: ["youdaoNeedKey", "youdaoAppKey", "youdaoAppSecret"]
};

let language = resolveLanguage(navigator.language);
const t = (key, values) => translate(language, key, values);
let engine;
let settings;
let rows = [];
let completed = 0;
let reading = false;
let running = false;
let stopRequested = false;

function report(message, error = false) {
  $("status").textContent = message;
  $("status").toggleAttribute("data-error", error);
}

function renderControls() {
  fileInput.disabled = !engine || reading || running;
  start.disabled = reading || running || completed === rows.length;
  start.textContent = t(completed ? "documentResume" : "documentStart");
  $("stop").disabled = !running || stopRequested;
  $("export").disabled = completed === 0;
  progress.hidden = !rows.length;
  progress.max = Math.max(1, rows.length);
  progress.value = completed;
}

async function readPdf(file, addPage) {
  const pdfjs = await import("./vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("vendor/pdfjs/pdf.worker.min.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: chrome.runtime.getURL("vendor/pdfjs/cmaps/"),
    cMapPacked: true,
    disableFontFace: true,
    useWasm: false,
    isEvalSupported: false,
    enableXfa: false
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > DOCUMENT_LIMITS.pages) throw new Error(t("documentTooManyPages"));
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const {items} = await page.getTextContent();
      addPage(pdfPageText(items), number);
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
}

function displayRows() {
  const fragment = document.createDocumentFragment();
  let currentPage;
  for (const row of rows) {
    if (row.page && row.page !== currentPage) {
      const heading = document.createElement("h2");
      heading.className = "page-label";
      heading.textContent = t("documentPage", {number: row.page});
      fragment.append(heading);
      currentPage = row.page;
    }
    const pair = document.createElement("div");
    pair.className = "paragraph columns";
    const source = document.createElement("p");
    source.dir = "auto";
    source.textContent = row.text;
    row.output = document.createElement("p");
    row.output.dir = "auto";
    pair.append(source, row.output);
    fragment.append(pair);
  }
  pages.replaceChildren(fragment);
  results.hidden = !rows.length;
}

async function readFile(file) {
  reading = true;
  rows = [];
  completed = 0;
  displayRows();
  renderControls();
  $("file-name").textContent = file.name;
  report(t("documentReading"));
  try {
    const type = file.name.split(".").pop().toLowerCase();
    if (!["pdf", "txt", "md"].includes(type)) throw new Error(t("documentFormats"));
    if (file.size > DOCUMENT_LIMITS.bytes) throw new Error(t("documentTooLarge"));
    const extracted = [];
    let characters = 0;
    let emptyPages = 0;
    function addPage(text, page = null) {
      characters += text.length;
      if (characters > DOCUMENT_LIMITS.characters) throw new Error(t("documentTooMuchText"));
      const blocks = splitDocumentText(text);
      if (!blocks.length && page) emptyPages++;
      if (extracted.length + blocks.length > DOCUMENT_LIMITS.blocks) throw new Error(t("documentTooMuchText"));
      for (const block of blocks) extracted.push({id: "cf-" + (extracted.length + 1), text: block, page});
    }
    if (type === "pdf") await readPdf(file, addPage);
    else addPage(await file.text());
    if (!extracted.length) throw new Error(t(type === "pdf" ? "documentNoPdfText" : "documentNoText"));
    rows = extracted;
    displayRows();
    report(t("documentReady", {count: rows.length}) + (emptyPages ? " " + t("documentEmptyPages", {count: emptyPages}) : ""));
  } catch (error) {
    report(error?.name === "PasswordException" ? t("documentPassword") : localizeError(language, error), true);
  } finally {
    reading = false;
    fileInput.value = "";
    renderControls();
  }
}

async function runTranslation() {
  const [missingKey, ...fields] = requiredSettings[engine.provider] || [];
  try {
    if (fields.some(field => !String(settings[field] || "").trim())) throw new Error(t(missingKey));
    if (engine.provider !== "ai" && engine.source === engine.target) throw new Error(t("sameLanguage"));
    running = true;
    stopRequested = false;
    renderControls();
    report(t("starting"));
    // Request access directly in the button's click handler while the browser's user gesture is active.
    if (!await chrome.permissions.request({origins: [translationOrigin(engine.provider, settings)]})) {
      throw new Error(t("permissionDenied"));
    }
    let individualUntil = 0;
    while (completed < rows.length && !stopRequested) {
      const batch = rows.slice(completed, completed + (completed < individualUntil ? 1 : 5));
      const batchEnd = completed + batch.length;
      report(t("documentProgress", {done: completed, total: rows.length}));
      const result = await chrome.runtime.sendMessage({
        type: "CF_TRANSLATE", engine, entries: batch.map(({id, text}) => ({id, text}))
      });
      if (!result?.ok && (result?.fatal || !result)) throw new Error(result?.error || t("documentIncomplete"));
      // Some providers return partial results; keep the completed prefix and resume from the first missing block.
      for (const row of batch) {
        const value = result?.translations?.[row.id];
        if (typeof value !== "string" || !value.trim()) {
          // 批量结果不完整时，从第一个缺失段落开始逐段重试。
          if (batch.length > 1) { individualUntil = batchEnd; break; }
          throw new Error(result?.error || t("documentIncomplete"));
        }
        row.output.textContent = value;
        completed++;
      }
      renderControls();
    }
    report(t(completed === rows.length ? "documentDone" : "documentPaused", {done: completed, total: rows.length}));
  } catch (error) {
    report(t("documentFailed", {done: completed, total: rows.length, error: localizeError(language, error)}), true);
  } finally {
    running = false;
    renderControls();
  }
}

fileInput.addEventListener("change", () => {
  if (fileInput.files[0] && !reading && !running) void readFile(fileInput.files[0]);
});
start.addEventListener("click", () => void runTranslation());
$("stop").addEventListener("click", () => {
  stopRequested = true;
  report(t("documentStopping"));
  renderControls();
});
$("export").addEventListener("click", () => {
  const translated = [];
  let currentPage;
  for (const row of rows.slice(0, completed)) {
    if (row.page && row.page !== currentPage) {
      translated.push(t("documentPage", {number: row.page}));
      currentPage = row.page;
    }
    translated.push(row.output.textContent);
  }
  const url = URL.createObjectURL(new Blob([translated.join("\n\n")], {type: "text/plain;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "contextflow-translation.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

void (async () => {
  const stored = await chrome.storage.local.get(["uiLanguage", "settings", "translationEngine"]);
  language = resolveLanguage(stored.uiLanguage || navigator.language);
  settings = {...DEFAULT_SETTINGS, ...stored.settings};
  engine = normalizeEngine(stored.translationEngine, !!String(settings.model || "").trim());
  applyTranslations(document, language);
  const lang = new Intl.DisplayNames([language], {type: "language"});
  const sourceCode = engine.provider === "ai" ? settings.source : engine.source;
  const source = sourceCode === "auto" ? t("auto") :
    engine.provider === "ai" ? sourceCode : lang.of(sourceCode);
  const target = engine.provider === "ai" ? settings.target : lang.of(engine.target);
  $("engine").textContent = `${t(providers[engine.provider])} · ${source} → ${target}`;
  renderControls();
})().catch(error => report(localizeError(language, error), true));
