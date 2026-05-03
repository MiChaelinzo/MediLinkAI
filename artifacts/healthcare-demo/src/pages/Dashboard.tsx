import { useState, useCallback } from "react";
import { callTool } from "@/lib/mcp-client";
import {
  Activity,
  Pill,
  FileText,
  Calendar,
  AlertCircle,
  Search,
  User,
  ChevronRight,
  Loader2,
  CheckCircle,
  XCircle,
  Stethoscope,
  Heart,
  Shield,
} from "lucide-react";

const PATIENTS = [
  {
    id: "patient-001",
    name: "Mary Johnson",
    age: 68,
    gender: "F",
    conditions: ["DM2", "HTN", "AFib"],
    risk: "High",
  },
  {
    id: "patient-002",
    name: "Robert Chen",
    age: 52,
    gender: "M",
    conditions: ["DM2", "HTN"],
    risk: "High",
  },
  {
    id: "patient-003",
    name: "Sandra Williams",
    age: 40,
    gender: "F",
    conditions: ["Depression", "Chronic Pain"],
    risk: "Moderate",
  },
];

const TOOLS = [
  {
    id: "fhir_query",
    label: "FHIR Query",
    icon: Search,
    color: "text-blue-500",
    bgColor: "bg-blue-50",
    description: "Query any FHIR R4 resource for a patient",
    badge: "FHIR R4",
  },
  {
    id: "medication_review",
    label: "Medication Review",
    icon: Pill,
    color: "text-teal-600",
    bgColor: "bg-teal-50",
    description: "Drug interactions, high-risk flags, duplicate therapy",
    badge: "Safety",
  },
  {
    id: "summarize_clinical_notes",
    label: "Clinical Notes",
    icon: FileText,
    color: "text-purple-600",
    bgColor: "bg-purple-50",
    description: "Retrieve & summarize FHIR DocumentReference notes",
    badge: "Summary",
  },
  {
    id: "schedule_appointment",
    label: "Appointments",
    icon: Calendar,
    color: "text-orange-500",
    bgColor: "bg-orange-50",
    description: "List, create or cancel FHIR Appointment resources",
    badge: "Scheduling",
  },
  {
    id: "identify_care_gaps",
    label: "Care Gaps",
    icon: AlertCircle,
    color: "text-red-500",
    bgColor: "bg-red-50",
    description: "HEDIS / CMS / USPSTF quality-of-care gaps",
    badge: "Quality",
  },
];

function ToolForm({
  toolId,
  patientId,
}: {
  toolId: string;
  patientId: string;
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [fhirResource, setFhirResource] = useState("MedicationRequest");
  const [noteType, setNoteType] = useState("");
  const [apptAction, setApptAction] = useState<"list" | "create">("list");
  const [careCategories, setCareCategories] = useState("all");
  const [newApptDate, setNewApptDate] = useState("2025-06-15T10:00:00-06:00");
  const [newApptService, setNewApptService] = useState("General Practice");
  const [newApptProvider, setNewApptProvider] = useState("Dr. Sarah Mitchell");
  const [newApptReason, setNewApptReason] = useState("Follow-up visit");

  const run = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      let args: Record<string, unknown> = { patientId };

      if (toolId === "fhir_query") {
        args = { ...args, resourceType: fhirResource };
      } else if (toolId === "summarize_clinical_notes") {
        args = { ...args, noteType: noteType || undefined, maxNotes: 5 };
      } else if (toolId === "schedule_appointment") {
        if (apptAction === "list") {
          args = { ...args, action: "list", status: "all" };
        } else {
          args = {
            ...args,
            action: "create",
            newAppointment: {
              startDateTime: newApptDate,
              durationMinutes: 30,
              serviceType: newApptService,
              providerName: newApptProvider,
              reason: newApptReason,
            },
          };
        }
      } else if (toolId === "identify_care_gaps") {
        args = {
          ...args,
          categories: careCategories === "all" ? ["all"] : [careCategories],
        };
      }

      const res = await callTool(toolId, args, { patientId });
      setResult(res.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [
    toolId,
    patientId,
    fhirResource,
    noteType,
    apptAction,
    newApptDate,
    newApptService,
    newApptProvider,
    newApptReason,
    careCategories,
  ]);

  return (
    <div className="flex flex-col gap-4">
      {toolId === "fhir_query" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Resource Type
          </label>
          <select
            value={fhirResource}
            onChange={(e) => setFhirResource(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {[
              "Patient",
              "MedicationRequest",
              "Condition",
              "Observation",
              "DocumentReference",
              "Appointment",
            ].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </div>
      )}

      {toolId === "summarize_clinical_notes" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Filter by note type (optional)
          </label>
          <input
            type="text"
            placeholder="e.g. progress, cardiology, consult"
            value={noteType}
            onChange={(e) => setNoteType(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      )}

      {toolId === "schedule_appointment" && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            {(["list", "create"] as const).map((a) => (
              <button
                key={a}
                onClick={() => setApptAction(a)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
                  apptAction === a
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/80"
                }`}
              >
                {a === "list" ? "List Appointments" : "Create New"}
              </button>
            ))}
          </div>

          {apptAction === "create" && (
            <div className="flex flex-col gap-3 pt-1">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Start Date/Time (ISO 8601)
                </label>
                <input
                  type="text"
                  value={newApptDate}
                  onChange={(e) => setNewApptDate(e.target.value)}
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Service Type
                  </label>
                  <select
                    value={newApptService}
                    onChange={(e) => setNewApptService(e.target.value)}
                    className="rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    {[
                      "General Practice",
                      "Cardiology",
                      "Endocrinology",
                      "Nephrology",
                      "Mental Health",
                      "Ophthalmology",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Provider
                  </label>
                  <input
                    type="text"
                    value={newApptProvider}
                    onChange={(e) => setNewApptProvider(e.target.value)}
                    className="rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Reason
                </label>
                <input
                  type="text"
                  value={newApptReason}
                  onChange={(e) => setNewApptReason(e.target.value)}
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {toolId === "identify_care_gaps" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Category Filter
          </label>
          <select
            value={careCategories}
            onChange={(e) => setCareCategories(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {[
              "all",
              "preventive",
              "chronic_disease",
              "medications",
              "behavioral_health",
            ].map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ").replace(/\b\w/g, (l) => l.toUpperCase())}
              </option>
            ))}
          </select>
        </div>
      )}

      <button
        onClick={run}
        disabled={loading || !patientId}
        className="flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Running tool…
          </>
        ) : (
          <>
            <Activity className="h-4 w-4" />
            Run Tool
          </>
        )}
      </button>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="font-mono text-xs">{error}</span>
        </div>
      )}

      {result && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            <CheckCircle className="h-3.5 w-3.5 text-green-500" />
            Result
          </div>
          <div className="rounded-lg border border-border bg-muted/30 p-4 overflow-auto max-h-[500px]">
            <p className="result-text text-foreground">{result}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const [selectedPatient, setSelectedPatient] = useState(PATIENTS[0]);
  const [selectedTool, setSelectedTool] = useState(TOOLS[0]);

  const riskColor =
    selectedPatient.risk === "High"
      ? "text-red-600 bg-red-50 border-red-200"
      : "text-orange-600 bg-orange-50 border-orange-200";

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Top Nav */}
      <header className="h-14 border-b border-border bg-card flex items-center px-6 gap-4 shrink-0 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-primary">
            <Heart className="h-4 w-4 text-primary-foreground" />
          </div>
          <div>
            <span className="font-bold text-sm text-foreground">
              Healthcare MCP
            </span>
            <span className="ml-2 text-xs text-muted-foreground font-mono">
              v1.0.0
            </span>
          </div>
        </div>
        <div className="h-5 w-px bg-border mx-1" />
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Shield className="h-3.5 w-3.5 text-primary" />
          SHARP-enabled · FHIR R4 · 5 tools
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
            <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
            Server online
          </span>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-64 shrink-0 bg-sidebar border-r border-sidebar-border flex flex-col overflow-y-auto">
          {/* Patient selector */}
          <div className="p-4 border-b border-sidebar-border">
            <p className="text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-widest mb-3">
              Select Patient
            </p>
            <div className="flex flex-col gap-1.5">
              {PATIENTS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPatient(p)}
                  className={`flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-all hover:bg-sidebar-accent ${
                    selectedPatient.id === p.id
                      ? "bg-sidebar-accent ring-1 ring-sidebar-primary"
                      : ""
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-sidebar-foreground text-xs font-bold mt-0.5">
                    {p.name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-sidebar-foreground truncate">
                      {p.name}
                    </p>
                    <p className="text-xs text-sidebar-foreground/50 mt-0.5">
                      {p.age}
                      {p.gender} · {p.id}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {p.conditions.map((c) => (
                        <span
                          key={c}
                          className="rounded-full bg-sidebar-accent px-1.5 py-0.5 text-[10px] font-medium text-sidebar-foreground/70"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                  {selectedPatient.id === p.id && (
                    <ChevronRight className="h-4 w-4 text-sidebar-primary mt-1.5 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Tool list */}
          <div className="p-4 flex-1">
            <p className="text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-widest mb-3">
              MCP Tools
            </p>
            <div className="flex flex-col gap-1">
              {TOOLS.map((tool) => {
                const Icon = tool.icon;
                const active = selectedTool.id === tool.id;
                return (
                  <button
                    key={tool.id}
                    onClick={() => setSelectedTool(tool)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-all hover:bg-sidebar-accent ${
                      active ? "bg-sidebar-accent ring-1 ring-sidebar-primary" : ""
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-sidebar-primary" : "text-sidebar-foreground/50"
                      }`}
                    />
                    <span
                      className={`text-sm font-medium ${
                        active ? "text-sidebar-primary" : "text-sidebar-foreground/80"
                      }`}
                    >
                      {tool.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 border-t border-sidebar-border">
            <div className="rounded-lg bg-sidebar-accent/60 px-3 py-2.5">
              <p className="text-xs font-semibold text-sidebar-primary">
                MCP Endpoint
              </p>
              <p className="text-xs text-sidebar-foreground/50 font-mono mt-0.5 break-all">
                POST /api/mcp
              </p>
              <p className="text-[10px] text-sidebar-foreground/40 mt-1">
                SHARP headers · SSE transport
              </p>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto p-6">
          {/* Patient header */}
          <div className="mb-6 flex items-start justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-lg">
                <User className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-xl font-bold text-foreground">
                    {selectedPatient.name}
                  </h1>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${riskColor}`}
                  >
                    {selectedPatient.risk} Risk
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {selectedPatient.age} y/o · {selectedPatient.gender} ·{" "}
                  <span className="font-mono text-xs">{selectedPatient.id}</span>{" "}
                  · {selectedPatient.conditions.join(", ")}
                </p>
              </div>
            </div>
          </div>

          {/* Tool card */}
          <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
            {/* Tool header */}
            <div className="flex items-start gap-4 border-b border-border p-5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${selectedTool.bgColor}`}
              >
                <selectedTool.icon
                  className={`h-5 w-5 ${selectedTool.color}`}
                />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-foreground">
                    {selectedTool.label}
                  </h2>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {selectedTool.badge}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {selectedTool.description}
                </p>
                <p className="mt-1 font-mono text-xs text-muted-foreground/60">
                  tools/call → {selectedTool.id}
                </p>
              </div>
            </div>

            {/* Tool form */}
            <div className="p-5">
              <ToolForm
                key={`${selectedTool.id}-${selectedPatient.id}`}
                toolId={selectedTool.id}
                patientId={selectedPatient.id}
              />
            </div>
          </div>

          {/* Quick-info grid */}
          <div className="mt-6 grid grid-cols-3 gap-4">
            {TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  onClick={() => setSelectedTool(tool)}
                  className={`flex items-center gap-3 rounded-lg border p-4 text-left transition-all hover:shadow-sm hover:border-primary/30 ${
                    selectedTool.id === tool.id
                      ? "border-primary/40 bg-primary/5"
                      : "border-border bg-card"
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${tool.bgColor}`}
                  >
                    <Icon className={`h-4 w-4 ${tool.color}`} />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {tool.label}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {tool.badge}
                    </p>
                  </div>
                </button>
              );
            })}
            <div className="flex items-center gap-3 rounded-lg border border-dashed border-border p-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
                <Stethoscope className="h-4 w-4 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  SHARP Context
                </p>
                <p className="text-xs text-muted-foreground/60">
                  Pass real FHIR token via headers
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
