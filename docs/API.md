# API overview

Base URL: `http://127.0.0.1:3000/api`. Business routes require an authenticated session; write requests also require the CSRF token used by the browser API client. See `public/js/core/api.js` for request handling.

| Method | Path | Purpose |
|---|---|---|
| GET | /health | Local server health |
| POST | /auth/login | Sign in |
| GET | /auth/me | Current session |
| POST | /auth/logout | Sign out |
| GET | /bills | List bills |
| POST | /bills | Create bill |
| GET | /bills/next-number | Preview invoice number |
| GET | /bills/:id | Bill details |
| POST | /bills/:id/cancel | Cancel bill |
| GET | /customers | List customers |
| GET | /customers/:id | Customer details |
| POST | /customers | Create customer |
| PUT | /customers/:id | Update customer |
| GET | /payments/pending | Outstanding credit |
| GET | /payments/history | Payment history |
| GET | /payments/transactions | Combined transactions |
| GET | /payments/:id | Payment receipt details |
| POST | /payments | Receive credit payment |
| GET | /reports/dashboard | Dashboard summary |
| GET | /reports/sales | Sales report |
| GET | /settings | Settings |
| PUT | /settings/shop | Update shop profile |
| POST | /settings/reset-business | Password-protected test-data reset |
| GET | /backups | List backups |
| POST | /backups | Create backup |
| GET | /backups/:filename/verify | Verify backup |
| GET | /backups/:filename | Download backup |

Reset is destructive and intended only for test records. Never invoke it on real business data.
