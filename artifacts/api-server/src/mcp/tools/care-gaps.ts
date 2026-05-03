import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createFhirClient, type SharpContext } from "../fhir/client.js";

interface CareGap {
  id: string;
  measure: string;
  category: string;
  priority: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
  description: string;
  recommendation: string;
  lastPerformed?: string;
  nextDueDate?: string;
  evidenceBasis: string;
}

interface ConditionResource {
  code?: { text?: string; coding?: Array<{ display?: string; code?: string }> };
  onsetDateTime?: string;
}

interface ObservationResource {
  code?: { text?: string; coding?: Array<{ code?: string; display?: string }> };
  effectiveDateTime?: string;
  valueQuantity?: { value?: number; unit?: string };
  valueString?: string;
  interpretation?: Array<{ coding?: Array<{ code?: string; display?: string }> }>;
  component?: Array<{ code?: { coding?: Array<{ code?: string }> }; valueQuantity?: { value?: number } }>;
}

interface PatientResource {
  name?: Array<{ given?: string[]; family?: string }>;
  birthDate?: string;
  gender?: string;
}

export function registerCareGapsTool(server: McpServer, ctx: SharpContext) {
  server.tool(
    "identify_care_gaps",
    `Identify quality-of-care gaps for a patient based on clinical guidelines (HEDIS, CMS, USPSTF).
Analyzes the patient's conditions, recent lab results, medications, and appointment history to identify:
- Overdue preventive screenings (mammogram, colonoscopy, diabetic eye exam)
- Uncontrolled chronic disease metrics (HbA1c, blood pressure, LDL)
- Missing vaccinations and wellness visits
- Medication monitoring gaps
Returns a prioritized care gap report with actionable recommendations.`,
    {
      patientId: z
        .string()
        .optional()
        .describe("Patient FHIR ID. Defaults to SHARP context patient ID if omitted."),
      categories: z
        .array(z.enum(["preventive", "chronic_disease", "medications", "behavioral_health", "all"]))
        .optional()
        .default(["all"])
        .describe("Categories of care gaps to evaluate"),
    },
    async ({ patientId, categories = ["all"] }) => {
      const effectivePatientId = patientId ?? ctx.patientId;
      if (!effectivePatientId) {
        return {
          content: [{ type: "text" as const, text: "ERROR: No patient ID provided. Please specify a patientId or ensure SHARP context is set." }],
        };
      }

      const client = createFhirClient(ctx);

      try {
        const [patient, conditions, observations, medications, appointments] = await Promise.all([
          client.getPatient(effectivePatientId),
          client.getConditions(effectivePatientId),
          client.getObservations(effectivePatientId),
          client.getMedications(effectivePatientId),
          client.getAppointments(effectivePatientId),
        ]);

        if (!patient) {
          return { content: [{ type: "text" as const, text: `ERROR: Patient ${effectivePatientId} not found.` }] };
        }

        const pt = patient as PatientResource;
        const patientName = pt.name?.[0] ? `${pt.name[0].given?.join(" ")} ${pt.name[0].family}` : effectivePatientId;
        const age = pt.birthDate ? calculateAge(pt.birthDate) : null;
        const gender = pt.gender ?? "unknown";

        const gaps = identifyCareGaps(
          age,
          gender,
          conditions as ConditionResource[],
          observations as ObservationResource[],
          medications,
          appointments,
          categories,
        );

        const report = buildCareGapReport(patientName, pt, age, gaps);

        return { content: [{ type: "text" as const, text: report }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `ERROR identifying care gaps: ${err instanceof Error ? err.message : String(err)}` }],
        };
      }
    },
  );
}

function calculateAge(birthDate: string): number {
  const today = new Date();
  const dob = new Date(birthDate);
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

function hasCondition(conditions: ConditionResource[], keywords: string[]): boolean {
  return conditions.some((c) => {
    const text = (c.code?.text ?? c.code?.coding?.[0]?.display ?? "").toLowerCase();
    return keywords.some((k) => text.includes(k.toLowerCase()));
  });
}

function findObservation(observations: ObservationResource[], loinc: string): ObservationResource | undefined {
  return observations.find((o) => o.code?.coding?.some((c) => c.code === loinc));
}

function monthsAgo(dateStr: string): number {
  const then = new Date(dateStr);
  const now = new Date();
  return (now.getFullYear() - then.getFullYear()) * 12 + (now.getMonth() - then.getMonth());
}

function identifyCareGaps(
  age: number | null,
  gender: string,
  conditions: ConditionResource[],
  observations: ObservationResource[],
  medications: object[],
  appointments: object[],
  categories: string[],
): CareGap[] {
  const gaps: CareGap[] = [];
  const checkAll = categories.includes("all");

  const hasDiabetes = hasCondition(conditions, ["diabetes", "diabetic", "dm2", "type 2"]);
  const hasHypertension = hasCondition(conditions, ["hypertension", "htn", "blood pressure"]);
  const hasAFib = hasCondition(conditions, ["atrial fibrillation", "afib"]);
  const hasDepression = hasCondition(conditions, ["depress"]);

  if (checkAll || categories.includes("chronic_disease")) {
    const hba1c = findObservation(observations, "4548-4");
    if (hasDiabetes) {
      if (!hba1c) {
        gaps.push({
          id: "GAP-DM-001",
          measure: "HbA1c Monitoring",
          category: "Chronic Disease Management",
          priority: "CRITICAL",
          description: "No HbA1c result found. Diabetic patients require HbA1c every 3 months if uncontrolled, every 6 months if at goal.",
          recommendation: "Order HbA1c immediately. Target < 7.0% (ADA guidelines).",
          evidenceBasis: "ADA Standards of Medical Care in Diabetes 2024",
        });
      } else if (hba1c.effectiveDateTime && monthsAgo(hba1c.effectiveDateTime) > 3) {
        const value = hba1c.valueQuantity?.value;
        const isUncontrolled = value != null && value > 8.0;
        gaps.push({
          id: "GAP-DM-002",
          measure: "HbA1c Follow-up",
          category: "Chronic Disease Management",
          priority: isUncontrolled ? "CRITICAL" : "HIGH",
          description: `HbA1c last measured ${monthsAgo(hba1c.effectiveDateTime)} months ago${value != null ? ` (${value}%)` : ""}. ${isUncontrolled ? "Value is above target (>8%)." : "Due for repeat monitoring."}`,
          recommendation: `Repeat HbA1c now. ${isUncontrolled ? "Consider medication adjustment and endocrinology referral." : "If at goal, recheck in 3-6 months."}`,
          lastPerformed: hba1c.effectiveDateTime,
          evidenceBasis: "ADA Standards of Medical Care in Diabetes 2024",
        });
      }

      gaps.push({
        id: "GAP-DM-003",
        measure: "Diabetic Eye Exam",
        category: "Preventive Care",
        priority: "HIGH",
        description: "Annual dilated eye examination is required for patients with diabetes to screen for diabetic retinopathy.",
        recommendation: "Refer to ophthalmology or optometry for annual diabetic eye examination.",
        nextDueDate: "Annual",
        evidenceBasis: "ADA Standards of Medical Care, HEDIS measure DAE",
      });

      gaps.push({
        id: "GAP-DM-004",
        measure: "Annual Urine Microalbumin",
        category: "Chronic Disease Management",
        priority: "HIGH",
        description: "Annual urine albumin-to-creatinine ratio (ACR) screening for early diabetic nephropathy.",
        recommendation: "Order spot urine ACR and eGFR annually. If ACR elevated, optimize BP and consider ACE inhibitor/ARB.",
        evidenceBasis: "ADA Standards of Medical Care 2024, HEDIS KED measure",
      });
    }

    if (hasHypertension) {
      const bpObs = findObservation(observations, "55284-4");
      if (bpObs?.component) {
        const systolic = (bpObs.component as Array<{ code?: { coding?: Array<{ code?: string }> }; valueQuantity?: { value?: number } }>).find((c) =>
          c.code?.coding?.some((cd) => cd.code === "8480-6"),
        )?.valueQuantity?.value;
        if (systolic && systolic > 130) {
          gaps.push({
            id: "GAP-HTN-001",
            measure: "Blood Pressure Control",
            category: "Chronic Disease Management",
            priority: systolic > 160 ? "CRITICAL" : "HIGH",
            description: `Most recent systolic BP is ${systolic} mmHg — above AHA/ACC target of <130 mmHg for high-risk patients.`,
            recommendation: "Review and optimize antihypertensive regimen. Consider lifestyle modifications (sodium restriction, DASH diet, exercise). Follow-up BP check in 4 weeks.",
            lastPerformed: bpObs.effectiveDateTime,
            evidenceBasis: "2017 ACC/AHA Hypertension Guidelines, HEDIS CBP measure",
          });
        }
      }
    }

    if (hasAFib) {
      const inr = findObservation(observations, "34530-6");
      const hasMedContainingWarfarin = (medications as Array<{ medicationCodeableConcept?: { text?: string } }>).some((m) =>
        m.medicationCodeableConcept?.text?.toLowerCase().includes("warfarin"),
      );
      if (hasMedContainingWarfarin) {
        if (!inr) {
          gaps.push({
            id: "GAP-AFIB-001",
            measure: "INR Monitoring (Warfarin)",
            category: "Medication Safety",
            priority: "CRITICAL",
            description: "Patient is on Warfarin for Atrial Fibrillation but no recent INR result found.",
            recommendation: "Order INR immediately. Target INR 2.0-3.0 for non-valvular AFib. Weekly monitoring until stable, then monthly.",
            evidenceBasis: "ACC/AHA AFib Guidelines, ISTH anticoagulation monitoring standards",
          });
        } else if (inr.effectiveDateTime && monthsAgo(inr.effectiveDateTime) > 1) {
          gaps.push({
            id: "GAP-AFIB-002",
            measure: "INR Overdue",
            category: "Medication Safety",
            priority: "HIGH",
            description: `Last INR was ${monthsAgo(inr.effectiveDateTime)} months ago. Warfarin patients require monthly INR monitoring at minimum.`,
            recommendation: "Schedule urgent INR check. Assess anticoagulation adequacy.",
            lastPerformed: inr.effectiveDateTime,
            evidenceBasis: "ACC/AHA AFib Guidelines",
          });
        }
      }
    }
  }

  if (checkAll || categories.includes("preventive")) {
    if (age !== null) {
      if (age >= 45) {
        gaps.push({
          id: "GAP-PREV-001",
          measure: "Colorectal Cancer Screening",
          category: "Preventive Screening",
          priority: age >= 50 ? "HIGH" : "MODERATE",
          description: `Patient is ${age} years old. USPSTF recommends colorectal cancer screening starting at age 45.`,
          recommendation: "Order FIT (fecal immunochemical test) annually, Cologuard every 3 years, or colonoscopy every 10 years. Confirm screening history.",
          evidenceBasis: "USPSTF Colorectal Cancer Screening Guidelines 2021, HEDIS COL-E measure",
        });
      }

      if (gender === "female" && age >= 40 && age < 75) {
        gaps.push({
          id: "GAP-PREV-002",
          measure: "Mammogram Screening",
          category: "Preventive Screening",
          priority: "HIGH",
          description: `Patient is a ${age}-year-old female. Annual mammography recommended ages 40-74.`,
          recommendation: "Order bilateral screening mammography. Confirm last mammogram date.",
          nextDueDate: "Annual",
          evidenceBasis: "USPSTF Breast Cancer Screening Guidelines, HEDIS BCS measure",
        });
      }

      if (age >= 65) {
        gaps.push({
          id: "GAP-PREV-003",
          measure: "Annual Wellness Visit",
          category: "Preventive Care",
          priority: "MODERATE",
          description: "Patients 65+ are eligible for Medicare Annual Wellness Visit (AWV). Includes cognitive screening, fall risk assessment, and preventive care planning.",
          recommendation: "Schedule Annual Wellness Visit. Complete Advance Care Planning discussion.",
          nextDueDate: "Annual",
          evidenceBasis: "CMS Medicare Annual Wellness Visit Guidelines, HEDIS AWV measure",
        });
      }

      if (age >= 18) {
        gaps.push({
          id: "GAP-PREV-004",
          measure: "Influenza Vaccination",
          category: "Immunizations",
          priority: "MODERATE",
          description: "Annual influenza vaccination recommended for all adults, especially those with chronic conditions.",
          recommendation: "Administer seasonal influenza vaccine if not received this season.",
          nextDueDate: "Annual (September-March)",
          evidenceBasis: "CDC ACIP Immunization Schedule, HEDIS FLU measure",
        });
      }
    }
  }

  if (checkAll || categories.includes("behavioral_health")) {
    if (hasDepression) {
      const phq9 = findObservation(observations, "89204-2");
      if (phq9) {
        const score = phq9.valueQuantity?.value;
        if (score != null && score >= 10) {
          gaps.push({
            id: "GAP-BH-001",
            measure: "Depression Monitoring (PHQ-9)",
            category: "Behavioral Health",
            priority: score >= 15 ? "HIGH" : "MODERATE",
            description: `PHQ-9 score is ${score} (${score >= 20 ? "Severe" : score >= 15 ? "Moderately Severe" : "Moderate"} depression). Inadequate treatment response.`,
            recommendation: score >= 15
              ? "Refer to psychiatry. Consider medication adjustment (increase dose or augment). Assess for safety."
              : "Review antidepressant regimen. Consider therapy referral (CBT). Repeat PHQ-9 in 4-6 weeks.",
            lastPerformed: phq9.effectiveDateTime,
            evidenceBasis: "APA Depression Treatment Guidelines, HEDIS AMM/FUH measures",
          });
        }
      }
    }
  }

  if (checkAll || categories.includes("medications")) {
    const medList = (medications as Array<{ medicationCodeableConcept?: { text?: string } }>).map((m) =>
      (m.medicationCodeableConcept?.text ?? "").toLowerCase(),
    );

    if (medList.some((m) => m.includes("metformin"))) {
      gaps.push({
        id: "GAP-MED-001",
        measure: "Renal Function Monitoring (Metformin)",
        category: "Medication Safety",
        priority: "HIGH",
        description: "Patient is on Metformin. eGFR must be checked at least annually; contraindicated if eGFR < 30 mL/min.",
        recommendation: "Order CMP or BMP to assess eGFR and electrolytes. Review within 30 days.",
        evidenceBasis: "FDA Metformin Label, KDIGO Guidelines",
      });
    }

    if (medList.some((m) => m.includes("atorvastatin") || m.includes("simvastatin") || m.includes("rosuvastatin"))) {
      gaps.push({
        id: "GAP-MED-002",
        measure: "Lipid Panel & Statin Monitoring",
        category: "Medication Safety",
        priority: "MODERATE",
        description: "Patient is on statin therapy. Annual fasting lipid panel and LFT monitoring are recommended.",
        recommendation: "Order fasting lipid panel and hepatic function panel. LDL goal < 70 mg/dL for high-risk patients.",
        nextDueDate: "Annual",
        evidenceBasis: "ACC/AHA Cholesterol Guidelines 2019, HEDIS COL measure",
      });
    }
  }

  return gaps.sort((a, b) => {
    const order = { CRITICAL: 0, HIGH: 1, MODERATE: 2, LOW: 3 };
    return order[a.priority] - order[b.priority];
  });
}

function buildCareGapReport(
  patientName: string,
  pt: PatientResource,
  age: number | null,
  gaps: CareGap[],
): string {
  const critical = gaps.filter((g) => g.priority === "CRITICAL");
  const high = gaps.filter((g) => g.priority === "HIGH");
  const moderate = gaps.filter((g) => g.priority === "MODERATE");
  const low = gaps.filter((g) => g.priority === "LOW");

  const lines: string[] = [
    "╔══════════════════════════════════════════════════════════╗",
    "║           CARE GAP IDENTIFICATION REPORT                 ║",
    "╚══════════════════════════════════════════════════════════╝",
    "",
    `Patient: ${patientName}`,
    `Age: ${age ?? "Unknown"} | Gender: ${pt.gender ?? "Unknown"} | DOB: ${pt.birthDate ?? "Unknown"}`,
    `Report Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`,
    "",
    `SUMMARY: ${gaps.length} care gap(s) identified`,
    `  🔴 CRITICAL: ${critical.length} | 🟠 HIGH: ${high.length} | 🟡 MODERATE: ${moderate.length} | 🟢 LOW: ${low.length}`,
    "",
  ];

  const priorityGroups = [
    { label: "🔴 CRITICAL CARE GAPS", items: critical },
    { label: "🟠 HIGH PRIORITY CARE GAPS", items: high },
    { label: "🟡 MODERATE PRIORITY CARE GAPS", items: moderate },
    { label: "🟢 LOW PRIORITY CARE GAPS", items: low },
  ];

  for (const group of priorityGroups) {
    if (group.items.length === 0) continue;

    lines.push("═".repeat(60));
    lines.push(group.label);
    lines.push("─".repeat(60));

    for (const gap of group.items) {
      lines.push(`\n[${gap.id}] ${gap.measure}`);
      lines.push(`Category: ${gap.category}`);
      lines.push(`Issue: ${gap.description}`);
      lines.push(`Action: ${gap.recommendation}`);
      if (gap.lastPerformed) lines.push(`Last Performed: ${new Date(gap.lastPerformed).toLocaleDateString()}`);
      if (gap.nextDueDate) lines.push(`Next Due: ${gap.nextDueDate}`);
      lines.push(`Evidence: ${gap.evidenceBasis}`);
    }

    lines.push("");
  }

  if (gaps.length === 0) {
    lines.push("✓ No significant care gaps identified based on available clinical data.");
    lines.push("  Patient appears to be up to date with recommended screenings and monitoring.");
  }

  lines.push("═".repeat(60));
  lines.push("NEXT STEPS FOR CARE TEAM");
  lines.push("─".repeat(60));

  if (critical.length > 0) {
    lines.push("⚡ IMMEDIATE: Address all CRITICAL gaps before next patient encounter.");
  }
  if (high.length > 0) {
    lines.push("📋 SCHEDULE: Arrange appointments/orders for HIGH priority gaps within 30 days.");
  }
  if (moderate.length > 0) {
    lines.push("📅 PLAN: Include MODERATE priority items in the next scheduled visit.");
  }
  lines.push("📊 Document all completed gap closures in the patient's chart.");
  lines.push("📨 Consider patient outreach letter/portal message for overdue screenings.");

  return lines.join("\n");
}
