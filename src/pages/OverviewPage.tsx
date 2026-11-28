import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Play, RotateCcw, Search } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { DEMO_SCENARIOS } from '../shared/demoScenarios';
import type { DemoScenarioId, VendorStatus } from '../shared/types';

export function OverviewPage() {
  const { vendors, executions, health, loading, runDemoScenario } = useApp();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VendorStatus>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [runningScenario, setRunningScenario] = useState<DemoScenarioId | null>(null);
  const [scenarioError, setScenarioError] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const total = vendors.length;
    const approved = vendors.filter((v) => v.currentStatus === 'APPROVED').length;
    const pending = vendors.filter((v) => v.currentStatus === 'PENDING').length;
    const rejected = vendors.filter((v) => v.currentStatus === 'REJECTED').length;
    const approvalRate = total > 0 ? ((approved / total) * 100).toFixed(1) : '0.0';

    const completedExecs = executions.filter(
      (e) => typeof e.totalDurationMs === 'number' && e.totalDurationMs > 0
    );
    const avgMs =
      completedExecs.length > 0
        ? Math.round(
            completedExecs.reduce((s, e) => s + (e.totalDurationMs || 0), 0) /
              completedExecs.length
          )
        : 0;

    return {
      total,
      approved,
      pending,
      rejected,
      approvalRate,
      avgMs,
    };
  }, [vendors, executions]);

  const statusChartData = useMemo(
    () => [
      { status: 'Approved', count: metrics.approved, fill: '#16A34A' },
      { status: 'Pending', count: metrics.pending, fill: '#D97706' },
      { status: 'Rejected', count: metrics.rejected, fill: '#DC2626' },
    ],
    [metrics]
  );

  const timelineChartData = useMemo(() => {
    const byDate = new Map<
      string,
      { date: string; total: number; approved: number; pending: number; rejected: number }
    >();
    for (const v of vendors) {
      const date = v.createdAt.slice(0, 10);
      const curr = byDate.get(date) || { date, total: 0, approved: 0, pending: 0, rejected: 0 };
      curr.total += 1;
      if (v.currentStatus === 'APPROVED') curr.approved += 1;
      else if (v.currentStatus === 'PENDING') curr.pending += 1;
      else curr.rejected += 1;
      byDate.set(date, curr);
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [vendors]);

  const filteredVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (statusFilter !== 'ALL' && v.currentStatus !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matches =
          v.company.legalName.toLowerCase().includes(q) ||
          v.submissionId.toLowerCase().includes(q) ||
          v.vendorId.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (dateFrom) {
        const fromMs = new Date(dateFrom).getTime();
        if (!Number.isNaN(fromMs) && new Date(v.createdAt).getTime() < fromMs) return false;
      }
      if (dateTo) {
        const toMs = new Date(dateTo).getTime() + 86400_000;
        if (!Number.isNaN(toMs) && new Date(v.createdAt).getTime() > toMs) return false;
      }
      return true;
    });
  }, [vendors, statusFilter, search, dateFrom, dateTo]);

  const handleRunScenario = async (scenarioId: DemoScenarioId) => {
    setRunningScenario(scenarioId);
    setScenarioError(null);
    try {
      const execId = await runDemoScenario(scenarioId);
      navigate(`/executions/${execId}`);
    } catch (err) {
      setScenarioError(err instanceof Error ? err.message : 'Failed to run demo scenario');
    } finally {
      setRunningScenario(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="space-y-8">
      {/* KPI Grid */}
      <section aria-label="Onboarding KPIs">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Total Vendors</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {metrics.total}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {vendors.filter((v) => !v.isDemo).length} live · {vendors.filter((v) => v.isDemo).length} demo
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Approved Vendors</p>
            <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
              {metrics.approved}
            </p>
            <p className="text-xs text-slate-500 mt-1">Active ready</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Pending Vendors</p>
            <p className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">
              {metrics.pending}
            </p>
            <p className="text-xs text-slate-500 mt-1">Requires review</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Rejected Vendors</p>
            <p className="text-2xl font-bold text-red-700 font-mono tabular-nums mt-1">
              {metrics.rejected}
            </p>
            <p className="text-xs text-slate-500 mt-1">Policy disqualified</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Approval Rate</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {metrics.approvalRate}%
            </p>
            <p className="text-xs text-slate-500 mt-1">Of all submissions</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Avg Processing Time</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {metrics.avgMs > 1000
                ? `${(metrics.avgMs / 1000).toFixed(2)}s`
                : `${metrics.avgMs}ms`}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {executions.filter((e) => typeof e.totalDurationMs === 'number').length} completed runs
            </p>
          </div>
        </div>
      </section>

      {/* Analytics Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6" aria-label="Onboarding Analytics">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Vendor Status Distribution</h2>
              <p className="text-xs text-slate-500">Current distribution across onboarding decisions</p>
            </div>
          </div>
          {vendors.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No vendor records yet. Submit a vendor or run a demo scenario.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChartData} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="status" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Vendors" radius={[6, 6, 0, 0]} maxBarSize={64}>
                    {statusChartData.map((entry) => (
                      <Cell key={entry.status} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Submissions & Decision Trends Over Time
              </h2>
              <p className="text-xs text-slate-500">
                Approved vs Pending vs Rejected daily volume
              </p>
            </div>
          </div>
          {timelineChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No timeline data available.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timelineChartData} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="approved"
                    name="Approved"
                    stroke="#16A34A"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pending"
                    name="Pending"
                    stroke="#D97706"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="rejected"
                    name="Rejected"
                    stroke="#DC2626"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* One-Click Interactive Demo Scenarios */}
      <section className="space-y-4" aria-label="Demo Mode Scenarios">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Live Pipeline Demonstration Scenarios (Synthetic Demo Mode)
            </h2>
            <p className="text-xs text-slate-500">
              Executes the full 11-stage backend workflow, deterministic validation, and decision engine using synthetic documents.
            </p>
          </div>
          <Link
            to="/executions"
            className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
          >
            View All Executions
          </Link>
        </div>

        {scenarioError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {scenarioError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {DEMO_SCENARIOS.map((sc) => (
            <div
              key={sc.id}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-slate-500">Synthetic Scenario</span>
                  <StatusBadge status={sc.expectedDecision} />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{sc.title}</h3>
                <p className="text-xs text-slate-600 mt-0.5 mb-3">{sc.subtitle}</p>
                <ul className="space-y-1 text-xs text-slate-600 mb-4">
                  {sc.highlights.slice(0, 3).map((h) => (
                    <li key={h} className="leading-snug">
                      · {h}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled={runningScenario !== null}
                onClick={() => void handleRunScenario(sc.id)}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {runningScenario === sc.id ? 'Starting Workflow...' : 'Run Live Workflow'}
                </span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Onboarding Activity + Dashboard Filters */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Onboarding Activity</h2>
              <p className="text-xs text-slate-500">
                Showing {filteredVendors.length} of {vendors.length} stored submissions
              </p>
            </div>
            <Link
              to="/vendors"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open Full Registry</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company name or submission ID..."
                aria-label="Search company name or submission ID"
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Filter by status">
              {(['ALL', 'APPROVED', 'PENDING', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Filter from date"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Filter to date"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              />
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Vendor Name</th>
                <th className="py-3 px-4">Submission ID</th>
                <th className="py-3 px-4">Submission Date</th>
                <th className="py-3 px-4">Automated Decision</th>
                <th className="py-3 px-4">Current Status</th>
                <th className="py-3 px-4">Last Updated</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Loading onboarding records...
                  </td>
                </tr>
              )}
              {!loading && filteredVendors.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No submissions match the selected filters.{' '}
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="text-blue-700 font-medium hover:underline"
                    >
                      Reset filters
                    </button>
                  </td>
                </tr>
              )}
              {!loading &&
                filteredVendors.slice(0, 12).map((v) => (
                  <tr key={v.vendorId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{v.company.legalName}</div>
                      <div className="text-slate-500 mt-0.5">
                        {v.company.country} · {v.isDemo ? 'Demo Record' : 'Live Submission'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {v.submissionId}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {new Date(v.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4">
                      {v.originalDecision ? (
                        <StatusBadge status={v.originalDecision.automated_decision} />
                      ) : (
                        <span className="text-slate-400">Processing</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={v.currentStatus} />
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {new Date(v.updatedAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/vendors/${v.vendorId}`}
                        className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline whitespace-nowrap"
                      >
                        <span>View Details</span>
                      </Link>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
