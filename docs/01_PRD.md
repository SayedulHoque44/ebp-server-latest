# 01 — Product Requirements (PRD)

**Status:** Built — **live in production** (Vercel, branch `main`). Documentation written retroactively on 2026-11-12 from the code at commit `42f79a2`.
**Project shape:** **B — Backend only** (REST API). The UI lives in separate repositories (web + mobile apps) that consume this API.

## Assumptions
1. The product is "Easy Bangla Patente" (root route returns `Easy Bangla Patente 🚗!`): exam prep for the Italian driving licence (*patente*) for Bangla speakers. Inferred from the code, not from a brief.
2. The consumers are the origins in the CORS allowlist (`src/app.ts`): `easybanglapatente.com`, `easy-bangla-patente.web.app`, `ebp-next-client.vercel.app`, plus mobile apps identified by `SystemCategory` (`App_Tuhin_*`, `App_Anik_*`). Mobile apps are not restricted by CORS.
3. The admin panel is one of the web clients. Which one it is: [TBD by owner].
4. MongoDB is a replica set (Atlas or similar), because the code uses transactions. Provider and cluster tier: [TBD by owner].
5. `dist/` is committed on purpose. Vercel deploys `dist/server.js` (see `vercel.json`, `README.md`).
6. Modules that are in the code but not mounted (`YTVideo`, `Auth`, `ControlModel`, the `SaveLogsData` middleware, the `deleteOldUserLogs` cron) are **inactive** and documented as such.

## Product overview
A single Express + MongoDB API that serves:
- **Learning content:** Arguments (chapters) → ArgTopics (theory topics) → TopicQuizzes (true/false questions, `V`/`F`), plus QuizImages (figures/signs).
- **Exam simulation:** 30 random quizzes with a fixed per-chapter distribution.
- **Student progress:** answers per quiz, wrong-answer practice, statistics.
- **Accounts:** phone + numeric PIN login, device limit, course-time (subscription period) → account status.
- **Extra content:** Blogs/announcements, Q&A PDFs, "UniContent" collections (Trucchi, CourseVideo, PatenteBook, STDNotes) with SubContent items, an Italian→Bangla word translator, and per-app system config (logos, colours, posters, ads).
- **Media:** presigned S3 upload URLs (served through a CloudFront CDN).

## Core problems
1. Bangla-speaking learners need patente theory and quiz content in an accessible form.
2. Learners need realistic 30-question simulations and practice on the questions they got wrong.
3. The business needs paid access controlled per student (course period, device limit, block).
4. Admins need one backend to manage content and media for several client apps.

## Target personas
| Persona | Who | Needs |
|---|---|---|
| Student | Registered learner (role `Student`) | Log in on limited devices, read theory, take quizzes and simulations, see progress |
| Admin | Staff (role `Admin`) | Manage users, course times, content, media, system config |
| Visitor | Not logged in | Register, browse public content (blogs, PDFs, content lists) |
| Client developer | Web/mobile app maintainers | A stable API contract, incremental sync endpoints (`/app/query`) |

## MVP user stories (all built)
**Student (S)**
- S1 Register with name, phone, city and PIN → account created as `Student`, `Disabled`, `unPaid`.
- S2 Log in with phone + PIN + `deviceInfo` → JWT returned; new device recorded; blocked after the device limit.
- S3 `getMe` with `deviceInfo` → own profile; status synced from course times; fails if the device was removed or the account is blocked.
- S4 Fetch theory, quizzes and images per chapter/topic.
- S5 Get 30 random quizzes (simulation) or random quizzes from chosen topics.
- S6 Submit quiz answers in bulk → progress upserted (`playedCount` incremented).
- S7 See own wrong-answer practice set (≤30) and statistics.

**Admin (A)**
- A1 List/search/paginate users; update a user (status, payment, devices); soft-delete a user.
- A2 Create/delete course times for a user → status becomes `ONGOING`/`UPCOMING`/`ENDED`/`INVALID`.
- A3 Log out all devices for all users (`/users/device/deleteDevices`).
- A4 CRUD Arguments, ArgTopics (incl. theory images), TopicQuizzes, QuizImages, Blogs, QNAPdf, UniContent/SubContent, SystemInfo.
- A5 Get presigned S3 URLs (single upload or multipart up to a declared 400 MB).

**Client developer (C)**
- C1 Pull changed records via `GET /<module>/app/query?updatedAtGte=&updatedAtLte=&getIds=`.
- C2 Get a uniform envelope `{ success, message, data }` and an error format (see 03_UI_Spec.md).

## Success metrics
| Metric | Target |
|---|---|
| API availability | [TBD by owner] |
| p95 latency of `/api/Quizzes/random/thirty-quizzes` | [TBD by owner] |
| Login failures caused by server errors | [TBD by owner] |
| Open security gaps (SEC-xx in 04_TRD.md) | 0 critical and 0 high |

## Out of scope / Non-goals (do not build without editing this file first)
1. No server-rendered UI or admin panel in this repo.
2. No payment gateway. `paymentStatus` is set manually by an admin.
3. No email/SMS/push notifications.
4. No new auth method (OAuth, OTP, refresh tokens) unless this file is updated first.
5. No re-enabling of the inactive modules (YTVideo, Auth stub, user logs, cron) without a plan step.
6. No changes to the database provider, framework or deployment target (see 04_TRD.md locked stack).
7. No destructive data migrations, bulk updates or deletes on the production DB without the owner's explicit approval.
8. No change to the response envelope or route paths. Live clients depend on them; any change must stay backward-compatible.
