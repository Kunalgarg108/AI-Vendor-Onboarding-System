import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function AuditLogsPage() {
  const { auditLogs } = useApp();
  const [search, setSearch] = useState('');
  const [actorFilter, setActorFilter] = useState<'ALL' | 'SYSTEM' | 'REVIEWER'>('ALL');
  const [eventFilter, setEventFilter] = useState('ALL');

  const eventTypes = useMemo(() => {
    const set = new Set<string>();
    for (const a of auditLogs) set.add(a.eventType);
    return Array.from(set).sort();
  }, [auditLogs]);

  const filtered = useMemo(() => {
    return auditLogs.filter((a) => {
      if (actorFilter !== 'ALL' && a.actor !== actorFilter) return false;
      if (eventFilter !== 'ALL' && a.eventType !== eventFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          a.description.toLowerCase().includes(q) ||
          a.vendorId.toLowerCase().includes(q) ||
          a.eventId.toLowerCase().includes(q) ||
          (a.executionId || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [auditLogs, actorFilter, eventFilter, search]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Centralized Audit Trail</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable chronological record of every submission, AI extraction, validation, automated decision, human review, and configuration update ({filtered.length} events).
          </p>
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
              placeholder="Search description, vendor ID, or event ID..."
              aria-label="Search audit logs"
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'SYSTEM', 'REVIEWER'] as const).map((actor) => (
              <button
                key={actor}
                type="button"
                onClick={() => setActorFilter(actor)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  actorFilter === actor
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {actor === 'ALL' ? 'All Actors' : actor}
              </button>
            ))}
          </div>

          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            aria-label="Filter by event type"
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">All Event Types</option>
            {eventTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setSearch('');
              setActorFilter('ALL');
              setEventFilter('ALL');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Event ID</th>
                <th className="py-3 px-4">Event Type</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Vendor / Execution</th>
                <th className="py-3 px-4">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No audit events match the active filters.
                  </td>
                </tr>
              )}
              {filtered.map((a) => (
                <tr key={a.eventId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {new Date(a.timestamp).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {a.eventId}
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {a.eventType}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        a.actor === 'REVIEWER' ? 'text-blue-700' : 'text-slate-700'
                      }`}
                    >
                      {a.actor}
                    </span>
                    {a.actorName && <span className="text-slate-500"> · {a.actorName}</span>}
                  </td>
                  <td className="py-3 px-4 font-mono whitespace-nowrap">
                    {a.vendorId !== 'SYSTEM' ? (
                      <Link
                        to={`/vendors/${a.vendorId}`}
                        className="text-blue-700 hover:underline"
                      >
                        {a.vendorId}
                      </Link>
                    ) : (
                      <span className="text-slate-500">SYSTEM</span>
                    )}
                    {a.executionId && (
                      <span className="block text-[11px] text-slate-400">{a.executionId}</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-700 min-w-[260px]">{a.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
