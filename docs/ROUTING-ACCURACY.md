# v0.2 diagnosis and regression record

The baseline is the previously published multilingual source (site commit `bd699383df4d81433188c46a1ddffd048fbe4cbc`), using the official GTFS archive issued 24 December 2026. Data coverage is unchanged. The observations concern scheduled data only.

## Confirmed defects and changes

| Confirmed defect | Before | After |
| --- | --- | --- |
| Transfer via a nearby stop could bypass the minimum interchange | Synthetic journey boarded at second 330 despite a 300-second station minimum after arrival at 200 | Earliest feasible boarding at 520; reverse scan obeys the same rules |
| Walk-only destination label could override a permitted school ride | No school-only itinerary despite a valid scheduled ride | School arrival at second 300 |
| Single earliest-ready label could use up available ride count | Capped three-ride result omitted | Three-ride feasible result retained |
| Route-specific transfer rows were omitted | Only generic minimum used | 239 official route-scoped rules retained, including 237 timed transfers and two 60-second rules |
| Earlier/later page cursors rounded or overlapped | Repeated/skipped boundary results possible | Strict scheduled-second boundary, checked in both directions |

The scan retains nondominated boarding-ready labels, prevents impossible and circular paths, preserves direct train departures and exact GTFS trip/stop references, and handles non-boardable/non-alightable stops. Incomplete whole trips are skipped rather than connecting across missing stop times. Walking links remain estimates using straight-line distance with conservative time allowance; they are not actual pedestrian paths.

## Scheduled comparisons

Reference: [official Mobilitéit trip planner](https://www.mobiliteit.lu/en/) and the [ATP GTFS distribution](https://data.public.lu/en/datasets/horaires-et-arrets-des-transport-publics-gtfs/). Comparison performed during the routing investigation, Luxembourg local dates/times, scheduled connections only. Official service options and walking paths can differ.

| Corridor/query | Official comparison | Baseline | Corrected |
| --- | --- | --- | --- |
| Luxembourg, Gare Centrale → Kleinbettingen, Gare; 31 Dec 2026, 04:30 | 04:39–04:58; 05:25–05:44; 05:55–06:13 | Same | Same: exact scheduled seconds asserted |
| Nospelt → Kleinbettingen, early 31 Dec 2026 | 05:31–06:06; 824, 811, 833 and walk | 05:31:20–06:05:42; 824, 811, 832 and walk | 05:31:20–06:07:54; 824, 811, 833 and estimated walk |

The latter differs by roughly two minutes in walking timing. This is not a guarantee of official-routing equivalence. The original reported missed train was not independently reproduced at its unspecified exact query time; scheduled direct-train regression cases now cover the corridor.

## Automated cases

Run `node --test scripts/test-routing*.js scripts/test-trip-details.js scripts/test-lines.js scripts/test-timetable.js` or `npm test`. Cases cover direct and overtaking trains, transfers, overnight service-day offsets, school restrictions (including E22), minimum times, route-specific rules, both time directions, chronological paging, and exact stop boards/line/trip data. Existing nearby rail-stop distinction tests are preserved. Synthetic fixtures are test-only, not served as timetable data. The user-facing app does not infer nonexistent connections; missing entries and live disruptions remain possible limitations.

The benchmark in [UX validation](UX-VALIDATION.md) includes the routing change, so comparisons are not algorithm-only microbenchmarks.
