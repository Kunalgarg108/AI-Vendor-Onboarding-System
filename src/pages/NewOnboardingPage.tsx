import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  FileCheck2,
  Replace,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { useApp } from '../context/AppContext';
import { apiClient } from '../services/apiClient';
import { saveDocumentBlob } from '../services/indexedDbService';
import type { DocumentCategory, UploadedDocMeta, VendorRecord } from '../shared/types';

interface PendingFileItem {
  docId: string;
  file: File;
  category: DocumentCategory;
}

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

const CATEGORY_OPTIONS: { value: DocumentCategory; label: string }[] = [
  { value: 'PAN_CARD', label: 'PAN Document' },
  { value: 'GST_CERTIFICATE', label: 'GST Registration Certificate' },
  { value: 'BANK_PROOF', label: 'Cancelled Cheque / Bank Proof' },
  { value: 'INCORPORATION_CERT', label: 'Certificate of Incorporation' },
  { value: 'OTHER', label: 'Other Supporting Document' },
];

export function NewOnboardingPage() {
  const navigate = useNavigate();
  const { syncAfterMutation, health } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceDocIdRef = useRef<string | null>(null);

  // Company Info
  const [legalName, setLegalName] = useState('');
  const [tradingName, setTradingName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [country, setCountry] = useState('India');
  const [businessAddress, setBusinessAddress] = useState('');
  const [industry, setIndustry] = useState('Information Technology');
  const [website, setWebsite] = useState('');

  // Contact Info
  const [fullName, setFullName] = useState('');
  const [designation, setDesignation] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  // Tax Info
  const [taxCountry, setTaxCountry] = useState('India');
  const [taxIdNumber, setTaxIdNumber] = useState('');
  const [pan, setPan] = useState('');
  const [gstin, setGstin] = useState('');

  // Banking Info
  const [bankName, setBankName] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankCountry, setBankCountry] = useState('India');

  // Files
  const [files, setFiles] = useState<PendingFileItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Local preview state before upload
  const [previewTarget, setPreviewTarget] = useState<{
    doc: UploadedDocMeta;
    vendor: VendorRecord;
  } | null>(null);

  const isIndia = country.trim().toLowerCase() === 'india';

  const inferCategory = (fileName: string): DocumentCategory => {
    const lower = fileName.toLowerCase();
    if (lower.includes('pan')) return 'PAN_CARD';
    if (lower.includes('gst')) return 'GST_CERTIFICATE';
    if (lower.includes('bank') || lower.includes('cheque') || lower.includes('cancel')) {
      return 'BANK_PROOF';
    }
    if (lower.includes('inc') || lower.includes('coi') || lower.includes('reg')) {
      return 'INCORPORATION_CERT';
    }
    return 'OTHER';
  };

  const validateAndAddFiles = async (incomingList: FileList | File[]) => {
    setFileError(null);
    const arr = Array.from(incomingList);

    for (const f of arr) {
      const lower = f.name.toLowerCase();
      const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
      if (!validExt) {
        setFileError(
          `Unsupported file format for "${f.name}". Allowed formats: PDF, JPG, JPEG, PNG.`
        );
        continue;
      }
      if (f.size <= 0) {
        setFileError(`File "${f.name}" is empty (0 bytes).`);
        continue;
      }
      if (f.size > MAX_FILE_SIZE_BYTES) {
        setFileError(`File "${f.name}" exceeds the 10 MB size limit.`);
        continue;
      }

      const replaceId = replaceDocIdRef.current;
      if (replaceId) {
        replaceDocIdRef.current = null;
        await saveDocumentBlob(replaceId, f).catch(() => {});
        setFiles((prev) =>
          prev.map((item) => (item.docId === replaceId ? { ...item, file: f } : item))
        );
      } else {
        const docId = `DOC-${Date.now().toString(36).toUpperCase()}-${Math.random()
          .toString(36)
          .slice(2, 6)
          .toUpperCase()}`;
        await saveDocumentBlob(docId, f).catch(() => {});
        setFiles((prev) => [
          ...prev,
          { docId, file: f, category: inferCategory(f.name) },
        ]);
      }
    }
  };

  const handleOpenPreview = async (item: PendingFileItem) => {
    await saveDocumentBlob(item.docId, item.file).catch(() => {});
    const dummyDoc: UploadedDocMeta = {
      id: item.docId,
      vendorId: 'DRAFT',
      fileName: item.file.name,
      mimeType: item.file.type || 'application/octet-stream',
      fileSize: item.file.size,
      selectedCategory: item.category,
      uploadedAt: new Date().toISOString(),
    };
    const dummyVendor: VendorRecord = {
      vendorId: 'DRAFT',
      submissionId: 'DRAFT',
      isDemo: false,
      processingMode: 'REAL_AI',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      company: {
        legalName: legalName || 'Draft Vendor',
        registrationNumber,
        country,
        businessAddress,
        industry,
      },
      contact: { fullName, designation, email, phone },
      tax: { taxCountry, pan, gstin, taxIdNumber },
      banking: { bankName, accountHolderName, accountNumber, ifscCode, bankCountry },
      documents: [dummyDoc],
      extractions: [],
      validationChecks: [],
      nameComparisons: [],
      duplicates: [],
      currentStatus: 'PENDING',
      reviewHistory: [],
      followUpDrafts: [],
    };
    setPreviewTarget({ doc: dummyDoc, vendor: dummyVendor });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitError(null);
    if (!legalName.trim()) {
      setSubmitError('Legal company name is required to initiate onboarding.');
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);

    try {
      const vendorId = `VND-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;
      const submissionId = `SUB-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;

      // 1. Save vendor record on backend
      await apiClient.createVendor({
        vendorId,
        submissionId,
        company: {
          legalName: legalName.trim(),
          tradingName: tradingName.trim() || undefined,
          registrationNumber: registrationNumber.trim(),
          country: country.trim(),
          businessAddress: businessAddress.trim(),
          industry: industry.trim(),
          website: website.trim() || undefined,
        },
        contact: {
          fullName: fullName.trim(),
          designation: designation.trim(),
          email: email.trim(),
          phone: phone.trim(),
        },
        tax: {
          taxCountry: isIndia ? 'India' : taxCountry.trim() || country.trim(),
          taxIdNumber: isIndia ? undefined : taxIdNumber.trim() || undefined,
          pan: isIndia ? pan.trim().toUpperCase() || undefined : undefined,
          gstin: isIndia ? gstin.trim().toUpperCase() || undefined : undefined,
        },
        banking: {
          bankName: bankName.trim(),
          accountHolderName: accountHolderName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: isIndia ? ifscCode.trim().toUpperCase() || undefined : undefined,
          bankCountry: bankCountry.trim() || country.trim(),
        },
      });

      // 2. Save Blobs to IndexedDB and upload files to backend
      if (files.length > 0) {
        for (const item of files) {
          await saveDocumentBlob(item.docId, item.file);
        }
        await apiClient.uploadDocuments(vendorId, files, (pct) => setUploadProgress(pct));
      }

      // 3. Start backend workflow execution
      const { executionId } = await apiClient.processVendor(vendorId);
      await syncAfterMutation();
      navigate(`/executions/${executionId}`);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Failed to submit vendor onboarding application.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Vendor Onboarding Registration
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {health?.aiConfigured
              ? 'Real AI Mode active: uploaded PDF and image documents will be classified and extracted using Gemini.'
              : 'Demo Mode active (Gemini API key not configured): form validations and deterministic rules run live; document OCR requires GEMINI_API_KEY.'}
          </p>
        </div>
        <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
          Incomplete applications are processed as PENDING
        </span>
      </div>

      {submitError && (
        <div
          className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-800"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Company Information */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
            01. Company Information
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="legalName" className="block text-xs font-medium text-slate-700 mb-1">
                Legal Company Name *
              </label>
              <input
                id="legalName"
                type="text"
                required
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="e.g., Meridian Precision Pvt Ltd"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="tradingName" className="block text-xs font-medium text-slate-700 mb-1">
                Trading Name (Optional)
              </label>
              <input
                id="tradingName"
                type="text"
                value={tradingName}
                onChange={(e) => setTradingName(e.target.value)}
                placeholder="e.g., Meridian Tech"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="regNumber" className="block text-xs font-medium text-slate-700 mb-1">
                Company Registration Number
              </label>
              <input
                id="regNumber"
                type="text"
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                placeholder="e.g., U72900KA2021PTC148201"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="country" className="block text-xs font-medium text-slate-700 mb-1">
                Country
              </label>
              <select
                id="country"
                value={country}
                onChange={(e) => {
                  const val = e.target.value;
                  setCountry(val);
                  setTaxCountry(val);
                  setBankCountry(val);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="India">India</option>
                <option value="United States">United States</option>
                <option value="United Kingdom">United Kingdom</option>
                <option value="Singapore">Singapore</option>
                <option value="Germany">Germany</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="businessAddress" className="block text-xs font-medium text-slate-700 mb-1">
                Business Address
              </label>
              <input
                id="businessAddress"
                type="text"
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder="Street, suite, city, state/province, postal code"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="industry" className="block text-xs font-medium text-slate-700 mb-1">
                Industry
              </label>
              <input
                id="industry"
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g., Enterprise Software"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="website" className="block text-xs font-medium text-slate-700 mb-1">
                Company Website (Optional)
              </label>
              <input
                id="website"
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        </section>

        {/* 2. Contact Information */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
            02. Contact Information
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contactName" className="block text-xs font-medium text-slate-700 mb-1">
                Contact Person Full Name
              </label>
              <input
                id="contactName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="designation" className="block text-xs font-medium text-slate-700 mb-1">
                Designation
              </label>
              <input
                id="designation"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g., Finance Director"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="contactEmail" className="block text-xs font-medium text-slate-700 mb-1">
                Business Email
              </label>
              <input
                id="contactEmail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="finance@company.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="contactPhone" className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                id="contactPhone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        </section>

        {/* 3. Tax Information (Conditional by Country) */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">03. Tax Information</h3>
            <span className="text-xs text-slate-500">
              {isIndia
                ? 'Indian tax identifiers (PAN & GSTIN format validated)'
                : `International tax identifier for ${country}`}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="taxCountry" className="block text-xs font-medium text-slate-700 mb-1">
                Tax Identification Country
              </label>
              <input
                id="taxCountry"
                type="text"
                value={taxCountry}
                onChange={(e) => setTaxCountry(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            {isIndia ? (
              <>
                <div>
                  <label htmlFor="pan" className="block text-xs font-medium text-slate-700 mb-1">
                    PAN (India)
                  </label>
                  <input
                    id="pan"
                    type="text"
                    value={pan}
                    onChange={(e) => setPan(e.target.value.toUpperCase())}
                    placeholder="e.g., AAACA1234B"
                    maxLength={10}
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="gstin" className="block text-xs font-medium text-slate-700 mb-1">
                    GSTIN (India)
                  </label>
                  <input
                    id="gstin"
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="e.g., 29AAACA1234B1Z5"
                    maxLength={15}
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="taxIdNumber" className="block text-xs font-medium text-slate-700 mb-1">
                  Tax Identification Number (EIN / VAT / UEN)
                </label>
                <input
                  id="taxIdNumber"
                  type="text"
                  value={taxIdNumber}
                  onChange={(e) => setTaxIdNumber(e.target.value)}
                  placeholder="Enter country tax ID"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}
          </div>
        </section>

        {/* 4. Banking Information */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
            04. Banking Information
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bankName" className="block text-xs font-medium text-slate-700 mb-1">
                Bank Name
              </label>
              <input
                id="bankName"
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g., HDFC Bank"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="accountHolderName" className="block text-xs font-medium text-slate-700 mb-1">
                Account Holder Name
              </label>
              <input
                id="accountHolderName"
                type="text"
                value={accountHolderName}
                onChange={(e) => setAccountHolderName(e.target.value)}
                placeholder="Exact beneficiary name on bank account"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="accountNumber" className="block text-xs font-medium text-slate-700 mb-1">
                Bank Account Number
              </label>
              <input
                id="accountNumber"
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="Account number"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            {isIndia && (
              <div>
                <label htmlFor="ifscCode" className="block text-xs font-medium text-slate-700 mb-1">
                  IFSC Code (India)
                </label>
                <input
                  id="ifscCode"
                  type="text"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  placeholder="e.g., HDFC0001245"
                  maxLength={11}
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}
            <div>
              <label htmlFor="bankCountry" className="block text-xs font-medium text-slate-700 mb-1">
                Bank Country
              </label>
              <input
                id="bankCountry"
                type="text"
                value={bankCountry}
                onChange={(e) => setBankCountry(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        </section>

        {/* 5. Supporting Documents */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">05. Supporting Documents</h3>
              <p className="text-xs text-slate-500">
                Upload PAN, GST certificate, cancelled cheque/bank proof, and certificate of incorporation (PDF, JPG, JPEG, PNG · Max 10 MB)
              </p>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) {
                void validateAndAddFiles(e.dataTransfer.files);
              }
            }}
            className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/50'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
            }`}
          >
            <UploadCloud className="w-8 h-8 text-slate-400 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">
              Drag and drop documents here, or browse from your device
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-3">
              Supported: PDF, JPG, JPEG, PNG up to 10 MB per file
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void validateAndAddFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
              id="document-upload-input"
            />
            <button
              type="button"
              onClick={() => {
                replaceDocIdRef.current = null;
                fileInputRef.current?.click();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Select Files
            </button>
          </div>

          {fileError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {fileError}
            </div>
          )}

          {files.length > 0 && (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {files.map((item) => (
                <div
                  key={item.docId}
                  className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileCheck2 className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {item.file.name}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {Math.max(1, Math.round(item.file.size / 1024))} KB · {item.file.type || 'document'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Document category for ${item.file.name}`}
                      value={item.category}
                      onChange={(e) => {
                        const cat = e.target.value as DocumentCategory;
                        setFiles((prev) =>
                          prev.map((x) => (x.docId === item.docId ? { ...x, category: cat } : x))
                        );
                      }}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => void handleOpenPreview(item)}
                      aria-label={`Preview ${item.file.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        replaceDocIdRef.current = item.docId;
                        fileInputRef.current?.click();
                      }}
                      aria-label={`Replace ${item.file.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      <Replace className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Replace</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFiles((prev) => prev.filter((x) => x.docId !== item.docId))
                      }
                      aria-label={`Remove ${item.file.name}`}
                      className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {submitting && files.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Uploading documents to verification workflow...</span>
                <span className="font-mono tabular-nums">{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </section>

        <div className="flex items-center justify-end gap-3 pb-6">
          <button
            type="button"
            onClick={() => navigate('/vendors')}
            className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
          >
            {submitting ? 'Submitting & Starting Pipeline...' : 'Submit Vendor for Verification'}
          </button>
        </div>
      </form>

      <DocumentPreviewModal
        doc={previewTarget?.doc || null}
        vendor={previewTarget?.vendor || null}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}
