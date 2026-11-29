# Example: `/production-check` output (payments service)

> Illustrative output. The service and findings are fictional.

## Verdict: READY WITH CONDITIONS
The service is functionally complete and well tested, and its security posture is solid. Two gaps block an unattended launch: the new migration locks the `payments` table, and there are no alerts on payment failures. Both can be fixed in about a day. Ship once conditions 1 and 2 are met.

## Readiness matrix
| # | Area | Status | Evidence | Key gap |
|---|---|---|---|---|
| 1 | Security & auth | ✅ | Guards on all 14 routes (`src/**/*.controller.ts`) | — |
| 2 | Secrets & config | ✅ | AWS Secrets Manager; config validated at startup (`config/schema.ts`) | — |
| 3 | Input validation | ✅ | Global `ValidationPipe`, whitelist on | — |
| 4 | Data & migrations | ❌ | `migrations/1731_add_currency.ts` | Rewrites a 40M-row table under lock |
| 5 | Backups & restore | ⚠️ | RDS automated backups on | Restore never tested |
| 6 | Reliability | ✅ | Timeouts and retries on the PSP client | — |
| 7 | Idempotency | ✅ | `Idempotency-Key` on `POST /payments` | — |
| 8 | Observability: logs | ✅ | Structured JSON logs with request id | — |
| 9 | Observability: metrics | ⚠️ | RED metrics exported | No dashboard |
| 10 | Alerting & runbooks | ❌ | No alert rules found | Payment failures unalerted |
| 11 | Deployment | ✅ | Immutable images, rolling deploy | — |
| 12 | Rollback | ⚠️ | App rollback documented | No DB rollback for #4 |
| 13 | Tests | ✅ | 87% of critical flows covered, CI green | — |
| 14 | Performance & capacity | ❓ | No load test found | Need expected peak RPS |
| 15 | Dependencies | ✅ | No known critical CVEs; Node 20 LTS | — |

## Findings

### [Critical] Migration rewrites the payments table under an exclusive lock
- Location: `migrations/1731_add_currency.ts:12`
- Category: database
- Problem: `ADD COLUMN currency varchar(3) NOT NULL DEFAULT 'EUR'` with a `CHECK` constraint added in the same statement forces a full table scan under `ACCESS EXCLUSIVE` on PostgreSQL 13.
- Why it matters: payments are blocked for the duration (estimated minutes at 40M rows); the deploy becomes an outage.
- Recommendation: add the column nullable, backfill in batches, then add the constraint `NOT VALID` and `VALIDATE` it separately. See `/migration`.

### [High] No alert when payments start failing
- Location: `infra/monitoring/` (no rule for `payment_failed_total`)
- Category: observability
- Problem: failures are counted but nothing pages anyone.
- Why it matters: a provider outage would be found by customers first.
- Recommendation: alert when the failure rate exceeds 5% for 5 minutes, with a runbook link.

## Conditions to ship
1. Split the migration into expand / backfill / validate steps.
2. Add the payment-failure alert and runbook.

**Follow-ups within 2 weeks:** test a restore from backup; build the metrics dashboard.

## Unknowns
- Peak load: no load test or traffic estimate. Provide expected peak RPS, or run a load test at 2× that figure.

## Rollback plan summary
Application: redeploy the previous image tag (`payments:1.8.2`). Database: the split migration's expand step is backward compatible, so no schema rollback is needed for app rollback.
