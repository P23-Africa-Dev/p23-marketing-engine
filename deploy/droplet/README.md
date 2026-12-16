# Marketing API on the shared Factory droplet

`https://api.marketing.p23africa.com` → Caddy → `marketing-php` (PHP-FPM + nginx sidecar)
on the droplet `144.126.227.55`, inside the shared Compose project in `/opt/factory`
(Factory23, Sales Engine, AjoFlow, Base23 and Noel run there too — only ever touch
`marketing-*` services).

| Piece | Where on the droplet |
|---|---|
| Services `marketing-php`, `-nginx`, `-queue`, `-scheduler`, `-redis` | `/opt/factory/docker-compose.yml` (block from `marketing.services.yml`) |
| Caddy site | `/opt/factory/Caddyfile` (block from `marketing.Caddyfile`) |
| nginx / PHP config | `/opt/factory/nginx/marketing.conf`, `/opt/factory/php/marketing.ini` |
| Environment (secrets) | `/opt/factory/env/marketing.env` (chmod 600, never committed) |
| Database | `p23_marketing` on the shared `mysql` container, user `p23_marketing` (only that DB) |
| First admin credentials | `/opt/factory/secrets/marketing-admin.txt` (chmod 600) |

The image is **built on the droplet / shipped with `docker load`**, not pushed: the DO
registry (Basic plan) is at its 5-repository limit. Services use `pull_policy: never`, and
the other apps' workflows only pull their own services, so this is safe.

## Deploy

```bash
deploy/droplet/deploy-marketing.sh       # builds HEAD on the droplet, recreates marketing-*, migrates, health-checks
```

or push to `main` (paths `backend/**`) — `.github/workflows/deploy-marketing-api.yml`
tests, builds in Actions and ships the image. It needs the repository secret
`DROPLET_SSH_KEY` (same key the Factory23 / Sales Engine workflows use).

## ⚠ Recreating marketing-php? Recreate marketing-nginx too

`marketing-nginx` runs inside `marketing-php`'s network namespace
(`network_mode: service:marketing-php`). Whenever `marketing-php` is recreated (env
change, new image), nginx stays attached to the old, dead namespace: Caddy then gets
`connection refused` and the API answers **502** for everything (the frontend shows
"Could not reach the Marketing Engine API"). Fix / prevent:

```bash
docker compose up -d --force-recreate --no-deps marketing-nginx
curl -s https://api.marketing.p23africa.com/api/v1/health   # must say "ok"
```

The deploy script and the GitHub workflow already do this.

## Useful commands (on the droplet, in /opt/factory)

```bash
docker compose ps | grep marketing
docker compose logs --tail=100 marketing-php marketing-queue marketing-scheduler
docker exec factory-marketing-php-1 php artisan legacy:status
docker exec factory-marketing-php-1 php artisan me:create-admin someone@p23africa.com --role=supervisor
cat secrets/marketing-admin.txt
```

## Frontend (Vercel, marketing.p23africa.com)

The Next.js app must log in against this API, not the Sales Engine. In the Vercel
project → Settings → Environment Variables (Production), set:

```
NEXT_PUBLIC_AUTH_PROVIDER=marketing
NEXT_PUBLIC_MARKETING_API_URL=https://api.marketing.p23africa.com/api/v1
```

then redeploy (NEXT_PUBLIC_* values are baked in at build time). Without
`NEXT_PUBLIC_AUTH_PROVIDER=marketing` the login form posts to the Sales Engine API and
Marketing Engine accounts get "Invalid credentials".

## Turning on the legacy bridge

1. Deploy the old site's `feature/marketing-engine-bridge` branch to cPanel and run its
   migrations (`bridge_outbox`, `bridge_deletions`). Make sure cron runs
   `php artisan schedule:run` every minute.
2. Old site `.env`:
   ```
   BRIDGE_ENABLED=true
   BRIDGE_SECRET=<LEGACY_BRIDGE_SECRET from /opt/factory/env/marketing.env>
   BRIDGE_WEBHOOK_URL=https://api.marketing.p23africa.com/api/v1/legacy/webhooks/ingest
   BRIDGE_ALLOWED_IPS=144.126.227.55
   ```
   then `php artisan config:clear`.
3. Droplet: set `LEGACY_BRIDGE_ENABLED=true` in `env/marketing.env`, then
   ```bash
   docker compose up -d --force-recreate --no-deps marketing-php marketing-queue marketing-scheduler
   docker compose up -d --force-recreate --no-deps marketing-nginx   # ALWAYS after marketing-php (see below)
   docker exec factory-marketing-php-1 php artisan legacy:status      # "Old site reachable"
   docker exec factory-marketing-php-1 php artisan legacy:backfill    # initial import
   ```

## Smart Leads, Social Listening and CRM

These dashboard tabs are served by this API (no Sales Engine needed). One-time setup:

1. Add to `env/marketing.env`:
   ```
   SERPER_API_KEY=<serper.dev key>
   GLM_API_KEY=<z.ai key with credit>
   GLM_BASE_URL=https://api.z.ai/api/paas/v4
   ```
   (Model names and caps have defaults; see `backend/.env.example`.)
2. Append the `marketing-engine-queue` service from `marketing.services.yml` to the
   droplet's compose file. It runs the long Smart Leads / Social Listening jobs
   (`--queue=discovery,research,enrichment,social --timeout=660`); the default
   `marketing-queue` worker stops jobs after 120 s and would kill them.
3. Recreate the services so they read the new env (marketing-nginx last, as always):
   ```
   docker compose up -d --force-recreate --no-deps marketing-php marketing-queue marketing-scheduler marketing-engine-queue
   docker compose up -d --force-recreate --no-deps marketing-nginx
   ```

Redis `maxmemory` is raised from 64mb to 256mb in `marketing.services.yml`: Smart
Leads caches search results and queues larger jobs, and with `allkeys-lru` a full
Redis could evict queued jobs. Recreate `marketing-redis` once to apply it.

The scheduler runs `social-listening:dispatch-due` daily at 03:00. Outreach is
draft-only (no sending domain/inboxes). Deploys recreate `marketing-engine-queue`
automatically once it is in the compose file.

## CRM mailboxes, custom lead fields and CRM settings

Ported from Factory23. Users connect a mailbox in **Settings → Email accounts**
(Gmail, Microsoft 365, Zoho or IMAP/SMTP) and email leads from the lead drawer's
**Emails** tab. Custom lead fields and the bulk-import switch live in
**Settings → CRM**.

- `env/marketing.env` holds `GOOGLE_MAIL_CLIENT_ID/SECRET`, `MICROSOFT_MAIL_*` and
  `ZOHO_MAIL_*` (the OAuth apps shared with Factory23). Each provider must list this
  API's callback as an authorized redirect URI:
  - Google Cloud Console → OAuth client → Authorized redirect URIs:
    `https://api.marketing.p23africa.com/api/v1/email-accounts/oauth/google/callback`
  - Microsoft Entra → App registration → Authentication → Web redirect URIs:
    `https://api.marketing.p23africa.com/api/v1/email-accounts/oauth/microsoft/callback`
  - Zoho API Console → client → Authorized Redirect URIs:
    `https://api.marketing.p23africa.com/api/v1/email-accounts/oauth/zoho/callback`
- IMAP/SMTP mailboxes work without OAuth. DigitalOcean blocks outbound SMTP
  (25/465/587), so those accounts send through the platform mailer (Resend) as
  "<Name> via P23 Africa" with Reply-To set to the user; IMAP (993) syncs replies.
- `marketing-queue` consumes `email-sync,default,email-attachments` (timeout 300 s);
  the scheduler runs `crm:sync-gmail` every 10 minutes.
- The image builds the PHP `imap` extension (Debian Bookworm).

## Setting up your own Google OAuth app (Gmail)

Production currently uses Factory23's Google OAuth client. Follow this to replace
it with one owned by P23 Africa, or to recover if that client is rotated or removed
(Gmail sign-in in the CRM stops working until a valid client is configured).

1. **Project.** In https://console.cloud.google.com, pick the project dropdown →
   **New Project** (e.g. `P23 Marketing Engine`) and select it.
2. **Gmail API.** **APIs & Services → Library** → search **Gmail API** → **Enable**.
3. **Consent screen.** **APIs & Services → OAuth consent screen** → **Get started**:
   - App name `P23 Africa CRM`, support and contact email.
   - **Audience:** **Internal** if every user connects a mailbox on your own Google
     Workspace domain: no Google review needed. **External** if anyone uses
     `@gmail.com` or another domain (see step 4).
   - **Branding:** home page `https://marketing.p23africa.com`, authorized domain
     `p23africa.com` (External also needs privacy policy and terms links).
   - **Data Access → Add or remove scopes:** `openid`, `userinfo.email`,
     `userinfo.profile`, `https://www.googleapis.com/auth/gmail.send`,
     `https://www.googleapis.com/auth/gmail.modify` → **Update → Save**.
4. **External only.** `gmail.modify` is a restricted scope. While the app is in
   **Testing**, only accounts listed under **Audience → Test users** (max 100) can
   connect, and their connection expires every 7 days. For permanent use by anyone,
   **Publish app** and complete Google's verification (includes a security
   assessment; can take weeks).
5. **OAuth client.** **Clients → Create client** → **Web application**. Leave
   JavaScript origins empty. **Authorized redirect URIs** (exact, no trailing slash):
   - `https://api.marketing.p23africa.com/api/v1/email-accounts/oauth/google/callback`
   - local testing only: `http://localhost:8002/api/v1/email-accounts/oauth/google/callback`

   **Create**, then copy the client ID and secret (the secret is shown once;
   download the JSON too).
6. **Server.** On the droplet, in `/opt/factory`:
   ```bash
   cp -p env/marketing.env env/marketing.env.bak-google-$(date +%Y%m%d%H%M%S)
   nano env/marketing.env   # set GOOGLE_MAIL_CLIENT_ID=... and GOOGLE_MAIL_CLIENT_SECRET=...
   docker compose up -d --force-recreate --no-deps marketing-php marketing-queue marketing-scheduler marketing-engine-queue
   docker compose up -d --force-recreate --no-deps marketing-nginx   # always after marketing-php
   ```
   For local testing set the same two values in `backend/.env`.
7. **Test.** Log in at https://marketing.p23africa.com → **Settings → Email
   accounts → Connect Email Account → Google**, approve, and you return to
   `/settings/email-accounts` with the mailbox listed. Then send a test email from
   a lead's **Emails** tab.

| Error | Fix |
|---|---|
| `redirect_uri_mismatch` | The redirect URI in step 5 must match exactly (https, path, no trailing slash). |
| "Access blocked: app has not completed verification" | External app in Testing and this account is not a test user (step 4). |
| "Google Mail OAuth is not configured" | The env values were not loaded: re-run the step 6 recreate commands. |
| Mailbox disconnects after 7 days | Testing-mode tokens expire: publish the app or switch to Internal. |

Microsoft 365 (Entra app registration) and Zoho (API Console) work the same way
with their own callback URLs listed above, set in `MICROSOFT_MAIL_*` / `ZOHO_MAIL_*`.

## Rollback

Backups are taken before every manual change: `docker-compose.yml.bak-marketing-*`,
`Caddyfile.bak-marketing-*`. To remove the app entirely: stop the `marketing-*` services,
restore both files from the backup (write in place: `cat backup > Caddyfile`, the file is
bind-mounted), and `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`.
