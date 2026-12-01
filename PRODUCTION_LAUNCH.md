# Evently production launch runbook

This is the current MVP operating baseline, not a substitute for a hosting,
privacy, legal, or security review. Do not launch with real customer data until
the backup restore drill and deployment checks below have been completed.

## Environment variables

Set these in the API hosting provider's secret/configuration interface. Never
commit production values or place them in a client bundle.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string for the API and session/rate-limit stores. |
| `SESSION_SECRET` | Yes | At least 32 random characters used to sign sessions. Rotate through the deployment secret manager. |
| `APP_ORIGIN` | Yes | Exact HTTPS origin for the deployed web application, with no path. |
| `NODE_ENV` | Yes | Set to `production`. |
| `PORT` | Yes | Port exposed by the API runtime. |
| `TRUST_PROXY_HOPS` | Deployment-specific | Exact number of trusted reverse-proxy hops; keep at `0` unless the hosting topology requires otherwise. |
| `EMAIL_PROVIDER_API_KEY` | Required for account email | Resend API key. If absent, verification and password-reset requests return 503. |
| `EMAIL_FROM` | Required for account email | Sender identity verified with the email provider. Configure with the API key. |

`EVENTLY_INTEGRATION_DATABASE_URL`, `EVENTLY_E2E_DATABASE_URL`,
`EVENTLY_TEST_RATE_LIMIT_NAMESPACE`, `PGPASSWORD`, and `CI` are verification-only
settings. They must not point at production and must not be configured as API
runtime fallbacks.

## Pre-deployment

1. Provision a managed PostgreSQL 17 database, TLS, least-privilege application
   role, network restrictions, and automated backups. Keep development, CI,
   staging, and production databases and credentials separate.
2. Configure the variables above in the secret manager. Set both email
   variables; send a verification and password-reset message to controlled
   test accounts and confirm links use the deployed HTTPS origin.
3. Review the Terms, Privacy Policy, Community Guidelines, support process,
   retention rules, and India-specific obligations with qualified counsel and
   the operating team. Replace or approve any launch copy before public launch.
4. Run the repository's reviewed SQL migrations against staging using the
   normal migration workflow. Do not use the isolated integration wrapper for
   production.
5. Run the full non-database check and the isolated PostgreSQL integration and
   browser journeys against staging before deploying the API and web assets.

## Backup and restore

Run backup commands from a secured operations terminal with `DATABASE_URL`
already supplied by the secret manager. The URI must target the intended
production database; do not paste it into tickets or logs.

```sh
umask 077
pg_dump --format=custom --no-owner --no-privileges --file="evently-$(date -u +%Y%m%dT%H%M%SZ).dump" "$DATABASE_URL"
```

Store the dump in encrypted, access-controlled backup storage with retention
and restore access separate from the application role. Record the object
identifier and checksum in the operations log, not the connection URL.

Restore only into a newly provisioned, isolated recovery database. Verify that
its host and database name are the recovery target before running:

```sh
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$RECOVERY_DATABASE_URL" evently-YYYYMMDDTHHMMSSZ.dump
```

After restoring, run application-level read-only checks against the recovery
target, verify expected table/migration history, and record elapsed recovery
time and any errors. Never point `RECOVERY_DATABASE_URL` at the live source.

## Migration deployment and rollback

1. Take and verify a recent backup before applying a production migration.
2. Deploy the reviewed migration files with the API release, then run:

   ```sh
   npm run db:migrate --workspace @evently/api
   ```

   The normal Drizzle configuration uses the API's `DATABASE_URL`; set that
   variable explicitly in the deployment job to the intended production
   database. Review migration output and application readiness before routing
   traffic.
3. If deployment fails, stop traffic to the incompatible release. Prefer a
   forward corrective migration. Restore a verified backup only under an
   incident procedure after assessing writes made since the backup; do not
   assume restoring is lossless.

## Single-city launch checklist

- [ ] Choose one launch city and confirm a support owner and response process.
- [ ] Review all legal/trust copy with counsel and publish accurate contact
      instructions.
- [ ] Confirm real approved providers and published service listings; do not
      seed or display fabricated ratings, reviews, availability, or metrics.
- [ ] Test registration, email verification, password reset, request,
      professional accept/decline, cancellation, completion, messaging, review,
      report, and administrator moderation in staging.
- [ ] Confirm rate limits, CSRF/origin restrictions, secure cookies, HTTPS,
      request-size limits, and production-safe error responses.
- [ ] Verify backup schedule, encrypted storage, retention, alert ownership,
      and a successful restore drill.
- [ ] Confirm support access is restricted, reports are triaged, and admin
      actions remain attributable in the audit log.
- [ ] Record hosting/database/email quotas and costs from current provider
      plans before opening registration.
- [ ] Define incident, rollback, account suspension, and privacy-request
      procedures and their owners.
