# Security policy

## Supported version

The latest commit on `main` and the corresponding published LuxTransit release receive security fixes. Older offline copies should be updated when the app offers an update.

## Report a vulnerability

Please use [GitHub private vulnerability reporting](https://github.com/joachimordonez/LuxTransit/security/advisories/new) if the repository has it enabled. If it is unavailable, contact the repository owner privately through a suitable contact method listed on their [GitHub profile](https://github.com/joachimordonez). You may open an issue asking for a private contact channel, without including exploit details, credentials, personal information or sensitive timetable queries.

Describe the affected version/commit, the issue and its impact, and non-destructive steps to reproduce it. Please do not perform intrusive tests against the live public service. Allow reasonable time for a fix before public disclosure.

## Design and verification

LuxTransit is a static local-first PWA. No API credentials, analytics, application accounts, database, or custom server are required. Timetable assets are fetched from the app's origin, validated against version-specific SHA-256 digests and checked for expected structure. These checks detect stale/corrupted data and unexpected shapes; they are not signatures and cannot protect against an attacker who controls the entire deployment.

Run `npm test` and `python3 -m unittest discover -s scripts -p 'test_*.py'` before publishing. The CI workflow runs these tests on pushes and pull requests with read-only permissions. Never put API keys in JavaScript, the timetable data, public Git history, or build artifacts.

The HTML supplies a restrictive CSP and no-referrer policy. The optional `dist/_headers` file configures equivalent HTTP response headers for static hosts supporting that format; verify the headers on the actual deployment. A meta CSP cannot enforce `frame-ancestors`, HSTS, Permissions-Policy, or nosniff. Hosting operators must configure those headers if their platform does not process `_headers`. The framing policy permits ChatGPT's Site embed; precise geolocation remains permission-gated.

## Deployment and repository controls (2026-12-31)

The published Site is HTTPS and serves the meta CSP. Direct response inspection did not show the custom CSP (including frame-ancestors), Referrer-Policy, Permissions-Policy, HSTS or nosniff headers. The current static hosting interface did not expose a custom-header setting. Do not treat the portable header file as proof of enforcement on this host.

The GitHub security/regression workflow is configured and passed on the first push. The connected GitHub integration does not expose branch-protection or ruleset administration, and the browser admin page requires an independent sign-in. The repository owner should create a rule for `main` blocking force pushes and deletion, including administrator bypass, where available. Private vulnerability reporting can also be enabled in the repository's security settings; its availability has not been verified.
