# 04 — Technical Requirements (TRD)

**Rule:** the stack is locked. Adding, removing or upgrading a dependency, or changing the runtime or deploy target, requires updating this file first (and a step in 06_Plan.md).

## 1. Locked stack (installed versions, verified 2026-11-12; security updates 2026-12-03, SEC-15)
| Layer | Package | Version |
|---|---|---|
| Runtime | Node.js | local v22.17.1 · Vercel runtime: [TBD by owner — check Vercel project settings] |
| Language | typescript | 5.3.3 (target es2016, module commonjs, `strict: true`, `src/` → `dist/`) |
| HTTP | express | 4.22.3 |
| CORS | cors | 2.8.5 |
| DB/ODM | mongoose | 8.24.12 (MongoDB replica set required: transactions) |
| Validation | zod | 3.25.76 (v3 API; the zod 4 upgrade is 06_Plan 4.N33) |
| Auth | jsonwebtoken | 9.0.2 (jws 3.2.3) |
| Config | dotenv | 16.3.1 |
| Status codes | http-status | 1.7.3 |
| Storage | @aws-sdk/client-s3, @aws-sdk/s3-request-presigner | 3.1184.0 |
| Dev | ts-node-dev 2.0.0 · eslint 8.56.0 · @typescript-eslint/* 6.15.0 · prettier 3.1.1 | |

**Installed but unused in `src/`:** `express-fileupload`, `serverless-http`, `@vendia/serverless-express` (only the stale `dist/handler.js` uses them), and `https` (an npm stub; code uses the Node builtin).

## 2. Forbidden / avoided
1. `aws-sdk` v2. Use `@aws-sdk/*` v3 only.
2. Server-side file uploads (multer, `express-fileupload`). Media goes direct to S3 via presigned URLs.
3. The `https` npm package and new HTTP client deps. Use global `fetch` or `node:https`.
4. Other ODMs/ORMs (Prisma, Typegoose) or a second database.
5. Any change to the response envelope (see 03_UI_Spec.md).
6. Hard-coded secrets or keys in source.

## 3. Architecture
```
Clients: web (easybanglapatente.com, *.web.app, ebp-next-client.vercel.app) · mobile apps (x-system-id)
   │ HTTPS  Authorization: <jwt>
   ▼
Vercel (@vercel/node, vercel.json → dist/server.js, all paths)
   ▼
Express app ── cors ── global rate limiter ──► /api/<module> router
                                   │ auth(roles) = JWT boundary (stateless, no DB lookup)
                                   ▼
                    controller → service → Mongoose ──► MongoDB (incl. ratelimits collection)
                                   │
                                   ├──► AWS S3 (presign PUT/multipart, DeleteObject) → served via CloudFront CDN
                                   └──► RapidAPI Deep Translate (words module)
No cache layer. No queue. No cron active.
```

## 4. Folder structure
```
src/
  server.ts                  # mongoose.connect + app.listen; logs unhandled errors (does not exit)
  app.ts                     # middleware chain, CORS allowlist, /api router, /api/status, error handlers
  app/config/index.ts        # reads .env → config object (only place reading process.env)
  app/routes/index.ts        # mounts every module router (moduleRoutes array)
  app/modules/<Module>/      # one folder per domain (see pattern below)
    FileUplodeOperation/     # S3 presign routes (single file, inline handlers)
    system/                  # routes contain inline handlers (no controller/service)
    RateLimiter/             # RateLimit model only
    Auth/ YTVideo/           # inactive (Auth is an empty stub; YTVideo not mounted)
  app/error/                 # AppError + zod/mongoose/duplicate error mappers
  app/interface/error.ts     # TErrorSources types
  app/utils/                 # catchAsync, sendResponse, s3, globalUtilsFn (CDN url), date helpers, SecurityHandler (no-op)
  builder/QueryBuilder.ts    # search/filter/sort/paginate/fields/countTotal
  middlewares/               # auth, validateRequest, globalErrorHandler, notFoundHandler, RateLimiter/, SaveLogsData (disabled)
dist/                        # COMMITTED build output deployed by Vercel; contains stale files (StdNote, DeletedItems, handler.js)
resources/                   # Todo.js design notes, screenshot (not runtime)
```
**Mandatory pattern for a new feature/module**
1. `src/app/modules/<Name>/` with `<name>.interface.ts` (type), `.model.ts` (schema + indexes), `.validation.ts` (zod `{ body }`), `.service.ts` (DB logic, throws `AppError`), `.controller.ts` (`catchAsync` + `sendResponse`), `.routes.ts`, and `.constant.ts` if needed.
2. Every write route uses `auth("Admin")` (or the right roles) **and** `validateRequest(schema)`. Use a `.strict()` zod schema and pass only whitelisted fields to the DB.
3. Register the router in `src/app/routes/index.ts`. Declare static paths **before** `/:id` routes.
4. Soft delete (`isDeleted`) for learning content; when deleting a record, delete the S3 objects it owns.
5. Update 05_Schema.md, this endpoint table and 06_Plan.md.

## 5. Interfaces: own API (base `/api`)
Envelope and errors: 03_UI_Spec.md. Auth legend: **P** public · **S/A** Student or Admin · **A** Admin · ⚠ = gap listed in §8.

| Module | Method + path | Auth |
|---|---|---|
| root | GET `/` · GET `/test` · GET `/api/status` | P |
| users | POST `/users/register` (only `name/phone/city/pin` used; deleted phone → 400) · POST `/users/login` (auth limiter) | P |
| users | POST `/users/getMe` · POST `/users/app/getMe` | S/A |
| users | GET `/users/:userId` · DELETE `/users/:userId` (student: self only) | S/A |
| users | PATCH `/users/:userId` (student: self only, strict whitelist `name/email/city/propileImageUrl` (no `pin`); admin: strict whitelist incl. `phone/group/note/paymantNote/paymentStatus/status/isDeleted/deviceLogin`; `role` never; extra fields → 400) | S/A |
| users | PATCH `/users/:userId/pin` `{currentPin?, newPin}`: own PIN (any role) needs `currentPin` + `pin` limiter 5/15 min/IP; Admin may set any user's PIN without it. Clears the target's `deviceLogin` (all sessions must re-login); response `{reLoginRequired}` = true for own change | S/A |
| users | GET `/users` · PATCH `/users/device/deleteDevices` | A |
| users | GET `/users/get/logs` | A |
| courseTimes | POST `/courseTimes` · DELETE `/courseTimes/:courseId` | A |
| courseTimes | GET `/courseTimes/:userId` (no ownership check ⚠SEC-06) | S/A |
| arguments | POST `/` · GET `/` · GET `/:argId` · PATCH `/:argId` · DELETE `/:argId` · GET `/app/query` | GET P · writes A |
| argTopics | POST `/` · GET `/` · POST `/get-by-argIds` · GET/PATCH/DELETE `/:argTopicId` · PATCH/DELETE `/:argTopicId/theoryImages` · GET `/app/query` | GET + POST `get-by-argIds` P · writes A |
| Quizzes | POST `/` · GET `/` · GET/PATCH/DELETE `/:topicQuizId` · POST `/random/by-topics-ids` · GET `/random/thirty-quizzes` · GET `/app/query` | GET + POST `random/by-topics-ids` P · writes A |
| quizImages | POST `/` · GET `/` · GET/PATCH/DELETE `/:QuizImageId` · GET `/image-meta/:QuizImageId` · GET `/app/query` | GET P · writes A |
| blogs | POST `/` · GET `/` · GET/PATCH/DELETE `/:blogId` (no validation) | GET P · writes A |
| QNAPdf | POST `/` · GET `/` · DELETE `/:pdfId` | GET P · writes A |
| UniContent | POST `/` · GET `/` · GET `/contentType` · PATCH/DELETE `/:id` · POST/GET `/SubContent` · PATCH/DELETE `/SubContent/:id` | GET P · writes A |
| system | POST `/create` · PATCH `/:systemId/update` · DELETE/GET `/:systemId` · GET `/` · GET `/status` (unreachable) | GET P · writes A |
| words | POST `/translate/create` (spends RapidAPI quota; owner chose to leave public 2026-12-02) | P |
| media | POST `/uplode-small-file` · POST `/upload/multipart/start` · POST `/uplode-BigFile/complete` | A |
| userQuizzes | POST `/create` (userId from JWT; fixed SEC-20, 2026-12-02) | S/A |
| userQuizzes | GET `/` · GET `/random-played-quizzes` · GET `/singlet-user-quiz-statistics/:userId` ⚠SEC-06 | S/A |

Path spellings (`uplode`, `singlet`, `Quizzes`, `QNAPdf`, `UniContent`) are live. Do not rename them.

## 6. Third-party services
| Service | Purpose | Required |
|---|---|---|
| MongoDB (replica set) | All data, rate-limit counters | Required |
| AWS S3 + CloudFront (`EBP_Images_CDN_BaseUrl` in `globalUtilsFn.ts`) | Media storage and delivery | Required for media |
| RapidAPI Deep Translate | it→bn word translation | Optional (words module only) |
| Vercel | Hosting/deploy from `main` | Required |

## 7. Environment variables (names only)
`NODE_ENV`, `PORT`, `mongoDbUrl`, `JWT_ACCESS_SECRCT` (typo is the real name), `JWT_ACCESS_EXPIRES_IN`, `AWS_S3_BUCKET_NAME`, `AWS_S3_BUCKET_REGION`, `AWS_ACCESS_KEY`, `AWS_SECRET_KEY`.
- Real values: `.env` (local, **committed to git** ⚠SEC-03) and Vercel project env settings.
- Placeholder file: **none yet** (`.env.example` to be added, 06_Plan.md 4.N1).
- Not in env: the RapidAPI key is hard-coded in `words.service.ts` ⚠SEC-03.

## 8. Security constraints
**Non-negotiable rules for all new or changed code**
1. Never commit, print or log secrets, tokens or PINs. Secrets come only from `config` (env).
2. Every write/admin route has `auth("Admin")`. Student routes scope data to `req.user.userId` and never trust a `userId` from the body or params.
3. Every body goes through a strict zod schema, and only whitelisted fields reach Mongoose (never pass `req.body` straight to an update).
4. Never let query params become Mongo operators on sensitive fields. Never return `pin` or other private fields.
5. Errors must not leak internals in production.
6. Uploads: Admin only, presigned, short expiry. Validate `folderName`/`fileType` against an allowlist.
7. DB safety: transactions for multi-collection writes; soft delete for content; no bulk/destructive scripts against production without owner approval.
8. CORS: keep the allowlist explicit. Never use `*`.

**Current gaps (verified in code 2026-11-12, dynamically tested 2026-11-13; full details and PoCs in `docs/security/2026-11-13_security_audit.md`; fixes tracked in 06_Plan.md Phase 4)**
| ID | Severity | Gap |
|---|---|---|
| SEC-20 | ✅ Fixed 2026-12-02 (not yet deployed) | Unauthenticated `POST /userQuizzes/create` returns the full user document (phone, plaintext `pin`, role, devices) of any `userId` in the body → account takeover (2026-12-02) |
| SEC-23 | ✅ Fixed 2026-12-03 (not yet deployed) | **Critical.** `POST /users/register` saved the raw body (`validateRequest` discards zod's parsed output), so `{..., role:"Admin", paymentStatus:"paid"}` created an Admin. Now only `name/phone/city/pin` are used. Same raw-body pattern may exist on other routes (4.N32) |
| SEC-21 | ✅ Fixed 2026-12-03 (not yet deployed) | Registering the phone of a soft-deleted user takes over that record (keeps `role`, `status`, course times) and the response returns the **old** document incl. old `pin` (2026-12-02) |
| SEC-22 | Low | `.gitignore` does not ignore `.env`; CORS allows `localhost` origins in production; process keeps running after `uncaughtException` (2026-12-02) |
| SEC-13 | Critical | Unauthenticated arbitrary S3 object deletion: create/update `catch` blocks delete the URL from the request body, and `getObjectKeyFromUrl` maps non-CDN strings to any key |
| SEC-14 | High | Paid content (theory, quizzes with answers, UniContent, `/app/query`) readable without login. Owner to confirm intent |
| SEC-15 | ✅ Mostly fixed 2026-12-03 (not yet deployed) | `npm audit fix` (no `--force`, same majors): express 4.22.3, mongoose 8.24.12, AWS SDK 3.1184.0, jws 3.2.3, zod 3.25.76; unused `node-cron` removed. 44 → 1 advisory. Left: zod <4.6.6 (memory exhaustion on huge arrays; limited by the 100 kB `express.json()` limit) → 4.N33 |
| SEC-16 | Medium | Global 20-registrations/24h cap lets anyone block all sign-ups |
| SEC-17 | Medium | Unescaped `searchTerm` regex (ReDoS), unbounded `limit`, unpaginated `/app/query` |
| SEC-18 | Medium | Device limit bypass: `deviceInfo` is a client-chosen string |
| SEC-19 | Low | Public diagnostics `/api/status`, `/test` |
| SEC-01 | ✅ Fixed 2026-12-02 (not yet deployed; `words/translate` left public by owner) | Content write routes have no auth (arguments, argTopics, Quizzes, quizImages, blogs, QNAPdf, UniContent/SubContent, system). Anyone can modify/delete content and trigger S3 deletes |
| SEC-02 | ✅ Fixed 2026-12-03 (not yet deployed) | `PATCH /users/:userId` has no body whitelist. A student can set own `role`, `paymentStatus`, `status`, `isDeleted` |
| SEC-03 | Medium (repo is private) | `.env` tracked in git (2 commits); RapidAPI key hard-coded in source |
| SEC-04 | Part 1 ✅ 2026-12-03 (not yet deployed): `pin` is `select:false`; returned only by `GET /users/:id` to Admin callers. Part 2 open: hashing (4.N16) | PIN stored and compared in plaintext, and returned in `/getMe`, login, `GET /users`, `GET /users/:id` |
| SEC-05 | ✅ Fixed 2026-12-03 (not yet deployed) | `GET /users/get/logs` is public |
| SEC-06 | High | IDOR: `GET /courseTimes/:userId`, `GET /userQuizzes/singlet-user-quiz-statistics/:userId` (`POST /userQuizzes/create` fixed 2026-12-02; client-trusted `isCorrect` remains, 4.N24) |
| SEC-07 | Medium | `QueryBuilder.filter()` passes raw query keys to `find()` (operator injection, filtering on private fields) |
| SEC-08 | Medium | Error handler returns the raw `err` object in production |
| SEC-09 | ✅ Part A fixed 2026-12-03 (not yet deployed) | `auth()` now loads the user on every request (`role status isDeleted`, by `_id`): deleted/missing → 401 "user not found!", `Block` → 401 "You Have Been Blocked!", **role from the DB** (demoted Admin loses access at once). Still open (part B, 4.N35): tokens are not tied to a device, so removing a device / PIN change / "log out all devices" still only takes effect via getMe |
| SEC-10 | Medium | Login reveals whether a phone exists; brute-force bounded only by 5 req/15 min per IP; PIN length unconstrained |
| SEC-11 | Low | No helmet/security headers; upload `folderName`/`fileType` unvalidated; size is client-declared |
| SEC-12 | Low | `ConfigLimiter.api` unused and keyed on `req.user.id` (undefined); limiters fail open; key = raw `x-forwarded-for` |

## 9. Quality gates
| Gate | Command | Status 2026-11-12 |
|---|---|---|
| Types | `npx tsc --noEmit` | ✅ passes |
| Lint | `npm run lint` | ❌ crashes (core `no-unused-vars` vs TS, ESLint 8.56). Use tsc until 06_Plan 4.N2 is done |
| Format (read-only) | `npx prettier --check "src/**/*.ts"` | not baselined (`npm run prettier` **writes** files) |
| Tests | none (`npm test` exits 1) | manual smoke only |
| Build | `npm run build` (writes `dist/`; run only for a deploy) | ✅ (tsc passes) |
| Smoke | `npm run dev` → GET `/` and `/api/status` | ⚠ `.env` may point to the **production** DB. Do not send write requests |

## 10. Deploy (from README)
feature branch → `staging` → `main`. On `main`: `npm run build`, commit `dist/`, push → Vercel auto-deploys. `tsc` does not clean `dist/`, so stale files stay. Deploying is an owner action (👤).
