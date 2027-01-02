# Night and school transport validation — 2 January 2027

## Root cause and changes

The late-hours board filter explicitly accepted only buses; line search excluded train and tram categories despite the existing generated line registry carrying late-hours flags for all modes. Late-hours line listings also used calendar and stop availability without requiring a boarding within the late-hours window. The route scanner and direct-trip enumeration had no late-hours option. The new filter accepts boardings at 22:00–05:59:59 local time, including extended GTFS hours and earlier service days. Every vehicle boarding must pass the filter; a through ride may finish after 06:00. Reverse searches test the original boarding rather than the alighting. Existing school-only selection and restricted-service opt-in use the original verified categories and calendars.

Live checks are explicit, bounded and based on existing departure-board data. They annotate only matched boarding predictions or cancellations; they do not replace the scheduled journey, arrival times or transfer calculations. No timetable files, production Worker configuration or API secrets changed.

## Reproducible checks

- Actual bundled GTFS: Luxembourg Gare Centrale to Kleinbettingen Gare, 2 January 2027, after 22:00: late train results remain available and all boardings meet the late-hours rule.
- Actual bundled GTFS: Nospelt Beim Gliesener to Limpertsberg Theater (Bus), 8 January 2027, 06:07: school-only E22 available; 30 December 2026: no school-only connection. No claim is made for omitted or unclassified school services.
- Synthetic reverse/forward scans: board at 05:50 and ride beyond 06:00; do not allow a transfer at 06:10. Walking alone is not a late-hours transport journey.
- Mock API: exactly matched overnight school bus delay and train cancellation retain original journey times and service-day references. Ambiguous or nonmatching rows, failed requests and superseded searches stay scheduled. Limits and cache reuse prevent repeated requests.
- Unit/regression run: 78 JavaScript tests and 4 Python tests passed; regenerated SHA-256 manifest unchanged. Playwright browser checks use mocked API responses, not the real API.

## Localization

English-first implementation, followed by French, German and Luxembourgish. All catalog keys and placeholders match; local Hunspell dictionaries were run for all four languages. The full unmatched-word report is in SPELLING-REPORT.json. Official LOD entries for [Arrivée](https://lod.lu/artikel/ARRIVEE1), [Annulatioun and Verspéidung](https://lod.lu/uploads/pdf/LOD.pdf?250804=) were consulted; [Spellchecker.lu](https://spellchecker.lu/info/) was consulted about orthography and the n-Reegel. Full online grammar checking and native-speaker review were not available. In particular compounds such as Echtzäitkontroll, Echtzäitinformatiounen, Departstabellen, Ëmsteigzäiten, Trajetssiche and Nuetsstonne were not independently validated; brand names/acronyms and some compounds remain unmatched in the dictionaries. The n-Reegel was reviewed manually, not certified. No new runtime dependency was introduced.


## Visibility follow-up — 2 January 2027

A normal public API request at each Gare Centrale rail, bus and tram stop returned HTTP 200 without accessing any credentials. Comparing sanitized responses against the verified GTFS board showed 13 matched rail departures (1 delayed), 47 matched bus departures (9 delayed), and 24 matched tram departures (2 delayed). This is a point-in-time sample, not comprehensive live coverage. No cancellation was observed. The interface now separates the actual delayed/cancelled-only filter from late-hour and dedicated night-bus filters, reports explicit counts for the selected board, and explains unmatched/unavailable information. The planner always displays its live-check control when journeys exist (disabled outside its near-now horizon); line search links to departure boards for live information. All data remains scheduled where no unambiguous prediction is present. No Worker or timetable-data change was needed.

Verification: 80 JavaScript and 4 Python tests passed, including affected-only classification and existing actual late-hour routing tests; generated timetable manifest unchanged. Hunspell dictionaries were run for all four languages. The Luxembourgish wording and newer compounds have not received complete external grammar or native-speaker review. Browser regression checks also exercise the visible night-hours control, delay-only result set, future live-check explanation and translated layout.
