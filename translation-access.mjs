import {FREE_ORIGIN} from "./free-translate.mjs";
import {GOOGLE_TRANSLATE_ORIGIN} from "./google-translate.mjs";
import {GOOGLE_WEB_ORIGIN} from "./google-web-translate.mjs";
import {EDGE_WEB_ORIGIN} from "./edge-web-translate.mjs";
import {YOUDAO_ORIGIN} from "./youdao-translate.mjs";
import {MICROSOFT_ORIGIN} from "./microsoft-translate.mjs";
import {LIBRE_LOCAL_ORIGIN} from "./libre-local.mjs";
import {deepLOrigin} from "./deepl-translate.mjs";
import {BAIDU_ORIGIN} from "./baidu-translate.mjs";
import {modelPermission} from "./model-adapters.mjs";

const machineOrigins = {
  mymemory: FREE_ORIGIN,
  "google-web": GOOGLE_WEB_ORIGIN,
  "edge-web": EDGE_WEB_ORIGIN,
  google: GOOGLE_TRANSLATE_ORIGIN,
  youdao: YOUDAO_ORIGIN,
  microsoft: MICROSOFT_ORIGIN,
  "libre-local": LIBRE_LOCAL_ORIGIN,
  baidu: BAIDU_ORIGIN
};

export function translationOrigin(provider, settings) {
  if (provider === "ai") return modelPermission(settings);
  if (provider === "deepl") return deepLOrigin(settings.deeplKey);
  return machineOrigins[provider];
}
