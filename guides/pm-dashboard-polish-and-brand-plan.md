# PM Feedback Breakdown & Execution Plan: Dashboard Shadows, P23 Africa Branding & Customers Top-Bar Refresh

## 1. Decoded PM Feedback (What Was Requested)

The PM is aligned with the revamped Executive Dashboard layout and green-teal `.se-workspace` canvas, and requested **three targeted refinements**:

| # | Workstream | PM Intent (Decoded from Voice Note) | Readiness |
| :--- | :--- | :--- | :--- |
| **1** | **Dashboard Card Shadows** | Apply the same luminous grey/teal-halo raised shadow used on **Social Listening** cards to the dark-teal dashboard cards, and give the bright **light-green / lemon hero card** (`Total Revenue`) a **darker grounding shadow** so it lifts cleanly off the canvas. | **Ready to build immediately** |
| **2** | **P23 Africa Logo & Favicon** | Replace the current legacy Factory23 pinwheel mark in the **top navbar** and **browser favicon / app icons** with the **official P23 Africa logo**. | **Needs official P23 Africa SVG/PNG asset** (not yet in `public/` or `assets/`) |
| **3** | **Customers Page (Scoped Refresh)** | Do **not** revamp the entire `/customers` page. Only switch the page background to the same **green-teal `.se-workspace`** canvas and refresh the **top summary KPI cards** once the PM shares inspiration. | **Waiting on PM's top-card inspiration** (canvas swap can be staged anytime) |

---

## 2. Detailed Implementation Strategy

### Workstream 1 — Dashboard Card Elevation & Shadow System (Immediate)

**Why the current dashboard cards looked flatter than Social Listening:**
Social Listening, Smart Leads, and CRM cards inherit `.se-stat-card` / `.se-dark-surface` from `app/sales-workspace.css`, which uses a multi-layered luminous rim + drop shadow:

```css
/* Existing token in app/sales-workspace.css (.se-workspace) */
--se-raised-shadow:
  0 0 12px 2px rgb(241 241 241 / 24%),
  0 0 22px 4px rgb(71 120 147 / 22%),
  0 5px 10px 1px rgb(0 0 0 / 25%),
  0 2px 4px rgb(0 0 0 / 18%);
```

Our revamped dashboard widgets currently apply a generic dark drop shadow (`shadow-[0_10px_28px_-6px_rgba(0,0,0,0.45)]`), missing that signature luminous grey/teal rim.

**Execution Plan:**
1. **Dark-Teal Dashboard Cards → `shadow-[var(--se-raised-shadow)]`:**
   Apply the exact shared token `var(--se-raised-shadow)` (so zero shadow values are duplicated or drifted) across:
   - `components/dashboard/executive/widgets/compact-kpi-stack.tsx` (Qualified Leads, Conversion Rate, Active Opps, Programmes)
   - `components/dashboard/executive/widgets/revenue-flow-card.tsx` (Revenue flow)
   - `components/dashboard/executive/widgets/source-split-donut-card.tsx` (Lead source split)
   - `components/dashboard/executive/widgets/recent-activity-strip.tsx` (Conversion Funnel + Recent activity)
   - `components/dashboard/executive/widgets/executive-right-rail.tsx` (Right sidebar rail)
2. **Mint-Lemon Hero Card (`Total Revenue`) → Deeper Dark Grounding Shadow:**
   A light-grey rim glow on a bright mint-lemon surface washes out the edges. Instead, give `components/dashboard/executive/widgets/revenue-hero-card.tsx` a deep dark shadow:
   ```css
   box-shadow:
     0 18px 40px -8px rgba(0, 0, 0, 0.68),
     0 8px 18px -4px rgba(2, 18, 22, 0.55),
     inset 0 1px 0 rgba(255, 255, 255, 0.35);
   ```
   This keeps the bright gradient crisp, grounded, and high-contrast against `#041014 → #17586a`.

---

### Workstream 2 — Official P23 Africa Logo & Favicon Replacement

**Codebase Audit (Current Legacy Branding Locations):**
The app still renders the legacy Factory23 pinwheel mark in multiple places:
1. **Navbar Brand Mark:** `components/layout/navbar.tsx` (lines 175–181) renders `/dashboard-design/84470.svg`.
2. **Root Metadata Icons:** `app/layout.tsx` (lines 31–37) points `icons.icon` to `/favicon.ico` and `/dashboard-design/84470.svg`.
3. **Dynamic App & Apple Icons:** `app/icon.tsx` (512×512) and `app/apple-icon.tsx` (180×180) hardcode the legacy pinwheel `<svg><path ... /></svg>`.
4. **Static Favicons:** `app/favicon.ico` and `public/favicon.ico`.
5. **PWA Manifest:** `app/manifest.ts` (verify icon URLs match).

**Execution Plan (Once Official Asset Is Provided):**
1. Save the canonical brand assets in `public/brand/`:
   - `public/brand/p23-africa-mark.svg` (icon-only mark for navbar badge, favicon, and manifest)
   - `public/brand/p23-africa-logo.svg` (optional full lockup if needed on auth/landing pages)
2. Create a single reusable `<P23BrandMark />` component (`components/brand/p23-brand-mark.tsx`) and use it in `components/layout/navbar.tsx` so the navbar never hardcodes raw asset paths.
3. Update `app/icon.tsx`, `app/apple-icon.tsx`, `app/favicon.ico`, `public/favicon.ico`, and `app/layout.tsx` metadata so browser tabs, bookmarks, and mobile home screens all display the official P23 Africa mark cleanly (with cache-busting if needed).

> **Asset Dependency:** Please provide the official **P23 Africa logo** (preferably a clean `.svg` icon mark, or a high-res transparent `.png` ≥ 512×512).

---

### Workstream 3 — Customers Page Background & Top KPI Cards (Scoped)

**Strict Scope Boundary (Per PM):**
- **Keep untouched:** Customer directory table, search/engine/status/country filters, bulk selection, CSV export, and customer detail drawer inside `components/customers/customers-view.tsx`.
- **Change only:**
  1. Wrap `/customers` outer container in `.se-workspace` so it shares the exact green-teal canvas of Dashboard, CRM, Smart Leads, and Social Listening.
  2. Restyle the **top KPI summary cards** to match the elevated `.se-stat-card` / `var(--se-raised-shadow)` treatment (or the PM's incoming inspiration once shared).
  3. Keep the main data table container in `.se-surface` (crisp white elevated card, matching `/crm/leads`) so dense tabular customer data remains effortless to scan.

---

## 3. Recommended Execution Order & Verification

1. **Phase A (Now — Zero Blockers):** Apply `var(--se-raised-shadow)` to the dark-teal Executive Dashboard cards and the deeper dark grounding shadow to `RevenueHeroCard`. Verify with `npx tsc --noEmit` and `executive-dashboard.test.tsx`.
2. **Phase B (As soon as P23 Africa logo SVG/PNG is dropped in):** Swap navbar mark, `app/icon.tsx`, `app/apple-icon.tsx`, `favicon.ico`, and `app/layout.tsx` metadata. Verify favicon renders cleanly in browser tab + DevTools Application → Manifest.
3. **Phase C (Once PM shares Customers top-card inspiration):** Apply `.se-workspace` background + top KPI card refresh to `components/customers/customers-view.tsx` without touching table/drawer behavior.
