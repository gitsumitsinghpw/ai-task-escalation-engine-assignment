# MCP Server Selection — Smart Task Escalation Engine
**Project:** Smart Task Escalation Engine — Powerweave  
**Stack:** React + Next.js | Node.js | PostgreSQL | Playwright | AWS  
**Date:** 2026-05-26

---

## Selection Methodology

MCP servers were selected based on three criteria:
1. **Direct stack alignment** — the server exposes capabilities for a tool in our active tech stack
2. **AI coding velocity** — the server provides context that prevents hallucinations (schema, file paths, issue descriptions)
3. **Test automation support** — the server enables the agent to run, observe, and fix tests autonomously

---

## Active MCP Servers

### 1. `@modelcontextprotocol/server-postgres`

| Attribute | Detail |
|---|---|
| **MCP Server Name** | `@modelcontextprotocol/server-postgres` |
| **Purpose** | Connects AI agent to the live PostgreSQL database for schema introspection, query generation, and migration validation |
| **Configuration** | `"connection": "postgresql://user:pass@localhost:5432/escalation_db"` |
| **Benefit to AI Coding Agents** | The agent reads actual table schemas (`\d escalations`), generates type-accurate SQL queries, writes correct `JOIN` statements, and validates migration files against the live schema — eliminating hallucinated column names and type mismatches that commonly occur when agents work from documentation alone |

---

### 2. `@modelcontextprotocol/server-filesystem`

| Attribute | Detail |
|---|---|
| **MCP Server Name** | `@modelcontextprotocol/server-filesystem` |
| **Purpose** | Grants the AI agent read/write access to the project file system (`src/`, `tests/`, `docs/`) |
| **Configuration** | `"roots": ["d:/Sumit/AI/SDLR/Assignment-2"]` |
| **Benefit to AI Coding Agents** | The agent maintains full codebase context across all files simultaneously, creates new service files with correct import paths, updates `PLAN.md` and `STATUS.md` after each task completion, and never fabricates file paths — it reads the actual directory tree before writing |

---

### 3. `@modelcontextprotocol/server-github`

| Attribute | Detail |
|---|---|
| **MCP Server Name** | `@modelcontextprotocol/server-github` |
| **Purpose** | Integrates with GitHub Issues, Pull Requests, and branch management |
| **Configuration** | `"repo": "powerweave/smart-escalation-engine", "token": "<PAT>"` |
| **Benefit to AI Coding Agents** | The agent reads issue bodies to extract acceptance criteria verbatim, creates feature branches named after story IDs, opens draft PRs with linked story references, and posts review responses to CodeRabbit comments — closing the loop between task definition and code delivery without copy-paste errors |

---

### 4. `@modelcontextprotocol/server-playwright`

| Attribute | Detail |
|---|---|
| **MCP Server Name** | `@modelcontextprotocol/server-playwright` |
| **Purpose** | Browser automation and Playwright test execution for the Next.js frontend |
| **Configuration** | `"testDir": "./tests/e2e", "baseURL": "http://localhost:3000"` |
| **Benefit to AI Coding Agents** | The agent runs E2E tests headlessly, reads assertion failure output directly, captures screenshots of failed states, and iterates on component fixes autonomously within the same session — dramatically reducing the human-in-the-loop cycle time for UI regressions |

---

### 5. `@modelcontextprotocol/server-aws-lite`

| Attribute | Detail |
|---|---|
| **MCP Server Name** | `@modelcontextprotocol/server-aws-lite` |
| **Purpose** | Read access to AWS SES delivery logs, CloudWatch metrics, and Secrets Manager for config values |
| **Configuration** | `"region": "us-east-1", "services": ["ses", "cloudwatch", "secretsmanager"]` |
| **Benefit to AI Coding Agents** | The agent retrieves environment secrets at runtime (JWT keys, DB passwords) without hardcoding credentials, reads CloudWatch logs to diagnose notification delivery failures, and validates SES template rendering — all from within the IDE, eliminating context-switching to the AWS console |

---

## MCP Server Configuration File (`mcp.json`)

```json
{
  "mcpServers": {
    "postgres": {
      "command": "npx",
      "args": ["@modelcontextprotocol/server-postgres"],
      "env": {
        "POSTGRES_CONNECTION_STRING": "${DATABASE_URL}"
      }
    },
    "filesystem": {
      "command": "npx",
      "args": ["@modelcontextprotocol/server-filesystem", "d:/Sumit/AI/SDLR/Assignment-2"]
    },
    "github": {
      "command": "npx",
      "args": ["@modelcontextprotocol/server-github"],
      "env": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "${GITHUB_PAT}"
      }
    },
    "playwright": {
      "command": "npx",
      "args": ["@modelcontextprotocol/server-playwright"]
    },
    "aws-lite": {
      "command": "npx",
      "args": ["@modelcontextprotocol/server-aws-lite"],
      "env": {
        "AWS_REGION": "us-east-1"
      }
    }
  }
}
```

---

## Coverage Assessment

| Stack Layer | Covered By MCP Server |
|---|---|
| PostgreSQL database | `server-postgres` |
| Node.js source files | `server-filesystem` |
| GitHub Issues / PR workflow | `server-github` |
| React / Next.js UI testing | `server-playwright` |
| AWS SES / CloudWatch / Secrets | `server-aws-lite` |

**Coverage: 100% of active stack layers are represented by an MCP server.**
