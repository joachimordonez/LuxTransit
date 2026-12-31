# LuxTransit

A small local-first web app for bus, train and tram **scheduled** departures and journey planning in Luxembourg. It runs with plain browser JavaScript and static JSON; no package installation or server database is required.

## Run locally

From this directory, run `python3 -m http.server 8080 --directory dist`, then open `http://localhost:8080`. Use an HTTPS origin or localhost for service workers and location. On supported Android browsers, the hosted version can be added to the home screen. Favourites are stored in browser localStorage, location is calculated locally, and downloaded boards are cached on the device. Offline availability depends on the browser/cache and the initial data load.

## Update the timetable

Download the new official GTFS ZIP from <https://data.public.lu/en/datasets/horaires-et-arrets-des-transport-publics-gtfs/>. Run `python3 scripts/build_data.py /path/to/gtfs.zip` followed by `python3 scripts/build_routing.py /path/to/gtfs.zip`, `python3 scripts/build_lines.py /path/to/gtfs.zip`, and `python3 scripts/build_trip_details.py /path/to/gtfs.zip`, then update the cache version in `dist/sw.js` and `dist/app.js` to match the new dataset. Run `npm test` (Node.js 18+). Test assertions that check the exact feed counts or current sample date should be refreshed when the dataset changes.

Current bundled dataset: `gtfs-20261223-20270702.zip` (published December 24; December 23, 2026–July 2, 2027). Source: Administration des transports publics, licensed Creative Commons Attribution 4.0, <https://creativecommons.org/licenses/by/4.0/>. Data is transformed into stop-level schedule shards and calendar flags. Terminal stops and prohibited pickups are excluded; duplicate identical departure rows are combined. Any schedule changes after the feed was issued are not reflected.

The journey planner runs a connection-scan search in a browser Web Worker using agency service calendars, pickup/drop-off restrictions and generic same-stop transfer minimums. Nearby stops within 450 metres (straight-line) can be linked by estimated walking times; no pedestrian network is available. The planner searches up to 24 hours, suggests an earliest arrival and when available a direct or later alternative; between exact rail stations, it prioritizes the next three chronological direct train departures rather than dropping slower trains, and does not apply route-specific timed-transfer rules. It does not fetch live delays or cancellations or provide turn-by-turn navigation. A Mobiliteit API key would be needed for official live information (<https://data.public.lu/en/datasets/api-mobiliteit-lu/>).

## Line directory
Official Mobilitéit school, night, and all-line directory metadata (retrieved December 30, 2026) is in `scripts/official-lines.json`. `build_lines.py` matches line code and operator against the GTFS and explicitly marks official-only night services. Two school pages did not contain extractable lines; 61 letter-coded RGTR services remain unclassified, not assumed to be school or regular lines. Confirmed school buses outside AVL and unclassified RGTR services are excluded from default journey planning; travellers can explicitly opt in. Timetables and late hours are scheduled only; no live delay feed is connected. Late hours are 22:00–06:00 Luxembourg local time.

## Full trip details and nearby departure filters
Stop boards fall back to matching services within 500 metres (straight-line), labelled with the actual boarding stop and distance, when there are no matches at the selected stop. Selecting a mode clears a previously entered exact line. Every bundled departure time is linked to its exact scheduled trip(s), and each journey ride and line timetable departure opens the full origin-to-terminus stop timeline, with boarding stop highlighted. Official GTFS route geometry is simplified to 12 metres for a local north-up route diagram (no basemap or live positions). Simultaneous distinct route variants are selectable.

## Familiar journey workflow
The mobile layout has fixed bottom navigation, a compact journey form, public, train-only and school-only modes, and a travel-time dialog with departure/arrival options and quick times. Arrive-by is calculated using a reverse connection scan with the same timetable and transfer constraints; earlier/later controls shift the time query. Line search can filter by stop, date and time using scheduled boardable trips. Appearance follows the device by default, with a persistent light/dark override.

When both Line search date and time filters are unchecked, the list and selected stop timetable show scheduled departures in a rolling 24-hour window starting when the search is performed, with tomorrow’s departures grouped under their actual calendar date. A specific date still browses the selected calendar day.

Appearance settings include an optional OG Fuchsia light theme, inspired by the supplied Luxembourg transit colors, alongside the comfortable light/dark and device-matching modes. Theme choice is saved locally.

## Open source
Application code is available under the MIT license (see [LICENSE](LICENSE)). Official timetable data is separately attributed in [DATA-LICENSE.md](DATA-LICENSE.md). See [CHANGELOG.md](CHANGELOG.md) for user-facing updates. No API credentials, live personal data, or user favourites are part of the project.
