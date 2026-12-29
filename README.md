# JUSTメOG — Game Zone Incubator & Lounge OS

A local-first web operating system for gaming lounges built with **React 19**, **TypeScript**, **Vite**, and **Tailwind CSS v4**. All lounge data is stored directly in the browser via **IndexedDB** with JSON backup/restore—no backend server or database credentials are required to deploy on Vercel.

## Modules

- **Floor** — Live station timers (Open / Preset), mid-session controller add/remove/swap, station transfers, early single-player settle, walk-away `₹0` cancel, tuck-shop cart attachment, and 3-way split billing (`Cash + UPI + Udhaar`).
- **Setup** — Interactive lounge hardware store, CapEx/burn calculator, and payback simulator with one-click conversion to a live floor.
- **Gear** — Controller charging dock monitor, usage tracking, warranty/AMC dates, and repair tickets linked to expenses.
- **Stock** — Tuck-shop inventory with cross-station reservation caps, COGS margin tracking, wastage logs, and walk-in counter sales.
- **Offers** — Customer tokens, loyalty campaigns, prepaid hour packs, membership tiers, and Udhaar settlement tracking.
- **Ledger** — Completed/voided receipts, Owner-PIN-protected void reversals and payment-mode edits, expenses, Z-Reports, and immutable Audit Log.
- **ROI** — Daily revenue trends, occupancy, snack margins, peak-hour heatmap, and payback progress.

## Quick Start

Requires **Node.js 20+** (Node 22 recommended; pinned in `.nvmrc`).

```bash
npm install
npm run dev
```

The dev server starts at `http://localhost:3000`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite dev server on port 3000 |
| `npm run lint` | Run TypeScript typecheck (`tsc --noEmit`) |
| `npm test` | Run domain unit tests (`tsx --test src/domain/domain.test.ts`) |
| `npm run build` | Build production bundle into `dist/` |
| `npm run preview` | Preview the built `dist/` bundle locally |

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/new).
3. Vercel automatically detects `vercel.json` (`framework: vite`, build command `npm run build`, output directory `dist`).
4. **No environment variables are required.** Click **Deploy**.

## First-Time Owner Checklist

- Change the **default Owner PIN (`1234`)** in Settings before staff use.
- Set your lounge name, currency, **UPI ID**, hourly rates, and **GST %** settings.
- Export regular **JSON backups** from Ledger/Settings since data lives locally in IndexedDB per browser/device.
