# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Healthcare MCP Server

A fully-functional MCP (Model Context Protocol) server for healthcare AI, integrated into the Express API server.

### MCP Endpoint
- **Base URL**: `/api/mcp`
- **Protocol**: MCP over Streamable HTTP (JSON-RPC 2.0)
- **Tools listing**: `GET /api/mcp/tools` (human-readable JSON)

### SHARP Context Headers
Pass these headers with any MCP request to enable real FHIR server integration:
- `x-sharp-patient-id` — Current patient FHIR ID
- `x-sharp-fhir-base-url` — FHIR server base URL (e.g. https://fhir.example.com/r4)
- `x-sharp-fhir-token` — OAuth2 bearer token for FHIR access

Without SHARP headers, the server uses built-in mock FHIR data (3 patients, realistic clinical data).

### Five MCP Tools

| Tool | Description |
|------|-------------|
| `fhir_query` | Query any FHIR R4 resource type for a patient |
| `medication_review` | Drug interaction checking, high-risk med flags, duplicate therapy detection |
| `summarize_clinical_notes` | Extract & summarize FHIR DocumentReference clinical notes |
| `schedule_appointment` | List, create, or cancel FHIR Appointment resources |
| `identify_care_gaps` | HEDIS/CMS/USPSTF-aligned care gap identification |

### Mock Patients
- `patient-001` — Mary Johnson (68F): DM2, HTN, AFib, on Warfarin/Metformin/Lisinopril/Atorvastatin/Aspirin
- `patient-002` — Robert Chen (52M): DM2, HTN, on Metformin/Lisinopril/Amlodipine
- `patient-003` — Sandra Williams (40F): Depression, Chronic Back Pain, on Sertraline/Tramadol (⚠ interaction)

### Source Structure
```
artifacts/api-server/src/
  mcp/
    server.ts               # MCP server factory (createHealthcareMcpServer)
    fhir/
      client.ts             # FHIR client (real via HTTP or mock fallback)
      mock-data.ts          # Realistic FHIR R4 mock data
    tools/
      fhir-query.ts         # fhir_query tool
      medication-review.ts  # medication_review tool
      clinical-notes.ts     # summarize_clinical_notes tool
      appointments.ts       # schedule_appointment tool
      care-gaps.ts          # identify_care_gaps tool
  routes/
    mcp.ts                  # Express route handler + SHARP context extraction
```
