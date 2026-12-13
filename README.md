# Offline Jewellery & Retail Billing System

A local billing application for jewellery and utensil retailers. It records sales, cash and UPI collections, and outstanding credit (udhar) without requiring an internet connection during normal use. This portfolio edition uses demo shop details and contains no live business database.

## Features

- Manual gold, silver and utensil billing, including purity, net weight and making charges.
- Unique financial-year invoice and payment receipt numbers.
- Cash, UPI and credit tracking; partial and full credit settlement.
- Customer records, searchable transaction history and reports.
- Bilingual A4 receipts with shop and customer copies.
- Password-based admin login, session authentication and request validation.
- SQLite transactions, verified database backups and recovery utilities.

## Stack and architecture

HTML, CSS and vanilla JavaScript communicate with an Express REST API. Services implement business rules and persist records in SQLite through Node.js `node:sqlite`. Monetary calculations use integer paise. Chart.js is bundled locally for reporting.

```mermaid
flowchart TD
    UI[Browser UI] --> API[Express REST API]
    API --> Services[Business services]
    Services --> DB[(SQLite)]
    DB --> Backup[Verified local backups]
```

## Run locally

Requires Node.js 24 or later and npm. Initial dependency installation needs internet access.

```sh
npm ci
npm run init-db
npm run setup-admin
npm start
```

Follow the admin setup prompts and open http://127.0.0.1:3000. Use fictional customer data only. Shop details can be edited in Settings. Do not use this demo alongside another server on port 3000.

## Tests

```sh
npm test
```

The original Windows build reported 99 passing automated tests. Re-run the suite for this sanitized edition before publishing. Tests cover money and weight calculations, validation, invoice sequencing, transactions, migration and business-data reset.

## Project layout

- `public/` — browser pages, styles, scripts and local assets
- `server/` — routes, middleware, services, configuration and database schema
- `scripts/` — admin setup and backup/recovery utilities
- `tests/` — automated tests
- `docs/` — API and deployment notes

## Scope

UPI is recorded manually; there is no payment gateway, inventory system or cloud hosting. The server is intended for a single local computer. Windows startup can be configured with Task Scheduler; the original project also compiled an unsigned installer, which requires separate fresh-install testing. Installer binaries are not included here.

## Privacy and licensing

Never commit live databases, backups, customer records, credentials or machine-specific task exports. The source is currently marked UNLICENSED; public visibility does not grant permission to reuse it. Chart.js retains its bundled license. Confirm ownership and publication permission before making the repository public.
