import {
  MOCK_PATIENTS,
  MOCK_MEDICATIONS,
  MOCK_CONDITIONS,
  MOCK_OBSERVATIONS,
  MOCK_CLINICAL_NOTES,
  MOCK_APPOINTMENTS,
  findPatientById,
  searchPatients,
} from "./mock-data.js";

export interface SharpContext {
  patientId?: string;
  fhirBaseUrl?: string;
  fhirToken?: string;
}

export interface FhirClient {
  getPatient(id: string): Promise<object | null>;
  searchPatients(query: string): Promise<object[]>;
  getMedications(patientId: string): Promise<object[]>;
  getConditions(patientId: string): Promise<object[]>;
  getObservations(patientId: string): Promise<object[]>;
  getClinicalNotes(patientId: string): Promise<object[]>;
  getAppointments(patientId: string): Promise<object[]>;
  createAppointment(appointment: object): Promise<object>;
  queryResource(resourceType: string, params: Record<string, string>): Promise<object[]>;
}

class RealFhirClient implements FhirClient {
  constructor(
    private baseUrl: string,
    private token: string,
  ) {}

  private async request(path: string): Promise<object> {
    const res = await fetch(`${this.baseUrl}/${path}`, {
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/fhir+json",
      },
    });
    if (!res.ok) {
      throw new Error(`FHIR request failed: ${res.status} ${res.statusText}`);
    }
    return res.json() as Promise<object>;
  }

  async getPatient(id: string): Promise<object | null> {
    try {
      return await this.request(`Patient/${id}`);
    } catch {
      return null;
    }
  }

  async searchPatients(query: string): Promise<object[]> {
    const bundle = (await this.request(`Patient?name=${encodeURIComponent(query)}`)) as {
      entry?: Array<{ resource: object }>;
    };
    return (bundle.entry ?? []).map((e) => e.resource);
  }

  async getMedications(patientId: string): Promise<object[]> {
    const bundle = (await this.request(`MedicationRequest?subject=Patient/${patientId}&status=active`)) as {
      entry?: Array<{ resource: object }>;
    };
    return (bundle.entry ?? []).map((e) => e.resource);
  }

  async getConditions(patientId: string): Promise<object[]> {
    const bundle = (await this.request(`Condition?patient=${patientId}&clinical-status=active`)) as {
      entry?: Array<{ resource: object }>;
    };
    return (bundle.entry ?? []).map((e) => e.resource);
  }

  async getObservations(patientId: string): Promise<object[]> {
    const bundle = (await this.request(`Observation?patient=${patientId}&_sort=-date&_count=20`)) as {
      entry?: Array<{ resource: object }>;
    };
    return (bundle.entry ?? []).map((e) => e.resource);
  }

  async getClinicalNotes(patientId: string): Promise<object[]> {
    const bundle = (await this.request(`DocumentReference?patient=${patientId}&status=current&_sort=-date`)) as {
      entry?: Array<{ resource: object }>;
    };
    return (bundle.entry ?? []).map((e) => e.resource);
  }

  async getAppointments(patientId: string): Promise<object[]> {
    const bundle = (await this.request(`Appointment?patient=${patientId}&_sort=date`)) as {
      entry?: Array<{ resource: object }>;
    };
    return (bundle.entry ?? []).map((e) => e.resource);
  }

  async createAppointment(appointment: object): Promise<object> {
    const res = await fetch(`${this.baseUrl}/Appointment`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/fhir+json",
        Accept: "application/fhir+json",
      },
      body: JSON.stringify(appointment),
    });
    if (!res.ok) throw new Error(`Failed to create appointment: ${res.status}`);
    return res.json() as Promise<object>;
  }

  async queryResource(resourceType: string, params: Record<string, string>): Promise<object[]> {
    const qs = new URLSearchParams(params).toString();
    const bundle = (await this.request(`${resourceType}?${qs}`)) as {
      entry?: Array<{ resource: object }>;
    };
    return (bundle.entry ?? []).map((e) => e.resource);
  }
}

class MockFhirClient implements FhirClient {
  async getPatient(id: string): Promise<object | null> {
    return findPatientById(id) ?? null;
  }

  async searchPatients(query: string): Promise<object[]> {
    return searchPatients(query);
  }

  async getMedications(patientId: string): Promise<object[]> {
    return MOCK_MEDICATIONS[patientId] ?? [];
  }

  async getConditions(patientId: string): Promise<object[]> {
    return MOCK_CONDITIONS[patientId] ?? [];
  }

  async getObservations(patientId: string): Promise<object[]> {
    return MOCK_OBSERVATIONS[patientId] ?? [];
  }

  async getClinicalNotes(patientId: string): Promise<object[]> {
    return MOCK_CLINICAL_NOTES[patientId] ?? [];
  }

  async getAppointments(patientId: string): Promise<object[]> {
    return MOCK_APPOINTMENTS[patientId] ?? [];
  }

  async createAppointment(appointment: Record<string, unknown>): Promise<object> {
    const created = {
      ...appointment,
      resourceType: "Appointment",
      id: `appt-new-${Date.now()}`,
      status: "booked",
    };
    return created;
  }

  async queryResource(resourceType: string, params: Record<string, string>): Promise<object[]> {
    const patientId = params["patient"] ?? params["subject"]?.replace("Patient/", "") ?? "";
    switch (resourceType) {
      case "Patient":
        return params["name"] ? searchPatients(params["name"]) : MOCK_PATIENTS;
      case "MedicationRequest":
        return MOCK_MEDICATIONS[patientId] ?? [];
      case "Condition":
        return MOCK_CONDITIONS[patientId] ?? [];
      case "Observation":
        return MOCK_OBSERVATIONS[patientId] ?? [];
      case "DocumentReference":
        return MOCK_CLINICAL_NOTES[patientId] ?? [];
      case "Appointment":
        return MOCK_APPOINTMENTS[patientId] ?? [];
      default:
        return [];
    }
  }
}

export function createFhirClient(ctx: SharpContext): FhirClient {
  if (ctx.fhirBaseUrl && ctx.fhirToken) {
    return new RealFhirClient(ctx.fhirBaseUrl, ctx.fhirToken);
  }
  return new MockFhirClient();
}
