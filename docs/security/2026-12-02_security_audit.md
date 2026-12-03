# Security Re-audit — 2026-12-02 (branch `main` @ `920b2b1`)

**Method:** static read of `src/` and the deployed `dist/` route table, `npm audit --omit=dev`. No requests were sent to production, the DB or AWS.
**Baseline:** `2026-11-13_security_audit.md` (PoCs and long-form details for SEC-01…19). Since then the only code change is one CORS origin, so **every earlier finding is still open**. New this round: SEC-20, SEC-21, SEC-22.

Fix order = the list order. "Client impact" says whether the fix can break a live client.

## P0 — Critical (fix first)
| # | ID | Issue | Where | Attack | Fix | Client impact |
|---|---|---|---|---|---|---|
| 1 | **SEC-20 (new)** | Anyone can get any user's phone + plaintext PIN | `userQuiz.service.ts createUserQuizIntoDB` returns `{ user }` (full lean doc); route has no auth | `POST /api/userQuizzes/create` `[{"userId":"<id>","quizId":"x",...}]` → response contains `pin`, `phone`, `role`, devices. User IDs leak via the public logs endpoint (SEC-05) and are ObjectIds. Leads to login as that user, or as an Admin if the ID is an admin's | Return only `{ quizzesAdded }` (or `.select("-pin")`); then `auth("Student","Admin")` + `userId` from token (4.N6) | Low (check that no client reads `data.user`) |
| 2 | SEC-13 | Anonymous deletion of any S3 object | create/update `catch` blocks in Blogs, QuizImage, UniContent, SubContent, TopicQuizzes + `getObjectKeyFromUrl` | Send an invalid create with `imageUrl` = target key → server deletes it. Can wipe the whole bucket | CDN-prefix check in `getObjectKeyFromUrl`; no S3 delete on validation/duplicate errors; 👤 S3 versioning + scoped IAM | None |
| 3 | SEC-01 | All content writes are unauthenticated | arguments, argTopics, Quizzes, quizImages, blogs, QNAPdf, UniContent/SubContent, system, words | Delete/deface all course content (cascading soft deletes), post phishing blogs, change app posters/redirect links in `system`, burn the RapidAPI quota. If clients render blog `description`/system URLs as HTML/links, this becomes stored XSS that can steal admin tokens | `auth("Admin")` on every write route | Needs 👤4.O2 (admin panel must send `Authorization`) |
| 4 | SEC-02 | Student can make themselves Admin / paid | `PATCH /users/:userId` (validation commented out; whole body goes to `findByIdAndUpdate`) | `{"role":"Admin","paymentStatus":"paid","status":"Active"}` on own ID → full admin (user list with all PINs) | Strict zod whitelist: students may change `name, city, email, propileImageUrl` only | Low |

## P1 — High
| # | ID | Issue | Where | Fix |
|---|---|---|---|---|
| 5 | **SEC-21 (new)** | Takeover of soft-deleted accounts | `registerUserIntoDB`: if the phone exists with `isDeleted`, it updates the old record with the new PIN but keeps `role`, `status`, course times, so a deleted Admin stays Admin and paid time stays. `findByIdAndUpdate` without `new:true` returns the **old** document, so the response contains the old PIN and device list | Reset privileged fields (or refuse and let an admin restore); return the new doc without `pin` |
| 6 | SEC-03 / 4.O1 | Production secrets in git | `.env` tracked (`.gitignore` still doesn't list it); RapidAPI key hard-coded in `words.service.ts` | 👤 rotate Mongo/JWT/AWS/RapidAPI; untrack `.env`; key → env |
| 7 | SEC-05 | Public user logs | `GET /users/get/logs` no auth (+ query operator injection) | `auth("Admin")` or remove; purge old logs |
| 8 | SEC-04 | Plaintext PINs, returned in responses | login, getMe, `GET /users`, `GET /users/:id` | Strip `pin` from responses now; bcrypt + migrate-on-login later |
| 9 | SEC-06 | IDOR | `GET /courseTimes/:userId`, `GET /userQuizzes/singlet-user-quiz-statistics/:userId`, `POST /userQuizzes/create` (body `userId`, client `isCorrect`) | Use `req.user.userId` unless Admin; compute `isCorrect` server-side |
| 10 | SEC-15 | Vulnerable deps: **34 (21 critical, 5 high)**, up from 3 critical | mongoose 8.0.3, express/body-parser/qs/path-to-regexp, jws, fast-xml-parser, zod | `npm audit fix` (no `--force`) on a branch + smoke tests |
| 11 | SEC-09 | 30-day JWT, never re-checked | `auth.ts` | DB check for deleted/blocked/role, or `tokenVersion`; shorter expiry |
| 12 | SEC-14 | Paid content readable without login | all content GETs, `/app/query`, simulation | 👤 decide; then entitlement check server-side |

## P2 — Medium
| # | ID | Issue | Fix |
|---|---|---|---|
| 13 | SEC-10 | Login reveals if a phone exists; no per-account lockout; PIN has no length rule | Generic error, per-phone failed-attempt counter, PIN length rule |
| 14 | SEC-07 | `QueryBuilder.filter()`/`fields()` accept any key and `$` operators | Per-module allowlist; `mongoose.set("sanitizeFilter", true)` |
| 15 | SEC-17 | ReDoS via `searchTerm`, unbounded `limit`, unpaginated `/app/query`, unbounded `partCount` | Escape regex, cap limit ≤100, cap partCount |
| 16 | SEC-08 | Error handler returns raw `err` in production; update errors wrapped as objects | Drop `err` outside dev; map CastError → 400 |
| 17 | SEC-16 | 20 sign-ups/24 h global cap is easy to exhaust (blocks all real users) | Per-IP/device limits |
| 18 | SEC-18 | Device limit uses a client-chosen string | Server-issued device ID in the JWT |

## P3 — Low
| # | ID | Issue | Fix |
|---|---|---|---|
| 19 | SEC-11 | Upload `folderName`/`fileType` unvalidated (HTML/SVG on CDN = XSS); no `helmet` | Allowlists; `helmet()` (needs TRD update) |
| 20 | SEC-12 | Rate limiter fails open; `api` limiter broken; key = raw `x-forwarded-for` | Fail closed for auth; trusted IP source |
| 21 | SEC-19 | Public `/api/status`, `/test` | Admin-only / remove |
| 22 | **SEC-22 (new)** | `localhost` origins allowed by CORS in production; process keeps running after `uncaughtException`; `.env` missing from `.gitignore` | Env-based CORS list; exit on fatal errors; ignore `.env` |

## Verified OK (unchanged)
JWT rejects `alg:none`/garbage; Admin-only routes enforce role; ~~register/login zod schemas strip extra fields (no `role` injection at register)~~ **WRONG, corrected 2026-12-03:** `validateRequest` discards the parsed output, so register accepted `role:"Admin"` (SEC-23, now fixed); media presign routes are Admin-only; CORS has no `*`; deployed `dist/` route table matches `src/`.
