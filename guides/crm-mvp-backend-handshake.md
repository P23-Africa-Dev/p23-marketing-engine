# CRM MVP Backend Handshake Contract

All new CRM MVP endpoints are called through [lib/api/crm-mvp.ts](../lib/api/crm-mvp.ts) via [nativeCrmRequest](../lib/api/native-crm.ts) against `NEXT_PUBLIC_API_BASE_URL` with standard headers:
- `Authorization: Bearer <token>`
- `X-Organization-Id: <orgId>`
- `Accept: application/json`
- `Content-Type: application/json`

## Zero-Config Backend Cutover
Until each backend route is deployed, `crm-mvp.ts` automatically falls back to [lib/crm/dummy-store.ts](../lib/crm/dummy-store.ts) **only** on HTTP `404`, `405`, `501`, or network failure (`status: 0`). Real `401`, `403`, and `422` errors are surfaced normally.

As soon as any endpoint below is deployed and returns `2xx` with the standard envelope `{ "success": true, "message": "", "data": ... }`, the frontend immediately uses live data with **no frontend changes required**.

---

## Canonical Enums
- **Lead Stages (`status`):** `"new" | "contacted" | "qualified" | "proposal_sent" | "converted" | "lost"`
- **Lead Sources (`source`):** `"website" | "social_media" | "referral" | "manual" | "bulk_import"`
- **Recovery Status (`recovery_status`):** `"eligible" | "in_progress" | "recovered" | "exhausted"`
- **Timestamps:** UTC ISO-8601 strings (e.g. `"2026-12-03T08:30:00.000Z"`).

---

## Endpoint Specifications

### 1. Inline Duplicate Check
- **Endpoint:** `GET /crm/leads/check-duplicate?email=...&phone=...`
- **Response `data`:**
```json
{
  "exists": true,
  "match_field": "email",
  "lead": {
    "id": 101,
    "name": "Adaeze Nwosu",
    "email": "adaeze@lagosfintech.io",
    "phone": "+2348012345678",
    "company_name": "Lagos FinTech Group",
    "status": "contacted"
  }
}
```

### 2. Bulk Stage / Owner Update
- **Endpoint:** `PATCH /crm/leads/bulk`
- **Body:**
```json
{
  "lead_ids": [101, 102],
  "status": "qualified",
  "assigned_to_user_id": 5
}
```
- **Response `data`:** `{ "updated_count": 2 }`

### 3. Lead Activity Timeline (Read & Create)
- **Read:** `GET /crm/leads/:id/timeline`
  - **Response `data`:** `{ "items": ActivityEvent[] }`
- **Create:** `POST /crm/leads/:id/timeline`
  - **Body:**
    ```json
    {
      "type": "note | call | email | follow_up",
      "summary": "Discussed Q2 rollout",
      "due_at": "2026-12-04T10:00:00.000Z"
    }
    ```
  - **Response `data`:** `{ "event": ActivityEvent }`
  - **Side effects expected on backend:** update `last_activity_at`, clear `is_inactive`, and if `type === "follow_up"` create a reminder row.

### 4. Automation Command Center Dashboard
- **Endpoint:** `GET /crm/automation/dashboard`
- **Response `data`:** Matches `automationDashboardDataSchema` in [lib/api/contracts/crm-automation.ts](../lib/api/contracts/crm-automation.ts):
  - `reminders[]` (`id`, `lead_id`, `lead_name`, `company_name`, `owner_id`, `owner_name`, `note`, `due_at`, `bucket: "overdue" | "due_today" | "upcoming"`, `completed_at`)
  - `hot_leads[]` (`lead_id`, `lead_name`, `company_name`, `phone`, `email`, `owner_id`, `owner_name`, `hot_trigger_reason`, `triggered_at`)
  - `inactive_leads[]` (`lead_id`, `lead_name`, `company_name`, `stage`, `owner_id`, `owner_name`, `last_activity_at`, `days_inactive`)
  - `recovery_queue[]` (`lead_id`, `lead_name`, `company_name`, `owner_id`, `owner_name`, `lost_at`, `days_since_lost`, `recovery_status`)
  - `counts` (`overdue_reminders`, `due_today_reminders`, `hot_leads`, `inactive_leads`, `eligible_recovery`)

### 5. Automation Actions
- **Complete Reminder:** `POST /crm/automation/reminders/:id/complete` → `{ "id": "...", "completed_at": "ISO" }`
- **Reschedule Reminder:** `PATCH /crm/automation/reminders/:id` with `{ "due_at": "ISO" }` → `{ "id": "...", "due_at": "ISO" }`
- **Claim Hot Lead:** `POST /crm/automation/hot-leads/:id/claim` with `{ "owner_id": 1 }` → `{ "lead_id": 101, "owner_id": 1 }`
- **Start Lost Lead Recovery:** `POST /crm/automation/recovery/:id/start` → `{ "lead_id": 110, "recovery_status": "in_progress" }`

### 6. Admin Automation Settings (Admin / Owner RBAC)
- **Read:** `GET /crm/automation/settings`
- **Update:** `PUT /crm/automation/settings`
- **Payload / Response `data`:** Matches `automationSettingsSchema` in [lib/api/contracts/crm-automation.ts](../lib/api/contracts/crm-automation.ts).

### 7. CRM Analytics Dashboard
- **Endpoint:** `GET /crm/analytics/dashboard?preset=30d&from=...&to=...&source=...&stage=...&owner_id=...`
- **Response `data`:** Matches `crmAnalyticsResponseSchema` in [lib/api/contracts/crm-analytics.ts](../lib/api/contracts/crm-analytics.ts):
  - `kpis[]`, `funnel[]`, `pipeline_distribution[]`, `source_breakdown[]`, `automation_roi`, `rep_leaderboard[]`.
