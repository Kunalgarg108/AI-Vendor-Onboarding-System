import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  Mail,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { StatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { apiClient } from '../services/apiClient';
import { getEffectiveFieldValue } from '../shared/validation';
import type { UploadedDocMeta, VendorRecord } from '../shared/types';

const REQUEST_INFO_OPTIONS = [
  'Missing GST registration certificate',
  'Missing PAN document',
  'Bank account holder name clarification & bank letter',
  'Updated Certificate of Incorporation',
  'Tax identifier format correction',
];

export function VerificationCenterPage() {
  const { vendors, syncAfterMutation } = useApp();
  const [filterMode, setFilterMode] = useState<'PENDING' | 'ALL_REVIEW'>('PENDING');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [selectedRequestItems, setSelectedRequestItems] = useState<string[]>([]);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Follow-up Email Draft editing
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [copied, setCopied] = useState(false);

  // Manual extraction correction
  const [corrDocId, setCorrDocId] = useState('');
  const [corrFieldKey, setCorrFieldKey] = useState('');
  const [corrVal, setCorrVal] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [savingCorr, setSavingCorr] = useState(false);

  // Preview
  const [previewDoc, setPreviewDoc] = useState<UploadedDocMeta | null>(null);

  const queue = useMemo(() => {
    if (filterMode === 'PENDING') {
      return vendors.filter((v) => v.currentStatus === 'PENDING');
    }
    return vendors.filter(
      (v) =>
        v.currentStatus === 'PENDING' ||
        v.originalDecision?.review_required ||
        v.reviewHistory.length > 0
    );
  }, [vendors, filterMode]);

  const selectedVendor: VendorRecord | null = useMemo(() => {
    if (queue.length === 0) return null;
    return queue.find((v) => v.vendorId === selectedId) || queue[0];
  }, [queue, selectedId]);

  useEffect(() => {
    if (selectedVendor) {
      const latestDraft = selectedVendor.followUpDrafts[0];
      setDraftSubject(latestDraft?.subject || '');
      setDraftBody(latestDraft?.body || '');
      const firstExt = selectedVendor.extractions[0];
      if (firstExt) {
        setCorrDocId(firstExt.documentId);
        const firstField = Object.keys(firstExt.extractedFields)[0] || '';
        setCorrFieldKey(firstField);
        setCorrVal(getEffectiveFieldValue(firstExt, firstField).value || '');
      } else {
        setCorrDocId('');
        setCorrFieldKey('');
        setCorrVal('');
      }
    }
  }, [selectedVendor]);

  const handleReviewAction = async (action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO') => {
    if (!selectedVendor) return;
    setActionError(null);
    setActionMessage(null);

    if (!comment.trim()) {
      setActionError(
        action === 'REJECT'
          ? 'A documented rejection reason is required before rejecting a vendor.'
          : 'Please enter a reviewer comment or explanation.'
      );
      return;
    }

    setSubmittingAction(true);
    try {
      const updated = await apiClient.submitReview(selectedVendor.vendorId, {
        action,
        comment: comment.trim(),
        reviewerName: 'Claire Vance',
        requestedItems: action === 'REQUEST_INFO' ? selectedRequestItems : undefined,
      });
      await syncAfterMutation();
      setComment('');
      setSelectedRequestItems([]);
      if (updated.followUpDrafts[0]) {
        setDraftSubject(updated.followUpDrafts[0].subject);
        setDraftBody(updated.followUpDrafts[0].body);
      }
      setActionMessage(
        `Action "${action}" recorded for ${updated.company.legalName}. Current status: ${updated.currentStatus}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to submit review action.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleManualCorrection = async () => {
    if (!selectedVendor || !corrDocId || !corrFieldKey || !corrVal.trim() || !corrReason.trim()) {
      setActionError('Select a field and enter both a corrected value and reason.');
      return;
    }
    setSavingCorr(true);
    setActionError(null);
    try {
      await apiClient.correctExtraction(selectedVendor.vendorId, {
        documentId: corrDocId,
        fieldKey: corrFieldKey,
        correctedValue: corrVal.trim(),
        reason: corrReason.trim(),
        actorName: 'Claire Vance',
      });
      await syncAfterMutation();
      setCorrReason('');
      setActionMessage(
        `Saved manual correction for ${corrFieldKey}; original AI-extracted value remains preserved.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save extraction correction.');
    } finally {
      setSavingCorr(false);
    }
  };

  const handleRegenerateDraft = async () => {
    if (!selectedVendor) return;
    const updated = await apiClient.saveFollowUpDraft(selectedVendor.vendorId, {
      regenerate: true,
    });
    if (updated.followUpDrafts[0]) {
      setDraftSubject(updated.followUpDrafts[0].subject);
      setDraftBody(updated.followUpDrafts[0].body);
    }
    await syncAfterMutation();
  };

  const handleCopyDraft = async () => {
    await navigator.clipboard.writeText(`Subject: ${draftSubject}\n\n${draftBody}`).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const selectedExtraction = selectedVendor?.extractions.find((e) => e.documentId === corrDocId);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Human-in-the-Loop Verification Center
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Review flagged discrepancies, correct low-confidence extractions, and record auditable onboarding decisions. Original automated recommendations are always preserved.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setFilterMode('PENDING')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterMode === 'PENDING'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Needs Review ({vendors.filter((v) => v.currentStatus === 'PENDING').length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('ALL_REVIEW')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterMode === 'ALL_REVIEW'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Flagged & Reviewed
          </button>
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">Review queue is clear</p>
          <p className="text-xs text-slate-500">
            No pending vendor submissions currently require manual verification.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Queue List */}
          <div className="lg:col-span-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {queue.map((item) => {
              const active = selectedVendor?.vendorId === item.vendorId;
              const failedCount = item.validationChecks.filter((c) => c.status === 'FAIL').length;
              const warnCount = item.validationChecks.filter(
                (c) => c.status === 'NEEDS_REVIEW' || c.status === 'WARNING'
              ).length;

              return (
                <button
                  key={item.vendorId}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.vendorId);
                    setActionError(null);
                    setActionMessage(null);
                  }}
                  className={`w-full text-left p-4 transition-colors ${
                    active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.company.legalName}
                      </p>
                      <p className="text-xs font-mono text-slate-500 mt-0.5">{item.submissionId}</p>
                    </div>
                    <StatusBadge status={item.currentStatus} />
                  </div>
                  <p className="text-xs text-slate-600 mt-2 line-clamp-2">
                    {item.originalDecision?.reasons[0] || 'Requires verification review.'}
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-2 font-mono tabular-nums">
                    <span>{failedCount} failed</span>
                    <span>·</span>
                    <span>{warnCount} warnings</span>
                    <span>·</span>
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Review Workspace */}
          {selectedVendor && (
            <div className="lg:col-span-8 space-y-6">
              {actionError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                  {actionError}
                </div>
              )}
              {actionMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                  {actionMessage}
                </div>
              )}

              {/* Decision & Discrepancies Summary */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {selectedVendor.company.legalName}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      Automated Recommendation:{' '}
                      <strong>
                        {selectedVendor.originalDecision?.automated_decision || 'PENDING'}
                      </strong>{' '}
                      · Current Status: <strong>{selectedVendor.currentStatus}</strong>
                    </p>
                  </div>
                  <Link
                    to={`/vendors/${selectedVendor.vendorId}`}
                    className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Open Full Dossier
                  </Link>
                </div>

                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-slate-700">Flagged Checks & Reasons</p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {selectedVendor.validationChecks
                      .filter((c) => c.status !== 'PASS')
                      .map((chk, i) => (
                        <div key={i} className="p-3 flex items-start justify-between gap-3">
                          <div>
                            <span className="font-mono font-semibold text-slate-800">
                              {chk.check_name}
                            </span>
                            <p className="text-slate-600 mt-0.5">{chk.reason}</p>
                            {(chk.submitted_value || chk.extracted_value) && (
                              <p className="text-[11px] font-mono text-slate-500 mt-1">
                                Submitted: {chk.submitted_value || '—'} · Extracted:{' '}
                                {chk.extracted_value || '—'}
                              </p>
                            )}
                          </div>
                          <StatusBadge status={chk.status} />
                        </div>
                      ))}
                  </div>
                </div>

                {/* Documents Quick Preview */}
                {selectedVendor.documents.length > 0 && (
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-slate-700">Attached Documents</p>
                    <div className="flex flex-wrap gap-2">
                      {selectedVendor.documents.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setPreviewDoc(d)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-700 font-medium"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{d.fileName}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Reviewer Decision Panel */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Reviewer Decision</h3>
                {actionError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                    {actionError}
                  </div>
                )}
                {actionMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                    {actionMessage}
                  </div>
                )}

                <div className="space-y-2 text-xs">
                  <p className="font-medium text-slate-700">
                    Items to Request (if requesting additional info)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {REQUEST_INFO_OPTIONS.map((opt) => (
                      <label key={opt} className="flex items-center gap-2 text-slate-700">
                        <input
                          type="checkbox"
                          checked={selectedRequestItems.includes(opt)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedRequestItems((prev) => [...prev, opt]);
                            } else {
                              setSelectedRequestItems((prev) => prev.filter((x) => x !== opt));
                            }
                          }}
                          className="rounded border-slate-300"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reviewerComment"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Reviewer Comment / Documented Reason *
                  </label>
                  <textarea
                    id="reviewerComment"
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Provide clear justification for approval, rejection, or information request..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={submittingAction}
                    onClick={() => void handleReviewAction('APPROVE')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Approve Vendor</span>
                  </button>

                  <button
                    type="button"
                    disabled={submittingAction}
                    onClick={() => void handleReviewAction('REQUEST_INFO')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    <Mail className="w-4 h-4" aria-hidden="true" />
                    <span>Request Additional Information</span>
                  </button>

                  <button
                    type="button"
                    disabled={submittingAction}
                    onClick={() => void handleReviewAction('REJECT')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Reject Vendor</span>
                  </button>
                </div>
              </div>

              {/* Manual Extraction Correction */}
              {selectedVendor.extractions.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <Edit3 className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Manual Extraction Correction (Preserves Original AI Output)
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Document</label>
                      <select
                        value={corrDocId}
                        onChange={(e) => {
                          const docId = e.target.value;
                          setCorrDocId(docId);
                          const ext = selectedVendor.extractions.find(
                            (x) => x.documentId === docId
                          );
                          const firstKey = ext ? Object.keys(ext.extractedFields)[0] || '' : '';
                          setCorrFieldKey(firstKey);
                          setCorrVal(
                            ext ? getEffectiveFieldValue(ext, firstKey).value || '' : ''
                          );
                        }}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        {selectedVendor.extractions.map((ext) => (
                          <option key={ext.documentId} value={ext.documentId}>
                            {ext.sourceDocument} ({ext.documentType})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Field</label>
                      <select
                        value={corrFieldKey}
                        onChange={(e) => {
                          const fk = e.target.value;
                          setCorrFieldKey(fk);
                          setCorrVal(
                            selectedExtraction
                              ? getEffectiveFieldValue(selectedExtraction, fk).value || ''
                              : ''
                          );
                        }}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        {selectedExtraction &&
                          Object.keys(selectedExtraction.extractedFields).map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Corrected Value
                      </label>
                      <input
                        type="text"
                        value={corrVal}
                        onChange={(e) => setCorrVal(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Correction Reason
                      </label>
                      <input
                        type="text"
                        value={corrReason}
                        onChange={(e) => setCorrReason(e.target.value)}
                        placeholder="Why was this value corrected?"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingCorr}
                      onClick={() => void handleManualCorrection()}
                      className="px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg"
                    >
                      {savingCorr ? 'Saving...' : 'Apply Correction & Re-Validate'}
                    </button>
                  </div>
                </div>
              )}

              {/* Follow-Up Email Draft */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Follow-Up Email Draft (Manual Send Only)
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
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
                      {copied ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copied ? 'Copied' : 'Copy Draft'}</span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={draftSubject}
                  onChange={(e) => setDraftSubject(e.target.value)}
                  placeholder="Subject"
                  aria-label="Follow-up email subject"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <textarea
                  rows={8}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  placeholder="Email body"
                  aria-label="Follow-up email body"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg leading-relaxed"
                />
              </div>
            </div>
          )}
        </div>
      )}

      <DocumentPreviewModal
        doc={previewDoc}
        vendor={selectedVendor}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
}
