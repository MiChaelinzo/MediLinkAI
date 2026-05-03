# Healthcare AI Superpower — MCP Server

A production-ready **Model Context Protocol (MCP) server** built for the [Prompt Opinion](https://promptopinion.ai) Agents Assemble Hackathon. It gives any AI agent secure, real-time access to FHIR R4 patient data through five clinical decision-support tools.

---

## Live Endpoints

| Purpose | URL |
|---------|-----|
| MCP Server | `https://3a36e605-0c25-4400-ba89-a8f448f14c7b-00-3wj4nqft3ggq.sisko.replit.dev/api/mcp` |
| Tools Listing | `https://3a36e605-0c25-4400-ba89-a8f448f14c7b-00-3wj4nqft3ggq.sisko.replit.dev/api/mcp/tools` |
| Health Check | `https://3a36e605-0c25-4400-ba89-a8f448f14c7b-00-3wj4nqft3ggq.sisko.replit.dev/api/healthz` |
| Demo Dashboard | `https://3a36e605-0c25-4400-ba89-a8f448f14c7b-00-3wj4nqft3ggq.sisko.replit.dev/` |

---

## MCP Protocol

- **Transport**: Streamable HTTP (MCP spec 2024-11-05)
- **Endpoint**: `POST /api/mcp`
- **Format**: JSON-RPC 2.0
- **Required headers**: `Content-Type: application/json`, `Accept: application/json, text/event-stream`

### Quick test

```bash
curl -X POST https://<your-domain>/api/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2024-11-05",
      "capabilities": {},
      "clientInfo": { "name": "test", "version": "1.0" }
    }
  }'
```

---

## Prompt Opinion FHIR Extension

This server declares the `ai.promptopinion/fhir-context` extension in every `initialize` response. When you add this server in Prompt Opinion's `Configuration → MCP Servers`, the platform will:

1. Send an `initialize` request and detect the extension.
2. Show you the requested SMART scopes and a toggle to authorize FHIR context.
3. Inject FHIR credentials into every subsequent tool call via HTTP headers.

### SMART scopes requested

| Scope | Required |
|-------|----------|
| `patient/Patient.rs` | Yes |
| `patient/MedicationRequest.rs` | No |
| `patient/Condition.rs` | No |
| `patient/Observation.rs` | No |
| `patient/DocumentReference.rs` | No |
| `patient/Appointment.crus` | No |

### FHIR context headers (sent by Prompt Opinion)

| Header | Description |
|--------|-------------|
| `X-FHIR-Server-URL` | FHIR server base URL (always sent) |
| `X-FHIR-Access-Token` | OAuth2 bearer token (optional) |
| `X-Patient-ID` | Active patient's FHIR ID (absent = system-level) |
| `X-FHIR-Refresh-Token` | Refresh token (only if `offline_access` granted) |
| `X-FHIR-Refresh-Url` | Token refresh endpoint (only if `offline_access` granted) |

When FHIR headers are present the server queries the live FHIR server. Without them it falls back to built-in demo data so tools always return something useful.

---

## Five MCP Tools

### 1. `fhir_query`
Query any FHIR R4 resource for a patient.

```json
{
  "resourceType": "MedicationRequest",
  "patientId": "patient-001",
  "params": {}
}
```

Supported resource types: `Patient`, `MedicationRequest`, `Condition`, `Observation`, `DocumentReference`, `Appointment`

---

### 2. `medication_review`
Comprehensive medication safety review: drug-drug interactions, high-risk medications (Beers Criteria), duplicate therapy detection, and missing safety lab flags.

```json
{
  "patientId": "patient-001",
  "includeInactive": false
}
```

---

### 3. `summarize_clinical_notes`
Retrieve and structure FHIR `DocumentReference` clinical notes. Extracts vitals, labs, active diagnoses, and care plans into a concise summary.

```json
{
  "patientId": "patient-001",
  "noteType": "progress",
  "maxNotes": 5
}
```

---

### 4. `schedule_appointment`
List, create, or cancel FHIR `Appointment` resources.

```json
{
  "action": "create",
  "patientId": "patient-001",
  "newAppointment": {
    "startDateTime": "2026-06-01T10:00:00",
    "durationMinutes": 30,
    "serviceType": "Primary Care",
    "appointmentType": "FOLLOWUP",
    "providerName": "Dr. Sarah Mitchell",
    "reason": "Diabetes management follow-up"
  }
}
```

---

### 5. `identify_care_gaps`
Identify open quality gaps aligned with HEDIS, CMS, and USPSTF guidelines across chronic disease, preventive screenings, medications, and behavioral health.

```json
{
  "patientId": "patient-001",
  "categories": ["all"]
}
```

---

## Demo Patients (mock data)

| ID | Name | Age/Sex | Conditions | Notable |
|----|------|---------|------------|---------|
| `patient-001` | Mary Johnson | 68F | DM2, HTN, AFib | Warfarin + Aspirin interaction |
| `patient-002` | Robert Chen | 52M | DM2, HTN | Poorly controlled HbA1c |
| `patient-003` | Sandra Williams | 40F | Depression, Chronic Pain | Sertraline + Tramadol serotonin risk |

---

## Project Structure

```
artifacts/
  api-server/               # Express MCP server (Node 24, TypeScript, esbuild)
    src/
      mcp/
        server.ts           # MCP server factory + Prompt Opinion extension declaration
        fhir/
          client.ts         # FHIR client (real HTTP or mock fallback)
          mock-data.ts      # Realistic FHIR R4 mock data
        tools/
          fhir-query.ts
          medication-review.ts
          clinical-notes.ts
          appointments.ts
          care-gaps.ts
      routes/
        mcp.ts              # Express route + FHIR header extraction
        health.ts

  healthcare-demo/          # React + Vite interactive dashboard
    src/
      pages/Dashboard.tsx   # Interactive tool runner UI
      lib/mcp-client.ts     # MCP JSON-RPC client
      App.tsx
      index.css             # Clinical teal/navy theme
```

---

## Local Development

**Requirements**: Node 24, pnpm 10+

```bash
# Install dependencies
pnpm install

# Start API server (port auto-assigned, proxied to /api)
pnpm --filter @workspace/api-server run dev

# Start demo dashboard (port auto-assigned, proxied to /)
pnpm --filter @workspace/healthcare-demo run dev

# Full typecheck
pnpm run typecheck
```

---

## Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js 24 |
| Language | TypeScript 5.9 |
| MCP SDK | `@modelcontextprotocol/sdk` 1.29 |
| API framework | Express 5 |
| Build | esbuild |
| Frontend | React 19 + Vite 7 + Tailwind CSS 4 |
| Monorepo | pnpm workspaces |

---

## Hackathon

Built for the **Prompt Opinion Agents Assemble Challenge** — a $25,000 healthcare AI hackathon focused on MCP, A2A, and FHIR interoperability.

- Platform: [promptopinion.ai](https://promptopinion.ai)
- Docs: [docs.promptopinion.ai](https://docs.promptopinion.ai)
- Challenge: [Agents Assemble](https://www.promptopinion.ai/agents-assemble-challenge)
