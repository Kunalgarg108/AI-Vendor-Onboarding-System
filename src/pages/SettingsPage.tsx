import { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { BusinessRulesSettings, DocumentCategory } from '../shared/types';

const ALL_DOC_CATEGORIES: { id: DocumentCategory; label: string }[] = [
  { id: 'PAN_CARD', label: 'PAN Card' },
  { id: 'GST_CERTIFICATE', label: 'GST Registration Certificate' },
  { id: 'BANK_PROOF', label: 'Cancelled Cheque / Bank Proof' },
  { id: 'INCORPORATION_CERT', label: 'Certificate of Incorporation' },
];

export function SettingsPage() {
  const { settings, health, updateSettings, resetDemoData } = useApp();
  const [draft, setDraft] = useState<BusinessRulesSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const toggleDoc = (listKey: 'requiredDocumentsIndia' | 'requiredDocumentsGlobal', doc: DocumentCategory) => {
    setDraft((prev) => {
      const current = prev[listKey];
      const next = current.includes(doc)
        ? current.filter((d) => d !== doc)
        : [...current, doc];
      return { ...prev, [listKey]: next };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await updateSettings(draft);
      setFeedback(
        `Saved ruleset ${saved.version}. All subsequent onboarding executions will snapshot this version.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setFeedback(null);
    try {
      const res = await resetDemoData();
      setFeedback(
        `Demo data reset complete (${res.removedDemoCount} demo records cleared, ${res.seededCount} baseline scenarios restored). Real submissions were preserved.`
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Compliance Ruleset & Decision Engine Settings
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono">
            Active Ruleset Version: {settings.version} 
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg shrink-0"
        >
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{saving ? 'Saving...' : 'Save Ruleset'}</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Required Documents */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
          Required Supporting Documents
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div className="space-y-2">
            <p className="font-semibold text-slate-700">India Jurisdictions</p>
            {ALL_DOC_CATEGORIES.map((doc) => (
              <label key={doc.id} className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.requiredDocumentsIndia.includes(doc.id)}
                  onChange={() => toggleDoc('requiredDocumentsIndia', doc.id)}
                  className="rounded border-slate-300"
                />
                <span>{doc.label}</span>
              </label>
            ))}
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-700">Global (Non-India) Jurisdictions</p>
            {ALL_DOC_CATEGORIES.map((doc) => (
              <label key={doc.id} className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.requiredDocumentsGlobal.includes(doc.id)}
                  onChange={() => toggleDoc('requiredDocumentsGlobal', doc.id)}
                  className="rounded border-slate-300"
                />
                <span>{doc.label}</span>
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* Mandatory Fields & Tax Validation */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
          Mandatory Fields & Country-Specific Tax Validation
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={draft.mandatoryFields.requireRegistrationNumber}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  mandatoryFields: {
                    ...p.mandatoryFields,
                    requireRegistrationNumber: e.target.checked,
                  },
                }))
              }
              className="rounded border-slate-300"
            />
            <span>Require Company Registration Number</span>
          </label>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={draft.mandatoryFields.requirePanForIndia}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  mandatoryFields: { ...p.mandatoryFields, requirePanForIndia: e.target.checked },
                }))
              }
              className="rounded border-slate-300"
            />
            <span>Require & Validate PAN (India)</span>
          </label>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={draft.mandatoryFields.requireGstinForIndia}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  mandatoryFields: {
                    ...p.mandatoryFields,
                    requireGstinForIndia: e.target.checked,
                  },
                }))
              }
              className="rounded border-slate-300"
            />
            <span>Require & Validate GSTIN (India)</span>
          </label>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={draft.mandatoryFields.requireIfscForIndia}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  mandatoryFields: { ...p.mandatoryFields, requireIfscForIndia: e.target.checked },
                }))
              }
              className="rounded border-slate-300"
            />
            <span>Require & Validate IFSC Code (India)</span>
          </label>
        </div>
      </section>

      {/* Thresholds & Duplicate Policy */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
          Fuzzy Matching Thresholds, Duplicates & Approval Policy
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Strong Name Match Threshold (%)
            </label>
            <input
              type="number"
              min={50}
              max={100}
              value={draft.nameMatching.strongMatchThreshold}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  nameMatching: {
                    ...p.nameMatching,
                    strongMatchThreshold: Number(e.target.value) || 90,
                  },
                }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Needs Review Threshold (%)
            </label>
            <input
              type="number"
              min={30}
              max={95}
              value={draft.nameMatching.reviewThreshold}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  nameMatching: {
                    ...p.nameMatching,
                    reviewThreshold: Number(e.target.value) || 75,
                  },
                }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Min AI Extraction Confidence (0–1)
            </label>
            <input
              type="number"
              step={0.05}
              min={0.1}
              max={0.99}
              value={draft.extractionConfidenceThreshold}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  extractionConfidenceThreshold: Number(e.target.value) || 0.75,
                }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Confirmed Duplicate Registration Policy
            </label>
            <select
              value={draft.duplicatePolicy}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  duplicatePolicy: e.target.value as BusinessRulesSettings['duplicatePolicy'],
                }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="REJECT_CONFIRMED">
                REJECT_CONFIRMED — Auto-reject exact PAN/GSTIN/RegNo duplicates
              </option>
              <option value="PENDING_REVIEW">
                PENDING_REVIEW — Hold exact duplicates for human review
              </option>
            </select>
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={draft.autoApproveWhenAllPass}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, autoApproveWhenAllPass: e.target.checked }))
                }
                className="rounded border-slate-300"
              />
              <span>Automatically set APPROVED when all deterministic checks pass</span>
            </label>
          </div>
        </div>
      </section>

      {/* Demo Management */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Reset Synthetic Demo Data</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Clears synthetic demo scenarios and restores the initial demo baseline without deleting any real vendor submissions.
          </p>
        </div>
        <button
          type="button"
          disabled={resetting}
          onClick={() => void handleResetDemo()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{resetting ? 'Resetting...' : 'Reset Demo Data'}</span>
        </button>
      </section>
    </div>
  );
}
