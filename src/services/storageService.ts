import type {
  AuditLogEvent,
  BusinessRulesSettings,
  VendorRecord,
  WorkflowExecution,
} from '../shared/types';

const STORAGE_KEY = 'vendorflow_ai_state_v1';

export interface PersistedAppState {
  vendors: VendorRecord[];
  executions: WorkflowExecution[];
  auditLogs: AuditLogEvent[];
  settings?: BusinessRulesSettings;
  savedAt: string;
}

export function loadPersistedState(): {
  data: PersistedAppState | null;
  error?: string;
} {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { data: null };
    const parsed = JSON.parse(raw) as PersistedAppState;
    if (!parsed || !Array.isArray(parsed.vendors)) {
      return { data: null };
    }
    return { data: parsed };
  } catch (err) {
    return {
      data: null,
      error:
        err instanceof Error
          ? `LocalStorage read error: ${err.message}`
          : 'LocalStorage is unavailable.',
    };
  }
}

export function savePersistedState(state: Omit<PersistedAppState, 'savedAt'>): {
  ok: boolean;
  error?: string;
} {
  try {
    const payload: PersistedAppState = {
      ...state,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Failed to persist data to LocalStorage: ${err.message}`
          : 'LocalStorage unavailable or quota exceeded.',
    };
  }
}
