<div align="center">

<img src="dist/icon-512.png" alt="LuxTransit app icon" width="92">

# LuxTransit

**Plan journeys across Luxembourg — on your device, at your pace.**

An independent, open-source public transport planner for buses, trains and trams.

**[Open LuxTransit ↗](https://luxtransit-personal.endearingoatcake128.chatgpt.site)** · [Quick start](#quick-start) · [Contributing](#contributing)

![MIT license](https://img.shields.io/badge/license-MIT-2f6870)
![Progressive Web App](https://img.shields.io/badge/web-PWA-2f6870)
![No runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-2f6870)
![Four languages](https://img.shields.io/badge/languages-LB%20%7C%20FR%20%7C%20DE%20%7C%20EN-2f6870)

</div>

![LuxTransit journey planner showing three scheduled direct connections between Luxembourg Gare Centrale and Kleinbettingen with a saved example journey](docs/screenshots/journey-planner.jpg)

> **Live departure updates:** Departure boards and the journey planner’s optional **Check live departures** action can show official predictions and cancellations for buses, trains, trams and school services where available. Journey planning, arrival/transfer times, line search and full trip details remain scheduled. Live updates require an unambiguous scheduled match and are held in memory only. See the [live-board validation and Worker audit](docs/LIVE-BOARD-VALIDATION.md) and [Worker quota policy](worker/README.md).

## What you can do

| Feature | Description |
| --- | --- |
| Journey planner | Compare scheduled connections, including dedicated school transport, with optional live departure checks and a late-hours filter (22:00–06:00, all boardings). |
| Departure boards | Find nearby stops; filter by transport type, line, late hours (22:00–06:00) or confirmed delayed/cancelled departures in Now mode. Unmatched predictions stay scheduled. |
| Line directory | Explore bus, rail, tram, school and night services, with a rolling 24-hour view or a selected date. |
| Full trip details | View the scheduled stop-by-stop timeline and route geometry where available. |
| Personalize | Save stops, lines and frequent journeys locally; rename, reorder and launch journeys with one tap; choose light, dark, device-matching or OG Fuchsia appearance. |
| Offline access | Install the PWA and revisit cached timetable data without a connection. Initial downloads require internet. |
| Four languages | Lëtzebuergesch, Français, Deutsch and English. |

## Explore the interface

<table>
  <tr>
    <td width="50%" align="center"><b>Departure board</b></td>
    <td width="50%" align="center"><b>Line search</b></td>
  </tr>
  <tr>
    <td><a href="docs/screenshots/departures.jpg"><img src="docs/screenshots/departures.jpg" alt="Departure board at Luxembourg Gare Centrale, showing transport filters and upcoming trains"></a></td>
    <td><a href="docs/screenshots/line-search.jpg"><img src="docs/screenshots/line-search.jpg" alt="Line search showing T1 tram directions, departure stop and scheduled times"></a></td>
  </tr>
</table>

<sub>Actual application screenshots captured 31 December 2026 using example routes; the planner image shows the verified v0.3–0.4 preview. Times shown are illustrative scheduled results from that date, not current live information. Select an image to enlarge it.</sub>

## Quick start

**Use online:** [Launch LuxTransit](https://luxtransit-personal.endearingoatcake128.chatgpt.site) in your browser. On supported devices, install it from the browser's app or home-screen menu.

**Run locally:** Python 3 is sufficient to serve the prebuilt app. No dependency installation is needed.

```bash
git clone https://github.com/joachimordonez/LuxTransit.git
cd LuxTransit
python3 -m http.server 8080 --directory dist
```

Open [http://localhost:8080](http://localhost:8080). HTTPS or localhost is required for service workers, location and integrity checks.

## Privacy by design

- No app accounts, in-app analytics or server-side journey planner.
- Journey calculations and nearby-stop searches run in the browser.
- Live departure lookup sends the selected stop ID, or up to four boarding stop IDs on an explicit journey check, to LuxTransit’s Cloudflare Worker. These IDs can reveal part of a journey; no coordinates or full journey queries are sent; the Mobilitéit API key stays in a Cloudflare secret.
- Cloudflare and the upstream API may log ordinary requests and IP addresses. Live departure updates require an internet connection.
- Favourites, explicitly saved journeys and preferences remain in local storage; last-journey storage can be disabled.
- Clear all personal transit data from Settings.
- Hosting providers may still log ordinary web requests; no promise of anonymous or log-free hosting is made.

Public timetable files are versioned and verified using SHA-256 integrity checks. See the [technical reference](docs/TECHNICAL.md#privacy-and-local-storage) and [security policy](SECURITY.md) for precise details, limitations and responsible vulnerability reporting.

## How it works

The app is built with plain JavaScript, HTML and CSS. Python scripts transform the official GTFS feed into static JSON timetable shards. A browser Web Worker performs connection-scan journey planning, while a service worker manages the app shell and cached public data.

**Bundled timetable:** 23 December 2026 – 2 July 2027, published 24 December 2026. Schedule changes after publication are not reflected. Walking transfers are estimates, not pedestrian navigation.

For full implementation details, timetable compilation, cache updates, test commands and hosting limitations, see **[the technical reference](docs/TECHNICAL.md)**. See [routing accuracy](docs/ROUTING-ACCURACY.md) and [UX validation and benchmarks](docs/UX-VALIDATION.md) for the combined release.

## Contributing

Contributions and bug reports are welcome through [GitHub Issues](https://github.com/joachimordonez/LuxTransit/issues) and pull requests.

Develop new features in English first, using translation keys from the outset. Test the functionality before localizing to French, German and Luxembourgish. See [AGENTS.md](AGENTS.md) and [LOCALIZATION.md](LOCALIZATION.md) for the development and translation workflow.

Run tests before submitting changes (Node.js 18+ and Python 3):

```bash
npm test
python3 -m unittest discover -s scripts -p 'test_*.py'
```

Optional development-only browser verification: install Playwright 1.51.0 and its Chromium browser, then run `python3 scripts/browser_i18n.py` and `python3 scripts/browser_ux.py`. No browser-test packages are shipped with the PWA.

Do not include API credentials, private information or unnecessary dependencies. Report security issues through the process in [SECURITY.md](SECURITY.md).

## Project status

- [x] Scheduled journeys, departures and line timetables
- [x] Offline caching and local preferences
- [x] Four-language interface
- [x] Mobilitéit API secret configured; live departure-board integration in this branch

See the [changelog](CHANGELOG.md) for completed updates. Future API credentials must remain server-side.

## License & attribution

LuxTransit application code is licensed under the [MIT License](LICENSE). Official timetable data is provided by the **Administration des transports publics (ATP)** under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); see [data attribution](DATA-LICENSE.md).

LuxTransit is an independent open-source project and is not affiliated with or endorsed by Mobilitéit or the Luxembourg Public Transport Administration.
