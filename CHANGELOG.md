# Changelog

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
