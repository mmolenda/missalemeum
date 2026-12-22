# Calendar performance and rollout checks

## What the changes bound

Each Gunicorn process retains an LRU of up to 64 annual calendars. A day
references its parent calendar. A separate cache of 512 days previously kept
evicted calendars alive. The public archive starts on January 1, 2018 and
extends through December 31 of the current UTC year plus three. In 2026 this
allows 12 years per language, or 24 year/language pairs across English and
Polish. One more year per language becomes available each January 1.
The two workers have independent caches.

WeasyPrint, pypdf and the disk cache run in a worker thread through AnyIO.
A dedicated limiter allows one render per process, so the current deployment
can render two PDFs at once. Queued requests still consume memory and can time
out upstream. This keeps the event loop responsive during ordinary rendering,
but CPU contention and external font downloads can still increase latency.
The persistent PDF cache includes the release and payload digest in its key
because the same URL can change across releases or at New Year. Older entries
are evicted by the existing disk size limit. Expect an initial cache warm-up.

## Next.js 16.4.6 in the standalone image

- The calendar pages render dynamically. [Identical GETs in metadata and the
  page](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
  share a request during rendering. The Data Cache also reuses responses
  across requests. Client `callApi` requests still use `no-store`.
- In the installed version, `dist/server/lib/patch-fetch.js` treats an explicit
  `force-cache` without a lifetime as no scheduled revalidation. The stored
  infinite lifetime has a one-year normalization. The new
  [fetch policy](https://nextjs.org/docs/app/api-reference/functions/fetch)
  sets `next.revalidate` to 86,400 seconds. A later request may see stale data
  while background refresh runs or if refresh fails.
- The [self-hosted cache](https://nextjs.org/docs/app/guides/self-hosting)
  uses an in-process LRU and files under `.next/cache/fetch-cache`.
  `cacheMaxMemorySize` reduces the LRU budget from 50 to 16 MiB. This setting
  does not bound V8, native allocations, active renders, the OS page cache or
  total RSS. A 1.1 GiB container reading alone cannot identify a memory leak.
- Revalidation does not prune old files. Bots could previously populate a
  separate key for each successful date or range. Only validated dates and
  normalized list intervals reach the cache now. The 2018–2029 archive covers
  4,383 days per language in 2026 and grows by 365 or 366 days each January.
  Navigation query strings are not forwarded
  as arbitrary API parameters. List and widget links avoid speculative
  prefetching of adjacent days. The closed menu, back button and cookie
  policy link also avoid prefetching. Monitor directory size and inode use.
- The fetch key includes headers (`dist/server/lib/incremental-cache/index.js`).
  Use a unique `NEXT_PUBLIC_BUILD_VERSION` per release in the existing
  `MissaleMeumUI/<version>` User-Agent. Release builds use the release tag.
  Replace both containers together. A fresh frontend container has no mounted
  Next cache. A restart of the same container can reuse disk entries. For
  a backend-only content update, also rebuild the UI with a fresh version or
  replace its cache. Review any independent CDN cache and purge affected
  content on release. Existing external API clients may retain successful
  responses for up to seven days. The API caps that lifetime at New Year
  and marks errors `no-store`.

## Crawlers and optional Cloudflare rules

The [robots rules](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec)
keep canonical calendar days, observances, prayers, chants, HTML documentation,
JS and CSS available to general search crawlers. They discourage crawling
API responses, widgets, the raw schema and redundant `ref` and `fromDate`
variants. Selected bulk SEO and AI training bots receive a separate group.
Googlebot remains in the general group. Disallowing crawling cannot guarantee
removal from an index. A client can ignore the file entirely.

**Proposal only.** Check [Cloudflare rate limiting features](https://developers.cloudflare.com/waf/rate-limiting-rules/)
against the plan and inspect 24–72 hours of traffic before enabling rules.

1. Count PDF requests separately on both localized API prefixes, using
   `format=pdf` or an Accept header containing `application/pdf`. Evaluate
   10 requests/minute per client as an initial alert threshold.
2. Count calendar, proper and weekly search API requests separately from
   HTML calendar and widget traffic. Evaluate 120 requests/minute per client
   as a starting alert for each group. Include legacy date URLs. Check
   aggregators, shared networks, embedded widgets, monitoring and verified
   search crawlers before enforcement.
3. Adjust to measured legitimate peaks. Prefer short 429 responses for
   automated API clients. Avoid interactive challenges for APIs, feeds and
   iframes. Consider a managed challenge for anomalous unverified HTML
   traffic only. Do not rely on User-Agent alone or blacklist historical IPs.
   Verify that direct origin ports cannot bypass edge policy.

## Verification and release

- From the repository root run `./.venv/bin/python3 -m pytest backend/tests`.
  Use `test_day_cache.py`, `test_pdf_route.py` and `test_public_dates.py` in
  that directory to isolate each change.
- With Node 22.18+ and locked dependencies run `npm test`, `npm run build`
  and `npm run test:ssr` in `frontend`. The standalone test starts two
  loopback servers and counts calls to a local API stub. Check date picker
  limits and scroll in both directions at each boundary on a phone.
- Announce the [API compatibility change](../README.md#public-calendar-window)
  to integrators before rollout. Ensure Caddy loads the updated Caddyfile
  together with the new frontend so legacy date URLs reach its proxy.
- Compare the preceding week with the first 24 hours, 72 hours and seven days
  after rollout, normalized by traffic. Track UptimeRobot failures, Caddy
  5xx and p50/p95/p99 latency by route, timeouts, worker PID churn, SIGKILL,
  Next fetch failures, host available memory, swap, per-container anonymous
  and file memory, cgroup OOM events and cache sizes. Track PDF wait and
  render times separately if adding instrumentation.
- Compare HTML 404s and API 400s by route and crawler category. Sample
  rejected dates to confirm they do not produce downstream calendar work.
  Investigate any worker timeout, sustained memory pressure, rising 5xx,
  legitimate clients receiving 4xx or loss of Google indexing on canonical
  URLs. Roll back the frontend, backend and Caddyfile together if needed.

## Local comparison

Measured on macOS with the same dependencies before (44294c2f) and after
the change. These are isolated samples, not production capacity estimates.

| Measurement | Before | After |
| --- | ---: | ---: |
| Python allocations retained after clearing the calendar LRU | 7.72 MiB | 0.09 MiB |
| Median delay of the API probe during PDF rendering | 926 ms | 2 ms |
| Median elapsed time for the PDF and probe together | 1,026 ms | 995 ms |
| API calls / new fetch cache files from 100 historical URLs | 100 / 100 | 0 / 0 |
| Historical page response time, p50 / p95 | 13.47 / 16.98 ms | 0.63 / 1.22 ms |
| Next process RSS at start and end of the historical URL series | 203 → 328 MiB | 201 → 205 MiB |

- Start `tracemalloc` after imports in a fresh interpreter, fetch May 10 for
  1990 through 2005 in English with `controller.get_day`, drop results, clear
  `get_calendar` and collect garbage. This exercises the internal cache in
  isolation. The warm lookup took 0.05 µs before and 0.10 µs after.
- In one ASGI event loop, request `/en/api/v5/ordo?format=pdf&variant=a4`
  without disk caching. Schedule `/en/api/v5/version` 100 ms later and time
  its completion relative to that scheduled instant. Three runs per version,
  with external fonts enabled. The improvement concerns concurrent requests.
- Use standalone Next.js 16.4.6 with a local stub serving a 9.4 kB daily
  proper with the requested date. Warm each process with eight November 2026
  pages, then request November 11 for each year 1600–1699 in sequence. Read
  the complete body and sample RSS 350 ms after the series. The old server
  rendered HTML (200). The new server rejected the URLs (404). This compares
  the work avoided for unsupported traffic and does not measure valid page
  rendering speed or establish a leak.
