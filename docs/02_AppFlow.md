# 02 — App Flow (request & processing flows)

Shape B (backend only): this file describes request flows, not screens. All paths are prefixed with `/api` unless noted. The endpoint list is in 04_TRD.md §Interfaces.

## 1. Global request pipeline (`src/app.ts`)
```
request
  → express.urlencoded / express.json (default 100kb limit)
  → cors(allowlist)                       # browsers only
  → ConfigLimiter.global (1000 req / 15 min per x-forwarded-for|ip)  → 429 envelope
  → router "/api/<module>"  → [rateLimiter.auth] → [auth(roles)] → [validateRequest(zod)] → controller → service → Mongo/S3
  → globalErrorHandler (any thrown error → error envelope)
  → notFoundHandler (404 envelope)
Non-API: GET "/" → text  ·  GET "/test" → text  ·  GET "/api/status" → memory + rate-limit record count
```
- `validateRequest` checks `{ body }` only. It does **not** strip unknown keys or replace `req.body`.
- `auth(...roles)`: reads the raw `Authorization` header (**no `Bearer` prefix**), runs `jwt.verify` (fail → 401), then loads the user by `userId` (SEC-09): missing/`isDeleted` → 401 "user not found!", `status: Block` → 401 "You Have Been Blocked!". Checks the **DB role** (not the token role), then sets `req.user = { userId, phone, role(DB) }`. A DB error is a 500, not a 401.

## 2. Register — `POST /users/register`
```
auth limiter (5 / 15 min per IP, counter shared with login)
→ zod {name, phone, city, pin:number}
→ strip spaces from phone
→ only {name, phone, city, pin} are used (anything else in the body is ignored; SEC-23)
→ phone exists?  ── yes & isDeleted → 400 "This phone number is already used. Please contact Nazmul Islam to recover your account." (admin restores via PATCH isDeleted:false; SEC-21)
                 └─ yes & active   → 400 "<phone> is already exits!"
→ count users created in the last 24h ≥ 20 → 400 "Registration limit exceeded…"   (GLOBAL cap, all users)
→ create (role Student, status Disabled, paymentStatus unPaid, group Free) → 201
response: user minus paymentStatus/paymantNote, plus student = (paymentStatus==="paid")
```

## 3. Login — `POST /users/login`
```
auth limiter → zod {phone, pin:number, deviceInfo}
→ user {phone, isDeleted:false}? no → 404 (Bangla message)
→ pin === user.pin? no → 400 (Bangla message)
→ status === "Block" → 400
→ role !== Admin AND devices exist:
      deviceInfo already known → ok
      unknown & devices.length ≥ 3 → 400 "max device" (message says 1, code allows 3)
      unknown & < 3 → $addToSet deviceLogin {deviceInfo, systemId(x-system-id), userIp(x-forwarded-for)}
  else (Admin or no devices) → $addToSet deviceLogin
→ sign JWT {userId, phone, role}, expiresIn JWT_ACCESS_EXPIRES_IN
→ logInAttempt += 1 → 200 { token, user (minus paymentStatus/paymantNote, + student) }
```

## 4. Session check — `POST /users/getMe` (web) and `POST /users/app/getMe` (app)
```
auth(Admin|Student) → zod {deviceInfo}
→ user {phone (from JWT), deviceLogin contains deviceInfo, isDeleted:false}? no → 401   ← acts as device-level revocation
→ status Block → 401
→ Admin → return
→ Passed → refresh course times → return
→ Student → refresh course-time statuses → target = any ONGOING ? "Active" : "Disabled" → update if different → return
/getMe returns the user document without `pin` (SEC-04, `select:false`), incl. paymentStatus. /app/getMe strips paymentStatus/paymantNote and adds `student`.

**Change PIN — `PATCH /users/:userId/pin {currentPin?, newPin}`** (auth S/A): self → `pin` limiter 5/15 min/IP → zod (`newPin` 4–6 digits, no leading 0, no 4+ repeats; strict) → not self and not Admin → 401 → user not found/deleted → 404 → self: `currentPin` missing → 400, wrong → 400 "Current PIN is incorrect" → `newPin` = current → 400 → set `pin`, `deviceLogin=[]` → 200 `{reLoginRequired: isSelf}`. Every session of that user then fails getMe (401) and must log in with the new PIN.
```
Session gate state machine (as enforced by clients via getMe):
```
[no token] --login ok--> [token+device] --getMe ok--> [active]
[active] --admin removes device / deleteDevices / user soft-deleted / Block--> getMe 401 --> [no token]
[active] --JWT expires--> any auth route 401 --> [no token]
Note: removing a device does NOT invalidate the JWT on other auth routes; only getMe checks the device.
```

## 5. Course time → account status
- `POST /courseTimes` (Admin): status = `checkCourseTimeStatus(start,end)`: ended → `ENDED`; start < now < end → `ONGOING`; start > now → `UPCOMING`; else `INVALID`.
- `GET /courseTimes/:userId` and every getMe recompute non-ENDED statuses and persist the changes.
- User `status` is synced only on getMe and `PATCH /users/device/deleteDevices`. `Passed`/`Block` are never auto-changed.

## 6. Quiz flows
- **Simulation** `GET /Quizzes/random/thirty-quizzes`: load non-deleted arguments in natural order (no sort). Need ≥25, else 400. Take 2 random quizzes from the arguments at index 4, 11, 12, 16, 21 and 1 from each other argument, then populate ArgTopic (+ theory images) and image, then Fisher-Yates shuffle. Any argument without enough quizzes → 400.
- **By topics** `POST /Quizzes/random/by-topics-ids {topicsIds[]}` → `$sample` 30 non-deleted quizzes.
- **Submit progress** `POST /userQuizzes/create [ {quizId,givenAnswer,isCorrect,userId?} ]` (auth Student/Admin): `userId` comes from the JWT (a body `userId` is accepted but ignored); only `quizId/givenAnswer/isCorrect` are saved; user must exist, invalid/unknown quizIds are dropped, then bulk upsert by (userId, quizId), `playedCount += 1`. Response `data = { quizzesAdded }` (the user document is no longer returned). `isCorrect` is still trusted from the client (4.N24).
- **Wrong-answer practice** `GET /userQuizzes/random-played-quizzes` → sample 30 wrong answers for `req.user.userId` → populate → shuffle.
- **Stats** `GET /userQuizzes/singlet-user-quiz-statistics/:userId` → totals (total, correct, incorrect, played, remaining).

## 7. Content CRUD & cascades
| Action | Effect |
|---|---|
| DELETE Argument | Soft-delete Argument + its ArgTopics + TopicQuizzes (one transaction) |
| DELETE ArgTopic | Soft-delete ArgTopic + its TopicQuizzes (transaction) |
| DELETE TopicQuiz | Soft-delete quiz; **hard-delete** its `authorAudio` S3 object |
| DELETE QuizImage | Hard delete + S3 object. **No reference check** (refs from Argument/ArgTopic/TopicQuiz can dangle) |
| DELETE UniContent | Blocked if SubContent exists; else hard delete + S3 image |
| DELETE SubContent / Blog | Hard delete + S3 `imageUrl`/`url` |
| DELETE QNAPdf / courseTime / SystemInfo | Hard delete |
| DELETE User | Soft delete + access reset: `isDeleted=true`, `paymentStatus=unPaid`, `status=Disabled`, `role=Student` (admins demoted), `deviceLogin=[]`, `logInAttempt=0`. Course times/progress are kept. Restore (admin `PATCH isDeleted:false`) gives a plain Student; admin re-sets payment/status (status also re-syncs from course times on getMe); re-making an Admin needs a direct DB change |
| Create/update fails (Blog, QuizImage, TopicQuiz, UniContent, SubContent) | The uploaded S3 object named in the payload is deleted (compensation) |
| Update with new media URL (TopicQuiz audio, SubContent image/url) | The previous S3 object is deleted |

List endpoints do **not** filter `isDeleted` automatically. Clients pass `?isDeleted=false`.

## 8. Media upload (Admin)
```
small:  POST /media/uplode-small-file {fileName,fileType,fileSize,folderName?} → presigned PUT (300 s) + Key
large:  POST /media/upload/multipart/start {…,partCount} → UploadId + presigned part URLs (3600 s)
        client PUTs parts → POST /media/uplode-BigFile/complete {uploadId, parts[{ETag,PartNumber}], Key} → fileUrl
then:   client saves the CDN URL in a content record (e.g. QuizImage.imageUrl)
```
`fileSize ≤ 400 MB` is checked against the client-declared value only.

## 9. Translation — `POST /words/translate/create`
Only `it → bn`. Cache lookup in `translationwords` → else call RapidAPI Deep Translate → store → return. Upstream failure → 400/502.

## 10. Mobile incremental sync — `GET /<arguments|argTopics|quizImages|Quizzes>/app/query`
`updatedAtGte`/`updatedAtLte` → `$match` on `updatedAt`. `getIds` → returns an array of `_id` only. No pagination, and soft-deleted docs are included (so clients can apply deletes).

## 11. Error, rate-limit & retry paths
| Condition | Status | Body |
|---|---|---|
| Zod / Mongoose validation | 400 | error envelope, `message:"Validation Error"` |
| `AppError` | its status | error envelope |
| Duplicate key (11000) | 500 (status not set) | `"<value> is already Taken!"` |
| CastError (bad ObjectId) | 500 | generic error envelope |
| Rate limit exceeded | 429 | success envelope `success:false` + `RateLimit-*` in `data` |
| Rate-limit DB failure | — | fails **open** (request allowed) |
| Unknown route | 404 | `{success:false, message:"API Not Found !!", error:""}` |
No server-side retries. Unhandled rejections and exceptions are logged and the process keeps running.

## 12. Jobs / cron
None active. `deleteOldUserLogs` (node-cron) exists in `src/app/utils/utils.ts` but is never called. The `SaveLogsData` middleware is commented out in `src/app.ts`.

## 13. Known flow defects (see 06_Plan.md Phase 4)
- `GET /api/system/status` is unreachable: `/:systemId` is declared first and catches it (CastError → 500). Use `GET /api/status`.
- Simulation picks arguments by natural order, so the index-based distribution changes if documents are reordered or re-inserted.
- `POST /quizImages` with a duplicate `imageUrl` runs the error compensation, which deletes the **existing** image's S3 object.
