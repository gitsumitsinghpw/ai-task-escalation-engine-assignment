# PLAN.md — Smart Task Escalation Engine
**Feature:** Smart Task Escalation Engine  
**Phase:** SDLR Phase 5–7  
**Last Updated:** 2026-05-26

---

## Active MCP Servers

| MCP Server | Purpose | Benefit to AI Coding Agents |
|---|---|---|
| `@modelcontextprotocol/server-postgres` | Direct PostgreSQL schema introspection and query execution | Agent can read live schema, generate accurate migrations, and write type-safe queries without hallucinating column names |
| `@modelcontextprotocol/server-filesystem` | File system read/write for src/, tests/, docs/ | Agent maintains full codebase context; creates and edits files with correct relative paths |
| `@modelcontextprotocol/server-github` | GitHub Issues, PRs, branch management | Agent links code changes to story IDs, creates draft PRs, and reads acceptance criteria from issue bodies |
| `@modelcontextprotocol/server-playwright` | Browser automation and E2E test execution | Agent runs Playwright tests, reads failure output, and iterates on fixes without human intervention |
| `@modelcontextprotocol/server-aws-lite` | AWS SES, CloudWatch, Secrets Manager access | Agent verifies notification delivery, reads logs, and resolves environment config without leaving the IDE |

---

## Implementation Plan

### Phase 1 — Foundation & Data Layer

- [ ] **Task 1.1 — Project Scaffold**
  - Initialise Node.js project with Express, pg, zod, jsonwebtoken, bcrypt
  - Create `.env.example` and environment config loader
  - **Acceptance Criteria:** `npm run dev` starts server on `:3001`; health check `GET /health` returns `200 OK`

- [ ] **Task 1.2 — Database Migrations**
  - Create `db-migrate` migration files for: `users`, `tasks`, `escalations`, `audit_logs`, `notifications`
  - Add foreign key constraints and indexes on `task_id`, `status`, `created_at`
  - **Acceptance Criteria:** `npm run db:migrate` executes without error on a fresh PostgreSQL instance; all tables and indexes present in `\d` output

- [ ] **Task 1.3 — Database Models (Query Layer)**
  - Implement `UserModel`, `TaskModel`, `EscalationModel`, `AuditLogModel`, `NotificationModel`
  - Use parameterised queries exclusively (no string concatenation)
  - **Acceptance Criteria:** Each model has at minimum `findById`, `create`, `update` methods; all queries use `$1`-style placeholders

---

### Phase 2 — Authentication & RBAC

- [ ] **Task 2.1 — JWT Authentication Middleware**
  - Issue RS256 JWT access tokens (15 min TTL) on `POST /auth/login`
  - Validate token on every protected route via `authenticate` middleware
  - **Acceptance Criteria:** Requests without valid token return `401 Unauthorized`; expired tokens return `401` with `TOKEN_EXPIRED` code

- [ ] **Task 2.2 — RBAC Middleware**
  - Implement `authorise(...roles)` middleware factory
  - Enforce role matrix: `admin`, `manager`, `developer`, `viewer`
  - **Acceptance Criteria:** `developer` calling `DELETE /api/escalations/:id` returns `403 Forbidden`; `manager` calling same endpoint succeeds

- [ ] **Task 2.3 — Refresh Token Flow**
  - Issue refresh token stored in HttpOnly cookie on login
  - `POST /auth/refresh` issues new access token from valid refresh token
  - **Acceptance Criteria:** After access token expiry, refresh endpoint issues new token; revoked refresh token returns `401`

---

### Phase 3 — Escalation Core

- [ ] **Task 3.1 — Escalation Service**
  - Implement `createEscalation(taskId, reason, tier, actorId)`
  - Implement `resolveEscalation(escalationId, actorId)`
  - Implement `escalateToNextTier(escalationId, actorId)`
  - **Acceptance Criteria:** Creating an escalation persists record; tier is validated against `['L1','L2','L3']`; actor role is checked before resolution

- [ ] **Task 3.2 — Escalation Controller & Routes**
  - `POST /api/escalations` — create escalation
  - `GET /api/escalations` — list with filters (`status`, `tier`, `taskId`)
  - `PATCH /api/escalations/:id/status` — update status
  - `GET /api/escalations/:taskId/history` — fetch history
  - **Acceptance Criteria:** All routes return correct HTTP status codes; pagination works for list endpoint

- [ ] **Task 3.3 — Overdue Task Scheduler**
  - Implement cron job running every 5 minutes
  - Query tasks where `due_date < NOW()` and `status = 'open'` and no open escalation exists
  - Automatically call `createEscalation` for each overdue task
  - **Acceptance Criteria:** Overdue tasks with no escalation receive L1 escalation within 5 minutes of breach; scheduler logs output to Winston

---

### Phase 4 — Notification Service

- [ ] **Task 4.1 — Email Notifications (AWS SES)**
  - Implement `sendEmailNotification(recipientEmail, escalation)` using `@aws-sdk/client-ses`
  - Use HTML email template with escalation details
  - **Acceptance Criteria:** Email is delivered to recipient on escalation creation; failed sends are retried once and logged to `notifications` table with `failed` status

- [ ] **Task 4.2 — In-App WebSocket Notifications**
  - Implement WebSocket server on `/ws` endpoint
  - Subscribe authenticated managers to `escalation.created` events
  - **Acceptance Criteria:** Connected manager browser receives real-time event within 2 seconds of escalation creation

- [ ] **Task 4.3 — Slack Webhook Notifications**
  - POST formatted Slack message block to `SLACK_WEBHOOK_URL` on escalation creation
  - Include task title, tier, and assignee in message
  - **Acceptance Criteria:** Slack message appears in configured channel within 10 seconds; HTTP errors from Slack are logged but do not break escalation flow

---

### Phase 5 — Audit Logger

- [ ] **Task 5.1 — Audit Logger Service**
  - Implement `logEvent(escalationId, actorId, action, previousState, newState)`
  - Use append-only insert (no updates or deletes permitted on `audit_logs`)
  - **Acceptance Criteria:** Every escalation state change creates an audit record; audit table has no `UPDATE` or `DELETE` grants in DB role

- [ ] **Task 5.2 — Audit Log API**
  - `GET /api/audit/:escalationId` — fetch audit trail for an escalation
  - Restricted to `admin` and `manager` roles
  - **Acceptance Criteria:** Returns ordered list of events; `developer` role receives `403`

---

### Phase 6 — Unit Testing

- [ ] **Task 6.1 — Escalation Service Tests**
  - Test: valid escalation creation, duplicate prevention, tier validation, role enforcement
  - **Acceptance Criteria:** All tests follow AAA; no external DB calls (mock with jest.mock); 100% branch coverage of EscalationService

- [ ] **Task 6.2 — RBAC Middleware Tests**
  - Test: authorised role passes, unauthorised role blocked, missing token rejected
  - **Acceptance Criteria:** Each permission combination tested; deterministic inputs only

- [ ] **Task 6.3 — Notification Trigger Tests**
  - Test: email notification called on escalation, Slack notification called, failure handling
  - **Acceptance Criteria:** AWS SES SDK mocked; no real HTTP calls in unit tests

- [ ] **Task 6.4 — Audit Logger Tests**
  - Test: log entry created with correct fields, immutability enforced at service level
  - **Acceptance Criteria:** ≥ 80% coverage across audit module

---

### Phase 7 — PR & Code Review

- [ ] **Task 7.1 — PR Creation**
  - Open draft PR linking to feature story
  - Complete PR template: scope, testing notes, known limitations
  - **Acceptance Criteria:** PR is scoped to single feature; all CI checks pass before review

- [ ] **Task 7.2 — CodeRabbit Review Resolution**
  - Address all CodeRabbit automated comments
  - Document resolution for security, edge case, and performance comments
  - **Acceptance Criteria:** Zero unresolved CodeRabbit comments before merge

---

## Acceptance Criteria Summary

| Task Group | Key Acceptance Criteria |
|---|---|
| Foundation | Server starts, migrations run clean |
| Auth | JWT issued, expired tokens rejected, RBAC enforced |
| Escalation | Overdue tasks escalated within 5 min, history queryable |
| Notifications | Email + Slack + WS delivered; failures logged |
| Audit | Every transition logged, immutable |
| Tests | ≥ 80% coverage, AAA pattern, deterministic |
| PR | Scoped, CI green, CodeRabbit resolved |
