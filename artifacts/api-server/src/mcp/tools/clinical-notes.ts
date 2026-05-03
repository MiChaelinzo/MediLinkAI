import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createFhirClient, type SharpContext } from "../fhir/client.js";

type NoteContentItem = { attachment?: { contentType?: string; data?: string; url?: string; title?: string } };

interface DocumentReference {
  id?: string;
  type?: { text?: string; coding?: Array<{ display?: string }> };
  date?: string;
  author?: Array<{ display?: string }>;
  content?: NoteContentItem[];
}

export function registerClinicalNotesTool(server: McpServer, ctx: SharpContext) {
  server.tool(
    "summarize_clinical_notes",
    `Retrieve and summarize clinical notes (progress notes, H&Ps, consult notes) for a patient.
Extracts key clinical findings including diagnoses, medications changes, vital signs, lab results,
and follow-up plans from FHIR DocumentReference resources.
Returns a structured clinical summary organized by encounter date.`,
    {
      patientId: z
        .string()
        .optional()
        .describe("Patient FHIR ID. Defaults to SHARP context patient ID if omitted."),
      noteType: z
        .string()
        .optional()
        .describe("Filter by note type keyword (e.g. 'progress', 'cardiology', 'consult', 'H&P')"),
      maxNotes: z
        .number()
        .optional()
        .default(5)
        .describe("Maximum number of notes to include in the summary (default 5, max 10)"),
    },
    async ({ patientId, noteType, maxNotes = 5 }) => {
      const effectivePatientId = patientId ?? ctx.patientId;
      if (!effectivePatientId) {
        return {
          content: [{ type: "text" as const, text: "ERROR: No patient ID provided. Please specify a patientId or ensure SHARP context is set." }],
        };
      }

      const client = createFhirClient(ctx);

      try {
        const [patient, notes] = await Promise.all([
          client.getPatient(effectivePatientId),
          client.getClinicalNotes(effectivePatientId),
        ]);

        if (!patient) {
          return { content: [{ type: "text" as const, text: `ERROR: Patient ${effectivePatientId} not found.` }] };
        }

        let filteredNotes = notes as DocumentReference[];

        if (noteType) {
          const filter = noteType.toLowerCase();
          filteredNotes = filteredNotes.filter((n) => {
            const typeText = (n.type?.text ?? n.type?.coding?.[0]?.display ?? "").toLowerCase();
            const author = (n.author?.[0]?.display ?? "").toLowerCase();
            return typeText.includes(filter) || author.includes(filter);
          });
        }

        filteredNotes = filteredNotes.slice(0, Math.min(maxNotes, 10));

        const pt = patient as { name?: Array<{ given?: string[]; family?: string }>; birthDate?: string; gender?: string };
        const patientName = pt.name?.[0] ? `${pt.name[0].given?.join(" ")} ${pt.name[0].family}` : effectivePatientId;

        const summary = buildNotesSummary(patientName, pt, filteredNotes, notes.length);

        return { content: [{ type: "text" as const, text: summary }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `ERROR retrieving clinical notes: ${err instanceof Error ? err.message : String(err)}` }],
        };
      }
    },
  );
}

function decodeNoteContent(attachment: NoteContentItem): string {
  const att = attachment?.attachment;
  if (!att) return "";

  if (att.data) {
    try {
      return Buffer.from(att.data, "base64").toString("utf-8");
    } catch {
      return att.data;
    }
  }

  return att.url ?? att.title ?? "";
}

function extractKeyFindings(noteText: string): {
  diagnoses: string[];
  medications: string[];
  vitals: string[];
  labs: string[];
  plan: string[];
  followUp: string;
} {
  const lines = noteText.split("\n").map((l) => l.trim()).filter(Boolean);
  const findings = { diagnoses: [] as string[], medications: [] as string[], vitals: [] as string[], labs: [] as string[], plan: [] as string[], followUp: "" };

  let currentSection = "";

  for (const line of lines) {
    const upper = line.toUpperCase();

    if (upper.includes("ASSESSMENT") || upper.includes("DIAGNOSIS") || upper.includes("IMPRESSION")) {
      currentSection = "assessment";
    } else if (upper.includes("PLAN:") || upper.match(/^\d+\./)) {
      currentSection = "plan";
    } else if (upper.includes("VITALS") || upper.includes("VITAL SIGNS")) {
      currentSection = "vitals";
    } else if (upper.includes("LABS:") || upper.includes("LABORATORY")) {
      currentSection = "labs";
    } else if (upper.includes("MEDICATION") || upper.includes("PRESCRI")) {
      currentSection = "meds";
    } else if (upper.includes("FOLLOW") || upper.includes("RETURN")) {
      findings.followUp = line;
      currentSection = "";
    }

    if (line.match(/BP\s*[\d/]+/) || line.match(/BLOOD PRESSURE/) || line.match(/HR\s*\d+/) || line.match(/Wt\s*\d+/i) || line.match(/BMI/i)) {
      const vitalLine = line.replace(/^vitals?:?\s*/i, "").trim();
      if (vitalLine && !findings.vitals.includes(vitalLine)) {
        findings.vitals.push(vitalLine);
      }
    }

    if (line.match(/HbA1c|INR|glucose|lipid|LFT|eGFR|CMP|CBC/i)) {
      const labLine = line.replace(/^labs?:?\s*/i, "").trim();
      if (labLine && !findings.labs.includes(labLine)) {
        findings.labs.push(labLine);
      }
    }

    if (currentSection === "assessment" && line.match(/^\d+\.|Type\s+\d|Hyper|Diabetes|Atrial|Depres|Anxiety|Chronic/i)) {
      findings.diagnoses.push(line.replace(/^\d+\.\s*/, "").trim());
    }

    if (currentSection === "plan" && line.match(/^\d+\.|Continue|Increase|Decrease|Start|Add|Refer|Monitor|Schedule/i)) {
      findings.plan.push(line.replace(/^\d+\.\s*/, "").trim());
    }
  }

  return findings;
}

function buildNotesSummary(
  patientName: string,
  pt: { birthDate?: string; gender?: string },
  notes: DocumentReference[],
  totalNotes: number,
): string {
  const lines: string[] = [
    "╔══════════════════════════════════════════════════════════╗",
    "║              CLINICAL NOTES SUMMARY                      ║",
    "╚══════════════════════════════════════════════════════════╝",
    "",
    `Patient: ${patientName}`,
    `DOB: ${pt.birthDate ?? "Unknown"} | Gender: ${pt.gender ?? "Unknown"}`,
    `Summary Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`,
    `Notes retrieved: ${notes.length} of ${totalNotes} total`,
    "",
  ];

  if (notes.length === 0) {
    lines.push("No clinical notes found matching the specified criteria.");
    return lines.join("\n");
  }

  for (const note of notes) {
    const noteType = note.type?.text ?? note.type?.coding?.[0]?.display ?? "Clinical Note";
    const date = note.date ? new Date(note.date).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "Date unknown";
    const author = note.author?.[0]?.display ?? "Unknown author";

    lines.push(`${"═".repeat(60)}`);
    lines.push(`NOTE: ${noteType}`);
    lines.push(`Date: ${date} | Author: ${author}`);
    lines.push(`${"─".repeat(60)}`);

    const rawText = note.content ? decodeNoteContent(note.content[0]) : "";
    if (rawText) {
      const findings = extractKeyFindings(rawText);

      if (findings.vitals.length > 0) {
        lines.push("\n📊 VITALS:");
        findings.vitals.forEach((v) => lines.push(`   ${v}`));
      }

      if (findings.labs.length > 0) {
        lines.push("\n🔬 LAB RESULTS:");
        findings.labs.forEach((l) => lines.push(`   ${l}`));
      }

      if (findings.diagnoses.length > 0) {
        lines.push("\n🏥 DIAGNOSES / ASSESSMENT:");
        findings.diagnoses.forEach((d) => lines.push(`   • ${d}`));
      }

      if (findings.plan.length > 0) {
        lines.push("\n📋 TREATMENT PLAN:");
        findings.plan.slice(0, 6).forEach((p) => lines.push(`   • ${p}`));
      }

      if (findings.followUp) {
        lines.push(`\n📅 FOLLOW-UP: ${findings.followUp}`);
      }

      lines.push("\n--- FULL NOTE TEXT ---");
      lines.push(rawText);
    } else {
      lines.push("(Note content not available)");
    }

    lines.push("");
  }

  const allTexts = notes.map((n) => (n.content ? decodeNoteContent(n.content[0]) : "")).join("\n");
  const allFindings = extractKeyFindings(allTexts);

  lines.push("═".repeat(60));
  lines.push("CONSOLIDATED CLINICAL SUMMARY");
  lines.push("─".repeat(60));

  const uniqueDiagnoses = [...new Set(allFindings.diagnoses)];
  if (uniqueDiagnoses.length > 0) {
    lines.push("\nActive Problems Mentioned:");
    uniqueDiagnoses.forEach((d) => lines.push(`  • ${d}`));
  }

  const recentPlans = [...new Set(allFindings.plan)];
  if (recentPlans.length > 0) {
    lines.push("\nRecent Plan Items:");
    recentPlans.slice(0, 8).forEach((p) => lines.push(`  • ${p}`));
  }

  return lines.join("\n");
}
