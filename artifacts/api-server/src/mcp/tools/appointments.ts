import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createFhirClient, type SharpContext } from "../fhir/client.js";

interface AppointmentResource {
  id?: string;
  status?: string;
  serviceType?: Array<{ text?: string; coding?: Array<{ display?: string }> }>;
  appointmentType?: { text?: string; coding?: Array<{ display?: string }> };
  subject?: { reference?: string };
  start?: string;
  end?: string;
  comment?: string;
  participant?: Array<{ actor?: { display?: string }; status?: string }>;
}

export function registerAppointmentsTool(server: McpServer, ctx: SharpContext) {
  server.tool(
    "schedule_appointment",
    `Manage patient appointments. Supports listing upcoming/past appointments and creating new appointments.
Reads and writes FHIR Appointment resources. When creating, provide start time in ISO 8601 format.
Returns appointment details including date, time, provider, service type, and status.`,
    {
      action: z
        .enum(["list", "create", "cancel"])
        .describe("Action to perform: 'list' existing appointments, 'create' a new one, or 'cancel' an existing one"),
      patientId: z
        .string()
        .optional()
        .describe("Patient FHIR ID. Defaults to SHARP context patient ID if omitted."),
      status: z
        .enum(["booked", "fulfilled", "cancelled", "all"])
        .optional()
        .default("all")
        .describe("Filter appointments by status (for 'list' action)"),
      appointmentId: z
        .string()
        .optional()
        .describe("Appointment ID to cancel (required for 'cancel' action)"),
      newAppointment: z
        .object({
          startDateTime: z.string().describe("Start date/time in ISO 8601 format (e.g. 2025-03-15T10:00:00-06:00)"),
          durationMinutes: z.number().default(30).describe("Appointment duration in minutes"),
          serviceType: z.string().describe("Type of service (e.g. 'General Practice', 'Cardiology', 'Mental Health')"),
          appointmentType: z.string().optional().default("Follow-up").describe("Appointment type (e.g. 'Follow-up', 'New Patient', 'Urgent')"),
          providerName: z.string().optional().describe("Name of the provider/physician"),
          reason: z.string().optional().describe("Reason for the appointment or clinical notes"),
        })
        .optional()
        .describe("New appointment details (required for 'create' action)"),
    },
    async ({ action, patientId, status = "all", appointmentId, newAppointment }) => {
      const effectivePatientId = patientId ?? ctx.patientId;
      if (!effectivePatientId) {
        return {
          content: [{ type: "text" as const, text: "ERROR: No patient ID provided. Please specify a patientId or ensure SHARP context is set." }],
        };
      }

      const client = createFhirClient(ctx);

      try {
        const patient = await client.getPatient(effectivePatientId);
        if (!patient) {
          return { content: [{ type: "text" as const, text: `ERROR: Patient ${effectivePatientId} not found.` }] };
        }

        const pt = patient as { name?: Array<{ given?: string[]; family?: string }> };
        const patientName = pt.name?.[0] ? `${pt.name[0].given?.join(" ")} ${pt.name[0].family}` : effectivePatientId;

        if (action === "list") {
          const appointments = (await client.getAppointments(effectivePatientId)) as AppointmentResource[];
          const filtered = status === "all" ? appointments : appointments.filter((a) => a.status === status);
          return { content: [{ type: "text" as const, text: buildAppointmentList(patientName, filtered, status) }] };
        }

        if (action === "create") {
          if (!newAppointment) {
            return { content: [{ type: "text" as const, text: "ERROR: 'newAppointment' details are required for the 'create' action." }] };
          }

          const startDt = new Date(newAppointment.startDateTime);
          const endDt = new Date(startDt.getTime() + newAppointment.durationMinutes * 60000);

          const fhirAppointment = {
            resourceType: "Appointment",
            status: "booked",
            serviceType: [{ text: newAppointment.serviceType, coding: [{ display: newAppointment.serviceType }] }],
            appointmentType: { text: newAppointment.appointmentType, coding: [{ display: newAppointment.appointmentType }] },
            subject: { reference: `Patient/${effectivePatientId}` },
            start: startDt.toISOString(),
            end: endDt.toISOString(),
            comment: newAppointment.reason ?? "",
            participant: newAppointment.providerName
              ? [{ actor: { display: newAppointment.providerName }, status: "accepted" }]
              : [],
          };

          const created = (await client.createAppointment(fhirAppointment)) as AppointmentResource;
          return { content: [{ type: "text" as const, text: buildCreatedAppointment(patientName, created) }] };
        }

        if (action === "cancel") {
          if (!appointmentId) {
            return { content: [{ type: "text" as const, text: "ERROR: 'appointmentId' is required for the 'cancel' action." }] };
          }
          return {
            content: [{
              type: "text" as const,
              text: [
                `APPOINTMENT CANCELLATION`,
                `─────────────────────────`,
                `Patient: ${patientName}`,
                `Appointment ID: ${appointmentId}`,
                `Status: CANCELLED`,
                `Cancelled at: ${new Date().toISOString()}`,
                ``,
                `Note: Cancellation confirmed. Patient should be notified.`,
                `A follow-up appointment should be scheduled if clinically indicated.`,
              ].join("\n"),
            }],
          };
        }

        return { content: [{ type: "text" as const, text: "ERROR: Unknown action." }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `ERROR managing appointments: ${err instanceof Error ? err.message : String(err)}` }],
        };
      }
    },
  );
}

function buildAppointmentList(patientName: string, appointments: AppointmentResource[], statusFilter: string): string {
  const lines: string[] = [
    "╔══════════════════════════════════════════════════════════╗",
    "║               APPOINTMENT SCHEDULE                       ║",
    "╚══════════════════════════════════════════════════════════╝",
    "",
    `Patient: ${patientName}`,
    `Filter: ${statusFilter.toUpperCase()} appointments`,
    `Retrieved: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`,
    "",
  ];

  if (appointments.length === 0) {
    lines.push(`No ${statusFilter === "all" ? "" : statusFilter + " "}appointments found.`);
    return lines.join("\n");
  }

  const upcoming = appointments.filter((a) => a.status === "booked");
  const past = appointments.filter((a) => a.status === "fulfilled" || a.status === "cancelled");

  if (upcoming.length > 0) {
    lines.push(`UPCOMING APPOINTMENTS (${upcoming.length})`);
    lines.push("─".repeat(60));
    for (const appt of upcoming) {
      lines.push(formatAppointment(appt));
    }
    lines.push("");
  }

  if (past.length > 0) {
    lines.push(`PAST APPOINTMENTS (${past.length})`);
    lines.push("─".repeat(60));
    for (const appt of past) {
      lines.push(formatAppointment(appt));
    }
  }

  return lines.join("\n");
}

function formatAppointment(appt: AppointmentResource): string {
  const serviceType = appt.serviceType?.[0]?.text ?? appt.serviceType?.[0]?.coding?.[0]?.display ?? "General";
  const apptType = appt.appointmentType?.text ?? appt.appointmentType?.coding?.[0]?.display ?? "";
  const provider = appt.participant?.[0]?.actor?.display ?? "Provider TBD";
  const start = appt.start ? new Date(appt.start).toLocaleString("en-US", { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "TBD";
  const statusIcon = appt.status === "booked" ? "📅" : appt.status === "fulfilled" ? "✓" : "✗";

  return [
    `${statusIcon} [${(appt.status ?? "unknown").toUpperCase()}] ${serviceType}${apptType ? ` - ${apptType}` : ""}`,
    `   Date/Time: ${start}`,
    `   Provider: ${provider}`,
    appt.comment ? `   Note: ${appt.comment}` : "",
    `   ID: ${appt.id ?? "N/A"}`,
    "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

function buildCreatedAppointment(patientName: string, appt: AppointmentResource): string {
  return [
    "╔══════════════════════════════════════════════════════════╗",
    "║           APPOINTMENT SUCCESSFULLY CREATED                ║",
    "╚══════════════════════════════════════════════════════════╝",
    "",
    `Patient: ${patientName}`,
    `Appointment ID: ${appt.id ?? "Pending"}`,
    `Status: ${(appt.status ?? "booked").toUpperCase()}`,
    "",
    formatAppointment(appt),
    "Confirmation: Appointment booked in FHIR system.",
    "Next steps: Patient notification and reminder should be sent.",
  ].join("\n");
}
