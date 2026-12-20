# P23 Marketing Engine

P23 Africa's marketing command centre: website traffic and lead attribution, P23's own social accounts, social listening and Smart Leads, the CRM (pipeline, duplicates, automation, email, WhatsApp), customers, and the executive dashboard.

- **Frontend:** Next.js (this folder). Desktop pages live in `app/(dashboard)`; the phone app lives in `app/m`, served to phones by `proxy.ts`.
- **Backend:** the Laravel API in [`backend/`](backend). It owns sign-in, all data and the scheduled jobs. See [`deploy/droplet/README.md`](deploy/droplet/README.md) for production.

Forked from `sales-engine` at commit `1116d2c3d378143805a44545c947606ff9075faa`. The frontend now talks only to this repo's backend.

## Development

```bash
# Backend (port 8002)
cd backend && composer install && cp .env.example .env && php artisan key:generate
php artisan migrate && php artisan serve --port=8002

# Frontend (port 3000)
npm install
cp .env.example .env.local
npm run dev
```

Sign in with an account on the backend (`php artisan me:create-admin you@example.com`). New team members join by invitation from Settings › Team.

`NEXT_PUBLIC_API_MOCKING=enabled` starts a demo mode with sample data from the MSW handlers in `mocks/`. It does not reflect live data. Restart Next.js after changing it.

## Checks

```bash
npm run lint && npx tsc --noEmit && npm test && npm run build   # frontend
cd backend && vendor/bin/pint --test && php artisan test           # backend
```

## Docs

- [`docs/dashboard.md`](docs/dashboard.md): executive dashboard API
- [`docs/analytics.md`](docs/analytics.md): website and social analytics API
- [`docs/social-accounts-setup.md`](docs/social-accounts-setup.md): connecting P23's social accounts
