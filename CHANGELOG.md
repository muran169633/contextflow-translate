# Changelog

## Unreleased

- Translate only the title and body of list cards, place translations below
  truncated titles, and ignore icon names, buttons, counts and post dates.
- Explain that a page needs refreshing when the extension was updated or reloaded
  while it was open, instead of showing a raw browser error.
- Added Microsoft Edge Translate as a second no-key machine-translation option,
  with an unofficial-service notice.
- Added Settings presets for AI services with free quotas, and grouped the
  service list into no-key, AI, and own-key services.
- Reduced requests and waiting time with larger batches after a small first
  batch, and run up to three AI batches in parallel for remote APIs.
- Translate article headers, text beside nested lists, and text in plain `div`
  elements; skip embedded styles, reference lists, menus and formula-only blocks.
- Show the page's own rendered formulas and inline code in translations for all
  services except MyMemory and LibreTranslate, which receive them as text.
- Redesigned the popup so its controls fit within the browser's 600 px limit,
  with page actions next to the main button and Settings in the header.
- Grouped translation services into collapsible sections in Settings, marked
  configured services, and kept save results visible while scrolling.
- Unified the popup, Settings and document pages with refined depth, vector icons
  and custom controls, and added dark mode.
- Show per-paragraph Retry controls on hover or keyboard focus; failed
  paragraphs and touch devices always show them.

- Fixed Claude requests rejected by current models because of the `temperature`
  setting; compatible APIs that reject it are retried without it.
- Raised the local translation cache to 2,000 entries with a total size limit,
  so reopening long pages reuses their translations.
- Retry brief rate limits, server errors and connection failures before
  stopping a page translation.
- Stop AI translation on invalid keys, exhausted quota, or three consecutive
  failures instead of sending the remaining paragraphs.
- Retry paragraphs individually when an AI batch or document batch is
  incomplete.

- Added bilingual translation and plain-text export for local text PDFs, TXT, and Markdown files.

- Added DeepL Developer and legacy Free API support with user-supplied keys;
  disclosed the Developer plan's one-time quota and local key storage.
- Updated the popup with a lavender glass-inspired theme and an AI-generated
  mascot illustration, based on the supplied visual reference.
- Added layered lighting and pressed states to the translation popup.
- Compacted the translation popup, grouped page actions, and placed detailed
  translation behavior and shortcut guidance in an expandable section.
- Moved no-key and locally hosted free translation options to the top of the
  provider list, followed by services that offer free quotas.
- Refreshed the translation popup with a more prominent reading header,
  clearer controls, and an updated screenshot in the illustrated guide.
- Let the floating translation button stop translation and remove the page's
  translations on a second click, including Kaggle Notebook content frames.
- Keep translations inside ordinary text blocks to prevent grid and nested
  flex layouts from squeezing them into narrow columns.
- Added an optional MyMemory contact email for the provider's higher stated
  free allowance, with disclosure and anonymous mode when left blank.
- Continue through already loaded content in bounded batches without requiring
  scrolling, prioritizing the viewport and limiting the initial run to 300
  blocks per page or content frame. Keep Stop and explicit continuation.
- Place translations below horizontal flex rows to avoid squeezing discussion
  titles into a narrow vertical column.
- Detect an outdated loaded Kaggle permission manifest and explain how to
  reload the extension when the browser rejects a permission request.
- Sent Google web chunks of long paragraphs concurrently and reused identical
  in-flight requests across pages, while preserving order and manual retries.
- Reduced Google web fallback latency by concurrently translating unmatched
  paragraphs and long-paragraph segments, with a shared three-request limit.
- Added Baidu's general text translation API with user-provided credentials,
  source detection, bounded batches and shared standard-tier request pacing.
- Added a free, self-hosted LibreTranslate option for a local server on port
  5000; it requires the service and language models to be installed separately.
- Cache machine-translation results per paragraph, allowing reuse across
  different batches; split recoverable failed batches into individual requests.
- Added automatic source-language detection for supported translation services,
  with per-paragraph Google web detection and a warning for short text.
- Added source/target language swapping and an original/bilingual display
  shortcut, including synchronization with the Kaggle Notebook content frame.
- Moved the initial quick translation button position to the upper-right corner.
- Added targeted translation of the Kaggle Notebook content frame, including
  viewport tracking and short table headers. The needed navigation and content
  host permissions are requested only when translating a Kaggle Notebook.
- Reduced Google web requests by combining short paragraphs with boundary
  validation and same-provider single-paragraph fallback. Preserved inline
  code and short formulas where supported, and disambiguated selected quantum
  circuit terms in English-to-Chinese translation.
- Refined the translation popup and reading style, and added a page-level
  switch between bilingual and original views without retranslating.

- Added opt-out dynamic translation for newly visible, expanded or changed
  content after starting page translation, with stop and quota notices.

- Prioritized the visible part of the page for all providers and added bounded
  concurrent batches for Microsoft and Google Cloud Translation.
- Added immediate feedback for quick translation and reduced accidental drag
  detection during ordinary clicks.

- Added Microsoft Azure Translator with resource-key authentication and F0
  free-tier and pricing information.

- Made the on-page quick translation button movable by dragging it directly or using the keyboard.

- Added Youdao Cloud text translation with locally stored application
  credentials and trial-credit and pricing information.

- Added an optional, no-key Google Translate web endpoint with an explicit
  unofficial-service and privacy notice.
- Improved free-service throughput with bounded paragraph concurrency and
  reusable local translation caching.
- Added contribution guidance and documented the project maintainer.
- Added copying of Kaggle discussions, including returned collapsed replies,
  and a limited fallback for structured comments on other sites.
- Added a persistent interface-language selector for Simplified Chinese,
  English, Japanese and Spanish, independent of translation settings.
- Redesigned the popup, added German and Korean interfaces, and added anonymous
  MyMemory translation with selectable source and target languages.
- Added native Gemini and Claude API support with per-provider connection
  settings; existing OpenAI-compatible configurations remain supported.
- Fixed service selection for page translations and retries, and added prompts
  when an older page script or background process needs reloading.
- MyMemory translations now appear paragraph by paragraph; if the service fails,
  earlier results remain visible and the error identifies the interruption.
- Added Google Cloud Translation Basic as an optional, separately configured
  translation provider, with billing and privacy information in the interface.
- Improved coverage of short comments, long paragraphs and pages with multiple
  article regions; added an explicit action for new or unfinished content and
  a warning when the configured paragraph limit leaves content untranslated.
- Added an on-page quick translation button and configurable keyboard shortcut
  using the existing provider settings and permissions.

## 0.1.0 — initial source import

- Imported the supplied ContextFlow Translate MVP source archive, including
  its existing README, tests, and MIT license.
- The archive did not contain earlier Git history, so this record begins at
  the repository import and does not reconstruct earlier development.
