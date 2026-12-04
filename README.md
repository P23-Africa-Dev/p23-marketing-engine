# P23 Marketing Engine

Forked from `sales-engine` at commit `1116d2c3d378143805a44545c947606ff9075faa`.

## Overview
P23 Marketing Engine is the marketing client for lead capture, multi-channel source attribution, intelligent duplicate detection, interest tagging, lead scoring, and automated sales rep round-robin assignment.

- **Social Listening** (`/social-listening`): the Sales Engine UI and API integration for ICP profiles, public buying signals, scans, listening settings, event types, reminders, CRM sync, and outreach.
- **Sales Engine** (`/sales-engine`): the live outreach dashboard, including prospects, outreach activity, filters, pagination, and business activity history. The executive marketing dashboard remains at `/dashboard`.
- The other marketing modules retain their existing implementation and optional Mock Service Worker (MSW) demo.

## Development
```bash
npm install
cp .env.example .env.local
npm run dev
```

Set `NEXT_PUBLIC_SALES_ENGINE_API_URL` to the Sales Engine backend URL, including `/api/v1`. The local example assumes `sales-engine/backend` is running on port 8001; use the same backend as the reference Sales Engine app for equivalent behavior and data. Sign in with a valid account for that backend. Requests use the Sales Engine bearer token and `X-Organization-Id` from the existing session.

Keep `NEXT_PUBLIC_API_MOCKING=disabled` for live integration. Setting it to `enabled` starts the marketing demo handlers, which include sample Social Listening and outreach responses and do not represent live API behavior. Restart Next.js after changing these variables.

Run tests:
```bash
npm test
```
