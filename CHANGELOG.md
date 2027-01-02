# Changelog

## 2027-01-02 — Make night transport and live delays visible
- Clarify late-hours (22:00–06:00) and dedicated night-bus controls on the planner, departure boards and line search.
- Add an independent delayed/cancelled-only board filter, verified prediction counts, on-time labels, prominent delays and honest empty/unavailable states. Scheduled-only and early services never appear in the affected-only list.
- Keep the journey live-check control visible for results outside the near-now window, with a clear reason it is disabled. Link line timetable users to the current departure board for delays. Show app shell version 21 in settings.
- Preserve the existing proxy, quotas, privacy and verified GTFS data; complete four-language catalogs and regression coverage.

## 2027-01-02 — Restore live departure access
- Permit the documented local development server at localhost, 127.0.0.1 and IPv6 loopback on port 8080, using exact CORS origins. Preserve strict validation, rate limits, shared cache and secret inheritance.
- Diagnosed published frontend still serving shell 16; the verified shell 20 includes live departure boards and manual journey checks.
- Verified genuine public API predictions against the bundled GTFS at Luxembourg, Gare Centrale; unmatched rows remain scheduled.

## 2027-01-02 — Late-hour and school journeys with live departure checks
- Include trains and trams alongside buses in late-hours departure boards and line searches; use actual pickup times within the selected service window.
- Add a planner option for journeys with every vehicle boarding between 22:00 and 06:00, including overnight services and saved-journey preferences. Preserve dedicated school mode and school calendar restrictions.
- Allow explicit near-now live boarding checks for buses, trains, trams and school services with a four-stop cap, shared quota/cache protections and conservative GTFS matching. Keep scheduled arrival and transfer times; show cancellations prominently and never invent live predictions.
- Refresh the offline application shell to 20, translate all new controls/messages, update privacy documentation and add routing, live, calendar, cache and browser regression coverage.

## 2027-01-02 — API quota protection
- Add the version-controlled server-only Worker and secret-inheriting deployment metadata. Limit valid requests per IP and upstream misses per Cloudflare location; reject invalid requests and fail closed on limiter errors.
- Bound and sanitize upstream responses, reject redirects, respect provider throttling, and reuse public stop responses for at most 30 seconds where the platform cache is available.
- Honor HTTP 429 Retry-After in the browser across stops and manual refresh; retain the existing translated scheduled fallback and versioned offline shell (19).
- Add quota, cache, response-validation and fallback regression tests. See [Worker operations and quota policy](worker/README.md).

## 2027-01-02 — Live departure-board accuracy and translations
- Match predictions by line, scheduled minute and destination (including official rail line metadata); keep unmatched services scheduled. Respect explicit cancellation, midnight dates, past-but-delayed departures and predicted departure order.
- Bound, validate and coalesce live requests and retain scheduled fallback; clear live memory on personal-data deletion. Refresh the offline application shell to 18 without changing GTFS data.
- Complete all four translation catalogs, including the missing privacy notice, and add deterministic live-board regressions and browser checks.
- Document the [live validation and Cloudflare audit](docs/LIVE-BOARD-VALIDATION.md), including undeployed rate-limiting and shared-cache recommendations.

## 2026-12-31 — v0.3–0.4: experience and performance
- Save, rename, reorder, delete and launch up to 50 frequent journeys locally, independently of automatic last-journey history; add saved-stop and saved-line shortcuts.
- Make the smaller-screen layouts more compact, keep 44px target sizes for frequently used controls, visible keyboard focus and a skip link, and respect reduced motion.
- Defer departure boards until opened, index stop search and line variants, reuse locale formatters and verified route data, bound board and worker caches; route calculations remain in a worker.
- Translate new features into all four languages, preserve official names, extend local-data deletion and update the app shell version to 16.
- Add saved-journey and routing regressions, optional development-only browser CI, updated screenshot and [measured validation report](docs/UX-VALIDATION.md). Verified security, timetable integrity and browser regressions, including offline behavior and four-language mobile/desktop layouts, before release.

## 2026-12-31 — v0.2 routing accuracy
- Preserve feasible labels by ride count; prevent walking from bypassing transfer minima or suppressing mode-restricted routes.
- Import 239 route-scoped GTFS transfer rules, honor them in both time directions and use strict scheduled-second paging.
- Reject circular or duplicate itineraries and incomplete trip records; preserve rail alternatives, exact trip references, pickup/drop-off and service calendars.
- Rebuild and hash the network from the same official GTFS snapshot; see the [routing diagnosis and tests](docs/ROUTING-ACCURACY.md).

## 2026-12-31 — Multilingual interface
- Add Luxembourgish, French, German and English catalogs, browser-language detection, a persistent local language selector and translated PWA metadata.
- Localize interface text, accessibility labels, date/time and count displays while retaining official timetable identifiers; include a Luxembourgish date fallback for browsers without locale data.
- Precache all languages, maintain the restrictive CSP and verified timetable cache, and preserve theme and privacy preferences when switching languages.
- Add catalog, storage, formatting and offline cache regression tests; check rendered narrow layouts and record Hunspell dictionary results and remaining unverified terminology.

## 2026-12-31 — Security and privacy hardening
- Enforce exact HTTPS domain allowlists during GTFS/line generation and link rendering; suppress unapproved links and send no referrer.
- Add a journey-history opt-out and clear-all-personal-data control; document local storage, geolocation, public asset requests and potential host logs.
- Move theme bootstrap to a same-origin script; enforce restrictive CSP and provide optional static-host security headers.
- Centralize timed, bounded timetable downloads with schema and SHA-256 version checks; use verified, versioned offline cache and an explicit update prompt.
- Add regression/security tests, least-privilege CI, credential ignore rules, and vulnerability reporting guidance.
- Verified live meta CSP and successful CI. Custom response security headers are not emitted by the current static host; GitHub branch protection requires owner-side repository administration.

## 2026-12-30 — OG appearance and update reliability
- Added optional OG Fuchsia colors with locally saved theme preference.
- Fixed device dark-mode override and prevented stale theme assets from mixing with the new page.
- Prepared MIT-licensed source and preserved official timetable attribution.

## 2026-12-30 — Rolling line-search window
- Show next 24 hours when date/time filters are off, including next-day departures.

## 2026-12-30 — Railway timetable and routing
- Updated to the official 24 December 2026 timetable, added train-only search, prioritized rail stations, and retained early direct trains.

## Earlier — Initial LuxTransit features
- Journey planning, bus/train/tram departure boards, school and night services, exact line search, full stop-by-stop route details, offline cache, favorites and light/dark appearance.
