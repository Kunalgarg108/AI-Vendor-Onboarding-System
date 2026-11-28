import type {
  AuditLogEvent,
  BusinessRulesSettings,
  DashboardStats,
  DemoScenarioDefinition,
  DemoScenarioId,
  DocumentCategory,
  UploadedDocMeta,
  VendorRecord,
  WorkflowExecution,
} from '../shared/types';

export interface HealthResponse {
  status: string;
  aiMode: 'REAL_AI' | 'DEMO';
  aiConfigured: boolean;
  model: string;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export const apiClient = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),

  syncState: (payload: {
    vendors: VendorRecord[];
    executions: WorkflowExecution[];
    auditLogs: AuditLogEvent[];
    settings?: BusinessRulesSettings;
  }) =>
    requestJson<{ synced: boolean; vendorCount: number }>('/api/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDashboardStats: () => requestJson<DashboardStats>('/api/dashboard/stats'),

  listVendors: (params?: {
    search?: string;
    status?: string;
    country?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.country) qs.set('country', params.country);
    if (params?.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params?.dateTo) qs.set('dateTo', params.dateTo);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return requestJson<{
      items: VendorRecord[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`/api/vendors?${qs.toString()}`);
  },

  createVendor: (payload: {
    vendorId?: string;
    submissionId?: string;
    company: VendorRecord['company'];
    contact: VendorRecord['contact'];
    tax: VendorRecord['tax'];
    banking: VendorRecord['banking'];
  }) =>
    requestJson<VendorRecord>('/api/vendors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getVendor: (id: string) => requestJson<VendorRecord>(`/api/vendors/${encodeURIComponent(id)}`),

  uploadDocuments: (
    vendorId: string,
    files: { file: File; category: DocumentCategory; docId: string }[],
    onProgress?: (percent: number) => void
  ): Promise<{ documents: UploadedDocMeta[]; vendor: VendorRecord }> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      const categories: DocumentCategory[] = [];
      const documentIds: string[] = [];

      for (const item of files) {
        formData.append('documents', item.file);
        categories.push(item.category);
        documentIds.push(item.docId);
      }
      formData.append('categories', JSON.stringify(categories));
      formData.append('documentIds', JSON.stringify(documentIds));

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/vendors/${encodeURIComponent(vendorId)}/documents`);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed);
          } else {
            reject(new Error(parsed.error || `Upload failed with status ${xhr.status}`));
          }
        } catch {
          reject(new Error('Invalid server response during document upload.'));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during document upload.'));
      xhr.send(formData);
    });
  },

  processVendor: (vendorId: string) =>
    requestJson<{ executionId: string; vendorId: string; execution: WorkflowExecution }>(
      `/api/vendors/${encodeURIComponent(vendorId)}/process`,
      { method: 'POST' }
    ),

  retryVendorWorkflow: (vendorId: string) =>
    requestJson<{ executionId: string; vendorId: string; execution: WorkflowExecution }>(
      `/api/vendors/${encodeURIComponent(vendorId)}/retry`,
      { method: 'POST' }
    ),

  listExecutions: () => requestJson<WorkflowExecution[]>('/api/executions'),

  getExecution: (idOrVendorId: string) =>
    requestJson<{ execution: WorkflowExecution; vendor: VendorRecord | null }>(
      `/api/vendors/${encodeURIComponent(idOrVendorId)}/execution`
    ),

  getReport: (vendorId: string) =>
    requestJson<{
      vendor: VendorRecord;
      execution?: WorkflowExecution;
      auditLogs: AuditLogEvent[];
    }>(`/api/vendors/${encodeURIComponent(vendorId)}/report`),

  listReviews: () => requestJson<VendorRecord[]>('/api/reviews'),

  submitReview: (
    vendorId: string,
    payload: {
      action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO';
      comment: string;
      reviewerName?: string;
      requestedItems?: string[];
    }
  ) =>
    requestJson<VendorRecord>(`/api/vendors/${encodeURIComponent(vendorId)}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  correctExtraction: (
    vendorId: string,
    payload: {
      documentId: string;
      fieldKey: string;
      correctedValue: string;
      reason: string;
      actorName?: string;
    }
  ) =>
    requestJson<VendorRecord>(
      `/api/vendors/${encodeURIComponent(vendorId)}/correct-extraction`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  saveFollowUpDraft: (
    vendorId: string,
    payload: { subject?: string; body?: string; regenerate?: boolean }
  ) =>
    requestJson<VendorRecord>(`/api/vendors/${encodeURIComponent(vendorId)}/follow-up`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAuditLogs: (vendorId?: string) =>
    requestJson<AuditLogEvent[]>(
      vendorId ? `/api/audit-logs?vendorId=${encodeURIComponent(vendorId)}` : '/api/audit-logs'
    ),

  getDemoScenarios: () => requestJson<DemoScenarioDefinition[]>('/api/demo/scenarios'),

  runDemoScenario: (scenarioId: DemoScenarioId) =>
    requestJson<{
      vendorId: string;
      submissionId: string;
      executionId: string;
      execution: WorkflowExecution;
    }>('/api/demo/run', {
      method: 'POST',
      body: JSON.stringify({ scenarioId }),
    }),

  resetDemoData: () =>
    requestJson<{
      ok: boolean;
      removedDemoCount: number;
      seededCount: number;
      vendors: VendorRecord[];
      executions: WorkflowExecution[];
      auditLogs: AuditLogEvent[];
    }>('/api/demo/reset', { method: 'POST' }),

  getSettings: () => requestJson<BusinessRulesSettings>('/api/settings'),

  updateSettings: (settings: Partial<BusinessRulesSettings>) =>
    requestJson<BusinessRulesSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
};
