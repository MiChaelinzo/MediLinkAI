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
