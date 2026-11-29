# CLAUDE.md

**Easy Bangla Patente API.** Express + TypeScript + MongoDB REST API for Italian driving-licence (patente) exam prep, aimed at Bangla speakers. **Shape B: backend only.** Live in **production** on Vercel from `main`. Code in `src/`; committed build in `dist/`; docs in `docs/`. Clients (web and mobile) live in other repos.

## Before every task: load only the context you need (automatic)
The user will not name docs. Decide from the task and read each doc at most once per session.
**ALWAYS read `docs/06_Plan.md`.** Then:

| Task is about… | Read |
|---|---|
| New feature / "should we build X?" | `docs/01_PRD.md` (check Non-goals first) |
| Request flows, endpoint behaviour, login/getMe/quiz flows, error/rate-limit paths | `docs/02_AppFlow.md` |
| Response/error envelope, headers, query params, messages, logging | `docs/03_UI_Spec.md` (no UI here) |
| Dependencies, folders, endpoints + auth, env vars, security, deploy, commands | `docs/04_TRD.md` |
| Fields, models, indexes, relations, cascades, login/sessions/permissions | `docs/05_Schema.md` |
| Tiny edit (typo, copy, one-line fix) | nothing else; open the file directly |

Mixed task → read every matching doc. Unsure where code lives → 04_TRD.md §4 folder structure. **Docs are the source of truth. If code and docs disagree, stop and report.**
Save tokens: go straight to the files the docs point to; don't scan the whole repo.
Session hygiene: when the topic changes or the session gets long, suggest `/clear` (new topic) or `/compact` (same topic) in one line.

## After every completed task (automatic)
1. Run the relevant quality gates (table below). Lint is currently broken (see 06_Plan 4.N2), so use `npx tsc --noEmit` until that step is done.
2. Update `docs/06_Plan.md`: tick the step (or add a ticked step), add a dated Changelog line, and add any discovered work as unchecked steps.
3. If endpoints, auth, dependencies, env vars, schema, security or the project shape changed, update the matching doc briefly (fill in any "Not applicable" section that now applies). Tiny edits need no doc update.

## Hard rules
- **Production:** never run write requests, scripts, migrations, index builds or bulk updates against the DB in `.env` (it may be production) without explicit owner approval. Ask before any destructive action (deletes, `git push`, force operations, deploys, `npm run build` that rewrites `dist/`).
- **Secrets:** never print, log, copy or commit secret values. `.env` is (wrongly) tracked; never read its values into output. Variable names are in 04_TRD.md §7.
- **Never invent business facts.** Use `[TBD by owner]`.
- **Locked stack:** no dependency changes without updating 04_TRD.md first.
- **Backward compatibility:** keep route paths (including misspellings), the response envelope, field names and status semantics. Live clients depend on them.
- **Security model:** JWT in a raw `Authorization` header → `auth(...roles)`; roles `Admin` | `Student`. New write routes need `auth("Admin")` + a strict zod schema + a field whitelist; student data is scoped to `req.user.userId`; never return `pin`. Known gaps SEC-01…12 are in 04_TRD.md §8. Don't copy those patterns.
- **Data safety:** soft-delete learning content (`isDeleted`); use transactions for multi-collection writes; delete the S3 objects a record owns when it is removed.
- **Module pattern:** `src/app/modules/<Name>/<name>.{interface,model,validation,service,controller,routes}.ts`, registered in `src/app/routes/index.ts`, with static paths declared before `/:id`.

## Commands
| Purpose | Command |
|---|---|
| Dev server | `npm run dev` (ts-node-dev; uses `.env`, possibly the production DB) |
| Types | `npx tsc --noEmit` |
| Lint | `npm run lint` (crashes until 06_Plan 4.N2) |
| Format check | `npx prettier --check "src/**/*.ts"` (`npm run prettier` writes) |
| Tests | none yet (06_Plan 4.N3) |
| Build | `npm run build` → `dist/` (deploy step only) |
| Start built | `npm start` |
| Seed | none |

## Environment notes
- Windows 11, VS Code. PowerShell is the primary shell (no `&&`); Git Bash is also available.
- Local Node v22.17.1. Vercel runtime version: [TBD by owner].
- Branch flow: feature → `staging` → `main` (main auto-deploys). Never commit or push unless asked.
