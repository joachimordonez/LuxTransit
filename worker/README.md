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

The Worker fails closed if either quota binding is missing or fails; HTTP 429 carries Retry-After. Requests that hit a fresh cache entry do not use the upstream allowance. Invalid IDs, duplicates, unknown parameters, unsupported methods and unapproved browser origins do not consume Mobilitéit quota. A cache outage does not bypass the upstream limit. The current production origin is unchanged, so localhost remains scheduled-only.

The API response contains only the bounded public departure fields needed by the app. A fixed upstream HTTPS URL is used with redirects rejected, a 6.5-second timeout and a maximum 1 MB / 250 rows. Errors and raw upstream metadata are not passed to browsers. Cache keys contain only the public stop ID, not cookies, client identifiers, origins or the API credential. Cloudflare can process IP addresses for transient abuse prevention, and its normal platform logs may still contain request metadata.

## Deployment and rollback

`deployment-metadata.json` is the Cloudflare version upload metadata; update the two `simple.limit` values to adjust the policy. Keep distinct namespace IDs. The current secret is inherited by **name only**, never copied or printed. Use the Worker versions REST API with multipart metadata + `worker.js`, and `bindings_inherit=strict`. Verify the new version has both rate-limit bindings and the existing secret binding (name/type only) before deploying. Record the previous active version, deploy the tested version, and check a normal departure query and one repeated query; roll back if live lookup fails. Do not query or log credential values or raw upstream response data. Do not generate real traffic bursts to test rate limiting; the regressions simulate the counters.

`npm test` runs the dependency-free Worker and browser-client unit tests, including malformed requests, CORS, simulated limit exhaustion, cache TTL and failure, upstream 429 and app cooldown. The GitHub Actions browser script additionally exercises the scheduled fallback and repeat manual refresh without real API requests.

References: [Cloudflare rate limiter](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/), [secret preservation](https://developers.cloudflare.com/workers/configuration/secrets/).
