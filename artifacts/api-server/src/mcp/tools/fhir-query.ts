import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createFhirClient, type SharpContext } from "../fhir/client.js";
import { MOCK_PATIENTS } from "../fhir/mock-data.js";

export function registerFhirQueryTool(server: McpServer, ctx: SharpContext) {
  server.tool(
    "fhir_query",
    `Query FHIR R4 resources for a patient. Supports resourceTypes: Patient, MedicationRequest, Condition, Observation, DocumentReference, Appointment.
If a patient ID is available in the SHARP context, it will be used automatically unless overridden.
Returns raw FHIR resources as JSON.`,
    {
      resourceType: z
        .enum(["Patient", "MedicationRequest", "Condition", "Observation", "DocumentReference", "Appointment"])
        .describe("The FHIR R4 resource type to query"),
      patientId: z
        .string()
        .optional()
        .describe("Patient FHIR ID (e.g. patient-001). Defaults to the SHARP context patient if omitted."),
      params: z
        .record(z.string())
        .optional()
        .describe("Additional FHIR query parameters as key-value pairs (e.g. {status: 'active', _count: '10'})"),
    },
    async ({ resourceType, patientId, params }) => {
      const client = createFhirClient(ctx);
      const effectivePatientId = patientId ?? ctx.patientId;

      try {
        let results: object[];

        if (resourceType === "Patient" && !effectivePatientId) {
          const nameQuery = params?.["name"];
          if (nameQuery) {
            results = await client.searchPatients(nameQuery);
          } else {
            results = MOCK_PATIENTS;
          }
        } else if (!effectivePatientId) {
          return {
            content: [
              {
                type: "text" as const,
                text: `ERROR: No patient ID provided and no SHARP context patient ID available. Please specify a patientId.`,
              },
            ],
          };
        } else {
          const queryParams: Record<string, string> = {
            patient: effectivePatientId,
            ...params,
          };
          results = await client.queryResource(resourceType, queryParams);
        }

        const summary = formatFhirResults(resourceType, results, effectivePatientId);

        return {
          content: [
            {
              type: "text" as const,
              text: summary,
            },
          ],
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text" as const,
              text: `ERROR querying FHIR ${resourceType}: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        };
      }
    },
  );
}

function formatFhirResults(resourceType: string, results: object[], patientId?: string): string {
  if (results.length === 0) {
    return `No ${resourceType} resources found${patientId ? ` for patient ${patientId}` : ""}.`;
  }

  const lines: string[] = [
    `FHIR Query Results: ${resourceType}${patientId ? ` for patient/${patientId}` : ""}`,
    `Total records: ${results.length}`,
    "─".repeat(60),
  ];

  for (const resource of results) {
    lines.push(JSON.stringify(resource, null, 2));
    lines.push("─".repeat(40));
  }

  return lines.join("\n");
}
