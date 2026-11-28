import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileText, RotateCcw, Search } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import type { VendorStatus } from '../shared/types';

const PAGE_SIZE = 10;

export function AllVendorsPage() {
  const { vendors, loading } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VendorStatus>('ALL');
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const v of vendors) {
      if (v.company.country) set.add(v.company.country);
    }
    return Array.from(set).sort();
  }, [vendors]);

  const filtered = useMemo(() => {
    return vendors.filter((v) => {
      if (statusFilter !== 'ALL' && v.currentStatus !== statusFilter) return false;
      if (countryFilter !== 'ALL' && v.company.country !== countryFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          v.company.legalName.toLowerCase().includes(q) ||
          v.vendorId.toLowerCase().includes(q) ||
          v.submissionId.toLowerCase().includes(q) ||
          v.contact.fullName.toLowerCase().includes(q);
        if (!match) return false;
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
  }, [vendors, statusFilter, countryFilter, search, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setCountryFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">All Vendor Submissions</h2>
            <p className="text-xs text-slate-500">
              Search and audit complete vendor onboarding history ({filtered.length} matching records)
            </p>
          </div>
          <Link
            to="/onboarding"
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Register New Vendor
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search company name, vendor ID, or submission ID..."
              aria-label="Search vendors"
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Status filter">
            {(['ALL', 'APPROVED', 'PENDING', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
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

          <select
            value={countryFilter}
            onChange={(e) => {
              setCountryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by country"
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Date from"
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Date to"
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          />

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Vendor ID</th>
                <th className="py-3 px-4">Company Name</th>
                <th className="py-3 px-4">Contact Person</th>
                <th className="py-3 px-4">Country</th>
                <th className="py-3 px-4">Submission Date</th>
                <th className="py-3 px-4">Automated Decision</th>
                <th className="py-3 px-4">Current Status</th>
                <th className="py-3 px-4">Last Updated</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Loading vendors...
                  </td>
                </tr>
              )}
              {!loading && paged.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No vendor records found matching your criteria.
                  </td>
                </tr>
              )}
              {!loading &&
                paged.map((v) => (
                  <tr key={v.vendorId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {v.vendorId}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{v.company.legalName}</div>
                      <div className="text-slate-500 mt-0.5 font-mono text-[11px]">
                        {v.submissionId} · {v.isDemo ? 'Demo' : 'Live'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800">{v.contact.fullName || '—'}</div>
                      <div className="text-slate-500">{v.contact.email || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{v.company.country}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {new Date(v.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4">
                      {v.originalDecision ? (
                        <StatusBadge status={v.originalDecision.automated_decision} />
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={v.currentStatus} />
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {new Date(v.updatedAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-3">
                        <Link
                          to={`/vendors/${v.vendorId}`}
                          className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
                        >
                          Details
                        </Link>
                        <Link
                          to={`/vendors/${v.vendorId}/report`}
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Report</span>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 bg-slate-50">
          <span className="font-mono tabular-nums">
            Page {currentPage} of {totalPages} ({filtered.length} records)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md disabled:opacity-40 hover:bg-slate-100"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md disabled:opacity-40 hover:bg-slate-100"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
