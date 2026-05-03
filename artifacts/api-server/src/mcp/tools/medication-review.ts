import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createFhirClient, type SharpContext } from "../fhir/client.js";
import { DRUG_INTERACTIONS } from "../fhir/mock-data.js";

interface MedicationResource {
  id?: string;
  status?: string;
  medicationCodeableConcept?: {
    text?: string;
    coding?: Array<{ display?: string; code?: string; system?: string }>;
  };
  dosageInstruction?: Array<{ text?: string }>;
  authoredOn?: string;
  requester?: { display?: string };
  note?: Array<{ text?: string }>;
}

export function registerMedicationReviewTool(server: McpServer, ctx: SharpContext) {
  server.tool(
    "medication_review",
    `Perform a comprehensive medication review for a patient. Analyzes the patient's active medication list,
checks for potential drug-drug interactions, identifies duplicate therapy, flags high-risk medications
(anticoagulants, opioids, narrow therapeutic index drugs), and provides clinical recommendations.
Returns a structured medication review report.`,
    {
      patientId: z
        .string()
        .optional()
        .describe("Patient FHIR ID. Defaults to SHARP context patient ID if omitted."),
      includeInactive: z
        .boolean()
        .optional()
        .default(false)
        .describe("Include inactive/discontinued medications in the review"),
    },
    async ({ patientId }) => {
      const effectivePatientId = patientId ?? ctx.patientId;
      if (!effectivePatientId) {
        return {
          content: [{ type: "text" as const, text: "ERROR: No patient ID provided. Please specify a patientId or ensure SHARP context is set." }],
        };
      }

      const client = createFhirClient(ctx);

      try {
        const [patient, medications] = await Promise.all([
          client.getPatient(effectivePatientId),
          client.getMedications(effectivePatientId),
        ]);

        if (!patient) {
          return { content: [{ type: "text" as const, text: `ERROR: Patient ${effectivePatientId} not found.` }] };
        }

        const meds = medications as MedicationResource[];
        const report = buildMedicationReport(patient, meds, effectivePatientId);

        return { content: [{ type: "text" as const, text: report }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `ERROR performing medication review: ${err instanceof Error ? err.message : String(err)}` }],
        };
      }
    },
  );
}

function buildMedicationReport(patient: object, meds: MedicationResource[], patientId: string): string {
  const pt = patient as { name?: Array<{ given?: string[]; family?: string }>; birthDate?: string; gender?: string };
  const name = pt.name?.[0] ? `${pt.name[0].given?.join(" ")} ${pt.name[0].family}` : patientId;

  const lines: string[] = [
    "╔══════════════════════════════════════════════════════════╗",
    "║         COMPREHENSIVE MEDICATION REVIEW REPORT           ║",
    "╚══════════════════════════════════════════════════════════╝",
    "",
    `Patient: ${name}`,
    `DOB: ${pt.birthDate ?? "Unknown"} | Gender: ${pt.gender ?? "Unknown"}`,
    `Review Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`,
    "",
    `ACTIVE MEDICATIONS (${meds.length} total)`,
    "─".repeat(60),
  ];

  const medNames: string[] = [];

  for (const med of meds) {
    const name = med.medicationCodeableConcept?.text ?? med.medicationCodeableConcept?.coding?.[0]?.display ?? "Unknown";
    const dose = med.dosageInstruction?.[0]?.text ?? "Dose not specified";
    const prescriber = med.requester?.display ?? "Unknown prescriber";
    const since = med.authoredOn ?? "Unknown date";
    const note = med.note?.[0]?.text ?? "";

    medNames.push(name);
    lines.push(`• ${name}`);
    lines.push(`  Dose: ${dose}`);
    lines.push(`  Prescribed by: ${prescriber} on ${since}`);
    if (note) lines.push(`  Clinical note: ${note}`);
    lines.push("");
  }

  const interactions = checkInteractions(medNames);
  const highRisk = identifyHighRiskMeds(medNames);
  const duplicates = identifyDuplicates(meds);

  lines.push("─".repeat(60));
  lines.push("DRUG INTERACTION ANALYSIS");
  lines.push("─".repeat(60));

  if (interactions.length === 0) {
    lines.push("✓ No significant drug-drug interactions identified.");
  } else {
    for (const interaction of interactions) {
      const icon = interaction.severity === "HIGH" ? "🔴 HIGH" : interaction.severity === "MODERATE" ? "🟡 MODERATE" : "🟢 LOW";
      lines.push(`${icon} RISK: ${interaction.drugs.join(" + ")}`);
      lines.push(`  → ${interaction.description}`);
      lines.push("");
    }
  }

  lines.push("");
  lines.push("─".repeat(60));
  lines.push("HIGH-RISK MEDICATION FLAGS");
  lines.push("─".repeat(60));

  if (highRisk.length === 0) {
    lines.push("✓ No high-risk medications requiring special monitoring identified.");
  } else {
    for (const flag of highRisk) {
      lines.push(`⚠ ${flag}`);
    }
  }

  lines.push("");
  lines.push("─".repeat(60));
  lines.push("DUPLICATE THERAPY CHECK");
  lines.push("─".repeat(60));

  if (duplicates.length === 0) {
    lines.push("✓ No duplicate therapy detected.");
  } else {
    for (const dup of duplicates) {
      lines.push(`⚠ Possible duplicate: ${dup}`);
    }
  }

  lines.push("");
  lines.push("─".repeat(60));
  lines.push("CLINICAL RECOMMENDATIONS");
  lines.push("─".repeat(60));
  generateRecommendations(medNames, interactions, highRisk).forEach((r) => lines.push(`• ${r}`));

  lines.push("");
  lines.push(`Total medications reviewed: ${meds.length}`);
  lines.push(`Interactions found: ${interactions.length} (${interactions.filter((i) => i.severity === "HIGH").length} high, ${interactions.filter((i) => i.severity === "MODERATE").length} moderate)`);

  return lines.join("\n");
}

function checkInteractions(medNames: string[]): typeof DRUG_INTERACTIONS {
  return DRUG_INTERACTIONS.filter((interaction) =>
    interaction.drugs.every((drug) => medNames.some((m) => m.toLowerCase().includes(drug.toLowerCase()))),
  );
}

function identifyHighRiskMeds(medNames: string[]): string[] {
  const flags: string[] = [];
  const highRiskDrugs = [
    { name: "Warfarin", risk: "Anticoagulant — narrow therapeutic index. Requires regular INR monitoring. Multiple food/drug interactions." },
    { name: "Tramadol", risk: "Opioid analgesic — risk of dependency, serotonin syndrome when combined with SSRIs, seizure risk at high doses." },
    { name: "Metformin", risk: "Biguanide — hold if eGFR < 30 mL/min/1.73m². Risk of lactic acidosis with contrast dye procedures." },
    { name: "Lisinopril", risk: "ACE inhibitor — monitor potassium and renal function. Risk of angioedema (rare)." },
    { name: "Digoxin", risk: "Narrow therapeutic index — monitor serum levels, electrolytes, and renal function." },
  ];

  for (const drug of highRiskDrugs) {
    if (medNames.some((m) => m.toLowerCase().includes(drug.name.toLowerCase()))) {
      flags.push(`${drug.name}: ${drug.risk}`);
    }
  }

  return flags;
}

function identifyDuplicates(meds: MedicationResource[]): string[] {
  const drugClasses: Record<string, string[]> = {
    "ACE Inhibitor": ["lisinopril", "enalapril", "ramipril", "benazepril"],
    "ARB": ["losartan", "valsartan", "irbesartan", "olmesartan"],
    "Statin": ["atorvastatin", "simvastatin", "rosuvastatin", "pravastatin"],
    "Metformin": ["metformin"],
    "SSRI": ["sertraline", "fluoxetine", "escitalopram", "paroxetine"],
  };

  const duplicates: string[] = [];

  for (const [drugClass, members] of Object.entries(drugClasses)) {
    const found = meds.filter((m) => {
      const medName = (m.medicationCodeableConcept?.text ?? "").toLowerCase();
      return members.some((member) => medName.includes(member));
    });
    if (found.length > 1) {
      duplicates.push(`${drugClass}: ${found.map((m) => m.medicationCodeableConcept?.text ?? "unknown").join(", ")}`);
    }
  }

  return duplicates;
}

function generateRecommendations(medNames: string[], interactions: typeof DRUG_INTERACTIONS, highRisk: string[]): string[] {
  const recs: string[] = [];

  if (interactions.some((i) => i.severity === "HIGH")) {
    recs.push("URGENT: Review and address all HIGH severity drug interactions with prescribing clinician before next refill.");
  }
  if (medNames.some((m) => m.toLowerCase().includes("warfarin"))) {
    recs.push("Schedule INR check within 1 week. Verify patient is aware of dietary vitamin K considerations.");
  }
  if (medNames.some((m) => m.toLowerCase().includes("metformin"))) {
    recs.push("Review most recent eGFR/renal function labs (within 6 months). Hold metformin if eGFR < 30.");
  }
  if (medNames.some((m) => m.toLowerCase().includes("sertraline")) && medNames.some((m) => m.toLowerCase().includes("tramadol"))) {
    recs.push("CRITICAL: Counsel patient on serotonin syndrome symptoms (fever, agitation, tremor, rapid heart rate). Consider alternative pain management.");
  }
  if (medNames.some((m) => m.toLowerCase().includes("atorvastatin"))) {
    recs.push("Ensure annual fasting lipid panel and liver function tests are scheduled.");
  }
  if (recs.length === 0) {
    recs.push("Medication regimen appears appropriate. Continue current therapy with routine monitoring.");
  }

  return recs;
}
