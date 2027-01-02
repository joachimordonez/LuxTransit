# Localization

## Maintaining the translations

All interface messages are in `dist/locales/{en,lb,fr,de}.js`. The English source phrase serves as the stable message key. Add the same key to all four files; do not edit the placeholders (for example `{stop}`, `{time}`, `{count}`). Calls to `t()` substitute text only and use textContent, not HTML. Use `count()` for singular/plural messages. The initial static markup is localized before dynamic timetable data is rendered. Keep the product brand, GTFS stop and destination names, line identifiers, operators, schools and official directory text unchanged. Do not translate calendar IDs, native form values, URLs or other machine data.

Language selection uses the first supported entry from navigator.languages on first launch, defaults to English, and persists as `luxtransit.language`. A successful settings change reloads the page. A failed storage write leaves the current language selected and shows a translated error. Clearing personal transit data deliberately retains language, theme and privacy preferences. The app supplies localized date/time labels using Intl, plus a Luxembourgish CLDR-based short-date fallback where browser ICU data is absent. Native OS/browser dialogs and date/time picker UI use the browser's own locale. The no-JavaScript notice includes all four languages.

Every language file, translation helper and localized manifest is part of the same offline service-worker release. The PWA has no runtime translation dependency, remote lookup or analytics. Previously uncached GTFS files still need a network connection. Manifest names and descriptions are localized; their app identity and brand stay stable.

## Spelling validation (2026-12-31)

The four interface catalogs (287 messages apiece) and localized PWA manifest text were checked through the native Hunspell 1.7 library. Dictionaries were downloaded separately for development, not included in the repository or deployment. Spelling does **not** establish semantic translation accuracy or grammar; a native speaker's review is particularly valuable for Luxembourgish.

Dictionary sources:
- English (British) and German: [LibreOffice dictionaries](https://github.com/LibreOffice/dictionaries) (en/en_GB and de/de_DE_frami).
- French: [Hunspell French dictionary packaging](https://github.com/wooorm/dictionaries/tree/main/dictionaries/fr).
- Luxembourgish: [official Spellchecker.lu Hunspell dictionary](https://github.com/spellchecker-lu/dictionary-lb-lu), and [Spellchecker.lu](https://spellchecker.lu/) information/downloads. The dictionary was used locally; the online interactive checker was not used for a full corpus check.
- [Lëtzebuerger Online Dictionnaire](https://lod.lu/) was consulted for terminology such as Arrêt, Astellung, Uschloss, späicheren, ëmsteigen/ëmklammen and eraklammen/erausklammen. The Luxembourgish n-Reegel was consulted and manually reviewed: generally omit final n/nn before consonants other than d/h/n/t/z, retaining them before vowels, those consonants, or a pause, subject to exceptions. This was not a comprehensive automated grammatical validation. Variable official names are not modified; the wording around them avoids making n-Reegel assumptions about their first letter where practical.

### Dictionary results

See [SPELLING-REPORT.json](SPELLING-REPORT.json) for **every** unmatched token and the exact message keys containing it (including manifest names/descriptions). These are not necessarily mistakes: proper names, acronyms, abbreviations, and productive compounds can be absent from a dictionary.

| Locale | Unique tokens checked | Unmatched |
|---|---:|---:|
| en | 423 | 6 |
| lb | 454 | 31 |
| fr | 461 | 7 |
| de | 435 | 20 |

The following Luxembourgish technical terms/compounds could not be fully externally validated: Analysedonnéeën was replaced; remaining examples include Browserastellungen, Browserspäicher, Echtzäitdonnéeën, Fuerplandonnéeën, Reesplaner, Reesufroen, Zäitauswiel, Streckendonnéeën and Ëmstigen. The report lists them all, including common proper names/abbreviations. The German results likewise include valid-looking technical compounds, and English/French primarily brand names and acronyms. No claim is made that every sentence has been separately checked in LOD or the interactive Spellchecker service.

To repeat the check on Linux, provide libhunspell 1.7 and the four local dictionary pairs named en_GB, lb_LU, fr_FR and de_DE (each .aff and .dic):
```sh
python3 scripts/check_spelling.py --dict-dir /path/to/dictionaries
python3 scripts/check_spelling.py --dict-dir /path/to/dictionaries --json > SPELLING-REPORT.json
```
The report includes unmatched tokens, not silent allowlist exceptions. Apostrophe elisions are checked as lexical suffixes where dictionaries do not accept the whole token. Numbers and interpolation placeholders are not spelling candidates.

## Regression and layout tests

Run `npm test` and `python3 -m unittest discover -s scripts -p 'test_*.py'` (45 Node tests and 4 Python tests at this release). The checks cover existing routing and security, message parity/placeholder preservation, HTML labels, preference detection and persistence, date localization, unchanged official identifiers, and actual service-worker cache responses with networking disabled in the test harness (all four translation files and manifests).

Rendered Chromium preview checks used 320, 375, 768 and 1280 CSS-pixel iframe widths, corresponding to up to 15 fewer content pixels where a scrollbar appears. Initial journey and settings layouts were checked for all four locales (English settings on narrow width); Luxembourgish test also checked departures, time dialog, and lines at all widths. French/German narrow screens included full routes and line details; German included a calculated and expanded journey. A detected French narrow-width overflow and a missing Luxembourgish ICU fallback were fixed and visually rechecked. Language selections survived actual browser reloads. The optional standalone browser test below could not launch locally because the installed Chromium wrapper lacked its browser executable. Therefore full real-browser offline-mode automation was not run; offline coverage is the mocked service-worker regression above. The hosted app uses the same service worker.

For additional automated browser verification in a normal development environment, install Playwright (development only) and its Chromium browser, then execute:
```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 scripts/browser_i18n.py
```
This is not required for the PWA or its default dependency-free tests. When running against an expired timetable, update the dataset or use a test clock within its coverage.

## v0.3–0.4 validation (31 December 2026)

The English feature/security tests ran before adapting French, German and Luxembourgish. All catalogs retain matching keys and placeholders; the local Hunspell report has been regenerated. The newly introduced Luxembourgish compound `Reessich` was not accepted by the available dictionary; its meaning is explicit in the sentence, but it requires native-speaker review. Spellchecker.lu's guidance on spelling and n-Reegel was consulted; the web checker was not used to certify all strings, and individual LOD entries could not be verified in this environment. The GitHub browser suite passed all four languages offline, preference persistence and four viewport widths (320/375/768/1280 px). See the [UX validation report](docs/UX-VALIDATION.md) for details.

## Live-board validation (2 January 2027)

All 329 source keys have matching nonempty strings and placeholders in all four languages. The 14 missing live-integration entries and corrected board notice are localized, including the full privacy paragraph. English functionality and tests were checked before the other languages. Hunspell was run with all four dictionary pairs and the complete [spelling report](SPELLING-REPORT.json) regenerated. Spellchecker.lu [guidance](https://spellchecker.lu/info/) and LOD entries for [ausfalen](https://lod.lu/artikel/AUSFALEN1) and [Depart](https://lod.lu/artikel/DEPART1) were consulted; Luxembourgish n-Reegel was manually reviewed, not certified by the interactive checker. New unmatched Luxembourgish tokens include Reesplanung and d’API, plus the Cloudflare brand. No native-speaker review or full external sentence-level check was performed. The browser test covers dynamic live labels at four widths; the existing browser suite covers offline localization and persistence. See the [live validation report](docs/LIVE-BOARD-VALIDATION.md).
