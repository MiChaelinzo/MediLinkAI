import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type SharpContext } from "./fhir/client.js";
import { registerFhirQueryTool } from "./tools/fhir-query.js";
import { registerMedicationReviewTool } from "./tools/medication-review.js";
import { registerClinicalNotesTool } from "./tools/clinical-notes.js";
import { registerAppointmentsTool } from "./tools/appointments.js";
import { registerCareGapsTool } from "./tools/care-gaps.js";

export function createHealthcareMcpServer(ctx: SharpContext): McpServer {
  const server = new McpServer(
    {
      name: "healthcare-mcp-server",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
        extensions: {
          "ai.promptopinion/fhir-context": {
            scopes: [
              { name: "patient/Patient.rs", required: true },
              { name: "patient/MedicationRequest.rs", required: false },
              { name: "patient/Condition.rs", required: false },
              { name: "patient/Observation.rs", required: false },
              { name: "patient/DocumentReference.rs", required: false },
              { name: "patient/Appointment.crus", required: false },
            ],
          },
        },
      },
    },
  );

  registerFhirQueryTool(server, ctx);
  registerMedicationReviewTool(server, ctx);
  registerClinicalNotesTool(server, ctx);
  registerAppointmentsTool(server, ctx);
  registerCareGapsTool(server, ctx);

  return server;
}

export type { SharpContext };
