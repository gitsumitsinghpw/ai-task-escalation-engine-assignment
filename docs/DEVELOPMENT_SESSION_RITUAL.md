# SDLR Development Session Ritual
## Smart Task Escalation Engine — Powerweave
**Phase:** SDLR Phase 6 — Agentic Code Generation  
**Reference:** Development Session Initialization

---

## Purpose

This document defines the mandatory ritual every developer must follow at the start of each AI-assisted coding session. It ensures the AI agent has complete, accurate context before generating any code, preventing hallucinated imports, stale context, and context drift.

---

## Session Checklist

### STEP 1 — Context Loading

**Before opening any code editor or AI tool:**

- [ ] Pull latest changes from `main`
  ```bash
  git pull origin main
  ```
- [ ] Open `PLAN.md` and read all unchecked tasks
- [ ] Open `STATUS.md` and read the latest timestamped update
- [ ] Open `docs/ARCHITECTURE.md` — review the relevant module section for today's task
- [ ] Open `docs/api-schema.yaml` — review endpoints relevant to today's task

**Goal:** Establish a mental model of the current system state before the AI agent does.

---

### STEP 2 — Planning File Usage

- [ ] Identify **exactly one** unchecked task in `PLAN.md` to work on today
- [ ] Read the task's acceptance criteria completely
- [ ] Copy the task title and acceptance criteria into a scratch note or IDE comment
- [ ] Confirm the task has no unresolved upstream dependency (check parent tasks)

**Rule:** Never start coding a Phase 4 task if Phase 3 tasks have unchecked boxes unless explicitly unblocked.

---

### STEP 3 — MCP Activation

- [ ] Verify `mcp.json` is present in the project root
- [ ] Confirm MCP servers are running (check IDE status bar or run `npx @modelcontextprotocol/inspector`)
- [ ] Verify `server-postgres` can query the database:
  ```
  MCP: list_tables → should return [users, tasks, escalations, audit_logs, notifications]
  ```
- [ ] Verify `server-filesystem` can read `src/` directory
- [ ] Verify `server-github` has access to the repository (if creating a PR today)

**If any MCP server fails:** Resolve before starting — do not proceed with degraded context.

---

### STEP 4 — Task Identification

Complete this section in your session notes before writing the first prompt:

```
Today's Task: [copy from PLAN.md]
Acceptance Criteria:
  1. [criterion 1]
  2. [criterion 2]
Files to Create/Modify:
  - src/services/[module].js
  - tests/[module].test.js
Known Dependencies: [list any services this will call]
MCP Servers Needed: [filesystem, postgres, github, playwright, aws-lite]
```

---

### STEP 5 — AI Prompt Strategy

**Prompt Structure Template:**

```
Context:
  - Feature: Smart Task Escalation Engine
  - Task: [task title from PLAN.md]
  - File: [file path to create/edit]
  - Dependencies: [existing services this code will call]

Acceptance Criteria:
  [paste criteria from PLAN.md verbatim]

Constraints:
  - Node.js 20, Express 4, PostgreSQL with parameterised queries
  - Zod validation on all inputs
  - JSDoc on all exported functions
  - No external HTTP calls in unit tests (mock at module boundary)
  - Follow existing file structure in src/services/

Request:
  [specific, scoped ask — one function, one module, or one test file]
```

**Prompt Anti-patterns to Avoid:**

| Anti-pattern | Why It Fails |
|---|---|
| "Build the whole escalation system" | Too broad — agent makes up architecture |
| "Fix the bug" with no file path | Agent guesses wrong file |
| "Write tests for everything" | Agent invents function signatures |
| Prompts without acceptance criteria | Agent invents its own success conditions |
| Prompts without file path context | Agent creates files in wrong locations |

---

### STEP 6 — Agentic Development Loop (Per Task)

Once context is loaded and the prompt is prepared, follow this loop for each task:

```
┌─────────────────────────────────┐
│  1. LOAD CONTEXT                │
│     Read PLAN.md + STATUS.md    │
│     Activate MCP servers        │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│  2. GENERATE CODE               │
│     Send structured prompt      │
│     Review output before saving │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│  3. RUN TESTS                   │
│     npm test                    │
│     npm run test:coverage       │
└──────────────┬──────────────────┘
               │
        ┌──────┴──────┐
        │             │
      PASS           FAIL
        │             │
        ▼             ▼
┌─────────────┐  ┌─────────────────────────┐
│ 4. COMMIT   │  │ 4. FIX FAILURES         │
│ git commit  │  │ Read failure output     │
│ -m "feat:…" │  │ Send fix prompt to AI   │
└──────┬──────┘  │ Re-run tests            │
       │         └────────────┬────────────┘
       │                      │ (loop until pass)
       ▼                      │
┌─────────────────────────────┘
│  5. UPDATE PLANNING FILES
│     Check off task in PLAN.md
│     Update STATUS.md timestamp
│     Add to "Completed Tasks"
└─────────────────────────────────┐
               │
               ▼
      Next task in PLAN.md
```

---

### STEP 7 — Session Close Ritual

At the end of every coding session:

- [ ] All code changes committed and pushed
- [ ] Checked off completed tasks in `PLAN.md`
- [ ] Updated `STATUS.md` with:
  - Completed tasks list updated
  - In-progress tasks updated
  - Any new blockers recorded
  - Timestamp updated
- [ ] Test coverage report checked — confirm still ≥ 80%
- [ ] No uncommitted debug code or console.log statements left in source

---

## Sample Session Log

```
Session: 2026-05-26 09:00–11:30 UTC
Developer: Sumit Singh
Task: Task 3.1 — Escalation Service

Context Loaded:
  ✓ PLAN.md read — Task 3.1 identified
  ✓ ARCHITECTURE.md escalation module reviewed
  ✓ All 5 MCP servers active
  ✓ server-postgres listed all 5 tables correctly

Prompts Used:
  1. "Create src/services/escalationService.js implementing createEscalation()
     per PLAN.md Task 3.1 acceptance criteria. Use parameterised pg queries.
     Add JSDoc. Throw EscalationConflictError if open escalation exists."
  2. "Write unit tests for createEscalation() in tests/escalation.test.js.
     Mock the EscalationModel. Follow AAA. Cover: valid create, duplicate
     conflict, invalid tier, missing taskId."

Tests Run:
  npm test → 12 passed, 0 failed
  Coverage: escalationService.js → 94%

Commits:
  feat(escalation): implement createEscalation service (abc1234)
  test(escalation): unit tests for createEscalation (def5678)

Planning Files Updated:
  PLAN.md → Task 3.1 checked off
  STATUS.md → timestamp 2026-05-26 11:30 UTC
```

---

## AI Tools Reference

| Tool | Best Used For |
|---|---|
| GitHub Copilot | In-editor autocomplete; inline function generation |
| Claude (via MCP) | Complex multi-file reasoning; architecture questions |
| Cursor | Full-file generation with codebase context |

**Rule:** Always review AI-generated code for security issues (SQL injection, missing auth checks, exposed secrets) before committing.
