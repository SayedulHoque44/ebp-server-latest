# Security Fix Tracker

Work top to bottom, one item per session. Tick `[x]` when the fix is done and `npx tsc --noEmit` passes, then add the date.
Full details (where, attack, fix): [2026-12-02_security_audit.md](2026-12-02_security_audit.md) · Plan steps: [../06_Plan.md](../06_Plan.md)
👤 = owner decision/action needed first · ✅ safe = no client impact expected

## 🔴 P0 — Critical
- [x] **#1 SEC-20** — `POST /userQuizzes/create` leaks any user's phone + PIN (no auth, returns full user). ✅ safe part: stop returning `user`. Files: `src/app/modules/UserQuizzes/userQuiz.service.ts`, `userQuiz.routes.ts` · Plan 4.N29
- [ Ok For now ] **#2 SEC-13** — Anonymous S3 file deletion via failed create/update. ✅ safe. Files: `src/app/utils/globalUtilsFn.ts` + `catch` blocks in Blogs, QuizImage, UniContent, SubContent, TopicQuizzes services · Plan 4.N21 · 👤 enable S3 versioning (4.O9)
  - ⏸ **Deferred by owner 2026-12-02 until after #3.** Client depends on the `catch` cleanup (it uploads to S3 first, then calls create/update; no client-side delete). Agreed plan when resumed: (1) `getObjectKeyFromUrl` only for URLs starting with the CDN base, (2) `deleteS3Object` no-op on empty key, (3) `catch` deletes only via a `deleteFailedUpload` helper = CDN URL + key timestamp ≤ 2 h old + URL not used by any record, (4) on update delete the previous file only if the URL changed. Remaining after #3 (admin-only): key-mapping bug, figure double-submit deletes the in-use image, update `catch` can delete the new file
- [x] **#3 SEC-01** — Content write routes have no auth (arguments, argTopics, Quizzes, quizImages, blogs, QNAPdf, UniContent/SubContent, system, words). 👤 confirm admin panel sends `Authorization` (4.O2) · Plan 4.N5
- [x] **#4 SEC-02** — Student can make self Admin via `PATCH /users/:userId`. ✅ safe. Files: `src/app/modules/User/user.routes.ts`, `user.validation.ts`, `user.service.ts` · Plan 4.N4

## 🟠 P1 — High
- [x] **#0 SEC-23 (found 2026-12-03, Critical)** — Anyone could register as Admin: `POST /users/register` with `role:"Admin"` (raw body reached `userModel.create`). Fixed: only `name/phone/city/pin` used · Plan 4.N32a. Follow-up: same raw-body pattern on other routes · Plan 4.N32
- [x] **#5 SEC-21** — Re-registering a soft-deleted phone takes over the account (keeps role/course time) and returns the old PIN. ✅ safe. File: `user.service.ts registerUserIntoDB` · Plan 4.N30
- [ Repo is Private] **#6 SEC-03** — Secrets in git; `.env` not in `.gitignore`; RapidAPI key hard-coded. 👤 rotate secrets (4.O1), untrack `.env` (4.O4) · Plan 4.N1, 4.N7
- [x] **#7 SEC-05** — `GET /users/get/logs` is public. ✅ safe (if no client uses it). File: `user.routes.ts` · Plan 4.N6
- [x] **#8 SEC-04 part 1** — PINs returned in API responses · Plan 4.N8 (done 2026-12-03, see Done log)
- [ No need ] **#8b SEC-04 part 2** — Hash PINs (bcrypt, migrate on login). Admin PIN view must then go (hashes can't be shown) → admins only set new PINs · 👤 4.O3 · Plan 4.N16
- [ Not big issue ] **#9 SEC-06** — IDOR: courseTimes/:userId, quiz statistics/:userId, userQuizzes create body `userId` + client `isCorrect` · Plan 4.N6, 4.N24
- [x] **#10 SEC-15** — 34 vulnerable deps (21 critical). `npm audit fix` on a branch · Plan 4.N22 (done 2026-12-03; zod 4 left → 4.N33)
- [x] **#11 SEC-09** — 30-day JWT never re-checked (blocked/deleted users keep access) · Plan 4.N15 (part A done 2026-12-03; part B device-bound tokens → 4.N35)
- [ ] **#12 SEC-14** — Paid content public. 👤 decide (4.O8) · Plan 4.N26

## 🟡 P2 — Medium
- [ ] **#13 SEC-10** — Login enumeration, no per-account lockout, no PIN length rule · Plan 4.N17
- [ ] **#14 SEC-07** — Query-string operator injection / any-field select in `QueryBuilder` · Plan 4.N10
- [ ] **#15 SEC-17** — ReDoS `searchTerm`, unbounded `limit`, `/app/query`, `partCount` · Plan 4.N23
- [ ] **#16 SEC-08** — Raw `err` returned in production errors · Plan 4.N9
- [ ] **#17 SEC-16** — Global 20/day registration cap DoS. 👤 4.O8 · Plan 4.N28
- [ ] **#18 SEC-18** — Device limit bypass (client-chosen device string). 👤 4.O8 · Plan 4.N27

## 🟢 P3 — Low
- [ ] **#19 SEC-11** — Upload folder/type allowlist, `helmet` · Plan 4.N17
- [ ] **#20 SEC-12** — Rate limiter fail-open, broken `api` limiter, raw `x-forwarded-for` key · Plan 4.N17
- [ ] **#21 SEC-19** — Public `/api/status`, `/test` · Plan 4.N25
- [ ] **#22 SEC-22** — `localhost` CORS in prod, no exit on `uncaughtException`, `.env` in `.gitignore` · Plan 4.N31

## Done log
<!-- YYYY-MM-DD — #N SEC-xx — what changed (files) -->
- 2026-12-02 — #1 SEC-20 — `POST /userQuizzes/create`: added `auth("Admin","Student")`; `userId` from JWT (body `userId` optional + ignored); only `quizId/givenAnswer/isCorrect` saved; response is `{ quizzesAdded }` (no user doc/PIN). Files: `userQuiz.routes.ts`, `userQuiz.controller.ts`, `userQuiz.service.ts`, `userQuiz.validation.ts`. tsc ✅. **Not deployed yet.** Also covers part of #9 (SEC-06).
- 2026-12-02 — #3 SEC-01 — `auth("Admin")` added (first middleware) to every content write route: arguments, argTopics (+ theoryImages PATCH/DELETE), Quizzes, quizImages, blogs, QNAPdf, UniContent + SubContent, system create/update/delete. Reads and POST-reads (`argTopics/get-by-argIds`, `Quizzes/random/by-topics-ids`) stay public. `words/translate/create` left public (owner). Web client verified: all callers are admin-only UI. tsc ✅. **Not deployed yet.** Now resume #2 (deferred).
- 2026-12-03 — #4 SEC-02 — `PATCH /users/:userId`: controller validates by token role with strict zod schemas (`user.validation.ts`: `studentUpdateUserBody` = name/email/city/pin(4–6 digits)/propileImageUrl; `adminUpdateUserBody` = + phone/group/note/paymantNote/paymentStatus/status/isDeleted/deviceLogin). `role` blocked for everyone. Unknown/forbidden fields → 400. Student self-check by `userId` instead of phone. Files: `user.validation.ts`, `user.controllers.ts`, `user.service.ts`, `user.routes.ts` (comment). tsc ✅, schemas tested offline. **Not deployed yet.**
- 2026-12-03 — #7 SEC-05 — `GET /users/get/logs` → `auth("Admin")` in `user.routes.ts`. No web-client caller. tsc ✅. **Not deployed yet.** Optional later (👤): delete or TTL-expire old `userlogs` records.
- 2026-12-03 — #0 SEC-23 + #5 SEC-21 — register: controller passes only `name/phone/city/pin`, service builds the record from them (role/status/paymentStatus/group = model defaults). Deleted phone → 400 "This phone number is already used. Please contact Nazmul Islam to recover your account." (admin restores). Files: `user.controllers.ts`, `user.service.ts`. tsc ✅, offline check: body with `role:"Admin"` → saved as Student/unPaid/Disabled. **Not deployed yet.**
- 2026-12-03 — (owner request, hardening for #5) User soft delete also sets `status=Disabled`, `role=Student`, `logInAttempt=0`. File: `user.service.ts deleteSingleUserFromDB`. tsc ✅. **Not deployed yet.**
- 2026-12-03 — #8 SEC-04 part 1 — Server: `pin` `select:false` (`user.model.ts`); login `.select("+pin")` for the compare; register response strips `pin`; `GET /users/:id` adds `pin` only for Admin callers; new `PATCH /users/:userId/pin` (`user.routes/controllers/service/validation.ts`): own change needs `currentPin` (server-checked) + `pin` limiter 5/15 min/IP (`CreateRateLimiter.ts`, keys now `<type>:<ip>`), Admin can set anyone's PIN; target's `deviceLogin` cleared → re-login. `pin` removed from profile-update schemas. Client (`ebp_next_client`): new Security section (`PinResetForm.tsx` rewritten, `Propile.tsx`), PIN logic removed from `useProfileForm.ts`/`ModernUpdateUser.tsx`, API/hook/types added. tsc ✅ (both), eslint ✅ (client files). **Deploy server + client together. Not deployed yet.**
- 2026-12-03 — #10 SEC-15 — `npm audit fix` (no `--force`, same major versions): express 4.22.3, mongoose 8.24.12, @aws-sdk 3.1184.0, jws 3.2.3, zod 3.25.76; minimums raised in `package.json`; unused `node-cron` removed (+ dead cron function in `utils.ts`). 44 → 1 advisory (zod, needs v4 → 4.N33). tsc ✅; no-DB smoke test identical old vs new; S3 presign/JWT/Mongoose checks ✅. Files: `package.json`, `package-lock.json`, `src/app/utils/utils.ts`, `src/app.ts` (comment). **Not deployed yet.**
- 2026-12-03 — #11 SEC-09 part A — `auth()` (`src/middlewares/auth.ts`) loads `role status isDeleted` by `userId` on every request: deleted/missing → 401 "user not found!", Block → 401 "You Have Been Blocked!", role taken from the DB (demoted/deleted Admin loses Admin access immediately). DB error → 500 (not a false logout). tsc ✅, 14 offline cases ✅. No client change. **Not deployed yet.** Part B (device-bound tokens) → 4.N35.
