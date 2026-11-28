import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  Eye,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { StatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { apiClient } from '../services/apiClient';
import type { AuditLogEvent, UploadedDocMeta, VendorRecord, WorkflowExecution } from '../shared/types';

export function VendorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { syncAfterMutation } = useApp();

  const [vendor, setVendor] = useState<VendorRecord | null>(null);
  const [execution, setExecution] = useState<WorkflowExecution | undefined>(undefined);
  const [audits, setAudits] = useState<AuditLogEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'documents' | 'validation' | 'decisions' | 'history'
  >('overview');

  const [previewDoc, setPreviewDoc] = useState<UploadedDocMeta | null>(null);

  // Manual Extraction Correction state
  const [correctionTarget, setCorrectionTarget] = useState<{
    documentId: string;
    fieldKey: string;
    currentVal: string;
  } | null>(null);
  const [correctedVal, setCorrectedVal] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);

  // Follow-up email draft state
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [copied, setCopied] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  const loadVendorData = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const report = await apiClient.getReport(id);
      setVendor(report.vendor);
      setExecution(report.execution);
      setAudits(report.auditLogs);
      if (report.vendor.followUpDrafts[0]) {
        setDraftSubject(report.vendor.followUpDrafts[0].subject);
        setDraftBody(report.vendor.followUpDrafts[0].body);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vendor details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadVendorData();
  }, [id]);

  const handleSaveCorrection = async () => {
    if (!vendor || !correctionTarget || !correctedVal.trim() || !correctionReason.trim()) return;
    setSavingCorrection(true);
    try {
      const updated = await apiClient.correctExtraction(vendor.vendorId, {
        documentId: correctionTarget.documentId,
        fieldKey: correctionTarget.fieldKey,
        correctedValue: correctedVal.trim(),
        reason: correctionReason.trim(),
      });
      setVendor(updated);
      setCorrectionTarget(null);
      setCorrectedVal('');
      setCorrectionReason('');
      await syncAfterMutation();
      await loadVendorData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save manual correction.');
    } finally {
      setSavingCorrection(false);
    }
  };

  const handleRegenerateDraft = async () => {
    if (!vendor) return;
    setSavingDraft(true);
    try {
      const updated = await apiClient.saveFollowUpDraft(vendor.vendorId, { regenerate: true });
      setVendor(updated);
      if (updated.followUpDrafts[0]) {
        setDraftSubject(updated.followUpDrafts[0].subject);
        setDraftBody(updated.followUpDrafts[0].body);
      }
      await syncAfterMutation();
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!vendor) return;
    setSavingDraft(true);
    try {
      const updated = await apiClient.saveFollowUpDraft(vendor.vendorId, {
        subject: draftSubject,
        body: draftBody,
      });
      setVendor(updated);
      await syncAfterMutation();
    } finally {
      setSavingDraft(false);
    }
  };

  const handleCopyDraft = async () => {
    const text = `Subject: ${draftSubject}\n\n${draftBody}`;
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Loading vendor dossier...
      </div>
    );
  }

  if (error || !vendor) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-red-700">{error || 'Vendor not found.'}</p>
        <Link to="/vendors" className="text-xs font-semibold text-blue-700 hover:underline">
          Return to All Vendors
        </Link>
      </div>
    );
  }

  const passedChecks = vendor.validationChecks.filter((c) => c.status === 'PASS');
  const attentionChecks = vendor.validationChecks.filter((c) => c.status !== 'PASS');

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-xl font-bold text-slate-900">{vendor.company.legalName}</h2>
              <StatusBadge status={vendor.currentStatus} size="md" />
              {vendor.isDemo && (
                <span className="text-xs font-medium text-slate-500">Synthetic Demo Record</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1.5 font-mono">
              <span>{vendor.vendorId}</span>
              <span aria-hidden="true">·</span>
              <span>{vendor.submissionId}</span>
              <span aria-hidden="true">·</span>
              <span>{vendor.company.country}</span>
              <span aria-hidden="true">·</span>
              <span>Submitted {new Date(vendor.createdAt).toLocaleString()}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {execution && (
              <Link
                to={`/executions/${execution.executionId}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Workflow Timeline</span>
              </Link>
            )}
            <Link
              to={`/vendors/${vendor.vendorId}/report`}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Verification Report</span>
            </Link>
            <Link
              to="/reviews"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <span>Open in Verification Center</span>
            </Link>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mt-6 overflow-x-auto w-fit max-w-full"
          role="tablist"
        >
          {(
            [
              { id: 'overview', label: 'Company & Banking' },
              { id: 'documents', label: `Documents & AI (${vendor.documents.length})` },
              { id: 'validation', label: `Validation & Matching (${vendor.validationChecks.length})` },
              { id: 'decisions', label: 'Decisions & Follow-Up' },
              { id: 'history', label: `Execution & Audit (${audits.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Overview (A, B, C, D) */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              A. Company Information
            </h3>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <dt className="text-slate-500">Legal Name</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.company.legalName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Trading Name</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.company.tradingName || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Registration Number</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{vendor.company.registrationNumber || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Country</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.company.country}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Business Address</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.company.businessAddress || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Industry</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.company.industry || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Website</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.company.website || '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              B. Contact Information
            </h3>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <dt className="text-slate-500">Full Name</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.contact.fullName || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Designation</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.contact.designation || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Business Email</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.contact.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Phone Number</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{vendor.contact.phone || '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              C. Tax Information
            </h3>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <dt className="text-slate-500">Tax Country</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.tax.taxCountry || '—'}</dd>
              </div>
              {vendor.company.country.toLowerCase() === 'india' ? (
                <>
                  <div>
                    <dt className="text-slate-500">PAN (India)</dt>
                    <dd className="font-mono text-slate-900 mt-0.5">{vendor.tax.pan || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">GSTIN (India)</dt>
                    <dd className="font-mono text-slate-900 mt-0.5">{vendor.tax.gstin || '—'}</dd>
                  </div>
                </>
              ) : (
                <div>
                  <dt className="text-slate-500">Tax ID Number</dt>
                  <dd className="font-mono text-slate-900 mt-0.5">{vendor.tax.taxIdNumber || '—'}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-semibold text-slate-900">
                D. Banking Information (Masked)
              </h3>
              <span className="text-[11px] text-slate-500">Sensitive fields masked</span>
            </div>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <dt className="text-slate-500">Bank Name</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.banking.bankName || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Account Holder Name</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.banking.accountHolderName || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Account Number</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{vendor.banking.accountNumber || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">IFSC Code</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{vendor.banking.ifscCode || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Bank Country</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{vendor.banking.bankCountry || '—'}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {/* Tab 2: Documents & AI Extraction (E, F) */}
      {activeTab === 'documents' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              E. Uploaded Documents ({vendor.documents.length})
            </h3>
            {vendor.documents.length === 0 ? (
              <p className="text-xs text-slate-500">No documents were attached to this submission.</p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {vendor.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{doc.fileName}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Selected: {doc.selectedCategory} · Classified:{' '}
                        {doc.classifiedCategory || 'Unclassified'}
                        {typeof doc.classificationConfidence === 'number' &&
                          ` (${Math.round(doc.classificationConfidence * 100)}%)`}
                        {' · '}
                        <span className="font-mono">
                          {Math.max(1, Math.round(doc.fileSize / 1024))} KB
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(doc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Preview Document</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              F. AI Information Extraction Results
            </h3>
            {vendor.extractions.length === 0 ? (
              <p className="text-xs text-slate-500">No extraction records available.</p>
            ) : (
              <div className="space-y-4">
                {vendor.extractions.map((ext) => (
                  <div
                    key={ext.documentId}
                    className="border border-slate-200 rounded-lg p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {ext.sourceDocument} ({ext.documentType})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Source:{' '}
                          {ext.isDemoData
                            ? 'Synthetic Demo Data (not Gemini OCR)'
                            : `Gemini AI (${ext.modelUsed || 'gemini-4-hydrogen'})`}
                        </p>
                      </div>
                      <StatusBadge status={ext.extractionStatus} />
                    </div>

                    {ext.warnings.length > 0 && (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800">
                        {ext.warnings.join(' ')}
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-4">Field</th>
                            <th className="py-2 pr-4">Extracted Value</th>
                            <th className="py-2 pr-4">Confidence</th>
                            <th className="py-2 text-right">Correction</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {Object.entries(ext.extractedFields).map(([key, field]) => {
                            const corr = ext.manualCorrections
                              ?.slice()
                              .reverse()
                              .find((c) => c.fieldKey === key);
                            return (
                              <tr key={key}>
                                <td className="py-2 pr-4 font-mono text-slate-600">{key}</td>
                                <td className="py-2 pr-4">
                                  {corr ? (
                                    <div>
                                      <span className="font-semibold text-blue-800">
                                        {corr.correctedValue}
                                      </span>
                                      <span className="block text-[11px] text-slate-400 line-through">
                                        Original AI: {corr.originalValue ?? 'null'}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="font-medium text-slate-900">
                                      {field.value ?? (
                                        <span className="text-slate-400 italic">null</span>
                                      )}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 pr-4 font-mono tabular-nums text-slate-600">
                                  {Math.round(field.confidence * 100)}%
                                </td>
                                <td className="py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCorrectionTarget({
                                        documentId: ext.documentId,
                                        fieldKey: key,
                                        currentVal: corr?.correctedValue || field.value || '',
                                      });
                                      setCorrectedVal(corr?.correctedValue || field.value || '');
                                      setCorrectionReason('');
                                    }}
                                    className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                                  >
                                    <Edit3 className="w-3 h-3" aria-hidden="true" />
                                    <span>Correct</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Deterministic Validation & Matching (G) */}
      {activeTab === 'validation' && (
        <div className="space-y-6">
          {vendor.duplicates.length > 0 && (
            <section className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-red-800 font-semibold text-sm">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                <span>Duplicate Registration Match Detected</span>
              </div>
              {vendor.duplicates.map((d, i) => (
                <div key={i} className="text-xs text-red-800">
                  Matched <strong>{d.matchingIdentifier}</strong> ({d.matchedValue}) with existing
                  vendor{' '}
                  <Link to={`/vendors/${d.existingVendorId}`} className="underline font-semibold">
                    {d.existingCompanyName} ({d.existingVendorId})
                  </Link>
                  .
                </div>
              ))}
            </section>
          )}

          {vendor.nameComparisons.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Composite Fuzzy Company & Account Name Comparisons
              </h3>
              <div className="space-y-3">
                {vendor.nameComparisons.map((cmp, idx) => (
                  <div
                    key={idx}
                    className="border border-slate-200 rounded-lg p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{cmp.sourceLabel}</span>
                      <StatusBadge status={cmp.interpretation} />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 p-3 rounded border border-slate-100">
                      <div>
                        <p className="text-slate-500">Original Submitted</p>
                        <p className="font-medium text-slate-900">{cmp.originalSubmitted}</p>
                        <p className="text-[11px] font-mono text-slate-500 mt-1">
                          Normalized: {cmp.normalizedSubmitted}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Original Extracted</p>
                        <p className="font-medium text-slate-900">{cmp.originalExtracted}</p>
                        <p className="text-[11px] font-mono text-slate-500 mt-1">
                          Normalized: {cmp.normalizedExtracted}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums pt-1">
                      <span>Token Sort Ratio: {cmp.tokenSortRatio}%</span>
                      <span>Levenshtein Similarity: {cmp.levenshteinSimilarity}%</span>
                      <span className="font-bold text-slate-900">
                        Composite Score: {cmp.compositeScore}%
                      </span>
                    </div>
                    <p className="text-slate-600">{cmp.explanation}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                G. Deterministic Validation Checks ({passedChecks.length} Passed ·{' '}
                {attentionChecks.length} Flagged)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Check</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Submitted</th>
                    <th className="py-3 px-4">Extracted / Matched</th>
                    <th className="py-3 px-4">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {vendor.validationChecks.map((chk, idx) => (
                    <tr key={idx}>
                      <td className="py-3 px-4 font-mono text-slate-800">{chk.check_name}</td>
                      <td className="py-3 px-4">
                        <StatusBadge status={chk.status} />
                      </td>
                      <td className="py-3 px-4 text-slate-700">{chk.submitted_value || '—'}</td>
                      <td className="py-3 px-4 text-slate-700">{chk.extracted_value || '—'}</td>
                      <td className="py-3 px-4 text-slate-600">{chk.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Tab 4: Decisions & Follow-up (H, I, L) */}
      {activeTab === 'decisions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                H. Original Automated Decision (Preserved)
              </h3>
              {vendor.originalDecision && (
                <StatusBadge status={vendor.originalDecision.automated_decision} size="md" />
              )}
            </div>
            {vendor.originalDecision ? (
              <div className="space-y-3 text-xs">
                <p className="text-slate-500 font-mono">
                  Ruleset {vendor.originalDecision.ruleset_version} · Decided{' '}
                  {new Date(vendor.originalDecision.decided_at).toLocaleString()}
                </p>
                <div>
                  <p className="font-semibold text-slate-700 mb-1">Reasoning</p>
                  <ul className="space-y-1 text-slate-600">
                    {vendor.originalDecision.reasons.map((r, i) => (
                      <li key={i}>· {r}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-700 mb-1">Required Actions</p>
                  <ul className="space-y-1 text-slate-600">
                    {vendor.originalDecision.required_actions.map((a, i) => (
                      <li key={i}>· {a}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Automated decision not yet finalized.</p>
            )}

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">
                  I. Current Human-Reviewed Status
                </h4>
                <StatusBadge status={vendor.currentStatus} size="md" />
              </div>
              {vendor.reviewHistory.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No manual human review actions recorded yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {vendor.reviewHistory.map((rev) => (
                    <div key={rev.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">
                          {rev.action} by {rev.reviewerName}
                        </span>
                        <span className="font-mono text-slate-500">
                          {new Date(rev.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-700 mt-1">{rev.comment}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Status transition: {rev.previousStatus} → {rev.newStatus}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* L. Follow-Up Email Draft */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                L. Automated Follow-Up Email Draft
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void handleRegenerateDraft()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyDraft()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Draft'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="draftSubject" className="block font-medium text-slate-700 mb-1">
                  Email Subject
                </label>
                <input
                  id="draftSubject"
                  type="text"
                  value={draftSubject}
                  onChange={(e) => setDraftSubject(e.target.value)}
                  placeholder="Subject line"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="draftBody" className="block font-medium text-slate-700 mb-1">
                  Email Body (Preview & Edit — never sent automatically)
                </label>
                <textarea
                  id="draftBody"
                  rows={11}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  placeholder="Click Regenerate to draft an email for pending items..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-sans leading-relaxed"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingDraft || !draftSubject.trim() || !draftBody.trim()}
                  onClick={() => void handleSaveDraft()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 rounded-lg"
                >
                  Save Draft Edits
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Tab 5: Execution & Audit History (J, K) */}
      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              J & K. Execution & Compliance Audit History
            </h3>
          </div>
          <div className="divide-y divide-slate-200 text-xs">
            {audits.length === 0 && (
              <div className="p-6 text-center text-slate-500">No audit events recorded.</div>
            )}
            {audits.map((a) => (
              <div key={a.eventId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">{a.eventType}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">
                      {a.actor}
                      {a.actorName ? ` (${a.actorName})` : ''}
                    </span>
                  </div>
                  <p className="text-slate-700 mt-1">{a.description}</p>
                </div>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {new Date(a.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manual Extraction Correction Modal */}
      {correctionTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Manual Extraction Correction"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Correct Extracted Field ({correctionTarget.fieldKey})
            </h3>
            <p className="text-xs text-slate-500">
              The original AI-extracted value will be permanently preserved for auditability.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Corrected Value</label>
                <input
                  type="text"
                  value={correctedVal}
                  onChange={(e) => setCorrectedVal(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Correction Reason *</label>
                <input
                  type="text"
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="e.g., Clarified blurry character from PDF scan"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingCorrection || !correctedVal.trim() || !correctionReason.trim()}
                onClick={() => void handleSaveCorrection()}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg disabled:opacity-40"
              >
                {savingCorrection ? 'Saving...' : 'Save Correction'}
              </button>
            </div>
          </div>
        </div>
      )}

      <DocumentPreviewModal
        doc={previewDoc}
        vendor={vendor}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
}
