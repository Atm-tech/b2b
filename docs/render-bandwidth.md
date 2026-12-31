# Checking B2B bandwidth after release

Deploy the API and web client together or independently. Older clients still receive full snapshots. A new client accepts full responses from an older API. Installed clients need a web asset update to use incremental refresh.

1. Sign in with a test account. In browser Network, check that the first GET /snapshot?delta=1 returns full data. The next refresh should return changes and fields. Check edits, deletions and date-range changes. A restart, expired baseline, or a large snapshot can trigger a full response.
2. Check a stored proof in an image and a new tab. Eligible requests redirect to a five-minute signed R2 link. Treat this URL as private. Keep the bucket private. Set R2_DIRECT_PROOFS=false on the API to restore proxy delivery if storage access fails. Fetch requests and local files continue through the existing path.
3. Filter API logs for response_bytes. Every five minutes with traffic, one line lists up to 15 routes by encoded response body bytes. Compare bytes per request and totals across equivalent working days. Headers, unfinished transfers and direct R2 traffic are excluded. Use Render Billing for actual usage.
4. Verify badge updates in foreground and after returning from another tab. Hidden tabs check every minute when browser timers allow.

Monitor CPU and heap along with bandwidth. The API still queries authorized data and hashes each array entry. It retains at most 128 manifests and 80,000 row hashes per process. No shared cache or database migration is required.
