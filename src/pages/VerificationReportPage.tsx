import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { apiClient } from '../services/apiClient';
import { getEffectiveFieldValue } from '../shared/validation';
import type { AuditLogEvent, VendorRecord, WorkflowExecution } from '../shared/types';

export function VerificationReportPage() {
  const { id } = useParams<{ id: string }>();
  const [vendor, setVendor] = useState<VendorRecord | null>(null);
  const [execution, setExecution] = useState<WorkflowExecution | undefined>(undefined);
  const [auditLogs, setAuditLogs] = useState<AuditLogEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiClient
      .getReport(id)
      .then((res) => {
        setVendor(res.vendor);
        setExecution(res.execution);
        setAuditLogs(res.auditLogs);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load report.'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Generating verification report...
      </div>
    );
  }

  if (error || !vendor) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-red-700">{error || 'Report unavailable.'}</p>
      </div>
    );
  }

  const passed = vendor.validationChecks.filter((c) => c.status === 'PASS');
  const failed = vendor.validationChecks.filter((c) => c.status === 'FAIL');
  const warnings = vendor.validationChecks.filter(
    (c) => c.status === 'WARNING' || c.status === 'NEEDS_REVIEW'
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 no-print">
        <Link
          to={`/vendors/${vendor.vendorId}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Vendor Dossier</span>
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
        >
          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Print / Save PDF Report</span>
        </button>
      </div>

      <article className="bg-white border border-slate-200 rounded-xl p-8 space-y-8">
        {/* Report Header */}
        <header className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              VENDORFLOW AI · OFFICIAL VERIFICATION REPORT
            </p>
            <h2 className="text-2xl font-bold text-slate-900 mt-1">{vendor.company.legalName}</h2>
            <p className="text-xs text-slate-500 mt-1 font-mono">
              Vendor ID: {vendor.vendorId} · Submission ID: {vendor.submissionId}
            </p>
          </div>
          <div className="text-right space-y-1">
            <StatusBadge status={vendor.currentStatus} size="md" />
            <p className="text-[11px] text-slate-500">
              {vendor.isDemo ? 'Synthetic Demo Mode' : 'Live Submission'}
            </p>
          </div>
        </header>

        {/* 1. Vendor Summary */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">1. Vendor Summary</h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs border border-slate-200 rounded-lg p-4 bg-slate-50">
            <div>
              <dt className="text-slate-500">Country</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{vendor.company.country}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-slate-500">Registration No.</dt>
              <dd className="font-mono text-slate-900 mt-0.5 break-all">
                {vendor.company.registrationNumber || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Submission Date</dt>
              <dd className="font-mono text-slate-900 mt-0.5">
                {new Date(vendor.createdAt).toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">PAN / Tax ID</dt>
              <dd className="font-mono text-slate-900 mt-0.5">
                {vendor.tax.pan || vendor.tax.taxIdNumber || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">GSTIN</dt>
              <dd className="font-mono text-slate-900 mt-0.5">{vendor.tax.gstin || '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Bank Account (Masked)</dt>
              <dd className="font-mono text-slate-900 mt-0.5">
                {vendor.banking.bankName} · {vendor.banking.accountNumber}
              </dd>
            </div>
          </dl>
        </section>

        {/* 2. Document Summary */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">2. Document & Extraction Summary</h3>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2 px-3">Document Name</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3">Extraction Status</th>
                <th className="py-2 px-3">Extracted Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {vendor.documents.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 px-3 text-slate-500 text-center">
                    No documents uploaded.
                  </td>
                </tr>
              )}
              {vendor.documents.map((doc) => {
                const ext = vendor.extractions.find((e) => e.documentId === doc.id);
                const summary = ext
                  ? Object.keys(ext.extractedFields)
                      .map((key) => {
                        const field = getEffectiveFieldValue(ext, key);
                        return `${key}: ${field.value ?? 'null'}${field.corrected ? ' (corrected)' : ''}`;
                      })
                      .join(' · ')
                  : 'Not extracted';
                return (
                  <tr key={doc.id}>
                    <td className="py-2 px-3 font-medium text-slate-900">{doc.fileName}</td>
                    <td className="py-2 px-3">{doc.classifiedCategory || doc.selectedCategory}</td>
                    <td className="py-2 px-3">
                      <StatusBadge status={ext?.extractionStatus || 'PENDING'} />
                    </td>
                    <td className="py-2 px-3 text-slate-600">{summary}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </section>

        {/* 3. Validation Summary */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            3. Deterministic Validation Summary ({passed.length} Passed, {failed.length} Failed,{' '}
            {warnings.length} Review/Warning)
          </h3>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg text-xs">
            {vendor.validationChecks.map((chk, idx) => (
              <div key={idx} className="p-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono font-semibold text-slate-800">{chk.check_name}</p>
                  <p className="text-slate-600 mt-0.5">{chk.reason}</p>
                </div>
                <StatusBadge status={chk.status} />
              </div>
            ))}
          </div>
        </section>

        {/* 4. Decision Summary */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">4. Decision Summary</h3>
          <div className="border border-slate-200 rounded-lg p-4 text-xs space-y-2">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <span className="text-slate-500">Original Automated Decision: </span>
                <strong className="text-slate-900">
                  {vendor.originalDecision?.automated_decision || 'N/A'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Current Final Status: </span>
                <strong className="text-slate-900">{vendor.currentStatus}</strong>
              </div>
              <div>
                <span className="text-slate-500">Ruleset Version: </span>
                <strong className="font-mono text-slate-900">
                  {vendor.originalDecision?.ruleset_version || 'v1.2.0'}
                </strong>
              </div>
            </div>
            {vendor.originalDecision && (
              <ul className="list-disc pl-5 text-slate-700 space-y-1 pt-1">
                {vendor.originalDecision.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* 5. Human Review Summary */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">5. Human Review Summary</h3>
          {vendor.reviewHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No manual human review overrides recorded.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {vendor.reviewHistory.map((r) => (
                <div key={r.id} className="border border-slate-200 rounded-lg p-3">
                  <p className="font-semibold text-slate-900">
                    {r.action} by {r.reviewerName} ({new Date(r.timestamp).toLocaleString()})
                  </p>
                  <p className="text-slate-600 mt-1">{r.comment}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 6. Execution History */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            6. Workflow Execution & Audit Summary
          </h3>
          {execution ? (
            <div className="text-xs space-y-2">
              <p className="font-mono text-slate-600">
                Execution {execution.executionId} · Status: {execution.status} · Total Duration:{' '}
                {execution.totalDurationMs || 0} ms
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {execution.stages.map((st) => (
                  <div
                    key={st.stage}
                    className="flex items-center justify-between p-2 border border-slate-200 rounded"
                  >
                    <span>
                      {st.order}. {st.label}
                    </span>
                    <span className="font-mono text-slate-600">
                      {st.status} ({st.durationMs || 0}ms)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No execution record attached.</p>
          )}
          <p className="text-[11px] text-slate-500 pt-2">
            Total audit events logged for this vendor: {auditLogs.length}. Format checks verify
            syntax only and do not represent external government or bank ownership verification.
          </p>
        </section>
      </article>
    </div>
  );
}
