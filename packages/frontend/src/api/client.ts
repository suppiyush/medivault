const BASE = '';

function getToken(): string | null {
  return sessionStorage.getItem('mv_token');
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  isFormData = false,
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body && !isFormData) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: isFormData
      ? (body as FormData)
      : body
      ? JSON.stringify(body)
      : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new ApiError(res.status, err.message ?? res.statusText);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const api = {
  setToken(token: string) { sessionStorage.setItem('mv_token', token); },
  clearToken() { sessionStorage.removeItem('mv_token'); },

  auth: {
    register: (body: RegisterBody) => request<AuthResponse>('POST', '/auth/register', body),
    login: (body: LoginBody) => request<AuthResponse>('POST', '/auth/login', body),
    me: () => request<MeResponse>('GET', '/auth/me'),
  },

  records: {
    upload: (form: FormData) => request<{ id: string }>('POST', '/records', form, true),
    list: (profileId?: string) =>
      request<RecordListItem[]>('GET', `/records${profileId ? `?profileId=${profileId}` : ''}`),
    get: (id: string) => request<RecordDetail>('GET', `/records/${id}`),
    downloadCiphertext: async (id: string): Promise<ArrayBuffer> => {
      const token = getToken();
      const res = await fetch(`/records/${id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new ApiError(res.status, res.statusText);
      return res.arrayBuffer();
    },
    getSummary: (id: string) => request<EncryptedSummary>('GET', `/records/${id}/summary`),
    analyze: (id: string, dek: string) =>
      request<EncryptedSummary>('POST', `/records/${id}/analyze`, { dek }),
    getDietAdvice: (id: string) => request<EncryptedDietAdvice>('GET', `/records/${id}/diet-advice`),
    requestDietAdvice: (id: string, dek: string) =>
      request<EncryptedDietAdvice>('POST', `/records/${id}/diet-advice`, { dek }),
    dietChat: (body: { question: string; context?: string; history?: Array<{ role: 'user' | 'assistant'; content: string }> }) =>
      request<{ reply: string; offline: boolean }>('POST', '/records/diet-chat', body),
    share: (id: string, profileId: string, wrappedDek: string) =>
      request<void>('POST', `/records/${id}/share`, { profileId, wrappedDek }),
    revokeShare: (id: string, profileId: string) =>
      request<void>('DELETE', `/records/${id}/share/${profileId}`),
    sharedBy: (ownerProfileId: string) =>
      request<RecordListItem[]>('GET', `/records/shared-by/${ownerProfileId}`),
  },

  profiles: {
    create: (body: CreateProfileBody) => request<ProfileResponse>('POST', '/profiles', body),
    getPublicKey: (id: string) => request<{ id: string; name: string; publicKey: string }>('GET', `/profiles/${id}/public-key`),
    byEmail: (email: string) =>
      request<{ profileId: string; name: string; publicKey: string }>('GET', `/profiles/by-email/${encodeURIComponent(email)}`),
    listConditions: (id: string) => request<Condition[]>('GET', `/profiles/${id}/conditions`),
    addCondition: (id: string, body: { type: string; label: string; severity?: string }) =>
      request<Condition>('POST', `/profiles/${id}/conditions`, body),
    deleteCondition: (profileId: string, conditionId: string) =>
      request<void>('DELETE', `/profiles/${profileId}/conditions/${conditionId}`),
    listAppointments: (id: string) => request<Appointment[]>('GET', `/profiles/${id}/appointments`),
    addAppointment: (id: string, body: AddAppointmentBody) =>
      request<Appointment>('POST', `/profiles/${id}/appointments`, body),
    listVitals: (id: string) => request<VitalReading[]>('GET', `/profiles/${id}/vitals`),
    getDetails: (id: string) => request<ProfileDetails>('GET', `/profiles/${id}/details`),
    updateDetails: (id: string, data: ProfileUpdate) =>
      request<ProfileDetails>('PUT', `/profiles/${id}/details`, data),
  },

  emergency: {
    get: (profileId: string) => request<EmergencyCard>('GET', `/emergency/${profileId}`),
    generate: (profileId: string, context: string) =>
      request<EmergencyCard>('POST', `/emergency/${profileId}/generate`, { context }),
  },

  family: {
    access: () => request<AccessLists>('GET', '/family/access'),
    requests: () => request<RequestLists>('GET', '/family/requests'),
    getAccess: (grantId: string) => request<AccessEntry>('GET', `/family/access/${grantId}`),
    request: (profileId: string, email: string, role: FamilyRole, relationship?: FamilyRelationship) =>
      request<{ id: string }>('POST', '/family/request', { profileId, email, role, relationship }),
    accept: (grantId: string) =>
      request<{ success: boolean; granteeProfileId: string; grantorProfileId: string; granteePublicKey: string }>(
        'POST', `/family/requests/${grantId}/accept`, {}),
    updateAccess: (grantId: string, role: FamilyRole) =>
      request<void>('PATCH', `/family/access/${grantId}`, { role }),
    reject: (grantId: string) => request<void>('POST', `/family/requests/${grantId}/reject`, {}),
    cancel: (grantId: string) => request<void>('DELETE', `/family/requests/${grantId}`),
    revoke: (grantId: string) => request<void>('DELETE', `/family/access/${grantId}`),
  },
};

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RegisterBody {
  email: string; password: string; name: string; dob?: string;
  height?: number; weight?: number; conditions?: string[];
  publicKey: string; encryptedPrivateKey: string; privateKeyIV: string; keySalt: string;
  recoveryEncryptedPrivateKey: string; recoveryKeyIV: string;
}

export interface ProfileDetails {
  id: string; name: string; dob?: string | null;
  height?: number | null; weight?: number | null; conditions: string[];
}

export interface ProfileUpdate {
  name?: string; dob?: string | null;
  height?: number | null; weight?: number | null; conditions?: string[];
}

export interface LoginBody { email: string; password: string; }

export interface AuthResponse {
  token: string;
  user: { id: string; email: string };
  profile: {
    id: string; name: string; dob?: string;
    publicKey: string; encryptedPrivateKey: string; privateKeyIV: string; keySalt?: string;
  };
}

export interface MeResponse {
  id: string; email: string;
  profiles: Array<{ id: string; name: string; dob?: string; keyWrapMethod: string; publicKey: string }>;
}

export interface RecordListItem {
  id: string; profileId: string; recordType: string; recordDate: string;
  title?: string | null;
  doctorName?: string; fileName?: string; createdAt: string;
  uploadedByName?: string | null;
  wrappedDek: string; hasAnalysis: boolean; hasDietAdvice: boolean; dietAdviceStale: boolean;
}

export interface EmergencyCard {
  profileId: string;
  patientName: string;
  dob?: string | null;
  bloodGroup?: string | null;
  summary: string;
  conditions: string[];
  medications: string[];
  allergies: string[];
  generatedAt: string;
  updatedAt: string;
}

export interface RecordDetail extends RecordListItem {
  iv: string;
}

export interface EncryptedSummary {
  encryptedDoctorSummary: string; encryptedPatientSummary: string;
  iv: string; generatedAt: string;
}

export interface EncryptedDietAdvice {
  encryptedRecommendation: string; iv: string; isStale: boolean; generatedAt: string;
}

export interface CreateProfileBody {
  name: string; dob?: string;
  publicKey: string; encryptedPrivateKey: string; privateKeyIV: string;
}

export interface ProfileResponse {
  id: string; name: string; dob?: string; publicKey: string;
}

export interface Condition {
  id: string; profileId: string; type: string; label: string; severity?: string; notedAt: string;
}

export interface Appointment {
  id: string; profileId: string; doctorName: string;
  location?: string; scheduledAt: string; notes?: string; createdAt: string;
}

export interface VitalReading {
  id: string; date: string; metric: string; value: number; unit?: string;
}

export interface AddAppointmentBody {
  doctorName: string; location?: string; scheduledAt: string; notes?: string;
}

export type FamilyRole = 'FULL' | 'READ_ONLY';
export type FamilyRelationship =
  'FATHER' | 'MOTHER' | 'SON' | 'DAUGHTER' | 'BROTHER' | 'SISTER' | 'COUSIN' | 'SPOUSE' | 'OTHER';

// One side of an active access relationship. `profile` is the OTHER person:
// in iCanAccess it's the grantor (whose records I see); in canAccessMe it's the
// grantee (who can see my records).
export interface AccessEntry {
  id: string; // grant id
  role: FamilyRole;
  relationship?: string | null;
  profile: { id: string; name: string; dob?: string; publicKey: string };
}

export interface AccessLists {
  iCanAccess: AccessEntry[];
  canAccessMe: AccessEntry[];
}

export interface IncomingRequest {
  id: string; role: FamilyRole; relationship?: string | null;
  requester: { id: string; name: string; publicKey: string };
}

export interface OutgoingRequest {
  id: string; role: FamilyRole; relationship?: string | null;
  target: { id: string; name: string };
}

export interface RequestLists {
  incoming: IncomingRequest[];
  outgoing: OutgoingRequest[];
}
