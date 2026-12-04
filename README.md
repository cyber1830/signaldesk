# SignalDesk (Node.js + TypeScript)

A service health and usage dashboard for the supplied 30-day dataset. It uses TypeScript source files and Node.js 24's built-in type stripping, so no npm package installation is required.

## Run

```bash
npm start
```

Open http://localhost:3000.

## Deploy to Vercel

Import `https://github.com/cyber1830/signaldesk` in Vercel with the **Other** framework preset. No build command is required: Vercel serves the dashboard from `public/` and exposes `api/usage.ts` at `/api/usage`. The `vercel.json` config includes the usage dataset in the serverless function bundle.

## What it helps decide

- Which service has the highest error rate and should be investigated first.
- Whether the selected slice has a meaningful reliability or cost problem.
- Which services are slow or unusually error-prone.

The API is available at `GET /api/usage`. The page aggregates daily rows into service-level metrics and supports service, region, and date-range filters.

## Data decisions

The source contains 241 rows across 30 dates. Service names are normalized to lowercase, which merges a capitalization variant, and one exact duplicate row is removed, leaving 240 API rows across 8 services. One latency value is missing and one cost is negative. Missing latency is displayed as unavailable; negative and invalid costs are excluded from cost totals.

## Checks

`npm test` verifies normalized row count, corrected service attribution, date/service coverage, per-service trend ranking, API behavior, unknown paths, and missing-latency and invalid-cost handling.
