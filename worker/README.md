# LuxTransit live API quota policy

This directory contains the existing Cloudflare Worker's server-only source, not a new application backend. It is never included in the static PWA deployment (`dist/`). No Mobilitéit key is included in source, metadata, logs, tests or browser code.

## Limits

| Control | Starting threshold |
| --- | --- |
| Valid departure-board GETs | 30 requests per minute per Cloudflare-observed IP address (including cache hits and originless clients) |
| Requests that require Mobilitéit | 120 requests per minute per Cloudflare location, shared across stops and clients |
| Public departure cache | At most 30 seconds per validated nine-digit stop ID, when the platform cache is available |
| Provider HTTP 429 | Respect Retry-After (default 60 seconds); a location-local cache cooldown marker avoids repeated misses when cache is available |
| App HTTP 429 | Keep scheduled results; no new live requests until Retry-After expires, even when changing stops or pressing Refresh |

The owner received no specific contractual Mobilitéit daily limit. These are conservative **starting rate limits**, not a strict worldwide or daily credential quota. Cloudflare's native counters are approximate, separate by location, and can overshoot while counts synchronize. Different clients behind a shared IP can share one allowance. Cache availability and effectiveness depend on the Worker endpoint and Cloudflare location; successful cached results can be up to 30 seconds old at the Worker, and the browser has its own existing memory cache. No new paid service, database, account system, tracking or persistent user storage is required.

The Worker fails closed if either quota binding is missing or fails; HTTP 429 carries Retry-After. Requests that hit a fresh cache entry do not use the upstream allowance. Invalid IDs, duplicates, unknown parameters, unsupported methods and unapproved browser origins do not consume Mobilitéit quota. A cache outage does not bypass the upstream limit. The production origin and the exact loopback development origins http://localhost:8080, http://127.0.0.1:8080 and http://[::1]:8080 are allowed. Other browser origins, arbitrary ports and file URLs are blocked. CORS is not authentication; the existing quotas also apply to clients without an Origin header.

The API response contains only the bounded public departure fields needed by the app. A fixed upstream HTTPS URL is used with redirects rejected, a 6.5-second timeout and a maximum 1 MB / 250 rows. Errors and raw upstream metadata are not passed to browsers. Cache keys contain only the public stop ID, not cookies, client identifiers, origins or the API credential. Cloudflare can process IP addresses for transient abuse prevention, and its normal platform logs may still contain request metadata.

## Deployment and rollback

`deployment-metadata.json` is the Cloudflare version upload metadata; update the two `simple.limit` values to adjust the policy. Keep distinct namespace IDs. The current secret is inherited by **name only**, never copied or printed. Use the Worker versions REST API with multipart metadata + `worker.js`, and `bindings_inherit=strict`. Verify the new version has both rate-limit bindings and the existing secret binding (name/type only) before deploying. Record the previous active version, deploy the tested version, and check a normal departure query and one repeated query; roll back if live lookup fails. Do not query or log credential values or raw upstream response data. Do not generate real traffic bursts to test rate limiting; the regressions simulate the counters.

`npm test` runs the dependency-free Worker and browser-client unit tests, including malformed requests, CORS, simulated limit exhaustion, cache TTL and failure, upstream 429 and app cooldown. The GitHub Actions browser script additionally exercises the scheduled fallback and repeat manual refresh without real API requests.

References: [Cloudflare rate limiter](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/), [secret preservation](https://developers.cloudflare.com/workers/configuration/secrets/).

## Production verification — 2 January 2027

- GitHub Actions [quota release verification](https://github.com/joachimordonez/LuxTransit/actions/runs/53314257041): 71/71 Node tests, 4/4 Python tests, unchanged generated GTFS manifest, and all three browser suites passed before deployment.
- Cloudflare version 4 (`4aa5ce5d-9900-4ae3-8c5a-63d38cf2b022`) was deployed to 100% of traffic. Both native rate-limit bindings and the inherited `secret_text` binding were verified by name/type only. Previous rollback version: `fddbcf36-7cfd-4727-9e0c-45ddfdd5b1fd`.
- Production curl smoke test for Gare Centrale: HTTP 200 / `MISS` with 20 departures, followed by HTTP 200 / `HIT` with the identical sanitized response. The real workers.dev endpoint therefore demonstrated shared caching in the tested location. The public response contained only the Departure array and approved transport fields. Duplicate stop IDs returned 400; an unapproved origin returned 403. No real request burst was generated; 429 exhaustion and cooldown behavior are verified using deterministic tests.
- Enabled and read back Cloudflare's query-string redaction for logs and traces, preserving existing log enablement and sampling. No secret value or raw upstream response was retrieved or written to application logs. Normal infrastructure metadata such as an IP address may still be processed; redaction is not a guarantee of anonymity.
