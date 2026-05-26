# Architecture Design Document
## Smart Task Escalation Engine — Powerweave
**Version:** 1.0  
**Date:** 2026-05-26  
**Author:** Engineering Team  
**Phase:** SDLR Phase 5 — Architecture Design

---

## 1. System Overview

The **Smart Task Escalation Engine** is a backend-driven feature integrated into the Powerweave platform. It monitors task deadlines in real time, automatically escalates overdue tasks to the appropriate manager tier, delivers notifications across channels, and enforces role-based access control (RBAC) throughout every interaction.

### Core Capabilities
| Capability | Description |
|---|---|
| Overdue Detection | Cron-based scheduler scans tasks every 5 minutes for SLA breaches |
| Auto-Escalation | Multi-tier escalation (L1 → L2 → L3) with configurable delay thresholds |
| Notification Delivery | Email (SES), in-app (WebSocket), and Slack webhook notifications |
| RBAC Enforcement | Role-gated API endpoints; manager-only escalation override |
| Audit Logging | Immutable audit trail for every escalation state transition |

---

## 2. Modular Monolith Structure

The system is a **modular monolith** deployed as a single Node.js process. Each bounded context is a self-contained module communicating through well-defined internal service interfaces — not direct imports across module boundaries.

```
smart-escalation-engine/
├── src/
│   ├── modules/
│   │   ├── escalation/          ← Escalation lifecycle module
│   │   │   ├── controllers/
│   │   │   ├── services/
│   │   │   ├── models/
│   │   │   └── routes/
│   │   ├── notification/        ← Notification dispatch module
│   │   │   ├── controllers/
│   │   │   ├── services/
│   │   │   └── templates/
│   │   ├── audit/               ← Immutable audit trail module
│   │   │   ├── services/
│   │   │   └── models/
│   │   └── auth/                ← JWT + RBAC middleware module
│   │       ├── middleware/
│   │       └── services/
│   ├── config/                  ← Environment & DB config
│   ├── scheduler/               ← Cron job orchestration
│   └── app.js                   ← Express app bootstrap
├── tests/                       ← Unit + integration tests
├── frontend/                    ← Next.js React UI
└── infra/                       ← AWS CDK / Terraform IaC
```

### Module Isolation Rules
- Modules communicate via exported **service interfaces** only
- No direct cross-module model imports
- Shared types live in `src/shared/types`
- Events (escalation created, notification sent) use an in-process EventEmitter

---

## 3. Data Flow

```
┌─────────────────────────────────────────────────────────────┐
│                        SCHEDULER (Cron)                     │
│  Runs every 5 minutes → queries overdue tasks from DB       │
└─────────────────────┬───────────────────────────────────────┘
                      │ Overdue Task List
                      ▼
┌─────────────────────────────────────────────────────────────┐
│                  ESCALATION SERVICE                         │
│  1. Determine escalation tier (L1/L2/L3)                   │
│  2. Create Escalation record in PostgreSQL                  │
│  3. Emit `escalation.created` event                        │
└──────────────┬──────────────────────────┬───────────────────┘
               │                          │
               ▼                          ▼
┌──────────────────────┐      ┌───────────────────────────────┐
│  NOTIFICATION        │      │  AUDIT LOGGER                 │
│  SERVICE             │      │  Records state transition     │
│  - Email via SES     │      │  with timestamp, actor, tier  │
│  - In-app WebSocket  │      │  to append-only audit table   │
│  - Slack Webhook     │      └───────────────────────────────┘
└──────────────────────┘
```

**Write path:** Scheduler → EscalationService → PostgreSQL → EventEmitter → NotificationService + AuditLogger  
**Read path:** REST API → EscalationController → EscalationService → PostgreSQL → JSON Response

---

## 4. Frontend ↔ Backend Interaction

| Layer | Technology | Communication |
|---|---|---|
| Frontend | Next.js 14 (App Router) + React 18 | REST (fetch) + WebSocket |
| API Gateway | Express.js REST API | HTTPS, JSON |
| Real-time | `ws` library WebSocket server | `ws://` upgrade on `/ws` |
| Auth Token | JWT in `Authorization: Bearer` header | Every API call |

### Sequence: Manager Views Escalation Dashboard
```
Browser → GET /api/escalations?status=open
        → JWT validated by middleware
        → RBAC checks role === 'manager'
        → EscalationService.getAll()
        → PostgreSQL query
        → JSON array returned
        → React renders DataGrid
```

### Real-time Notification Flow
```
WebSocket connected (authenticated)
→ New escalation created
→ EventEmitter fires `escalation.created`
→ WS server broadcasts to subscribed manager clients
→ Toast notification appears in browser
```

---

## 5. Authentication Approach

**Strategy:** Stateless JWT authentication with short-lived access tokens and rotating refresh tokens.

| Aspect | Decision |
|---|---|
| Token Type | JWT (RS256 signed) |
| Access Token TTL | 15 minutes |
| Refresh Token TTL | 7 days (stored in HttpOnly cookie) |
| Token Storage | Access token in memory (React state); Refresh in HttpOnly cookie |
| RBAC Model | Attribute-based roles: `admin`, `manager`, `developer`, `viewer` |
| Password Hashing | bcrypt (cost factor 12) |
| MFA | TOTP via `speakeasy` (optional, enforced for `admin` role) |

**RBAC Permission Matrix:**

| Action | admin | manager | developer | viewer |
|---|---|---|---|---|
| Create escalation | ✓ | ✓ | ✓ | ✗ |
| Resolve escalation | ✓ | ✓ | ✗ | ✗ |
| View escalations | ✓ | ✓ | ✓ | ✓ |
| Override escalation tier | ✓ | ✗ | ✗ | ✗ |
| View audit log | ✓ | ✓ | ✗ | ✗ |

---

## 6. Database Entities

**Database:** PostgreSQL 15 with `pg` driver. Migrations managed by `db-migrate`.

### Entity Relationship

```
Users ─────────────────┐
  id (PK)              │
  name                 │
  email                │
  role                 │
  created_at           │
                       │ 1:N
Tasks ─────────────────┤
  id (PK)              │
  title                │
  assigned_to (FK→Users)│
  due_date             │
  status               │ 1:N
  created_at           │
                       ▼
Escalations ───────────────────────
  id (PK)
  task_id (FK→Tasks)
  escalated_by (FK→Users)
  escalated_to (FK→Users)
  tier (L1/L2/L3)
  status (open/resolved/overridden)
  reason
  created_at
  resolved_at

AuditLogs ─────────────────────────
  id (PK)
  escalation_id (FK→Escalations)
  actor_id (FK→Users)
  action (created/resolved/escalated/overridden)
  previous_state (JSONB)
  new_state (JSONB)
  created_at

Notifications ──────────────────────
  id (PK)
  escalation_id (FK→Escalations)
  recipient_id (FK→Users)
  channel (email/inapp/slack)
  status (pending/sent/failed)
  sent_at
```

---

## 7. External Integrations

| Integration | Provider | Purpose | SDK/Method |
|---|---|---|---|
| Email Notifications | AWS SES | Escalation email alerts | `@aws-sdk/client-ses` |
| Slack Notifications | Slack Incoming Webhooks | Team channel alerts | HTTP POST (no SDK needed) |
| Cloud Infrastructure | AWS (EC2/ECS/RDS) | Hosting and managed DB | AWS CDK |
| Secret Management | AWS Secrets Manager | DB passwords, JWT keys | `@aws-sdk/client-secrets-manager` |
| Monitoring | AWS CloudWatch | Logs, metrics, alerts | `winston-cloudwatch` |
| CI/CD | GitHub Actions | Build, test, deploy pipeline | YAML workflows |

---

## 8. Build vs Buy Decisions

| Component | Decision | Rationale |
|---|---|---|
| Task Scheduler | **Build** — custom cron with `node-cron` | Simple interval logic; no workflow orchestration needed |
| Authentication | **Build** — JWT middleware | Full control over token lifecycle; no vendor lock-in |
| Email Delivery | **Buy** — AWS SES | Managed deliverability, SPF/DKIM, low cost at scale |
| Notification Fan-out | **Build** — EventEmitter + adapters | Low complexity; avoids message broker overhead at this stage |
| Audit Logging | **Build** — append-only PostgreSQL table | Tight coupling with domain model; no external dependency justified |
| RBAC | **Build** — middleware-based | Simple role matrix; COTS IAM (e.g., OPA) is over-engineered for 4 roles |
| Frontend UI | **Build** — React + Next.js | Matches existing Powerweave tech stack |
| Database | **Buy** — AWS RDS PostgreSQL | Managed backups, failover, patching reduces ops burden |
| Monitoring | **Buy** — AWS CloudWatch | Native AWS integration; no additional tool cost |

---

## 9. Non-Functional Requirements

| Requirement | Target |
|---|---|
| API Response Time (p95) | < 200ms |
| Scheduler Accuracy | ±30 seconds of SLA breach |
| Uptime | 99.9% (3 nines) |
| Audit Log Retention | 7 years (compliance) |
| Horizontal Scalability | Stateless API — scale via ECS task count |
| Security | OWASP Top 10 compliance; penetration test before GA |

---

*End of Architecture Design Document*
