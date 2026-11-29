# 03 — UI Spec

**Not applicable: no user interface.** This repo is an API only. Colours, typography and components belong to the client repos (web and mobile). `SystemInfo.primary_color`/`secondary_color`/`logo_url` are data served to clients, not styles in this repo.

The sections below record the **output conventions** that live clients depend on. Do not change them without a backward-compatible plan (01_PRD.md Non-goal 8).

## 1. Success envelope (`src/app/utils/sendResponse.ts`)
```json
{ "success": true, "message": "string", "data": <any> }
```
- Paginated lists (`QueryBuilder`) return `data = { "meta": { "page", "limit", "total", "totalPage" }, "result": [ ... ] }`.
- Some endpoints return a bare array or object in `data` (QNAPdf list, `/app/query`, simulation, system).
- **Status codes are inconsistent** (many GETs return 201, some deletes 201). Clients must read `success`, not the status code. New endpoints use correct codes: 200 read/update, 201 create, 204 is not used (always send the envelope).
- `data` for single-user responses on register/login/app-getMe: `paymentStatus` and `paymantNote` removed, `student: boolean` added.

## 2. Error envelope (`src/middlewares/globalErrorHandler.ts`)
```json
{
  "success": false,
  "message": "string",
  "errorSources": [ { "path": "string|number", "message": "string" } ],
  "err": { },
  "stack": "string|null"
}
```
- `stack` is set only when `NODE_ENV=development`.
- `err` echoes the raw error object in **every** environment (known leak, SEC-08 in 04_TRD.md).
- 404: `{ "success": false, "message": "API Not Found !!", "error": "" }`.
- 429 uses the success envelope shape: `{ success:false, message:"Too many requests! … Try again in <time>", data:{ "RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset" } }`.

## 3. Response headers
- Every request that passes a limiter gets `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` (unix seconds).
- No security headers (no helmet).

## 4. Request conventions
| Item | Convention |
|---|---|
| Auth header | `Authorization: <jwt>` (raw token, **no** `Bearer ` prefix) |
| Client id header | `x-system-id` (stored on device login), optional |
| Pagination | `?page=1&limit=10` (defaults 1/10) |
| Sort | `?sort=-createdAt,title` (default `createdAt`) |
| Field select | `?fields=title,image` (default `-__v`) |
| Search | `?searchTerm=…` (regex, case-insensitive, on module search fields) |
| Filters | any other query key → exact match (`?isDeleted=false&argumentId=…`) |
| Date range | `?createdAt__gte=ISO&createdAt__lte=ISO`; on `/app/query`: `updatedAtGte`/`updatedAtLte` |
| Body | JSON; PIN is a JSON **number** |

## 5. Messages
- Some user-facing auth messages are in **Bangla** (login, device limit). Keep the language of an existing message when you edit it.
- Message spelling (e.g. "Registerd", "retrive") is part of the live output. Do not "fix" it unless clients don't match on it.

## 6. Logging
- `console.log` / `console.error` only (Vercel captures stdout). There is no structured logger.
- Never log tokens, PINs, request bodies of auth routes, or env values.
