import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient, type HealthResponse } from '../services/apiClient';
import { loadPersistedState, savePersistedState } from '../services/storageService';
import { DEFAULT_BUSINESS_RULES } from '../shared/validation';
import type {
  AuditLogEvent,
  BusinessRulesSettings,
  DemoScenarioId,
  VendorRecord,
  WorkflowExecution,
} from '../shared/types';

interface AppContextValue {
  vendors: VendorRecord[];
  executions: WorkflowExecution[];
  auditLogs: AuditLogEvent[];
  settings: BusinessRulesSettings;
  health: HealthResponse | null;
  loading: boolean;
  storageError: string | null;
  apiError: string | null;
  refreshAll: () => Promise<void>;
  runDemoScenario: (scenarioId: DemoScenarioId) => Promise<string>;
  resetDemoData: () => Promise<{ removedDemoCount: number; seededCount: number }>;
  updateSettings: (next: Partial<BusinessRulesSettings>) => Promise<BusinessRulesSettings>;
  syncAfterMutation: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [executions, setExecutions] = useState<WorkflowExecution[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEvent[]>([]);
  const [settings, setSettings] = useState<BusinessRulesSettings>(DEFAULT_BUSINESS_RULES);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const persistToLocal = useCallback(
    (
      nextVendors: VendorRecord[],
      nextExecutions: WorkflowExecution[],
      nextAudits: AuditLogEvent[],
      nextSettings: BusinessRulesSettings
    ) => {
      const res = savePersistedState({
        vendors: nextVendors,
        executions: nextExecutions,
        auditLogs: nextAudits,
        settings: nextSettings,
      });
      if (!res.ok) {
        setStorageError(res.error || 'Failed to save state to LocalStorage.');
      } else {
        setStorageError(null);
      }
    },
    []
  );

  const syncAfterMutation = useCallback(async () => {
    try {
      const [vendorRes, execRes, auditRes, settingsRes] = await Promise.all([
        apiClient.listVendors({ page: 1, limit: 100 }),
        apiClient.listExecutions(),
        apiClient.listAuditLogs(),
        apiClient.getSettings(),
      ]);
      setVendors(vendorRes.items);
      setExecutions(execRes);
      setAuditLogs(auditRes);
      setSettings(settingsRes);
      setApiError(null);
      persistToLocal(vendorRes.items, execRes, auditRes, settingsRes);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to refresh application data.');
    }
  }, [persistToLocal]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const healthRes = await apiClient.getHealth();
      setHealth(healthRes);

      const persisted = loadPersistedState();
      if (persisted.error) {
        setStorageError(persisted.error);
      }
      if (persisted.data && persisted.data.vendors.length > 0) {
        await apiClient.syncState({
          vendors: persisted.data.vendors,
          executions: persisted.data.executions || [],
          auditLogs: persisted.data.auditLogs || [],
          settings: persisted.data.settings,
        });
      }

      await syncAfterMutation();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to connect to backend server.');
    } finally {
      setLoading(false);
    }
  }, [syncAfterMutation]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const runDemoScenario = useCallback(
    async (scenarioId: DemoScenarioId) => {
      const res = await apiClient.runDemoScenario(scenarioId);
      await syncAfterMutation();
      return res.executionId;
    },
    [syncAfterMutation]
  );

  const resetDemoData = useCallback(async () => {
    const res = await apiClient.resetDemoData();
    setVendors(res.vendors);
    setExecutions(res.executions);
    setAuditLogs(res.auditLogs);
    persistToLocal(res.vendors, res.executions, res.auditLogs, settings);
    return {
      removedDemoCount: res.removedDemoCount,
      seededCount: res.seededCount,
    };
  }, [persistToLocal, settings]);

  const updateSettings = useCallback(
    async (next: Partial<BusinessRulesSettings>) => {
      const updated = await apiClient.updateSettings(next);
      setSettings(updated);
      await syncAfterMutation();
      return updated;
    },
    [syncAfterMutation]
  );

  return (
    <AppContext.Provider
      value={{
        vendors,
        executions,
        auditLogs,
        settings,
        health,
        loading,
        storageError,
        apiError,
        refreshAll,
        runDemoScenario,
        resetDemoData,
        updateSettings,
        syncAfterMutation,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
