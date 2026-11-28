import { useEffect, useState } from 'react';
import { AlertCircle, Download, FileText, X } from 'lucide-react';
import { getDocumentBlob } from '../services/indexedDbService';
import { generateSyntheticDocumentSvg } from '../shared/demoScenarios';
import type { UploadedDocMeta, VendorRecord } from '../shared/types';

interface DocumentPreviewModalProps {
  doc: UploadedDocMeta | null;
  vendor: VendorRecord | null;
  onClose: () => void;
}

export function DocumentPreviewModal({ doc, vendor, onClose }: DocumentPreviewModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!doc || !vendor) {
      setPreviewUrl(null);
      setError(null);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;

    async function loadBlob() {
      if (!doc || !vendor) return;
      setLoading(true);
      setError(null);
      setPreviewUrl(null);

      try {
        let blob: Blob | null = await getDocumentBlob(doc.id).catch(() => null);

        if (!blob && doc.isDemoSynthetic) {
          const svg = generateSyntheticDocumentSvg(doc, vendor);
          blob = new Blob([svg], { type: 'image/svg+xml' });
        }

        if (!blob) {
          if (active) {
            setError(
              'Document Blob could not be found in browser IndexedDB storage. Re-upload the file if browser storage was cleared.'
            );
          }
          return;
        }

        if (blob.size === 0) {
          if (active) {
            setError('The stored document file is empty (0 bytes) and cannot be previewed.');
          }
          return;
        }

        createdUrl = URL.createObjectURL(blob);
        if (active) {
          setMimeType(blob.type || doc.mimeType);
          setPreviewUrl(createdUrl);
        } else {
          URL.revokeObjectURL(createdUrl);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to render document preview.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadBlob();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [doc, vendor]);

  if (!doc) return null;

  const isPdf = mimeType.includes('pdf') || doc.fileName.toLowerCase().endsWith('.pdf');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Document preview for ${doc.fileName}`}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-lg">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900 truncate">{doc.fileName}</h2>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span>{doc.classifiedCategory || doc.selectedCategory}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{Math.max(1, Math.round(doc.fileSize / 1024))} KB</span>
              <span aria-hidden="true">·</span>
              <span>{doc.isDemoSynthetic ? 'Synthetic Demo Document' : 'Uploaded Original Blob'}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {previewUrl && (
              <a
                href={previewUrl}
                download={doc.fileName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-6 bg-slate-100 flex items-center justify-center min-h-[420px]">
          {loading && (
            <div className="text-sm text-slate-600">Loading document Blob from IndexedDB...</div>
          )}

          {!loading && error && (
            <div className="max-w-md bg-white border border-red-200 rounded-lg p-5 text-center">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">Preview Unavailable</p>
              <p className="text-xs text-slate-600 mt-1">{error}</p>
            </div>
          )}

          {!loading && !error && previewUrl && (
            isPdf ? (
              <iframe
                src={previewUrl}
                title={`PDF preview of ${doc.fileName}`}
                className="w-full h-[68vh] bg-white border border-slate-200 rounded-lg"
              />
            ) : (
              <img
                src={previewUrl}
                alt={`Preview of ${doc.fileName}`}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[68vh] object-contain bg-white border border-slate-200 rounded-lg shadow-sm"
              />
            )
          )}
        </div>
      </div>
    </div>
  );
}
