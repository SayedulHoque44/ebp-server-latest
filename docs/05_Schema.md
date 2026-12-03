# 05 — Data Schema

**Data situation:** document DB, **MongoDB via Mongoose 8.0.3**. Models in `src/app/modules/*/*.model.ts`. Collection names follow Mongoose default pluralisation (confirmed for `argtopics`/`quizimages` by `$lookup` in code). Verify the others in the DB before writing raw queries. `autoIndex` is on (default), so schema indexes are built on connect.
**No RLS.** Authorization is enforced only in the API by `auth(roles)` plus ownership checks in services (incomplete, see SEC-xx in 04_TRD.md).
All schemas with `timestamps: true` have `createdAt`/`updatedAt`. All have `_id: ObjectId`.

## Enumerations
| Name | Values | Source |
|---|---|---|
| userRole | `Admin`, `Student` | `user.constant.ts` |
| userStatus | `Active`, `Disabled`, `Block`, `Passed` | `user.constant.ts` |
| userPaymentStatus | `paid`, `unPaid` | `user.constant.ts` |
| courseTimeStatus | `ENDED`, `ONGOING`, `UPCOMING`, `INVALID` | `courseTime.constant.ts` |
| quiz answer | `V`, `F` | topicQuizzes / userQuiz |
| BlogType | `Announcement`, `Congratulate`, `Blog` | `Blogs.constant.ts` |
| ContentType (not enforced in schema) | `Trucchi`, `CourseVideo`, `PatenteBook`, `STDNotes` | `UniContent.constant.ts` |
| SystemCategory | `Web_Sayed`, `App_Tuhin_Android`, `App_Tuhin_IOS`, `App_Anik_Android`, `App_Anik_IOS`, `global` | `system.interface.ts` |
| poster/ad status | `Active`, `Inactive` (zod only) | `system.validation.ts` |
| controlAction | `idle`, `active`, `inactive`, `completed` | `system.interface.ts` |

## Collections

### users (model `User`)
| Field | Type | Constraints |
|---|---|---|
| name | String | required |
| phone | String | required, **unique index**, trim (spaces stripped in service) |
| city | String | required |
| pin | Number | required · `select: false` · **PRIVATE: plaintext today (SEC-04 part 2)**; returned only to Admin via `GET /users/:id`; changed only via `PATCH /users/:id/pin` |
| email, propileImageUrl | String | optional (spelling `propileImageUrl` is live) |
| paymentStatus | String | enum, default `unPaid` · private (stripped in some responses) |
| status | String | enum userStatus, default `Disabled` |
| role | String | enum userRole, default `Student` · **never client-writable** |
| isDeleted | Boolean | default false (soft delete) |
| group | String | default `Free` |
| note, paymantNote | String | optional · `paymantNote` private (spelling is live) |
| deviceLogin | [DeviceLogin] | embedded; max 3 for non-admins (login check) |
| logInAttempt | Number | incremented on each successful login |

**DeviceLogin (embedded):** `deviceInfo` String req · `systemId` String req · `userIp` String req · `isDeleted` Boolean default false · `createdAt` Date (default evaluated once at process start, a bug).

### userlogs (model `UserLog`) — inactive writer
method (enum GET/POST/PUT/DELETE/PATCH/UNKNOWN_METHOD), url, statusCode, ipAddress, userAgent, responseTimeMs, systemId, userId (String), phone, `clientReqData{req,query,params}` Object, `clientResData` Object. Written only by the disabled `SaveLogsData` middleware. Readable by Admin only via `/users/get/logs` (SEC-05 fixed 2026-12-03). May contain request bodies with PINs: **private**.

### coursetimes (model `courseTime`)
| Field | Type | Constraints |
|---|---|---|
| userId | ObjectId → users | required (no index) |
| startDate, endDate | **String** (ISO date strings) | required |
| durationInMonths | Number | required |
| status | String | enum courseTimeStatus, required; recomputed on read |

### arguments (model `Argument`): chapters
title String required (uniqueness enforced in the service, not the DB) · image ObjectId → quizimages · isDeleted Boolean default false.

### argtopics (model `ArgTopic`): theory topics
| Field | Type | Constraints |
|---|---|---|
| title | String | required |
| argumentId | ObjectId → arguments | required, index |
| theory | String | required |
| videoUrl | String | optional |
| image | ObjectId → quizimages | optional |
| theoryImages | [ObjectId → quizimages] | add/remove via `$addToSet`/`$pull` |
| isDeleted | Boolean | default false |

### topicquizzes (model `TopicQuizze`)
| Field | Type | Constraints |
|---|---|---|
| argumentId | ObjectId → arguments | required; index `{argumentId:1,isDeleted:1}` |
| ArgTopicId | ObjectId → argtopics | required (capital A is live); index `{ArgTopicId:1,isDeleted:1}`; must belong to argumentId |
| question | String | required |
| answer | String (`V`/`F`) | required (enum only in zod) · public in GET responses |
| image | ObjectId → quizimages | optional |
| authorAudio | String (CDN URL) | optional; S3 object deleted on quiz delete/replace |
| isDeleted | Boolean | default false |

### quizimages (model `QuizImage`)
figure String required (unique in service) · imageUrl String required (CDN URL, unique in service).

### userquizzes (model `UserQuiz`): student progress
quizId ObjectId → topicquizzes req · userId ObjectId → users req · givenAnswer `V|F` req · isCorrect Boolean req · playedCount Number default 1.
Logical key (userId, quizId), upserted in the service. **No DB index or unique constraint.** Schema option `expireAfterSeconds: 2592000` (30 days) is most likely ineffective on a normal collection: [verify indexes in DB].

### blogs (model `Blog`)
title String req · description String req · imageUrl String · type enum BlogType · tags String · pin Boolean default false.

### qnapdfs (model `QNAPdf`)
title String · link String.

### unicontents (model `UniContent`)
contentType String req · title, description, imageUrl String.

### subcontents (model `SubContent`)
RefId ObjectId → unicontents req · title, info, imageUrl, url, youtubeUrl String · index Number (auto = count+1 on create). A `pre('deleteMany')` S3 hook is registered after model compile, so it is **inactive**.

### translationwords (model `TranslationWords`)
sourceWords String req **unique index** · sourceLang, translated, translatedLang String req · url String.

### systeminfos (model `systemInfo`)
title, description String req · category enum SystemCategory req **unique index** · logo_name, logo_url, primary_color, secondary_color String · social_media, redirect_url [{name,url}] · posters, ads [{name,url,status}].

### controls (model `control`): defined, no routes
systemId → systeminfos req · title, type req · Is_Control_Active, controlled_By_Time Boolean · start_time, end_time Date · action enum controlAction default `idle`.

### ratelimits (model `RateLimit`)
key String req **unique index** (collation en, strength 1) · count Number · firstRequest Date · lastRequest Date **TTL index 3600 s**.

## Relationship graph
```
users 1─* coursetimes            users 1─* userquizzes *─1 topicquizzes
arguments 1─* argtopics 1─* topicquizzes      (topicquizzes also → arguments)
quizimages ◄── arguments.image · argtopics.image · argtopics.theoryImages[] · topicquizzes.image
unicontents 1─* subcontents      systeminfos 1─* controls (unused)
Media URLs (imageUrl/url/authorAudio/logo_url) → S3 objects behind CloudFront
```
**Integrity / cascade rules**
| On | Rule |
|---|---|
| Argument delete | soft-delete argtopics + topicquizzes (transaction) |
| ArgTopic delete | soft-delete its topicquizzes (transaction) |
| QuizImage delete | hard delete + S3; **no ref check**, so refs can dangle |
| UniContent delete | refused while subcontents exist |
| User delete | soft; coursetimes and userquizzes kept |
| courseTime / Blog / QNAPdf / SubContent / SystemInfo delete | hard |
| Rename | no denormalised copies; renames are safe |

## Auth flow
1. `POST /users/login {phone, pin, deviceInfo}`: plaintext PIN compare, device-limit check, device stored.
2. Token: JWT HS256 signed with `JWT_ACCESS_SECRCT`, payload `{userId, phone, role}`, `expiresIn = JWT_ACCESS_EXPIRES_IN`. No refresh token.
3. Storage: client-side (out of this repo). Sent as a raw `Authorization` header.
4. Per request: `auth(roles)` verifies the signature, expiry and role only. `getMe` additionally checks that the user exists, is not deleted or blocked, and that the device is registered.
5. Revocation: remove the device (PATCH user `deviceLogin[].isDeleted=true`), `PATCH /users/device/deleteDevices` (all users), soft delete, or `Block`. Soft delete and `Block` (and role changes) take effect on every request via `auth()` (SEC-09 part A, 2026-12-03); device removal still takes effect via getMe only (part B, 06_Plan 4.N35). Rotating the JWT secret invalidates all tokens.

## Authorization matrix (current behaviour)
| Resource | Public | Student | Admin |
|---|---|---|---|
| Register / login | create / login | — | login (no device limit) |
| Own user | — | read (no `pin`), update (`name, email, city, propileImageUrl` only), change own PIN (needs current PIN), soft-delete | read incl. others' `pin`, change any user's PIN |
| Any user | — | — | list, read, update, delete, logout-all |
| User logs | — | — | read |
| Course times | — | read **any user's** (SEC-06) | create, read, delete |
| Arguments/Topics/Quizzes/Images/Blogs/PDFs/UniContent/System | read | read | read + write (SEC-01 fixed 2026-12-02) |
| Simulation / random quizzes | read | read | read |
| Quiz progress | create for **any userId** (SEC-06) | read own list & practice; stats of any user | same |
| Media presign | — | — | create |
| Translation | create | create | create |

**Target matrix** (after the Phase 4 fixes): content writes, system writes and user logs → Admin only; Student can update only `name`, `city`, `email`, `propileImageUrl`; course times, stats and progress → self or Admin.
