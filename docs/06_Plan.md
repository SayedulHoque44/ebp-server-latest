# 06 — Plan

## Rules
1. Work top to bottom. A step starts only when its dependencies are `[x]`.
2. One step at a time. Tick `[ ]` → `[x]` only after the quality gates pass (04_TRD.md §9), then add a dated Changelog line.
3. New work discovered → add a new unchecked step in the right phase. Respect the Non-goals (01_PRD.md).
4. Steps marked 👤 are owner actions. The agent must not do them.
5. **Production system:** every behaviour change must stay backward-compatible with the live clients, or be paired with a 👤 client-coordination step. Never run write requests, scripts or index builds against the production DB without the owner's explicit OK.

**Legend:** `[x]` done · `[ ]` todo · 👤 owner action · (dep: x.y) dependency · SEC-xx → 04_TRD.md §8

## Phase 1 — Foundation: data & auth (built)
- [x] 1.1 Express + TypeScript project, config from `.env` (`src/app/config`)
- [x] 1.2 MongoDB connection (`src/server.ts`), Mongoose models for all collections (05_Schema.md)
- [x] 1.3 User model, register, login (phone + PIN), JWT `auth(roles)` middleware
- [x] 1.4 Device-limit login (max 3 for non-admins) and getMe device check
- [x] 1.5 Error handling: `AppError`, zod/mongoose/duplicate mappers, global handler, 404
- [x] 1.6 Mongo-backed rate limiter (global 1000/15 min, auth 5/15 min) with TTL collection

## Phase 2 — Core logic: services (built)
- [x] 2.1 Course times and status computation; student status sync on getMe
- [x] 2.2 Arguments / ArgTopics / TopicQuizzes / QuizImages CRUD with soft-delete cascades (transactions)
- [x] 2.3 Exam simulation (30 quizzes, fixed distribution) and random quizzes by topics
- [x] 2.4 User quiz progress (bulk upsert), wrong-answer practice, statistics
- [x] 2.5 Blogs, QNAPdf, UniContent/SubContent, SystemInfo, translation (RapidAPI)
- [x] 2.6 S3 presigned uploads (single + multipart), S3 cleanup on delete/replace (aws-sdk v3)
- [x] 2.7 Admin "logout all devices" with status re-sync

## Phase 3 — Public interface: REST API (built)
- [x] 3.1 `/api/*` routes for all modules (04_TRD.md §5), uniform envelope (03_UI_Spec.md)
- [x] 3.2 Mobile incremental sync endpoints `/app/query` (updatedAt range, getIds)
- [x] 3.3 CORS allowlist for the web clients
- [x] 3.4 Vercel deploy from committed `dist/`

## Phase 4 — Edge cases, tests & launch

### Verified
- [x] 4.V1 `npx tsc --noEmit` passes (2026-11-12)
- [x] 4.V2 Context docs created: `docs/01–06`, `CLAUDE.md`, `.cursorrules` (2026-11-12)

### Next steps (ordered by risk; each is one session)
- [ ] 4.N1 Add `.env.example` with variable names only (04_TRD.md §7)
- [ ] 4.N2 Fix lint crash: in `.eslintrc.json` turn off core `no-unused-vars` and enable `@typescript-eslint/no-unused-vars`; record the baseline warning count
- [ ] 4.N3 Add a minimal test harness (choose the lib → update 04_TRD.md first) using an **in-memory/local DB only**, plus smoke tests for login, getMe, simulation (dep: 4.N2)
- [x] 4.N4 SEC-02: `PATCH /users/:userId` validated in the controller by role with strict zod schemas (student: `name/email/city/pin/propileImageUrl`; admin: + `phone/group/note/paymantNote/paymentStatus/status/isDeleted/deviceLogin`; `role` not updatable by anyone, owner decision). Self-check now by `userId` (was phone). Extra fields → 400. Web client checked; mobile app has no profile edit (owner). Deploy pending 👤4.O7
- [x] 4.N5 SEC-01: added `auth("Admin")` to all content/system write routes (arguments, argTopics incl. theoryImages, Quizzes, quizImages, blogs, QNAPdf, UniContent/SubContent, system create/update/delete). Web client checked: all callers are admin-only UI and send `Authorization`. `words/translate/create` left public by owner. Deploy pending 👤4.O7
- [ ] 4.N6 SEC-05/06: ~~auth on `/users/get/logs` (Admin)~~ done 2026-12-03; ownership checks on `GET /courseTimes/:userId` and stats (dep: 👤4.O2). (`POST /userQuizzes/create` part done in 4.N29)
- [ ] 4.N7 SEC-03: move the RapidAPI key to env (`RAPIDAPI_KEY`), update config, 04_TRD.md §7 and `.env.example` (dep: 4.N1, 👤4.O1)
- [x] 4.N8 SEC-04 (done 2026-12-03: `pin` select:false, Admin-only on `GET /users/:id`, new `PATCH /users/:id/pin` with server-side current-PIN check; web client updated): stop returning `pin` in every user response (select `-pin`), backward-compatible. ⚠ The web profile form checks "Current PIN" in the browser against `user.pin` (`ebp_next_client/components/features/Propile/hooks/useProfileForm.ts`), so first add a server-side `currentPin` check for student PIN changes + matching client change (👤 client coordination)
- [ ] 4.N9 SEC-08: return `err` and `stack` only in development
- [ ] 4.N10 SEC-07: restrict `QueryBuilder.filter()` to allowlisted fields per module and reject `$` operators
- [ ] 4.N11 Data-loss bug: `createQuizImageIntoDB` must not delete the S3 object when the failure is a duplicate check
- [ ] 4.N12 Fix the `/system/status` route order (declare it before `/:systemId`)
- [ ] 4.N13 Simulation: sort arguments deterministically (e.g. by `createdAt`) before index selection. Confirm the intended order with 👤 first
- [ ] 4.N14 QuizImage delete: refuse (or warn) when the image is still referenced (use `getQuizImageMetaById`)
- [x] 4.N15 SEC-09 (part A): `auth` rejects deleted/blocked/missing users and uses the DB role (1 `_id` lookup per request). 👤 Watch the response times after deploy
- [ ] 4.N35 SEC-09 (part B): put `deviceInfo` in the JWT at login and require it to still be in `deviceLogin` in `auth`, so PIN change / device removal / "log out all devices" end sessions on every API. 👤 decide on old tokens without `deviceInfo` (force one re-login vs let them expire)
- [ ] 4.N16 SEC-04 (part 2): hash PINs (needs a lib → 04_TRD.md first) with a lazy migrate-on-login strategy (dep: 4.N8, 👤4.O3)
- [ ] 4.N17 SEC-10/11/12: generic login error, PIN format rule, helmet, upload `folderName`/`fileType` allowlist, fix the `api` limiter key
- [ ] 4.N18 Indexes: `userquizzes {userId:1, quizId:1}` (unique?) and `coursetimes {userId:1}`. Build plan approved by 👤 (production index build)
- [ ] 4.N19 Cleanup: delete stale `dist/` files and unused deps (`express-fileupload`, `serverless-*`, `https`) after 👤 confirms nothing uses them
- [ ] 4.N20 Fix `deviceLogin.createdAt` default (`Date.now` instead of `new Date()`)
- [ ] 4.N21 SEC-13 (do first, no client impact): `getObjectKeyFromUrl` returns `""` unless the URL starts with the CDN base; remove S3 deletes from create/update `catch` blocks on validation/duplicate/not-found errors (subsumes 4.N11)
- [x] 4.N22 SEC-15: `npm audit fix` (no `--force`) + minimum versions raised in `package.json`; unused `node-cron` removed. tsc + no-DB smoke test, identical to the old versions (2026-12-03)
- [ ] 4.N33 SEC-15 (rest): migrate zod 3 → 4 (all `*.validation.ts` + error handler), then clear the last audit advisory
- [ ] 4.N34 Malformed JSON body returns 500 "Something went wrong" (pre-existing); map body-parser `SyntaxError` (status 400) to a 400 in `globalErrorHandler`
- [ ] 4.N23 SEC-17: escape `searchTerm` regex, cap `limit` ≤ 100, cap multipart `partCount`
- [ ] 4.N24 SEC-06 (part 2): compute `isCorrect` server-side in `POST /userQuizzes/create`
- [ ] 4.N25 SEC-19: make `/api/status` Admin-only, remove `/test`
- [ ] 4.N26 SEC-14: server-side entitlement on premium content routes (dep: 👤4.O8)
- [ ] 4.N27 SEC-18: server-issued device ID bound to the JWT (dep: 👤4.O8)
- [ ] 4.N28 SEC-16: replace the global registration cap with per-IP/device limits (dep: 👤4.O8)
- [x] 4.N29 SEC-20: `POST /userQuizzes/create` now requires `auth("Admin","Student")`, takes `userId` from the JWT, whitelists saved fields and returns only `{ quizzesAdded }` (owner confirmed web + app send `Authorization`; web client doesn't read the response). Deploy pending 👤4.O7
- [x] 4.N30 SEC-21: re-register of a soft-deleted phone is refused (400, "contact Nazmul Islam to recover"); admin restores via the existing restore button (owner decision 2026-12-03)
- [x] 4.N32a SEC-23: register builds the user from `name/phone/city/pin` only (was raw `req.body` → anyone could register as Admin)
- [ ] 4.N32 SEC-23 (part 2): `validateRequest` discards zod's parsed output, so every route passes the raw `req.body` on. Audit each route that uses `validateRequest` + `req.body` for extra-field injection; then either whitelist in the controller or make `validateRequest` assign the parsed body (check each schema lists every field the clients send first)
- [ ] 4.N31 SEC-22: add `.env` to `.gitignore` (with 👤4.O4); drop `localhost` CORS origins when `NODE_ENV=production`; exit after `uncaughtException`

### Launch / owner actions 👤
- [ ] 👤 4.O1 Rotate every committed secret (Mongo password, JWT secret, AWS keys, RapidAPI key) and update the Vercel env. Note: rotating the JWT secret logs out all users
- [ ] 👤 4.O2 Confirm which client apps call which endpoints, and that they send `Authorization` on admin/content writes (blocks 4.N4–4.N6)
- [ ] 👤 4.O3 Decide on PIN hashing and the migration approach
- [ ] 👤 4.O4 Untrack `.env` (`git rm --cached .env`, add it to `.gitignore`), and decide whether to purge it from git history
- [ ] 👤 4.O5 Provide a non-production MongoDB for local dev/tests and point the local `.env` at it
- [ ] 👤 4.O6 Fill in the [TBD by owner] items in 01_PRD.md (metrics, admin client) and 04_TRD.md (Vercel Node version)
- [ ] 👤 4.O8 Decide: should premium content require login (SEC-14)? Device-ID binding (SEC-18)? Registration cap policy (SEC-16)?
- [ ] 👤 4.O9 Enable S3 bucket versioning and scope the IAM key to the needed prefixes (SEC-13 recovery/defence)
- [ ] 👤 4.O7 Each deploy: merge to `main`, `npm run build`, commit `dist/`, push, then smoke-test production

## Changelog
- 2026-11-12 — Created the 6-doc context architecture plus `CLAUDE.md` and `.cursorrules` from the code at `42f79a2`. Marked Phases 1–3 as built. Logged security gaps SEC-01…SEC-12 and Phase 4 steps. No code changed.
- 2026-11-13 — Security audit (static + sandboxed dynamic test with no DB and no real AWS, + npm audit): `docs/security/2026-11-13_security_audit.md`. Added SEC-13…19, downgraded SEC-03 (private repo), added steps 4.N21–4.N28 and 👤4.O8–4.O9. No code changed.
- 2026-12-02 — Security re-audit at `920b2b1` (static only, no DB/network calls): `docs/security/2026-12-02_security_audit.md`. All SEC-01…19 still open. New: SEC-20 (Critical, PIN leak via `userQuizzes/create`), SEC-21 (High, soft-deleted account takeover), SEC-22 (Low). npm audit critical count rose 3 → 21. Added 4.N29–4.N31. No code changed.
- 2026-12-02 — Fixed SEC-20 (4.N29) in `src/app/modules/UserQuizzes/` (routes, controller, service, validation). `tsc` passes. Not built or deployed; owner handles git/deploy.
- 2026-12-02 — #2 SEC-13 (4.N21) deferred by owner until after #3; agreed plan recorded in `docs/security/FIX_TRACKER.md`.
- 2026-12-02 — Fixed SEC-01 (4.N5): `auth("Admin")` on 25 content/system write routes in 8 `*.routes.ts` files. `tsc` passes. Not deployed.
- 2026-12-03 — Fixed SEC-02 (4.N4) in `src/app/modules/User/` (validation, controllers, service, routes comment). Schemas tested offline against 12 sample bodies; `tsc` passes. Not deployed. Noted the client-side current-PIN dependency under 4.N8.
- 2026-12-03 — Fixed SEC-05: `GET /users/get/logs` now `auth("Admin")` (`user.routes.ts`). No client uses it. `tsc` passes. Not deployed. Still open: purge/expire old `userlogs` data (👤 decision).
- 2026-12-03 — Found + fixed SEC-23 (Critical): self-registration as Admin via extra body fields (verified offline with the real model: `role:"Admin"` was kept). Fixed SEC-21 by refusing re-registration of deleted phones. Files: `user.controllers.ts`, `user.service.ts`. `tsc` passes; whitelist re-verified offline. Not deployed. Corrected the wrong "register strips extra fields" claim in both audit files. Added 4.N32.
- 2026-12-03 — User delete now also resets `status=Disabled`, `role=Student`, `logInAttempt=0` (plus existing `isDeleted/unPaid/deviceLogin=[]`), owner request. `user.service.ts deleteSingleUserFromDB`. `tsc` passes. Not deployed.
- 2026-12-03 — SEC-04 part 1: `pin` hidden by default (`select:false`); login loads it only to compare; register/getMe/list/update responses have no `pin`; `GET /users/:id` includes it only for Admin. New `PATCH /users/:userId/pin` (own: currentPin + 5/15 min limiter; Admin: any user) clears the target's devices → re-login. `pin` removed from the profile-update schemas. Rate limiter keys now `<type>:<ip>` (global unchanged). Web client (`ebp_next_client`) updated in the same change: new Security section. **Deploy server + client together.** tsc ✅ both repos.
- 2026-12-03 — SEC-15 (4.N22): `npm audit fix` without `--force` → express 4.18.2→4.22.3, mongoose 8.0.3→8.24.12, @aws-sdk 3.810→3.1184, jws 3.2.2→3.2.3, zod 3.22.4→3.25.76; `package.json` minimums raised; unused `node-cron`/`@types/node-cron` removed (dead `deleteOldUserLogs` deleted from `src/app/utils/utils.ts`; `utils.js` is never imported in `dist/` either). Audit 44 → 1 (zod, needs v4: 4.N33). Checks: tsc ✅; compiled app with no DB, same 9 HTTP checks against old vs new deps → identical; S3 presigned URL params identical; JWT and Mongoose offline checks ✅. Found 4.N34. Not deployed.
- 2026-12-03 — SEC-09 part A (4.N15): `src/middlewares/auth.ts` now re-checks the user in the DB on every request (deleted/missing → 401, `Block` → 401, role from DB); the DB lookup is outside the JWT try/catch so a DB outage is 500, not 401. `req.user.role` is now the DB role. No client change; nobody is logged out. tsc ✅; 14 offline cases (stubbed DB, dummy secret) ✅. Added 4.N35 (part B). Not deployed.
