# Object Storage and Recovery Rate Limiting

## Current state

Product photos and expense receipts are currently stored as PostgreSQL `bytea` values (`product_images.contents` and `expense_receipts.contents`). Their owner-protected routes validate MIME/signature and size (2 MiB cap), and the database-backed tests cover image replace/remove/read and receipt attach/read. There is no object-storage SDK, provider configuration, object-key metadata, or data migration. No historical file data was changed in this phase.

## Object storage provider comparison

| Area | Cloudflare R2 | Supabase Storage | AWS S3 |
|---|---|---|---|
| Cost/free allowance | Current docs: 10 GB-month Standard storage, 1M Class A and 10M Class B requests monthly included; no direct egress charge. Additional usage is storage and request based. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) | Current docs: Free includes 1 GB; Pro and Team include 100 GB, then about $0.0213/GB-month; image transforms cost extra. [Storage pricing](https://supabase.com/docs/guides/storage/pricing) | New AWS customers may receive a time-limited free tier (AWS currently documents 5 GB standard, 20K GET, 2K PUT, 100 GB egress for one year); thereafter storage, requests, and transfer are region-priced. [S3 FAQ](https://aws.amazon.com/s3/faqs/) |
| Next.js / Vercel | S3-compatible API and standard AWS S3 SDK; Node route handlers can stream using a private server credential. Signed PUT/GET support. | Directly integrated if database is Supabase; Supabase SDK/API works from Node. Private buckets and signed links. Choosing it couples storage to Supabase even if PostgreSQL is hosted elsewhere. | First-party AWS SDK and presigned URLs; works with Node.js route handlers and Vercel secrets. More AWS IAM and account setup than R2. |
| Access control | Buckets private by default. Presigned URLs authorize one operation/object and expire (1 second to 7 days); URL itself is bearer access and uses the R2 S3 API domain. Public `r2.dev` is not production-grade. [Presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) | Private buckets require server-side signed URL or authenticated request; public buckets expose content. Signed URLs are temporary bearer links. [Downloads](https://supabase.com/docs/guides/storage/serving/downloads) | Block Public Access + least-privilege IAM; presigned URL grants a time-limited operation on one object. Keep ACLs disabled. [Presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) |
| Size limits | R2 permits large objects (current platform limit is far above BizFlow’s 2 MiB cap). Keep BizFlow's own validated 2 MiB cap. | Plan/global upload caps can be configured; current docs list Free 50 MB and paid up to 500 GB. App must still enforce 2 MiB. | Very large object max (single PUT up to 5 GB; multipart for larger), irrelevant to current 2 MiB app limit. |
| Backup / recovery | Use object versioning or a second bucket/replication and lifecycle rules. PostgreSQL backup cannot recover R2 object bytes. Test restore separately. | Storage objects are not included in database backups; separately export/restore objects and metadata. | S3 versioning, lifecycle, replication and AWS backup options; database backups do not include S3. Configure and test independently. |
| Rwanda fit | Globally reachable and no egress fee, but R2 location hints do not offer an Africa-specific hint; don't assume residency or Cape Town placement. | Current listed Supabase regions do not include Africa. Core objects stay in selected project region, but that region is farther from Rwanda. | AWS has Africa (Cape Town), `af-south-1`; Vercel has Cape Town `cpt1`. This is the clearest nearby region pairing, subject to provider account/plan, latency and price checks. [AWS regions](https://docs.aws.amazon.com/general/latest/gr/rande.html), [Vercel regions](https://vercel.com/docs/regions) |

### Recommendation

**Recommend AWS S3 in `af-south-1` (Cape Town)** for the stated Rwanda deployment, with private bucket access, Block Public Access, server-only IAM and Vercel functions in `cpt1` where the Vercel plan supports it. The regional pairing is the deciding factor for owner uploads and protected receipt reads. S3 costs are less predictable than R2 due to regional request and egress pricing, so estimate actual file volume and view/download traffic before enabling it. If the business chooses the lowest egress cost over regional placement and accepts Cloudflare's placement/residency terms, R2 is a reasonable alternative.

This is a recommendation only. No account, bucket, or paid infrastructure was created. The project did not add an S3 dependency or adapter because the target provider/account is not available for staging integration tests, and a safe adapter requires a schema change and a non-destructive migration strategy.

## Safe implementation and historical migration design

Do not delete the current `contents` columns or historical rows. A later reviewed implementation should:

1. Add nullable object-key/etag/size metadata columns in a new schema version and update the clean-install baseline. Preserve bytea columns for legacy fallback and rollback.
2. Use opaque generated keys (`products/{productId}/{randomId}`, `expenses/{expenseId}/{receiptId}/{randomId}`), never client-provided filenames as keys. Store validated content type, byte count, checksum, provider and key in PostgreSQL.
3. Keep buckets private. Continue owner authorization in route handlers; either proxy object reads through an authenticated Node route or issue short-lived signed GET URLs after authorization. Signed URLs are bearer secrets and must not be logged, cached publicly, or sent to analytics.
4. Enforce the current 2 MiB limits and inspect actual file signatures server-side before upload. Apply least-privilege IAM only to required bucket/prefix operations. Do not accept a client-supplied object key.
5. Upload the new object first, then commit object metadata in PostgreSQL. If the DB write fails, attempt to delete the newly created orphan; if cleanup fails, log only its opaque key for later reconciliation. Never remove the prior object until metadata commits and the new object has been read/verified.
6. For historical files, run a resumable backfill that reads bytes from PostgreSQL, uploads and verifies checksum/size/content type, and only then records the key. Retain original bytea until a separately approved retention/rollback window. Keep dual-read fallback (object first, DB bytes if legacy key absent). A restore must include both DB metadata and object versions.
7. Product photo replacement/removal may delete an old object only after the DB transaction commits and only if no row references it. Expense receipts currently have no delete workflow; do not invent one. Run orphan reconciliation before any cleanup.

## Global password recovery rate limit

Production uses an Upstash Redis REST endpoint and one atomic Lua `EVAL` per request. Redis increments per-IP/action counters and, for request actions, a second per-normalized-email counter. Email and IP identifiers are HMACed with the server-only Upstash token before key creation. Limits: request 10 per IP per minute and 3 per email per hour; verify 30 per IP/minute; reset 8 per IP/minute. Counters expire automatically. Vercel overwrites `x-forwarded-for` with the visitor address; only that validated header is used in production. [Vercel request headers](https://vercel.com/docs/headers/request-headers)

Missing/invalid Redis config or Redis errors fail closed with the same generic service-unavailable response; recovery does not silently fall back to per-instance memory in production. Existing request responses remain generic for known and unknown emails. Local/test environments keep the previous in-memory limiter.

Configuration in Vercel server environment only:

```text
UPSTASH_REDIS_REST_URL=<HTTPS REST endpoint>
UPSTASH_REDIS_REST_TOKEN=<secret token>
```

Provision separate Upstash resources/tokens for Preview and Production. Add request timeout/availability monitoring and a spend alert. Upstash currently documents a free plan and pay-as-you-go at $0.20 per 100,000 commands; an `EVAL` plus Redis operations are billable, so account for multiple operations per counter. [Pricing](https://upstash.com/pricing/redis) · [EVAL](https://upstash.com/docs/redis/sdks/ts/commands/scripts/eval)

Tests cover concurrent calls through independent limiter instances sharing state, window expiry, per-email limits without storing raw email, fail-closed behavior, and the Upstash REST command. A live Redis/Vercel test remains required because no provider credentials were configured.

