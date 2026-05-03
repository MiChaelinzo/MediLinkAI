# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **MCP SDK**: `@modelcontextprotocol/sdk` 1.29
- **Build**: esbuild (ESM bundle)
- **Frontend**: React 19 + Vite 7 + Tailwind CSS 4

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/healthcare-demo run dev` — run demo dashboard locally

## Healthcare MCP Server

A production-ready MCP (Model Context Protocol) server for healthcare AI, integrated into the Express API server.

### MCP Endpoint
- **Base URL**: `/api/mcp`
- **Protocol**: MCP over Streamable HTTP (JSON-RPC 2.0)
- **Tools listing**: `GET /api/mcp/tools` (human-readable JSON)

### Prompt Opinion FHIR Extension
The server declares `ai.promptopinion/fhir-context` in every `initialize` response.
Prompt Opinion sends these headers when FHIR context is authorized:

| Header | Description |
|--------|-------------|
| `X-FHIR-Server-URL` | FHIR server base URL (always sent) |
| `X-FHIR-Access-Token` | OAuth2 bearer token (optional) |
| `X-Patient-ID` | Active patient FHIR ID (absent = system-level) |
| `X-FHIR-Refresh-Token` | Refresh token (if `offline_access` granted) |
| `X-FHIR-Refresh-Url` | Token refresh endpoint (if `offline_access` granted) |

Without FHIR headers the server uses built-in mock data (3 patients, realistic clinical data).

### Five MCP Tools

| Tool | Description |
|------|-------------|
| `fhir_query` | Query any FHIR R4 resource type for a patient |
| `medication_review` | Drug interaction checking, high-risk med flags, duplicate therapy detection |
| `summarize_clinical_notes` | Extract & summarize FHIR DocumentReference clinical notes |
| `schedule_appointment` | List, create, or cancel FHIR Appointment resources |
| `identify_care_gaps` | HEDIS/CMS/USPSTF-aligned care gap identification |

### Mock Patients
- `patient-001` — Mary Johnson (68F): DM2, HTN, AFib — Warfarin + Aspirin interaction
- `patient-002` — Robert Chen (52M): DM2, HTN — poorly controlled HbA1c
- `patient-003` — Sandra Williams (40F): Depression, Chronic Pain — Sertraline + Tramadol serotonin risk

### Source Structure
```
artifacts/api-server/src/
  mcp/
    server.ts               # MCP server factory + Prompt Opinion extension declaration
    fhir/
      client.ts             # FHIR client (real HTTP or mock fallback)
      mock-data.ts          # Realistic FHIR R4 mock data
    tools/
      fhir-query.ts
      medication-review.ts
      clinical-notes.ts
      appointments.ts
      care-gaps.ts
  routes/
    mcp.ts                  # Express route + FHIR header extraction
    health.ts

artifacts/healthcare-demo/src/
  pages/Dashboard.tsx       # Interactive tool runner UI
  lib/mcp-client.ts         # MCP JSON-RPC client
  App.tsx
  index.css                 # Clinical teal/navy theme
```
