# Example: `/migration` output

> Illustrative output for `/migration rename users.fullname to users.display_name without downtime`. The project is fictional: PostgreSQL 15, Prisma Migrate, rolling deploys where old and new app versions overlap for about 10 minutes, migrations run before the deploy. `users` has about 2.1M rows.

## Plan
A direct `RENAME COLUMN` would break the old app version still running during the rollout, so the change ships in three releases:

| Release | Migration | App change | Deploy order |
|---|---|---|---|
| 1 — expand | add `display_name` (nullable), trigger copying `fullname` → `display_name` on write | none | migrate, then deploy |
| 2 — backfill & switch | none (backfill job) | read and write `display_name`; stop using `fullname` | run backfill, verify, then deploy |
| 3 — contract | drop trigger and `fullname` | none | **needs your approval**; not written yet |

## Migration files created
- `prisma/migrations/20261129120000_add_display_name/migration.sql` (expand)
- `scripts/backfill-display-name.ts` (batched, resumable backfill job)

```sql
SET lock_timeout = '3s';
SET statement_timeout = '15s';
ALTER TABLE users ADD COLUMN display_name text;            -- metadata-only, no rewrite
CREATE FUNCTION users_sync_display_name() RETURNS trigger AS $$
BEGIN NEW.display_name := COALESCE(NEW.display_name, NEW.fullname); RETURN NEW; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER users_sync_display_name BEFORE INSERT OR UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION users_sync_display_name();
```

## Risk analysis
| Statement | Lock | Duration | Rewrite? |
|---|---|---|---|
| `ADD COLUMN display_name text` | ACCESS EXCLUSIVE, brief | milliseconds | no |
| `CREATE TRIGGER` | SHARE ROW EXCLUSIVE, brief | milliseconds | no |
| Backfill (job) | row locks, 5,000 rows per batch | about 4 min total, throttled | no |

`lock_timeout` makes the migration fail fast instead of queueing behind long transactions; it is safe to re-run.

## Rollback / forward-fix
- Release 1: `DROP TRIGGER users_sync_display_name ON users; DROP FUNCTION users_sync_display_name(); ALTER TABLE users DROP COLUMN display_name;` — no data loss, because `fullname` is untouched.
- Release 2: redeploy the previous app version; both columns are still kept in sync.

Verification query before release 2:
```sql
SELECT count(*) FROM users WHERE display_name IS DISTINCT FROM fullname;  -- expect 0
```

## Validation results
On a local disposable database seeded with 2M rows: migrate 0.4 s, backfill 3 min 52 s, rollback and re-apply clean, `prisma migrate status` clean, 212/212 tests pass.

## Open items needing approval
- Writing the release 3 contract migration (drops `fullname`).
- Nothing was run against staging or production.
