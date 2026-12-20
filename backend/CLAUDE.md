# P23 Marketing Engine API

This is the Laravel 13 API behind the P23 Marketing Engine frontend (the Next.js app one folder up). It is the only backend the frontend talks to.

## Shape
- **Routes:** `routes/api.php`, mounted under `/api/v1`.
  - Authentication is Sanctum bearer tokens, plus the `active` middleware.
  - Roles come from spatie: `admin`, `supervisor`, `staff`. The API reports them as `organization_role` owner/admin/member.
  - Sensitive and export routes are throttled.
- **Single workspace:** there is one organisation, and `App\Support\Workspace::organizationFor()` resolves it. Do not add `X-Organization-Id` handling.
- **Domain code:** in `app/Services/<Area>` (Analytics, Crm, Customers, Dashboard, Discovery, Email, SocialAccounts, WhatsApp, ...). Controllers stay thin.
- **Scheduled jobs:** in `routes/console.php`. They include legacy sync, `analytics:build-sessions`, `social-accounts:sync`, the WhatsApp and Gmail syncs, and customer health.
- **Webhooks:** every webhook is signature-checked with `hash_equals` (WhatsApp, Resend/Svix, the legacy bridge HMAC). Keep it that way.

## Rules
- **Tunable settings:** every tunable rule (thresholds, windows, weights) goes in `app/Support/Settings/SettingsRegistry.php`, with a hint explaining it. The Settings page shows that hint as its ⓘ. Do not hard-code tunables.
- **Cached reporting:** after changing how a cached figure is calculated, bump its version in `config/reporting.php`.
- **Formatting:** `vendor/bin/pint` formats PHP. CI runs `pint --test`.

## Tests
`php artisan test` runs the Unit, Feature, SalesEngine and Factory23 suites. Add a Feature test for every new route, and keep the suite green before committing.
