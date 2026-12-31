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

The direct-route and retained-heap costs are accepted for improved routing correctness and search indexing. Worker result caching helps repeated identical queries, but the benchmark measures uncached pure routing. Timing varies by device; RSS is not a precise PWA memory figure. Initial parsing is not faster; departure fetching is now deferred, confirmed in code, rather than automatically loading a hidden view. Full startup, mobile memory and bandwidth numbers need instrumented browser runs. The verified timetable cache remains release-addressed and SHA-256 checked, with timeouts and no new external runtime calls. No backend, account or telemetry was added.

## Functionality and regression

- 53 JavaScript tests and four Python tests passed locally, including the new routing, saved-journey, schema and privacy cases. See `npm test` and the Python unittest command in README. Integrity manifest regeneration is included in CI.
- In the actual managed Chromium desktop preview, the example Luxembourg–Kleinbettingen journey was saved, renamed, reloaded, launched using Now, and removed. The three scheduled results were displayed. Quick access to favourite stops and lines, actual departure-board results and detailed route geometry/timeline were exercised. Locale switching to English, French, German and Luxembourgish rendered matching interface messages and retained saved journey names and official stop names. The README screenshot is the real preview, not a mockup.
- The local Chromium executable is unavailable: the wrapper points to a missing executable. Full Playwright tests therefore have not yet run locally. New development-only browser CI covers 320/390/1280 px views, saved journey reorder and privacy reset, offline launch, theme persistence and reduced motion. Existing browser localization coverage tests 320/375/768/1280 px and offline language switching. Release candidate must pass these checks before publishing.

## Accessibility

Target WCAG 2.2 AA, not a claim of certification. Improvements include larger key controls, semantic headings/labels and dialog names, skip navigation, focus-visible outlines, scroll margins for fixed navigation, live results/status feedback and reduced-motion behavior. Stronger route-chip foreground contrast is provided in each theme. The preview accessibility tree exposed understandable names and states for start/destination, navigation, controls and saved journeys. A development iframe preview at nominal widths 320, 390 and 480 px (305, 375 and 465 CSS px excluding scrollbars) showed no document-level horizontal overflow. The narrowest view exposed an awkward transport-label line break and a hidden saved-journey heading, corrected in the candidate stylesheet; French, German and English showed no clipped buttons in the smallest preview, while Luxembourgish Schoultransport required a final wrap adjustment. Full automated layout/contrast and manual screen-reader testing on mobile and desktop remain necessary before claiming WCAG conformance. No manual assistive-technology test was completed.

## Localization

English was developed and tested first, followed by French, German and Luxembourgish; automatic catalog completeness and placeholder checks pass. Four Hunspell dictionaries were run in development. See [the full spelling report](../SPELLING-REPORT.json); remaining tokens include official names, abbreviations, compounds, and Luxembourgish `Reessich`. Dictionary matching does not certify grammar. The n-Reegel was reviewed manually with Spellchecker.lu guidance, but online checking and individual LOD.lu term confirmation were not completed. Native-speaker review is still recommended. Official transport names are not translated.

## Release gate

Code and reports are staged on a release candidate branch first. Production remains on the last verified version until the browser and security/regression checks of the candidate are confirmed. If any test fails, fix and re-run rather than marking it passed.
