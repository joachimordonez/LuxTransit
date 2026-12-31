# LuxTransit v0.3–0.4 validation

## Reproducible performance baseline

Measured 31 December 2026 with Node v24.24.0, same execution environment and same official GTFS snapshot (before graph correction versus corrected graph). Run `node --expose-gc scripts/benchmark-ux.js` in the candidate checkout; to repeat the baseline, copy this benchmark script into a checkout of the previous release. Times are medians after a warm-up (15 samples for initial parsing/search, 9 for direct and formatting, 5 for multimodal). These are local processing microbenchmarks, not network end-to-end startup measurements; RSS is process-wide and VM dependent.

| Operation | Baseline | Candidate | Change |
| --- | ---: | ---: | ---: |
| Parse stop and catalog JSON | 3.16 ms | 3.55 ms | +12.3% |
| Nine incremental stop queries | 22.19 ms | 3.93 ms | −82.3% |
| Direct Luxembourg → Kleinbettingen query | 198.34 ms | 237.08 ms | +19.5% |
| Nospelt → Limpertsberg multimodal query | 379.40 ms | 276.24 ms | −27.2% |
| 300 localized formatting calls | 21.56 ms | 0.53 ms | −97.5% |
| Retained JS heap, after GC | 6.98 MiB | 7.51 MiB | +7.6% |
| Process RSS, after GC | 474.27 MiB | 316.29 MiB | −33.3% |

The direct-route and retained-heap costs are accepted for improved routing correctness and search indexing. Worker result caching helps repeated identical queries, but the benchmark measures uncached pure routing. Timing varies by device; RSS is not a precise PWA memory figure. Initial parsing is not faster; departure fetching is now deferred, confirmed in code, rather than automatically loading a hidden view. Full mobile memory measurements and downloaded byte counts remain unmeasured; the real browser startup/request comparison is below. The verified timetable cache remains release-addressed and SHA-256 checked, with timeouts and no new external runtime calls. No backend, account or telemetry was added.

## Actual browser startup spot benchmark

A second measurement used the real Chromium preview, on the same local static server, at an iframe width of 390 px. Three paired fresh-path copies of each immutable snapshot were loaded alternately; the timer ended when the planner button was enabled. The baseline samples were 363, 266 and 323 ms (median **323 ms**); candidate samples were 281, 316 and 373 ms (median **316 ms**, about 2% faster, within noise). Resource timing 750 ms after planner readiness showed an unnecessary departure-board request in **3/3 baseline loads and 0/3 candidate loads**. This demonstrates bandwidth avoidance rather than a meaningful wall-clock speed claim. Host performance, HTTP cache and service-worker scheduling can vary.

Repeat by copying the baseline and candidate `dist` directories into a temporary static directory as `baseline-1` through `baseline-3` and `candidate-1` through `candidate-3`, copying `scripts/benchmark-startup.html` and `scripts/benchmark-startup.js` there, serving that temporary directory at localhost and opening the HTML. Use an isolated browser profile; this test deliberately starts multiple PWA scopes. No benchmark or test code is shipped in `dist`.

## Functionality and regression

- 53 JavaScript tests and four Python tests passed locally, including the new routing, saved-journey, schema and privacy cases. See `npm test` and the Python unittest command in README. Integrity manifest regeneration is included in CI.
- In the actual managed Chromium desktop preview, the example Luxembourg–Kleinbettingen journey was saved, renamed, reloaded, launched using Now, and removed. The three scheduled results were displayed. Quick access to favourite stops and lines, actual departure-board results and detailed route geometry/timeline were exercised. Locale switching to English, French, German and Luxembourgish rendered matching interface messages and retained saved journey names and official stop names. The README screenshot is the real preview, not a mockup.
- The local Chromium executable is unavailable: the wrapper points to a missing executable. The complete Playwright suite ran successfully in GitHub Actions on Ubuntu 24.04 with Chromium 134 (Playwright 1.51). [Run #8](https://github.com/joachimordonez/LuxTransit/actions/runs/52958218232) verified all four languages offline, preference persistence, unchanged official stop names, and 320/375/768/1280 px layouts. The second suite verified save/reorder/rename, offline launch, automatic-history opt-out, theme persistence and deletion at 320/390/1280 px. CI measured planner readiness at 251/105/106 ms respectively; these are single runs on a different machine, not a paired benchmark. The initial CI runner mismatch and CSP-incompatible test predicate were corrected without weakening the application CSP. All security, regression, generated-data integrity and browser jobs passed.

## Accessibility

Target WCAG 2.2 AA, not a claim of certification. Improvements include larger key controls, semantic headings/labels and dialog names, skip navigation, focus-visible outlines, scroll margins for fixed navigation, live results/status feedback and reduced-motion behavior. Contrast spot checks of CSS theme color pairs using relative luminance: muted text on panel 5.92:1 light, 6.87:1 dark and 6.33:1 OG; accent text on panel 5.90:1, 7.80:1 and 7.28:1; white route labels have at least 6.02:1 in each theme. These specific pairs meet the 4.5:1 normal-text target; this is not a comprehensive pixel-level contrast audit. The preview accessibility tree exposed understandable names and states for start/destination, navigation, controls and saved journeys. A development iframe preview at nominal widths 320, 390 and 480 px (305, 375 and 465 CSS px excluding scrollbars) showed no document-level horizontal overflow. The narrowest view exposed an awkward transport-label line break and a hidden saved-journey heading, corrected in the candidate stylesheet; French, German and English showed no clipped buttons in the smallest preview, while Luxembourgish Schoultransport required a final wrap adjustment. The corrected stylesheet passed the full four-language browser layout suite. Automated layout checks passed; comprehensive contrast, real-device and manual screen-reader testing remain necessary before claiming WCAG conformance. No manual assistive-technology test was completed.

## Localization

English was developed and tested first, followed by French, German and Luxembourgish; automatic catalog completeness and placeholder checks pass. Four Hunspell dictionaries were run in development. See [the full spelling report](../SPELLING-REPORT.json); remaining tokens include official names, abbreviations, compounds, and Luxembourgish `Reessich`. Dictionary matching does not certify grammar. The n-Reegel was reviewed manually with Spellchecker.lu guidance, but online checking and individual LOD.lu term confirmation were not completed. Native-speaker review is still recommended. Official transport names are not translated.

## Release gate

The candidate was staged on a release branch first. [Run #8](https://github.com/joachimordonez/LuxTransit/actions/runs/52958218232) passed both jobs on the verified runtime commit. The subsequent documentation-only change records results and adds the standalone development benchmark harness; no deployed files are changed by it. Production publishing is permitted after the successful regression gate. If any test fails in later releases, fix and re-run rather than marking it passed.
