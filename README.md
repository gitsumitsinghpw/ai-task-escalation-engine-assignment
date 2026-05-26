# Smart Task Escalation Engine

**Platform:** Powerweave  
**Version:** 1.0.0  
**Phase:** SDLR Phase 5–7 Delivery

---

## Capability Overview

The Smart Task Escalation Engine automatically detects overdue tasks, escalates them through a configurable manager tier hierarchy (L1 → L2 → L3), and delivers real-time notifications via email, in-app alerts, and Slack. Every state change is logged in an immutable audit trail, and all endpoints are protected by JWT authentication with role-based access control.

---

## Business Objective

Engineering teams at Powerweave frequently miss SLA commitments when tasks go unattended. This engine removes the manual overhead of escalation management by automating detection and notification, ensuring accountability and reducing resolution time by an estimated 40%.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Next.js 14 (App Router) |
| Backend | Node.js 20 + Express 4 |
| Database | PostgreSQL 15 (AWS RDS) |
| Testing | Jest (unit) + Playwright (E2E) |
| Cloud | AWS (ECS, RDS, SES, Secrets Manager, CloudWatch) |
| CI/CD | GitHub Actions |

---

## Dependencies

```json
{
  "dependencies": {
    "express": "^4.18.2",
    "pg": "^8.11.0",
    "jsonwebtoken": "^9.0.0",
    "bcrypt": "^5.1.0",
    "node-cron": "^3.0.2",
    "ws": "^8.14.0",
    "@aws-sdk/client-ses": "^3.400.0",
    "@aws-sdk/client-secrets-manager": "^3.400.0",
    "winston": "^3.10.0",
    "zod": "^3.22.0"
  },
  "devDependencies": {
    "jest": "^29.6.0",
    "@playwright/test": "^1.38.0",
    "supertest": "^6.3.3",
    "nodemon": "^3.0.1"
  }
}
```

---

## Setup Instructions

### Prerequisites

- Node.js 20+
- PostgreSQL 15 (local or AWS RDS)
- AWS CLI configured with appropriate IAM credentials
- Git

### 1. Clone & Install

```bash
git clone https://github.com/powerweave/smart-escalation-engine.git
cd smart-escalation-engine
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env`:
```env
NODE_ENV=development
PORT=3001
DATABASE_URL=postgresql://user:password@localhost:5432/escalation_db
JWT_SECRET=your-256-bit-secret
JWT_REFRESH_SECRET=your-refresh-secret
AWS_REGION=us-east-1
SES_FROM_EMAIL=noreply@powerweave.io
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/XXX/YYY/ZZZ
```

### 3. Run Database Migrations

```bash
npm run db:migrate
npm run db:seed      # optional: loads test data
```

### 4. Start Development Server

```bash
npm run dev          # starts backend on :3001 with nodemon
npm run dev:frontend # starts Next.js on :3000
```

---

## Quickstart Guide

### Create an Escalation (API)

```bash
curl -X POST http://localhost:3001/api/escalations \
  -H "Authorization: Bearer <your-jwt-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "taskId": "task-uuid-123",
    "reason": "Task overdue by 48 hours",
    "tier": "L1"
  }'
```

### Fetch Escalation History

```bash
curl http://localhost:3001/api/escalations/task-uuid-123/history \
  -H "Authorization: Bearer <your-jwt-token>"
```

---

## Running Tests

```bash
npm test                  # unit tests (Jest)
npm run test:coverage     # with coverage report
npm run test:e2e          # Playwright E2E tests
```

Coverage target: **80%+** across all modules.

---

## Project Structure

```
Assignment-2/
├── docs/                    # Architecture, ARB, API schema
├── src/
│   ├── controllers/         # Request handlers
│   ├── services/            # Business logic
│   ├── models/              # DB query layer
│   ├── middleware/          # Auth, RBAC, validation
│   ├── routes/              # Express route definitions
│   ├── config/              # DB & app configuration
│   └── app.js               # Express bootstrap
├── tests/                   # Jest unit tests
├── PLAN.md
├── STATUS.md
└── README.md
```

---

## Contributing

1. Branch from `main` using `feature/<story-id>-short-description`
2. Follow the SDLR Development Session Ritual before coding
3. Ensure all tests pass and coverage ≥ 80% before opening a PR
4. All PRs require CodeRabbit automated review + 1 human approver
