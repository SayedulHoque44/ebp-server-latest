# Security Audit — 2026-11-13 (branch `main` @ `42f79a2`)

**Method**
1. Read every route, middleware, service and model in `src/`.
2. `npm audit --omit=dev`.
3. Scanned git history for secret patterns (counts only).
4. **Sandboxed dynamic test**: compiled `src/` into a temp folder and ran the real Express app on localhost with **no DB connection**, fake AWS keys (every S3 call intercepted and recorded, never sent), a fake JWT secret, and `NODE_ENV=production`. No production system was contacted. Harness: 47 routes probed, plus PoCs T2–T9.

**Context:** the repo is private (owner-confirmed), so committed secrets are rated lower. Everything else assumes an internet attacker who can read the client apps (and so knows the API URL and routes).

## Summary
| ID | Sev | Title | Evidence |
|---|---|---|---|
| SEC-13 | **Critical** | Unauthenticated arbitrary S3 object deletion | Dynamic T2 |
| SEC-01 | **Critical** | 33 of 47 routes reachable without a token, incl. all content writes/deletes | Dynamic T1 |
| SEC-02 | **Critical** | Student can make themselves Admin / paid via `PATCH /users/:id` | Code |
| SEC-14 | High | Paid learning content readable without login (paywall is client-side only) | Code + T1 |
| SEC-05 | High | Public user-log endpoint with operator injection | Dynamic T1/T3 |
| SEC-06 | High | IDOR on course times, stats, and quiz progress writes | Dynamic T6 + code |
| SEC-04 | High | Plaintext PINs, returned in API responses | Code |
| SEC-15 | High | Vulnerable dependencies (34 advisories: 3 critical, 5 high) | npm audit |
| SEC-07 | Medium | NoSQL operator injection & field selection via query string | Dynamic T3 |
| SEC-17 | Medium | Resource exhaustion: unescaped regex (ReDoS), unbounded `limit`, unpaginated `/app/query` | Dynamic T3/T4 |
| SEC-16 | Medium | Global registration cap lets anyone block all sign-ups for 24 h | Code |
| SEC-18 | Medium | Device limit bypass: `deviceInfo` is a client-chosen string | Code |
| SEC-09 | Medium | 30-day JWT, no revocation; blocked/deleted users keep access | Code + config |
| SEC-10 | Medium | Login user enumeration + weak brute-force protection | Code |
| SEC-08 | Medium | Raw error object returned in production | Dynamic T5 |
| SEC-03 | Medium | Secrets committed to git (`.env` in 2 commits, RapidAPI key in source) | git history |
| SEC-12 | Low | Rate limiter fails open; `api` limiter broken | Dynamic T8 |
| SEC-11 | Low | Upload key/type not validated; no security headers | Dynamic T9 |
| SEC-19 | Low | Public diagnostics (`/api/status`, `/test`) | Code |

---

## Details

### SEC-13 — Unauthenticated arbitrary S3 object deletion (Critical)
**Where:** `Blogs.service.ts createBlogIntoDB`, `quizImage.service.ts createQuizImageIntoDB`, `UniContent.service.ts createUniContent`, `SubContent.service.ts create/updateSubContent`, `topicQuizzes.service.ts create/updateTopicQuizIntoDB`, plus `globalUtilsFn.ts getObjectKeyFromUrl`.
**Cause:**
1. When a create/update fails, the `catch` block deletes the S3 object named by the URL in the **request body**. The routes have no auth (SEC-01).
2. `getObjectKeyFromUrl` uses `indexOf(cdn)`. When the CDN prefix is missing, the result is `-1`, so it takes `substring(cdnLength-1)`. Any string padded to the CDN URL length minus 1 maps to **any key in the bucket**, not just CDN files.

**PoC (sandbox, recorded not sent):**
- `POST /api/blogs {"imageUrl":"XXXX…(len-1)…private/any-object-in-bucket.pdf"}`, no token → 400 and `DeleteObjectCommand Key="private/any-object-in-bucket.pdf"`.
- `POST /api/quizImages {"figure":"a","imageUrl":"<CDN>ebp/real-image.png"}` → `DeleteObject ebp/real-image.png`.
- `POST /api/UniContent/SubContent` → 2 deletes.

**Impact:** anyone can wipe every image, audio and PDF in the bucket with a few hundred anonymous requests. The bucket must also not have versioning, or recovery is impossible ([verify bucket versioning — owner]).
**Fix:**
1. Add `auth("Admin")` to all of these routes.
2. Only delete in `catch` if *this request* uploaded the object (e.g. the key was issued by `/media` in the same flow), and never on validation/duplicate errors.
3. Make `getObjectKeyFromUrl` return `""` (no delete) when the URL doesn't start with the CDN base.
4. Restrict the IAM key to `ebp/*` prefixes.
5. Enable S3 versioning.

### SEC-01 — Routes without authentication (Critical)
**PoC T1:** 47 routes were requested with no token. Only 14 returned `401 Token not found`. Reachable without a token (excluding register/login, which are public by design):
- **users:** `GET /users/get/logs`
- **arguments / argTopics / Quizzes / quizImages:** POST, PATCH, DELETE (+ theoryImages PATCH/DELETE)
- **blogs:** POST, PATCH, DELETE (no validation either)
- **QNAPdf:** POST, DELETE · **UniContent & SubContent:** POST, PATCH, DELETE · **system:** create, update, DELETE
- **words:** `translate/create` (spends RapidAPI quota) · **userQuizzes:** `create`

**Impact:** content defacement or deletion; soft-deleting one Argument cascades to all its topics and quizzes; fake announcements/blogs (phishing links in the app); changing system posters/ads/redirect URLs shown in every client app.
**Fix:** `auth("Admin")` on every write. Coordinate with the admin panel first (06_Plan 4.O2).

### SEC-02 — Privilege escalation via self-update (Critical)
**Where:** `user.routes.ts` (`validateRequest` commented out) → `user.service.ts updateSingleUserFromDB` passes the entire body to `findByIdAndUpdate`.
**Exploit:** a logged-in student sends `PATCH /api/users/<ownId>` with `Authorization: <own token>` and body `{"role":"Admin","paymentStatus":"paid","status":"Active"}`. All values pass the enum validators (`runValidators: true`). After re-login, the token carries `role: Admin`, which gives every Admin route: user list with PINs, media upload, delete-all-devices. A student can also overwrite `phone`, `pin`, `isDeleted` and `deviceLogin`.
**Fix:** strict zod schema per role. Student may set only `name, city, email, propileImageUrl`; strip `role` always (or Admin-only with an explicit check).

### SEC-14 — Paid content is public (High, owner to confirm intent)
All GET routes for arguments, argTopics (theory), Quizzes (questions **with answers**), quizImages, UniContent/SubContent (course videos, book, notes, trucchi), the simulation and `/app/query` (whole collections, no pagination) need no token. `paymentStatus`/`status` are enforced only by the client UI. Anyone can scrape the full paid course in minutes.
**Fix (if the content is meant to be paid):** require `auth("Student","Admin")` plus a server-side entitlement check (status `Active`/`Passed` or `paymentStatus: paid`) on premium routes. Keep free previews explicitly public.

### SEC-05 — Public user logs (High)
`GET /api/users/get/logs` has no auth. `userlogs` stores request bodies, query strings, IPs, phones and user agents (it can contain PINs from login bodies). The writer middleware is disabled now, but historical data may exist ([verify collection size — owner]). Combined with SEC-07: `?phone[$ne]=x&clientReqData.req.pin[$exists]=true` reached the DB as real operators (T3).
**Fix:** `auth("Admin")`, or remove the route. Purge or expire old logs.

### SEC-06 — Insecure direct object references (High)
- `GET /courseTimes/:userId`: any student token passes auth (T6 reached the DB, it was not rejected). Reveals any user's subscription dates and also writes status updates.
- `GET /userQuizzes/singlet-user-quiz-statistics/:userId`: same.
- `POST /userQuizzes/create`: **no auth**. `userId` and `isCorrect` come from the body, so anyone can write or alter any student's progress.

**Fix:** use `req.user.userId` unless the role is Admin; require auth on create; compute `isCorrect` server-side from `TopicQuiz.answer`.

### SEC-04 — Plaintext PINs (High)
`users.pin` is stored as a plain number and compared with `!==`. It is returned by login (`remainData` keeps `pin`), `POST /users/getMe`, `GET /users`, and `GET /users/:id`. Any XSS or log leak on a client, or the SEC-02 path to Admin, exposes every PIN.
**Fix:** `select: false` / strip `pin` from all responses now (non-breaking); then bcrypt-hash with migrate-on-login.

### SEC-15 — Vulnerable dependencies (High)
`npm audit --omit=dev`: **34 advisories (3 critical, 5 high, 22 moderate, 4 low).**
| Package | Sev | Relevance here | Fix |
|---|---|---|---|
| mongoose 8.0.3 | critical | Search-injection / sanitizeFilter / prototype-pollution advisories. Direct exposure is limited (no `populate.match`, no `sanitizeFilter`), but the prototype pollution on update casting is reachable through the unvalidated update bodies | latest 8.x (non-major) |
| express 4.18.2 → body-parser, path-to-regexp, qs, send, serve-static, cookie | high | **body-parser urlencoded DoS applies** (`express.urlencoded({extended:true})` on every request); qs array DoS | latest 4.x (non-major) |
| jws (via jsonwebtoken) | high | HMAC verification flaw in the token-verification path | `npm audit fix` (non-major) |
| proxy-addr | critical | Only with `trust proxy` subnets, which aren't set. Low practical risk | via express |
| fast-xml-parser (via AWS SDK) | critical | Parses S3 XML responses. Attacker would need to control S3 responses. Low | update `@aws-sdk/*` |
| zod 3.22.4, node-cron 3 | high/mod | Fix needs a **major** upgrade. node-cron is unused (remove it) | defer / remove |

**Fix:** on a branch, run `npm audit fix` (no `--force`), then tsc and smoke test. Update 04_TRD.md versions first.

### SEC-07 — Query-string operator injection (Medium)
`QueryBuilder.filter()` copies every query key into `find()`. Express's `qs` parser turns `a[$ne]=x` into `{a:{$ne:"x"}}` (T3: `{"phone":{"$ne":"nothing"}}`, `{"title":{"$regex":".*"}}`). Public list endpoints can filter on any field, including fields clients never expose; `fields=` can select any field.
**Fix:** per-module allowlist of filterable/selectable fields; reject keys or values starting with `$`; `mongoose.set('sanitizeFilter', true)`.

### SEC-17 — Resource exhaustion (Medium)
- `searchTerm` goes into `$regex` unescaped (T4: `(a+)+$` reached Mongo), so catastrophic-backtracking patterns can be sent on public routes.
- `limit` is unbounded (T3: `limit: 999999` passed through).
- `/app/query` on 4 collections returns everything with populate-free aggregation, unauthenticated.
- `partCount` (multipart) is unbounded (admin).

**Fix:** escape the regex (or use a text index), cap `limit` (e.g. ≤100), auth + pagination on `/app/query`, cap `partCount` ≤ 10 000.

### SEC-16 — Registration DoS (Medium)
`registerUserIntoDB` refuses registration once **20 users total** were created in the last 24 h. The auth limiter is 5 requests / 15 min per IP, so 4 IPs (or 1 IP over an hour) can register 20 junk accounts and block all real sign-ups for a day, repeatedly. Re-registering a soft-deleted phone also overwrites that user's data.
**Fix:** per-IP/per-device caps instead of a global cap; phone ownership verification (OTP) is a Non-goal today, so log it as an owner decision.

### SEC-18 — Device limit bypass (Medium, business logic)
The device identity is `deviceInfo`, a free string from the client. Sharing one account on unlimited devices only needs the same string, so the 3-device rule (and getMe's device check) protects nothing against a deliberate sharer. Admins have no limit and no second factor.
**Fix:** a server-issued device ID (random, stored on first login, sent back by the client) plus binding to the JWT (`deviceId` claim checked in `auth`).

### SEC-09 — Token lifetime & revocation (Medium)
`JWT_ACCESS_EXPIRES_IN` = 30 days (secret length 64, which is fine). `auth()` never checks the DB, so blocked, deleted or demoted users (and an escalated Admin from SEC-02) keep working tokens for up to 30 days. Only getMe enforces status and device.
**Fix:** in `auth`, load the user (lean, by `_id`) and reject `isDeleted`/`Block`/role mismatch; or add `tokenVersion` to the user and the JWT. Shorter expiry + re-login.

### SEC-10 — Login enumeration & brute force (Medium)
Different messages and codes for an unknown phone (404) vs a wrong PIN (400). The PIN has no length rule (`z.number()`). Brute force is limited only by 5 attempts / 15 min **per IP** (shared with register), with no per-account lockout; `logInAttempt` only counts *successful* logins.
**Fix:** one generic message; per-phone failed-attempt counter with lockout/backoff; enforce PIN length ≥ 6.

### SEC-08 — Error details leaked (Medium)
T5 with `NODE_ENV=production`: the response contained `err` with the full Mongoose CastError (model name, path, value, reason). Duplicate-key errors echo the colliding value. `stack` is null in production but shown if Vercel's `NODE_ENV` is `development` ([verify Vercel env — owner]).
**Fix:** drop `err` outside development; map CastError → 400 "Invalid id".

### SEC-03 — Committed secrets (Medium, private repo)
`.env` was added in `99df3eb` (2025-01-09) and changed in 2 commits. AWS key-id, Mongo connection-string and RapidAPI-key patterns each appear in 2 commits of history. The RapidAPI key is hard-coded in `words.service.ts`. Risk: anyone with present or past repo access (collaborators, CI, leaked clones, deploy integrations) holds production DB and AWS credentials.
**Fix:** move the key to env; untrack `.env`; rotate AWS, Mongo, JWT and RapidAPI secrets (owner); history purge optional while the repo stays private.

### SEC-12 — Rate limiter (Low)
- T8: with the DB unreachable, the limiter logged an error and **allowed** the request (fail-open by design).
- The `api` limiter is unused, and keys on `req.user.id` (doesn't exist).
- The key is the raw `x-forwarded-for` header. On Vercel this is set by the edge ([verify]); elsewhere it is spoofable.
- Each request does a DB write, so the limiter itself adds DB load under attack.

**Fix:** fail closed for the auth limiter only; derive the IP from a trusted source; consider an edge/WAF rate limit on Vercel.

### SEC-11 — Uploads & headers (Low)
T9 with an Admin token: `folderName:"../../site"`, `fileType:"text/html"` → presigned `Key="../../site/<ts>_x.html"`. S3 keys aren't paths, but arbitrary prefixes and HTML/SVG content types served from the CDN domain allow stored XSS on the CDN origin. `fileSize` is client-declared (the presign doesn't bind `ContentLength`). No `helmet` (no HSTS, nosniff, etc.).
**Fix:** allowlist folders and MIME types, sign `ContentLength`, add `helmet()`.

### SEC-19 — Public diagnostics (Low)
`GET /api/status` (memory, rate-limit record count) and `GET /test` are public. `/api/system/status` is broken (route order).
**Fix:** Admin-only or remove.

## Verified OK
- JWT: `alg: none` and "Bearer"-prefixed or garbage tokens are rejected (T7 → 401); role check works for Admin-only routes (T6 `GET /users` → 401); secret length 64.
- Login/register bodies are typed by zod (`phone` string, `pin` number), so no operator injection in the login query.
- Media presign routes require Admin (T1).
- CORS allowlist is explicit (no credentials, no `*`). CORS doesn't protect non-browser clients, though.
- Multi-collection deletes use transactions.

## Recommended order
1. **Today (no client impact):** SEC-13 partial (CDN-prefix check + no delete on validation errors), SEC-02 (whitelist), SEC-04 part 1 (hide pin), SEC-08, SEC-05 (auth on logs).
2. **After 👤 confirms the admin panel sends tokens:** SEC-01, SEC-06.
3. **Owner decisions:** SEC-14 (paywall), SEC-16, SEC-18, PIN hashing, secret rotation, S3 versioning.
4. Dependencies (SEC-15) on a branch with smoke tests; then SEC-07/17/09/10/11/12/19.
