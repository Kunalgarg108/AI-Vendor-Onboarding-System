export type VendorStatus = 'APPROVED' | 'PENDING' | 'REJECTED';

export type DocumentCategory =
  | 'PAN_CARD'
  | 'GST_CERTIFICATE'
  | 'BANK_PROOF'
  | 'INCORPORATION_CERT'
  | 'OTHER';

export type ExtractionStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'NEEDS_REVIEW';

export type ValidationStatus =
  | 'PASS'
  | 'FAIL'
  | 'WARNING'
  | 'NEEDS_REVIEW'
  | 'NOT_CHECKED';

export type WorkflowStageStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'WARNING'
  | 'FAILED'
  | 'SKIPPED';

export type WorkflowStageName =
  | 'SUBMISSION_RECEIVED'
  | 'DOCUMENT_UPLOAD_VERIFICATION'
  | 'DOCUMENT_CLASSIFICATION'
  | 'AI_INFORMATION_EXTRACTION'
  | 'MANDATORY_FIELD_VALIDATION'
  | 'TAX_ID_VALIDATION'
  | 'COMPANY_NAME_COMPARISON'
  | 'BANK_DETAIL_COMPARISON'
  | 'DUPLICATE_DETECTION'
  | 'DECISION_GENERATION'
  | 'REPORT_PERSISTENCE';

export interface CompanyInfo {
  legalName: string;
  tradingName?: string;
  registrationNumber: string;
  country: string;
  businessAddress: string;
  industry: string;
  website?: string;
}

export interface ContactInfo {
  fullName: string;
  designation: string;
  email: string;
  phone: string;
}

export interface TaxInfo {
  taxCountry: string;
  taxIdNumber?: string;
  pan?: string;
  gstin?: string;
}

export interface BankingInfo {
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifscCode?: string;
  bankCountry: string;
}

export interface UploadedDocMeta {
  id: string;
  vendorId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  selectedCategory: DocumentCategory;
  classifiedCategory?: DocumentCategory;
  classificationConfidence?: number;
  classificationReasoning?: string;
  uploadedAt: string;
  isDemoSynthetic?: boolean;
  syntheticType?: DocumentCategory;
  uploadProgress?: number;
}

export interface ExtractedField {
  value: string | null;
  confidence: number;
}

export interface ManualCorrection {
  fieldKey: string;
  originalValue: string | null;
  correctedValue: string;
  actor: string;
  reason: string;
  timestamp: string;
}

export interface ExtractionResult {
  documentId: string;
  sourceDocument: string;
  documentType: DocumentCategory;
  extractionStatus: ExtractionStatus;
  extractedFields: Record<string, ExtractedField>;
  missingFields: string[];
  warnings: string[];
  isDemoData: boolean;
  modelUsed?: string;
  rawResponseRedacted?: string;
  errorMessage?: string;
  manualCorrections?: ManualCorrection[];
}

export interface ValidationCheckResult {
  check_name: string;
  category: 'MANDATORY' | 'TAX' | 'NAME_MATCH' | 'BANKING' | 'DUPLICATE' | 'DOCUMENT';
  status: ValidationStatus;
  submitted_value: string | null;
  extracted_value: string | null;
  reason: string;
  metadata?: Record<string, unknown>;
}

export interface CompanyNameMatchDetail {
  sourceLabel: string;
  originalSubmitted: string;
  originalExtracted: string;
  normalizedSubmitted: string;
  normalizedExtracted: string;
  tokenSortRatio: number;
  levenshteinSimilarity: number;
  compositeScore: number;
  interpretation: 'STRONG_MATCH' | 'NEEDS_REVIEW' | 'POTENTIAL_MISMATCH';
  explanation: string;
}

export interface DuplicateMatchDetail {
  existingVendorId: string;
  existingCompanyName: string;
  existingSubmissionId: string;
  matchingIdentifier: 'PAN' | 'GSTIN' | 'REGISTRATION_NUMBER';
  matchedValue: string;
  reason: string;
}

export interface DecisionOutput {
  automated_decision: VendorStatus;
  reasons: string[];
  failed_checks: string[];
  warnings: string[];
  required_actions: string[];
  review_required: boolean;
  decided_at: string;
  ruleset_version: string;
}

export interface HumanReviewAction {
  id: string;
  action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO';
  previousStatus: VendorStatus;
  newStatus: VendorStatus;
  reviewerName: string;
  comment: string;
  requestedItems?: string[];
  timestamp: string;
}

export interface FollowUpDraft {
  id: string;
  subject: string;
  body: string;
  missingDocuments: string[];
  incorrectFields: string[];
  requiredCorrections: string[];
  generatedAt: string;
  editedAt?: string;
}

export interface WorkflowStageRecord {
  stage: WorkflowStageName;
  label: string;
  order: number;
  status: WorkflowStageStatus;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  description: string;
  output?: unknown;
  error?: string;
}

export interface WorkflowExecution {
  executionId: string;
  vendorId: string;
  submissionId: string;
  mode: 'REAL_AI' | 'DEMO';
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  startedAt: string;
  completedAt?: string;
  totalDurationMs?: number;
  rulesetSnapshot: BusinessRulesSettings;
  stages: WorkflowStageRecord[];
  errorMessage?: string;
}

export interface AuditLogEvent {
  eventId: string;
  vendorId: string;
  submissionId?: string;
  executionId?: string;
  eventType:
    | 'VENDOR_SUBMITTED'
    | 'DOCUMENT_UPLOADED'
    | 'DOCUMENT_CLASSIFIED'
    | 'AI_EXTRACTION_COMPLETED'
    | 'VALIDATION_COMPLETED'
    | 'DUPLICATE_DETECTED'
    | 'AUTOMATED_DECISION'
    | 'MANUAL_APPROVAL'
    | 'MANUAL_REJECTION'
    | 'ADDITIONAL_INFO_REQUESTED'
    | 'MANUAL_EXTRACTION_CORRECTION'
    | 'STATUS_CHANGED'
    | 'FOLLOW_UP_DRAFT_CREATED'
    | 'WORKFLOW_ERROR'
    | 'WORKFLOW_RETRY'
    | 'SETTINGS_UPDATED';
  description: string;
  timestamp: string;
  actor: 'SYSTEM' | 'REVIEWER';
  actorName?: string;
  metadata?: Record<string, unknown>;
}

export interface BusinessRulesSettings {
  version: string;
  updatedAt: string;
  requiredDocumentsIndia: DocumentCategory[];
  requiredDocumentsGlobal: DocumentCategory[];
  mandatoryFields: {
    requireRegistrationNumber: boolean;
    requirePanForIndia: boolean;
    requireGstinForIndia: boolean;
    requireIfscForIndia: boolean;
    requireWebsite: boolean;
  };
  nameMatching: {
    strongMatchThreshold: number;
    reviewThreshold: number;
  };
  extractionConfidenceThreshold: number;
  duplicatePolicy: 'REJECT_CONFIRMED' | 'PENDING_REVIEW';
  autoApproveWhenAllPass: boolean;
  alwaysRequireHumanReviewForMismatch: boolean;
}

export interface VendorRecord {
  vendorId: string;
  submissionId: string;
  isDemo: boolean;
  demoScenarioId?: DemoScenarioId;
  processingMode: 'REAL_AI' | 'DEMO';
  createdAt: string;
  updatedAt: string;
  company: CompanyInfo;
  contact: ContactInfo;
  tax: TaxInfo;
  banking: BankingInfo;
  documents: UploadedDocMeta[];
  extractions: ExtractionResult[];
  validationChecks: ValidationCheckResult[];
  nameComparisons: CompanyNameMatchDetail[];
  duplicates: DuplicateMatchDetail[];
  originalDecision?: DecisionOutput;
  currentStatus: VendorStatus;
  reviewHistory: HumanReviewAction[];
  followUpDrafts: FollowUpDraft[];
  latestExecutionId?: string;
}

export type DemoScenarioId =
  | 'SCENARIO_1_APPROVED'
  | 'SCENARIO_2_MISSING_DOC'
  | 'SCENARIO_3_BANK_MISMATCH'
  | 'SCENARIO_4_DUPLICATE';

export interface DemoScenarioDefinition {
  id: DemoScenarioId;
  title: string;
  subtitle: string;
  expectedDecision: VendorStatus;
  companyName: string;
  highlights: string[];
}

export interface DashboardStats {
  totalVendors: number;
  approvedVendors: number;
  pendingVendors: number;
  rejectedVendors: number;
  approvalRate: number;
  avgProcessingTimeMs: number;
  realSubmissionsCount: number;
  demoSubmissionsCount: number;
  statusDistribution: { name: string; value: number; fill: string }[];
  submissionsOverTime: {
    date: string;
    total: number;
    approved: number;
    pending: number;
    rejected: number;
  }[];
}
