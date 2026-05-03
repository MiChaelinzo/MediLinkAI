import { Router, type IRouter, type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createHealthcareMcpServer, type SharpContext } from "../mcp/server.js";

const router: IRouter = Router();

function extractSharpContext(req: Request): SharpContext {
  return {
    patientId: (req.headers["x-patient-id"] ?? req.headers["x-sharp-patient-id"]) as string | undefined,
    fhirBaseUrl: (req.headers["x-fhir-server-url"] ?? req.headers["x-sharp-fhir-base-url"]) as string | undefined,
    fhirToken: (req.headers["x-fhir-access-token"] ?? req.headers["x-sharp-fhir-token"]) as string | undefined,
  };
}

async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const ctx = extractSharpContext(req);
  const mcpServer = createHealthcareMcpServer(ctx);

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    transport.close().catch(() => {});
    mcpServer.close().catch(() => {});
  });

  await mcpServer.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

router.post("/mcp", (req, res, next) => {
  handleMcpRequest(req, res).catch(next);
});

router.get("/mcp", (req, res, next) => {
  handleMcpRequest(req, res).catch(next);
});

router.delete("/mcp", (req, res, next) => {
  handleMcpRequest(req, res).catch(next);
});

router.get("/mcp/tools", (_req, res) => {
  res.json({
    serverName: "healthcare-mcp-server",
    version: "1.0.0",
    description: "Healthcare AI MCP Server — FHIR R4 integrated tools for clinical decision support",
    fhirContext: {
      extension: "ai.promptopinion/fhir-context",
      description: "PromptOpinion sends FHIR context via these headers when the extension is enabled",
      headers: {
        "X-FHIR-Server-URL": "The URL to the FHIR server (always sent)",
        "X-FHIR-Access-Token": "OAuth2 bearer token for FHIR server access (optional)",
        "X-Patient-ID": "The ID of the patient in context (optional — absent means system-level)",
        "X-FHIR-Refresh-Token": "Refresh token (only if offline_access scope granted)",
        "X-FHIR-Refresh-Url": "URL to refresh the access token (only if offline_access scope granted)",
      },
      smartScopes: [
        { name: "patient/Patient.rs", required: true },
        { name: "patient/MedicationRequest.rs", required: false },
        { name: "patient/Condition.rs", required: false },
        { name: "patient/Observation.rs", required: false },
        { name: "patient/DocumentReference.rs", required: false },
        { name: "patient/Appointment.crus", required: false },
      ],
    },
    tools: [
      {
        name: "fhir_query",
        description: "Query FHIR R4 resources for a patient (Patient, MedicationRequest, Condition, Observation, DocumentReference, Appointment)",
        inputSchema: {
          resourceType: "enum: Patient | MedicationRequest | Condition | Observation | DocumentReference | Appointment",
          patientId: "string (optional, uses SHARP context if omitted)",
          params: "object (optional, additional FHIR query parameters)",
        },
      },
      {
        name: "medication_review",
        description: "Comprehensive medication review: drug interactions, high-risk meds, duplicate therapy, clinical recommendations",
        inputSchema: {
          patientId: "string (optional)",
          includeInactive: "boolean (optional, default false)",
        },
      },
      {
        name: "summarize_clinical_notes",
        description: "Retrieve and summarize FHIR DocumentReference clinical notes with structured extraction of vitals, labs, diagnoses, and plans",
        inputSchema: {
          patientId: "string (optional)",
          noteType: "string (optional, filter keyword e.g. 'progress', 'cardiology')",
          maxNotes: "number (optional, default 5)",
        },
      },
      {
        name: "schedule_appointment",
        description: "List, create, or cancel FHIR Appointment resources for a patient",
        inputSchema: {
          action: "enum: list | create | cancel",
          patientId: "string (optional)",
          status: "enum: booked | fulfilled | cancelled | all (optional)",
          appointmentId: "string (required for cancel)",
          newAppointment: "object (required for create): { startDateTime, durationMinutes, serviceType, appointmentType, providerName, reason }",
        },
      },
      {
        name: "identify_care_gaps",
        description: "Identify quality-of-care gaps based on HEDIS, CMS, and USPSTF guidelines. Covers chronic disease, preventive screenings, medications, and behavioral health.",
        inputSchema: {
          patientId: "string (optional)",
          categories: "array of: preventive | chronic_disease | medications | behavioral_health | all",
        },
      },
    ],
  });
});

export default router;
