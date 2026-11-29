import type {
  BusinessRulesSettings,
  CompanyNameMatchDetail,
  DocumentCategory,
  DuplicateMatchDetail,
  ExtractionResult,
  ValidationCheckResult,
  VendorRecord,
} from './types';

export const DEFAULT_BUSINESS_RULES: BusinessRulesSettings = {
  version: 'v1.2.0',
  updatedAt: '2026-11-01T00:00:00.000Z',
  requiredDocumentsIndia: [
    'PAN_CARD',
    'GST_CERTIFICATE',
    'BANK_PROOF',
    'INCORPORATION_CERT',
  ],
  requiredDocumentsGlobal: ['BANK_PROOF', 'INCORPORATION_CERT'],
  mandatoryFields: {
    requireRegistrationNumber: true,
    requirePanForIndia: true,
    requireGstinForIndia: true,
    requireIfscForIndia: true,
    requireWebsite: false,
  },
  nameMatching: {
    strongMatchThreshold: 90,
    reviewThreshold: 75,
  },
  extractionConfidenceThreshold: 0.75,
  duplicatePolicy: 'REJECT_CONFIRMED',
  autoApproveWhenAllPass: true,
  alwaysRequireHumanReviewForMismatch: true,
};

const VALID_DOCUMENT_CATEGORIES = new Set<DocumentCategory>([
  'PAN_CARD',
  'GST_CERTIFICATE',
  'BANK_PROOF',
  'INCORPORATION_CERT',
  'OTHER',
]);

export function validateBusinessRulesSettingsUpdate(
  input: unknown,
  current: BusinessRulesSettings
):
  | { valid: true; update: Partial<BusinessRulesSettings> }
  | { valid: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, error: 'Settings update must be an object.' };
  }

  const body = input as Record<string, unknown>;
  const allowedKeys = new Set([
    'version',
    'updatedAt',
    'requiredDocumentsIndia',
    'requiredDocumentsGlobal',
    'mandatoryFields',
    'nameMatching',
    'extractionConfidenceThreshold',
    'duplicatePolicy',
    'autoApproveWhenAllPass',
    'alwaysRequireHumanReviewForMismatch',
  ]);
  if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
    return { valid: false, error: 'Settings update contains an unsupported field.' };
  }

  const update: Partial<BusinessRulesSettings> = {};
  for (const key of ['requiredDocumentsIndia', 'requiredDocumentsGlobal'] as const) {
    if (body[key] === undefined) continue;
    const categories = body[key];
    if (
      !Array.isArray(categories) ||
      categories.some(
        (category) =>
          typeof category !== 'string' ||
          !VALID_DOCUMENT_CATEGORIES.has(category as DocumentCategory)
      ) ||
      new Set(categories).size !== categories.length
    ) {
      return { valid: false, error: `${key} must contain unique valid document categories.` };
    }
    update[key] = categories as DocumentCategory[];
  }

  let mandatoryFields = current.mandatoryFields;
  if (body.mandatoryFields !== undefined) {
    if (
      !body.mandatoryFields ||
      typeof body.mandatoryFields !== 'object' ||
      Array.isArray(body.mandatoryFields)
    ) {
      return { valid: false, error: 'mandatoryFields must be an object.' };
    }
    const fields = body.mandatoryFields as Record<string, unknown>;
    const allowed = new Set(Object.keys(current.mandatoryFields));
    if (
      Object.keys(fields).some((key) => !allowed.has(key)) ||
      Object.values(fields).some((value) => typeof value !== 'boolean')
    ) {
      return { valid: false, error: 'mandatoryFields contains an invalid field or value.' };
    }
    mandatoryFields = {
      requireRegistrationNumber:
        fields.requireRegistrationNumber === undefined
          ? current.mandatoryFields.requireRegistrationNumber
          : fields.requireRegistrationNumber === true,
      requirePanForIndia:
        fields.requirePanForIndia === undefined
          ? current.mandatoryFields.requirePanForIndia
          : fields.requirePanForIndia === true,
      requireGstinForIndia:
        fields.requireGstinForIndia === undefined
          ? current.mandatoryFields.requireGstinForIndia
          : fields.requireGstinForIndia === true,
      requireIfscForIndia:
        fields.requireIfscForIndia === undefined
          ? current.mandatoryFields.requireIfscForIndia
          : fields.requireIfscForIndia === true,
      requireWebsite:
        fields.requireWebsite === undefined
          ? current.mandatoryFields.requireWebsite
          : fields.requireWebsite === true,
    };
    update.mandatoryFields = mandatoryFields;
  }

  let nameMatching = current.nameMatching;
  if (body.nameMatching !== undefined) {
    if (
      !body.nameMatching ||
      typeof body.nameMatching !== 'object' ||
      Array.isArray(body.nameMatching)
    ) {
      return { valid: false, error: 'nameMatching must be an object.' };
    }
    const matching = body.nameMatching as Record<string, unknown>;
    const allowed = new Set(Object.keys(current.nameMatching));
    if (
      Object.keys(matching).some((key) => !allowed.has(key)) ||
      Object.values(matching).some(
        (value) => typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100
      )
    ) {
      return { valid: false, error: 'nameMatching thresholds must be numbers between 0 and 100.' };
    }
    nameMatching = {
      strongMatchThreshold:
        matching.strongMatchThreshold === undefined
          ? current.nameMatching.strongMatchThreshold
          : typeof matching.strongMatchThreshold === 'number'
            ? matching.strongMatchThreshold
            : current.nameMatching.strongMatchThreshold,
      reviewThreshold:
        matching.reviewThreshold === undefined
          ? current.nameMatching.reviewThreshold
          : typeof matching.reviewThreshold === 'number'
            ? matching.reviewThreshold
            : current.nameMatching.reviewThreshold,
    };
    update.nameMatching = nameMatching;
  }
  if (nameMatching.reviewThreshold > nameMatching.strongMatchThreshold) {
    return {
      valid: false,
      error: 'The review threshold must not exceed the strong-match threshold.',
    };
  }

  const confidence =
    body.extractionConfidenceThreshold === undefined
      ? current.extractionConfidenceThreshold
      : body.extractionConfidenceThreshold;
  if (
    typeof confidence !== 'number' ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  ) {
    return {
      valid: false,
      error: 'extractionConfidenceThreshold must be a number between 0 and 1.',
    };
  }
  if (body.extractionConfidenceThreshold !== undefined) {
    update.extractionConfidenceThreshold = confidence;
  }

  if (body.duplicatePolicy !== undefined) {
    if (body.duplicatePolicy !== 'REJECT_CONFIRMED' && body.duplicatePolicy !== 'PENDING_REVIEW') {
      return { valid: false, error: 'duplicatePolicy is invalid.' };
    }
    update.duplicatePolicy = body.duplicatePolicy;
  }

  if (body.autoApproveWhenAllPass !== undefined) {
    if (typeof body.autoApproveWhenAllPass !== 'boolean') {
      return { valid: false, error: 'autoApproveWhenAllPass must be a boolean.' };
    }
    update.autoApproveWhenAllPass = body.autoApproveWhenAllPass;
  }
  if (body.alwaysRequireHumanReviewForMismatch !== undefined) {
    if (typeof body.alwaysRequireHumanReviewForMismatch !== 'boolean') {
      return { valid: false, error: 'alwaysRequireHumanReviewForMismatch must be a boolean.' };
    }
    update.alwaysRequireHumanReviewForMismatch = body.alwaysRequireHumanReviewForMismatch;
  }

  return { valid: true, update };
}

export function sanitizeText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

export function maskAccountNumber(accountNumber: string): string {
  const clean = sanitizeText(accountNumber).replace(/\s+/g, '');
  if (!clean) return 'Not provided';
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(clean.length - 4, 8))} ${clean.slice(-4)}`;
}

export function validatePANFormat(pan: string): { valid: boolean; normalized: string; reason: string } {
  const normalized = sanitizeText(pan).toUpperCase();
  if (!normalized) {
    return { valid: false, normalized: '', reason: 'PAN is missing.' };
  }
  const regex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
  const valid = regex.test(normalized);
  return {
    valid,
    normalized,
    reason: valid
      ? 'PAN matches Indian 10-character alphanumeric structure (format check only).'
      : 'PAN must follow the 10-character Indian PAN pattern (e.g., ABCDE1234F).',
  };
}

export function validateGSTINFormat(
  gstin: string,
  pan?: string
): { valid: boolean; panEmbeddedMatches: boolean | null; normalized: string; reason: string } {
  const normalized = sanitizeText(gstin).toUpperCase();
  if (!normalized) {
    return {
      valid: false,
      panEmbeddedMatches: null,
      normalized: '',
      reason: 'GSTIN is missing.',
    };
  }
  const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  if (!regex.test(normalized)) {
    return {
      valid: false,
      panEmbeddedMatches: null,
      normalized,
      reason: 'GSTIN does not match the 15-character Indian GSTIN structure.',
    };
  }

  const embeddedPan = normalized.slice(2, 12);
  const normalizedPan = pan ? sanitizeText(pan).toUpperCase() : '';
  if (normalizedPan) {
    const matches = embeddedPan === normalizedPan;
    return {
      valid: true,
      panEmbeddedMatches: matches,
      normalized,
      reason: matches
        ? 'GSTIN structure is valid and embedded PAN matches submitted PAN (format check only; active status not externally verified).'
        : `GSTIN structure is valid, but embedded PAN (${embeddedPan}) does not match submitted PAN (${normalizedPan}).`,
    };
  }

  return {
    valid: true,
    panEmbeddedMatches: null,
    normalized,
    reason: 'GSTIN structure is valid (format check only; active status not externally verified).',
  };
}

export function validateIFSCFormat(ifsc: string): { valid: boolean; normalized: string; reason: string } {
  const normalized = sanitizeText(ifsc).toUpperCase();
  if (!normalized) {
    return { valid: false, normalized: '', reason: 'IFSC code is missing.' };
  }
  const regex = /^[A-Z]{4}0[A-Z0-9]{6}$/;
  const valid = regex.test(normalized);
  return {
    valid,
    normalized,
    reason: valid
      ? 'IFSC code matches 11-character Indian bank branch format.'
      : 'IFSC code must be 11 characters (4 letters, 0, then 6 alphanumeric characters).',
  };
}

const SUFFIX_REPLACEMENTS: [RegExp, string][] = [
  [/\bpvt\s+ltd\b/g, 'private limited'],
  [/\bpvt\b/g, 'private'],
  [/\bltd\b/g, 'limited'],
  [/\binc\b/g, 'incorporated'],
  [/\bllp\b/g, 'limited liability partnership'],
  [/\bcorp\b/g, 'corporation'],
  [/\bllc\b/g, 'limited liability company'],
  [/\bplc\b/g, 'public limited company'],
  [/\bco\b/g, 'company'],
];

export function normalizeCompanyName(name: string): string {
  if (!name || typeof name !== 'string') return '';
  let out = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of SUFFIX_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function levenshteinDistance(a: string, b: string): number {
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const prev = new Array<number>(lenB + 1);
  const curr = new Array<number>(lenB + 1);

  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    const chA = a[i - 1];
    for (let j = 1; j <= lenB; j++) {
      const cost = chA === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= lenB; j++) prev[j] = curr[j];
  }

  return prev[lenB];
}

export function normalizedLevenshteinSimilarity(a: string, b: string): number {
  if (!a && !b) return 0;
  if (a === b) return 100;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  const dist = levenshteinDistance(a, b);
  const ratio = (1 - dist / maxLen) * 100;
  return Number(Math.max(0, Math.min(100, ratio)).toFixed(2));
}

export function tokenSortRatio(a: string, b: string): number {
  if (!a && !b) return 0;
  const tokensA = a.split(/\s+/).filter(Boolean).sort().join(' ');
  const tokensB = b.split(/\s+/).filter(Boolean).sort().join(' ');
  if (!tokensA || !tokensB) return 0;
  return normalizedLevenshteinSimilarity(tokensA, tokensB);
}

export function compareCompanyNames(
  submitted: string,
  extracted: string,
  strongThreshold = 90,
  reviewThreshold = 75,
  sourceLabel = 'Document Extraction'
): CompanyNameMatchDetail {
  const normSub = normalizeCompanyName(submitted);
  const normExt = normalizeCompanyName(extracted);

  if (!normSub || !normExt) {
    return {
      sourceLabel,
      originalSubmitted: submitted,
      originalExtracted: extracted,
      normalizedSubmitted: normSub,
      normalizedExtracted: normExt,
      tokenSortRatio: 0,
      levenshteinSimilarity: 0,
      compositeScore: 0,
      interpretation: 'POTENTIAL_MISMATCH',
      explanation: 'One or both company names are empty and cannot be compared.',
    };
  }

  const tsr = tokenSortRatio(normSub, normExt);
  const lev = normalizedLevenshteinSimilarity(normSub, normExt);
  const composite = Number((0.5 * tsr + 0.5 * lev).toFixed(2));

  let interpretation: CompanyNameMatchDetail['interpretation'] = 'POTENTIAL_MISMATCH';
  let explanation = `Composite similarity ${composite}% is below the ${reviewThreshold}% review threshold; manual verification required.`;

  if (composite >= strongThreshold) {
    interpretation = 'STRONG_MATCH';
    explanation = `Strong normalized similarity (${composite}% >= ${strongThreshold}%) across token sort (${tsr}%) and Levenshtein (${lev}%).`;
  } else if (composite >= reviewThreshold) {
    interpretation = 'NEEDS_REVIEW';
    explanation = `Moderate similarity (${composite}% between ${reviewThreshold}% and ${strongThreshold}%); requires human review.`;
  }

  return {
    sourceLabel,
    originalSubmitted: submitted,
    originalExtracted: extracted,
    normalizedSubmitted: normSub,
    normalizedExtracted: normExt,
    tokenSortRatio: tsr,
    levenshteinSimilarity: lev,
    compositeScore: composite,
    interpretation,
    explanation,
  };
}

export function validateMandatoryFields(
  vendor: Pick<VendorRecord, 'company' | 'contact' | 'tax' | 'banking' | 'documents'>,
  settings: BusinessRulesSettings
): ValidationCheckResult[] {
  const checks: ValidationCheckResult[] = [];
  const isIndia = sanitizeText(vendor.company.country).toLowerCase() === 'india';

  // Legal company name
  checks.push({
    check_name: 'MANDATORY_LEGAL_NAME',
    category: 'MANDATORY',
    status: sanitizeText(vendor.company.legalName) ? 'PASS' : 'FAIL',
    submitted_value: vendor.company.legalName || null,
    extracted_value: null,
    reason: sanitizeText(vendor.company.legalName)
      ? 'Legal company name is provided.'
      : 'Missing information: Legal company name is required.',
  });

  // Contact details
  const hasContact =
    Boolean(sanitizeText(vendor.contact.fullName)) &&
    Boolean(sanitizeText(vendor.contact.email)) &&
    Boolean(sanitizeText(vendor.contact.phone));
  checks.push({
    check_name: 'MANDATORY_CONTACT_DETAILS',
    category: 'MANDATORY',
    status: hasContact ? 'PASS' : 'FAIL',
    submitted_value: vendor.contact.email || vendor.contact.fullName || null,
    extracted_value: null,
    reason: hasContact
      ? 'Primary contact name, email, and phone are provided.'
      : 'Missing information: Contact full name, business email, and phone number are required.',
  });

  // Registration number
  if (settings.mandatoryFields.requireRegistrationNumber) {
    const hasReg = Boolean(sanitizeText(vendor.company.registrationNumber));
    checks.push({
      check_name: 'MANDATORY_REGISTRATION_NUMBER',
      category: 'MANDATORY',
      status: hasReg ? 'PASS' : 'FAIL',
      submitted_value: vendor.company.registrationNumber || null,
      extracted_value: null,
      reason: hasReg
        ? 'Company registration number is provided.'
        : 'Missing information: Company registration number is required.',
    });
  }

  // Country & business address
  const hasGeo =
    Boolean(sanitizeText(vendor.company.country)) &&
    Boolean(sanitizeText(vendor.company.businessAddress));
  checks.push({
    check_name: 'MANDATORY_COUNTRY_ADDRESS',
    category: 'MANDATORY',
    status: hasGeo ? 'PASS' : 'FAIL',
    submitted_value: `${vendor.company.country || ''} ${vendor.company.businessAddress || ''}`.trim() || null,
    extracted_value: null,
    reason: hasGeo
      ? 'Country and business address are provided.'
      : 'Missing information: Country and business address are required.',
  });

  // Banking mandatory presence
  const hasBankingBase =
    Boolean(sanitizeText(vendor.banking.bankName)) &&
    Boolean(sanitizeText(vendor.banking.accountHolderName)) &&
    Boolean(sanitizeText(vendor.banking.accountNumber));
  checks.push({
    check_name: 'MANDATORY_BANKING_DETAILS',
    category: 'MANDATORY',
    status: hasBankingBase ? 'PASS' : 'FAIL',
    submitted_value: vendor.banking.bankName
      ? `${vendor.banking.bankName} (${maskAccountNumber(vendor.banking.accountNumber)})`
      : null,
    extracted_value: null,
    reason: hasBankingBase
      ? 'Bank name, account holder name, and account number are provided.'
      : 'Missing information: Bank name, account holder name, and account number are required.',
  });

  // Required Documents
  const requiredDocs = isIndia
    ? settings.requiredDocumentsIndia
    : settings.requiredDocumentsGlobal;
  const presentCategories = new Set(
    vendor.documents.map((d) => d.classifiedCategory || d.selectedCategory)
  );
  for (const reqDoc of requiredDocs) {
    const present = presentCategories.has(reqDoc);
    checks.push({
      check_name: `REQUIRED_DOCUMENT_${reqDoc}`,
      category: 'DOCUMENT',
      status: present ? 'PASS' : 'FAIL',
      submitted_value: present ? 'Uploaded' : 'Missing',
      extracted_value: null,
      reason: present
        ? `Required supporting document (${reqDoc}) was uploaded.`
        : `Missing document: ${reqDoc} is required for ${vendor.company.country || 'selected country'}.`,
    });
  }

  return checks;
}

export function detectDuplicates(
  candidate: Pick<VendorRecord, 'vendorId' | 'company' | 'tax'>,
  existingVendors: VendorRecord[]
): { checks: ValidationCheckResult[]; duplicates: DuplicateMatchDetail[] } {
  const duplicates: DuplicateMatchDetail[] = [];
  const checks: ValidationCheckResult[] = [];
  const candPan = sanitizeText(candidate.tax.pan).toUpperCase();
  const candGstin = sanitizeText(candidate.tax.gstin).toUpperCase();
  const candReg = sanitizeText(candidate.company.registrationNumber).toUpperCase();

  for (const existing of existingVendors) {
    if (existing.vendorId === candidate.vendorId) continue;

    const exPan = sanitizeText(existing.tax.pan).toUpperCase();
    const exGstin = sanitizeText(existing.tax.gstin).toUpperCase();
    const exReg = sanitizeText(existing.company.registrationNumber).toUpperCase();

    if (candPan && exPan && candPan === exPan) {
      duplicates.push({
        existingVendorId: existing.vendorId,
        existingCompanyName: existing.company.legalName,
        existingSubmissionId: existing.submissionId,
        matchingIdentifier: 'PAN',
        matchedValue: candPan,
        reason: `Submitted PAN (${candPan}) matches existing vendor ${existing.company.legalName} (${existing.vendorId}).`,
      });
    }

    if (candGstin && exGstin && candGstin === exGstin) {
      duplicates.push({
        existingVendorId: existing.vendorId,
        existingCompanyName: existing.company.legalName,
        existingSubmissionId: existing.submissionId,
        matchingIdentifier: 'GSTIN',
        matchedValue: candGstin,
        reason: `Submitted GSTIN (${candGstin}) matches existing vendor ${existing.company.legalName} (${existing.vendorId}).`,
      });
    }

    if (candReg && exReg && candReg === exReg) {
      duplicates.push({
        existingVendorId: existing.vendorId,
        existingCompanyName: existing.company.legalName,
        existingSubmissionId: existing.submissionId,
        matchingIdentifier: 'REGISTRATION_NUMBER',
        matchedValue: candReg,
        reason: `Registration number (${candReg}) matches existing vendor ${existing.company.legalName} (${existing.vendorId}).`,
      });
    }
  }

  if (duplicates.length > 0) {
    for (const dup of duplicates) {
      checks.push({
        check_name: `DUPLICATE_${dup.matchingIdentifier}`,
        category: 'DUPLICATE',
        status: 'FAIL',
        submitted_value: dup.matchedValue,
        extracted_value: `${dup.existingVendorId} (${dup.existingCompanyName})`,
        reason: dup.reason,
        metadata: { existingVendorId: dup.existingVendorId },
      });
    }
  } else {
    checks.push({
      check_name: 'DUPLICATE_IDENTIFIER_SCAN',
      category: 'DUPLICATE',
      status: 'PASS',
      submitted_value: candPan || candGstin || candReg || 'N/A',
      extracted_value: 'No exact match found',
      reason: 'No duplicate vendor found across PAN, GSTIN, or Company Registration Number.',
    });
  }

  return { checks, duplicates };
}

export function getEffectiveFieldValue(
  extraction: ExtractionResult | undefined,
  fieldKey: string
): { value: string | null; confidence: number; corrected: boolean } {
  if (!extraction) return { value: null, confidence: 0, corrected: false };

  const correction = extraction.manualCorrections
    ?.slice()
    .reverse()
    .find((c) => c.fieldKey === fieldKey);
  if (correction) {
    return { value: correction.correctedValue, confidence: 1, corrected: true };
  }

  const field = extraction.extractedFields[fieldKey];
  if (!field) return { value: null, confidence: 0, corrected: false };
  return { value: field.value, confidence: field.confidence, corrected: false };
}

export function runTaxValidations(
  vendor: Pick<VendorRecord, 'company' | 'tax'>,
  extractions: ExtractionResult[],
  settings: BusinessRulesSettings
): ValidationCheckResult[] {
  const checks: ValidationCheckResult[] = [];
  const isIndia = sanitizeText(vendor.company.country).toLowerCase() === 'india';

  const panExtraction = extractions.find((e) => e.documentType === 'PAN_CARD');
  const gstExtraction = extractions.find((e) => e.documentType === 'GST_CERTIFICATE');

  if (isIndia) {
    if (settings.mandatoryFields.requirePanForIndia || sanitizeText(vendor.tax.pan)) {
      const panCheck = validatePANFormat(vendor.tax.pan || '');
      checks.push({
        check_name: 'INDIA_PAN_FORMAT',
        category: 'TAX',
        status: panCheck.valid ? 'PASS' : 'FAIL',
        submitted_value: panCheck.normalized || null,
        extracted_value: null,
        reason: panCheck.reason,
      });

      const extPan = getEffectiveFieldValue(panExtraction, 'pan_number');
      if (panExtraction) {
        if (!extPan.value) {
          checks.push({
            check_name: 'PAN_DOCUMENT_MATCH',
            category: 'TAX',
            status: 'NEEDS_REVIEW',
            submitted_value: panCheck.normalized || null,
            extracted_value: null,
            reason: 'Unreadable information: PAN number could not be extracted from the uploaded PAN document.',
          });
        } else {
          const matched = extPan.value.toUpperCase() === panCheck.normalized;
          checks.push({
            check_name: 'PAN_DOCUMENT_MATCH',
            category: 'TAX',
            status: matched ? 'PASS' : 'FAIL',
            submitted_value: panCheck.normalized || null,
            extracted_value: extPan.value.toUpperCase(),
            reason: matched
              ? 'Submitted PAN matches the PAN extracted from the uploaded document.'
              : `Submitted PAN (${panCheck.normalized}) differs from extracted PAN (${extPan.value.toUpperCase()}).`,
          });
        }
      }
    }

    if (settings.mandatoryFields.requireGstinForIndia || sanitizeText(vendor.tax.gstin)) {
      const gstCheck = validateGSTINFormat(vendor.tax.gstin || '', vendor.tax.pan);
      checks.push({
        check_name: 'INDIA_GSTIN_FORMAT',
        category: 'TAX',
        status:
          !gstCheck.valid || gstCheck.panEmbeddedMatches === false ? 'FAIL' : 'PASS',
        submitted_value: gstCheck.normalized || null,
        extracted_value: null,
        reason: gstCheck.reason,
      });

      const extGst = getEffectiveFieldValue(gstExtraction, 'gstin');
      if (gstExtraction) {
        if (!extGst.value) {
          checks.push({
            check_name: 'GSTIN_DOCUMENT_MATCH',
            category: 'TAX',
            status: 'NEEDS_REVIEW',
            submitted_value: gstCheck.normalized || null,
            extracted_value: null,
            reason: 'Unreadable information: GSTIN could not be extracted from GST certificate.',
          });
        } else {
          const matched = extGst.value.toUpperCase() === gstCheck.normalized;
          checks.push({
            check_name: 'GSTIN_DOCUMENT_MATCH',
            category: 'TAX',
            status: matched ? 'PASS' : 'FAIL',
            submitted_value: gstCheck.normalized || null,
            extracted_value: extGst.value.toUpperCase(),
            reason: matched
              ? 'Submitted GSTIN matches the GSTIN extracted from the GST registration certificate.'
              : `Submitted GSTIN (${gstCheck.normalized}) differs from extracted GSTIN (${extGst.value.toUpperCase()}).`,
          });
        }
      }
    }
  } else {
    const hasGlobalTax = Boolean(sanitizeText(vendor.tax.taxIdNumber));
    checks.push({
      check_name: 'GLOBAL_TAX_ID_PRESENCE',
      category: 'TAX',
      status: hasGlobalTax ? 'PASS' : 'FAIL',
      submitted_value: vendor.tax.taxIdNumber || null,
      extracted_value: null,
      reason: hasGlobalTax
        ? `Tax identification number provided for ${vendor.tax.taxCountry || vendor.company.country}.`
        : 'Missing information: Tax identification number is required.',
    });
  }

  return checks;
}

export function runCompanyNameAndBankValidations(
  vendor: Pick<VendorRecord, 'company' | 'banking'>,
  extractions: ExtractionResult[],
  settings: BusinessRulesSettings
): {
  checks: ValidationCheckResult[];
  nameComparisons: CompanyNameMatchDetail[];
} {
  const checks: ValidationCheckResult[] = [];
  const nameComparisons: CompanyNameMatchDetail[] = [];
  const isIndia = sanitizeText(vendor.company.country).toLowerCase() === 'india';

  const { strongMatchThreshold, reviewThreshold } = settings.nameMatching;

  // Check IFSC for India
  if (isIndia && (settings.mandatoryFields.requireIfscForIndia || sanitizeText(vendor.banking.ifscCode))) {
    const ifscRes = validateIFSCFormat(vendor.banking.ifscCode || '');
    checks.push({
      check_name: 'INDIA_IFSC_FORMAT',
      category: 'BANKING',
      status: ifscRes.valid ? 'PASS' : 'FAIL',
      submitted_value: ifscRes.normalized || null,
      extracted_value: null,
      reason: ifscRes.reason,
    });
  }

  // Compare legal name against GST, Incorporation, and PAN documents
  const nameSources: { docType: ExtractionResult['documentType']; field: string; label: string }[] = [
    { docType: 'GST_CERTIFICATE', field: 'legal_business_name', label: 'GST Certificate Legal Name' },
    { docType: 'INCORPORATION_CERT', field: 'registered_company_name', label: 'Incorporation Certificate Name' },
    { docType: 'PAN_CARD', field: 'holder_name', label: 'PAN Card Entity Name' },
  ];

  for (const src of nameSources) {
    const ext = extractions.find((e) => e.documentType === src.docType);
    if (!ext) continue;
    const val = getEffectiveFieldValue(ext, src.field);
    if (!val.value) {
      checks.push({
        check_name: `NAME_MATCH_${src.docType}`,
        category: 'NAME_MATCH',
        status: 'NEEDS_REVIEW',
        submitted_value: vendor.company.legalName,
        extracted_value: null,
        reason: `Unreadable information: Could not extract company name from ${src.label}.`,
      });
      continue;
    }

    const cmp = compareCompanyNames(
      vendor.company.legalName,
      val.value,
      strongMatchThreshold,
      reviewThreshold,
      src.label
    );
    nameComparisons.push(cmp);

    checks.push({
      check_name: `NAME_MATCH_${src.docType}`,
      category: 'NAME_MATCH',
      status: cmp.interpretation === 'STRONG_MATCH' ? 'PASS' : 'NEEDS_REVIEW',
      submitted_value: cmp.originalSubmitted,
      extracted_value: cmp.originalExtracted,
      reason: cmp.explanation,
      metadata: {
        compositeScore: cmp.compositeScore,
        tokenSortRatio: cmp.tokenSortRatio,
        levenshteinSimilarity: cmp.levenshteinSimilarity,
      },
    });
  }

  // Compare Bank Proof
  const bankExt = extractions.find((e) => e.documentType === 'BANK_PROOF');
  if (bankExt) {
    const extHolder = getEffectiveFieldValue(bankExt, 'account_holder_name');
    const extBankName = getEffectiveFieldValue(bankExt, 'bank_name');
    const extAccNum = getEffectiveFieldValue(bankExt, 'account_number');
    const extIfsc = getEffectiveFieldValue(bankExt, 'ifsc_code');

    if (!extHolder.value) {
      checks.push({
        check_name: 'BANK_ACCOUNT_HOLDER_MATCH',
        category: 'BANKING',
        status: 'NEEDS_REVIEW',
        submitted_value: vendor.banking.accountHolderName,
        extracted_value: null,
        reason: 'Unreadable information: Account holder name was not readable from the bank proof.',
      });
    } else {
      const holderCmp = compareCompanyNames(
        vendor.banking.accountHolderName,
        extHolder.value,
        strongMatchThreshold,
        reviewThreshold,
        'Bank Proof Account Holder'
      );
      nameComparisons.push(holderCmp);

      checks.push({
        check_name: 'BANK_ACCOUNT_HOLDER_MATCH',
        category: 'BANKING',
        status: holderCmp.interpretation === 'STRONG_MATCH' ? 'PASS' : 'NEEDS_REVIEW',
        submitted_value: vendor.banking.accountHolderName,
        extracted_value: extHolder.value,
        reason:
          holderCmp.interpretation === 'STRONG_MATCH'
            ? 'Bank account holder name matches the submitted account holder name (document comparison only; external ownership not verified).'
            : `Bank account holder mismatch (${holderCmp.compositeScore}% similarity). Requires clarification and supporting documentation.`,
        metadata: { compositeScore: holderCmp.compositeScore },
      });

      // Also compare account holder against company legal name
      const companyVsBank = compareCompanyNames(
        vendor.company.legalName,
        extHolder.value,
        strongMatchThreshold,
        reviewThreshold,
        'Company Legal Name vs Bank Proof Holder'
      );
      if (companyVsBank.interpretation !== 'STRONG_MATCH') {
        checks.push({
          check_name: 'COMPANY_VS_BANK_HOLDER_CONSISTENCY',
          category: 'BANKING',
          status: 'NEEDS_REVIEW',
          submitted_value: vendor.company.legalName,
          extracted_value: extHolder.value,
          reason: `Company legal name (${vendor.company.legalName}) differs from bank proof holder (${extHolder.value}).`,
        });
      }
    }

    if (extBankName.value) {
      const bankNameCmp = compareCompanyNames(
        vendor.banking.bankName,
        extBankName.value,
        85,
        70,
        'Bank Name Match'
      );
      checks.push({
        check_name: 'BANK_NAME_MATCH',
        category: 'BANKING',
        status: bankNameCmp.interpretation === 'STRONG_MATCH' ? 'PASS' : 'WARNING',
        submitted_value: vendor.banking.bankName,
        extracted_value: extBankName.value,
        reason:
          bankNameCmp.interpretation === 'STRONG_MATCH'
            ? 'Submitted bank name matches bank proof.'
            : `Submitted bank name (${vendor.banking.bankName}) differs slightly from bank proof (${extBankName.value}).`,
      });
    }

    if (extAccNum.value) {
      const subClean = sanitizeText(vendor.banking.accountNumber).replace(/\s+/g, '');
      const extClean = sanitizeText(extAccNum.value).replace(/\s+/g, '');
      const accMatches = subClean === extClean;
      checks.push({
        check_name: 'BANK_ACCOUNT_NUMBER_MATCH',
        category: 'BANKING',
        status: accMatches ? 'PASS' : 'NEEDS_REVIEW',
        submitted_value: maskAccountNumber(subClean),
        extracted_value: maskAccountNumber(extClean),
        reason: accMatches
          ? 'Submitted bank account number matches bank proof.'
          : 'Submitted bank account number does not match the number extracted from bank proof.',
      });
    }

    if (isIndia && extIfsc.value && vendor.banking.ifscCode) {
      const ifscMatches =
        sanitizeText(vendor.banking.ifscCode).toUpperCase() ===
        sanitizeText(extIfsc.value).toUpperCase();
      checks.push({
        check_name: 'BANK_IFSC_MATCH',
        category: 'BANKING',
        status: ifscMatches ? 'PASS' : 'NEEDS_REVIEW',
        submitted_value: vendor.banking.ifscCode.toUpperCase(),
        extracted_value: extIfsc.value.toUpperCase(),
        reason: ifscMatches
          ? 'Submitted IFSC code matches bank proof.'
          : 'Submitted IFSC code differs from IFSC extracted from bank proof.',
      });
    }
  }

  // Check extraction confidence levels
  for (const ext of extractions) {
    if (ext.extractionStatus === 'FAILED' || ext.extractionStatus === 'NEEDS_REVIEW') {
      checks.push({
        check_name: `EXTRACTION_RELIABILITY_${ext.documentType}`,
        category: 'DOCUMENT',
        status: 'NEEDS_REVIEW',
        submitted_value: ext.sourceDocument,
        extracted_value: ext.extractionStatus,
        reason:
          ext.errorMessage ||
          `Document ${ext.sourceDocument} extraction requires manual review (${ext.extractionStatus}).`,
      });
    } else {
      const lowFields = Object.entries(ext.extractedFields)
        .filter(([, f]) => f.value !== null && f.confidence < settings.extractionConfidenceThreshold)
        .map(([k, f]) => `${k} (${Math.round(f.confidence * 100)}%)`);
      if (lowFields.length > 0) {
        checks.push({
          check_name: `LOW_CONFIDENCE_${ext.documentType}`,
          category: 'DOCUMENT',
          status: 'NEEDS_REVIEW',
          submitted_value: ext.sourceDocument,
          extracted_value: lowFields.join(', '),
          reason: `Low-confidence AI extraction on ${ext.sourceDocument}: ${lowFields.join(', ')}.`,
        });
      }
    }
  }

  return { checks, nameComparisons };
}
