import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Play,
  RefreshCw,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { apiClient } from '../services/apiClient';
import { DEMO_SCENARIOS } from '../shared/demoScenarios';
import type { DemoScenarioId, VendorRecord, WorkflowExecution } from '../shared/types';

export function WorkflowExecutionPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { executions, vendors, runDemoScenario, syncAfterMutation } = useApp();

  const [execution, setExecution] = useState<WorkflowExecution | null>(null);
  const [vendor, setVendor] = useState<VendorRecord | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({});
  const [runningScenario, setRunningScenario] = useState<DemoScenarioId | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!id) {
      setExecution(null);
      setVendor(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let eventSource: EventSource | null = null;
    let pollTimer: number | null = null;

    const loadInitial = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.getExecution(id);
        if (cancelled) return;
        setExecution(res.execution);
        setVendor(res.vendor);
        setLoading(false);

        if (res.execution.status === 'RUNNING' || res.execution.status === 'PENDING') {
          // Subscribe to SSE for real-time updates
          eventSource = new EventSource(
            `/api/vendors/${encodeURIComponent(id)}/execution/stream`
          );
          eventSource.onmessage = (evt) => {
            if (cancelled) return;
            try {
              const payload = JSON.parse(evt.data);
              if (payload.execution) setExecution(payload.execution);
              if (payload.vendor) setVendor(payload.vendor);
              if (
                payload.execution?.status === 'COMPLETED' ||
                payload.execution?.status === 'FAILED'
              ) {
                eventSource?.close();
                void syncAfterMutation();
              }
            } catch {
              // ignore parse issue
            }
          };
          eventSource.onerror = () => {
            eventSource?.close();
            // Fallback polling if SSE closes prematurely
            pollTimer = window.setInterval(async () => {
              if (cancelled) return;
              try {
                const latest = await apiClient.getExecution(id);
                setExecution(latest.execution);
                setVendor(latest.vendor);
                if (
                  latest.execution.status === 'COMPLETED' ||
                  latest.execution.status === 'FAILED'
                ) {
                  if (pollTimer) clearInterval(pollTimer);
                  void syncAfterMutation();
                }
              } catch {
                if (pollTimer) clearInterval(pollTimer);
              }
            }, 400);
          };
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Execution record not found.');
          setLoading(false);
        }
      }
    };

    void loadInitial();

    return () => {
      cancelled = true;
      eventSource?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [id, syncAfterMutation]);

  const handleRunScenario = async (scenarioId: DemoScenarioId) => {
    setRunningScenario(scenarioId);
    setError(null);
    try {
      const execId = await runDemoScenario(scenarioId);
      navigate(`/executions/${execId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start demo scenario.');
    } finally {
      setRunningScenario(null);
    }
  };

  const handleRetry = async () => {
    if (!execution) return;
    setRetrying(true);
    try {
      const res = await apiClient.retryVendorWorkflow(execution.vendorId);
      await syncAfterMutation();
      navigate(`/executions/${res.executionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setRetrying(false);
    }
  };

  if (!id) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Demo Mode — Four End-to-End Verification Scenarios
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Launch any scenario below to observe the live 11-stage backend workflow execution, deterministic validations, and decision engine.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mt-4">
            {DEMO_SCENARIOS.map((sc) => (
              <div
                key={sc.id}
                className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between bg-slate-50/50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs text-slate-500 font-medium">Synthetic Data</span>
                    <StatusBadge status={sc.expectedDecision} />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{sc.title}</h3>
                  <p className="text-xs text-slate-600 mt-0.5 mb-2">{sc.subtitle}</p>
                  <ul className="space-y-1 text-xs text-slate-600 mb-4">
                    {sc.highlights.map((h) => (
                      <li key={h}>· {h}</li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={runningScenario !== null}
                  onClick={() => void handleRunScenario(sc.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{runningScenario === sc.id ? 'Starting...' : 'Run Scenario'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Workflow Execution History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Execution ID</th>
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Ruleset</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Started At</th>
                  <th className="py-3 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {executions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No executions recorded yet.
                    </td>
                  </tr>
                )}
                {executions.map((ex) => {
                  const v = vendors.find((item) => item.vendorId === ex.vendorId);
                  return (
                    <tr key={ex.executionId} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-slate-800">{ex.executionId}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {v?.company.legalName || ex.vendorId}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">{ex.submissionId}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {ex.mode === 'REAL_AI' ? 'Real AI' : 'Demo Mode'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={ex.status} />
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {ex.rulesetSnapshot?.version || 'v1.2.0'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {ex.totalDurationMs ? `${ex.totalDurationMs} ms` : 'In progress'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {new Date(ex.startedAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          to={`/executions/${ex.executionId}`}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          Open Timeline
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Loading workflow execution timeline...
        </div>
      )}

      {!loading && error && (
        <div className="bg-white border border-red-200 rounded-xl p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-600 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-900">{error}</p>
          <Link to="/executions" className="inline-block text-xs font-semibold text-blue-700 hover:underline">
            Back to Workflow Executions
          </Link>
        </div>
      )}

      {!loading && execution && (
        <>
          {/* Execution Summary Header */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-lg font-semibold text-slate-900">
                    {vendor?.company.legalName || execution.vendorId}
                  </h2>
                  <StatusBadge status={execution.status} size="md" />
                  {vendor?.currentStatus && execution.status === 'COMPLETED' && (
                    <StatusBadge status={vendor.currentStatus} size="md" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1.5 font-mono">
                  <span>{execution.executionId}</span>
                  <span aria-hidden="true">·</span>
                  <span>{execution.submissionId}</span>
                  <span aria-hidden="true">·</span>
                  <span>{execution.mode === 'REAL_AI' ? 'REAL AI MODE' : 'DEMO MODE (Synthetic Extraction)'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Ruleset {execution.rulesetSnapshot?.version || 'v1.2.0'}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => void handleRetry()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
                  <span>{retrying ? 'Retrying...' : 'Re-run Workflow'}</span>
                </button>
                {vendor && (
                  <>
                    <Link
                      to={`/vendors/${vendor.vendorId}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Vendor Dossier</span>
                    </Link>
                    <Link
                      to={`/vendors/${vendor.vendorId}/report`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Full Report</span>
                    </Link>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-xs">
              <div>
                <span className="text-slate-500">Started At</span>
                <p className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                  {new Date(execution.startedAt).toLocaleTimeString()}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Completed At</span>
                <p className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                  {execution.completedAt
                    ? new Date(execution.completedAt).toLocaleTimeString()
                    : 'Running...'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Total Execution Duration</span>
                <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {execution.totalDurationMs ? `${execution.totalDurationMs} ms` : 'Measuring...'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Automated Decision</span>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {vendor?.originalDecision?.automated_decision || 'Pending completion'}
                </p>
              </div>
            </div>
          </div>

          {/* Decision Explanation Banner (when completed) */}
          {vendor?.originalDecision && execution.status === 'COMPLETED' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Decision Reasoning & Next Steps
                </h3>
                <StatusBadge status={vendor.originalDecision.automated_decision} size="md" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                <div>
                  <p className="font-semibold text-slate-700 mb-1.5">Reasons</p>
                  <ul className="space-y-1 text-slate-600">
                    {vendor.originalDecision.reasons.map((r, idx) => (
                      <li key={idx}>· {r}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-700 mb-1.5">Required Actions</p>
                  <ul className="space-y-1 text-slate-600">
                    {vendor.originalDecision.required_actions.map((a, idx) => (
                      <li key={idx}>· {a}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* 11-Stage Vertical Timeline */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 px-1">
              11-Stage Execution Timeline
            </h3>

            <ol className="relative border-l border-slate-200 ml-3 space-y-6">
              {execution.stages.map((st) => {
                const isExpanded = Boolean(expandedStages[st.stage]);
                const hasOutput = st.output !== undefined && st.output !== null;
                return (
                  <li key={st.stage} className="ml-6">
                    <span
                      className={`absolute -left-3 flex items-center justify-center w-6 h-6 rounded-full border text-xs font-mono font-semibold ${
                        st.status === 'COMPLETED'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                          : st.status === 'WARNING'
                            ? 'bg-amber-50 border-amber-300 text-amber-800'
                            : st.status === 'FAILED'
                              ? 'bg-red-50 border-red-300 text-red-700'
                              : st.status === 'RUNNING'
                                ? 'bg-blue-50 border-blue-400 text-blue-700'
                                : 'bg-slate-50 border-slate-300 text-slate-500'
                      }`}
                    >
                      {st.order}
                    </span>

                    <div className="border border-slate-200 rounded-lg p-4 bg-white">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="text-sm font-semibold text-slate-900">{st.label}</h4>
                          <StatusBadge status={st.status} />
                        </div>

                        <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
                          {st.startedAt && (
                            <span>{new Date(st.startedAt).toLocaleTimeString()}</span>
                          )}
                          {typeof st.durationMs === 'number' && (
                            <span className="font-semibold text-slate-700">{st.durationMs} ms</span>
                          )}
                          {hasOutput && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStages((prev) => ({
                                  ...prev,
                                  [st.stage]: !prev[st.stage],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-blue-700 hover:underline font-sans font-medium"
                            >
                              <span>{isExpanded ? 'Hide Output' : 'View Output'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 mt-1.5">{st.description}</p>

                      {st.error && (
                        <div className="mt-2 p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-800">
                          Error: {st.error}
                        </div>
                      )}

                      {isExpanded && hasOutput && (
                        <pre className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono text-slate-700 overflow-x-auto max-h-72">
                          {JSON.stringify(st.output, null, 2)}
                        </pre>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      )}
    </div>
  );
}
