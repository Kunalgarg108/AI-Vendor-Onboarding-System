import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareCompanyNames,
  DEFAULT_BUSINESS_RULES,
  detectDuplicates,
  getEffectiveFieldValue,
  levenshteinDistance,
  maskAccountNumber,
  normalizeCompanyName,
  normalizedLevenshteinSimilarity,
  tokenSortRatio,
  validateGSTINFormat,
  validateIFSCFormat,
  validatePANFormat,
  validateBusinessRulesSettingsUpdate,
} from './validation';
import { generateOnboardingDecision } from './decisionEngine';
import {
  validateClassificationPayload,
  validateCrossDocumentComparisonPayload,
  validateExtractionPayload,
} from './jsonParser';
import { VendorRepository } from '../../server/repository';
import type { ExtractionResult, ValidationCheckResult, VendorRecord } from './types';

test('PAN format validation accepts valid Indian PAN and rejects invalid strings', () => {
  assert.equal(validatePANFormat('AAACA1234B').valid, true);
  assert.equal(validatePANFormat('aaaca1234b').valid, true);
  assert.equal(validatePANFormat('ABC12345').valid, false);
  assert.equal(validatePANFormat('').valid, false);
});

test('GSTIN format validation checks 15-char structure and embedded PAN match', () => {
  const validMatch = validateGSTINFormat('29AAACA1234B1Z5', 'AAACA1234B');
  assert.equal(validMatch.valid, true);
  assert.equal(validMatch.panEmbeddedMatches, true);

  const panMismatch = validateGSTINFormat('29AAACA1234B1Z5', 'BBBBB9999C');
  assert.equal(panMismatch.valid, true);
  assert.equal(panMismatch.panEmbeddedMatches, false);

  const invalidStruct = validateGSTINFormat('INVALIDGSTIN123', 'AAACA1234B');
  assert.equal(invalidStruct.valid, false);
});

test('IFSC format validation accepts 11-char code with 0 at 5th position', () => {
  assert.equal(validateIFSCFormat('HDFC0001245').valid, true);
  assert.equal(validateIFSCFormat('HDFC1001245').valid, false);
  assert.equal(validateIFSCFormat('HDFC001').valid, false);
});

test('Company name normalization standardizes suffixes and punctuation', () => {
  assert.equal(
    normalizeCompanyName('ABC Technologies Pvt. Ltd.'),
    'abc technologies private limited'
  );
  assert.equal(normalizeCompanyName('Acme Corp.'), 'acme corporation');
  assert.equal(
    normalizeCompanyName('Delta Partners LLP'),
    'delta partners limited liability partnership'
  );
  assert.equal(normalizeCompanyName('Vertex, Inc.'), 'vertex incorporated');
});

test('Composite fuzzy company name matching handles reordered words, suffixes, typos, unrelated names, and empty values', () => {
  // Suffix variation should yield 100% Strong Match
  const suffixCmp = compareCompanyNames('ABC Technologies Pvt Ltd', 'ABC Technologies Private Limited');
  assert.equal(suffixCmp.compositeScore, 100);
  assert.equal(suffixCmp.interpretation, 'STRONG_MATCH');

  // Reordered words: Token Sort Ratio = 100, Levenshtein < 100
  const reordered = compareCompanyNames('Global Tech Systems', 'Systems Tech Global');
  assert.equal(reordered.tokenSortRatio, 100);
  assert.ok(reordered.compositeScore >= 60);

  // Minor spelling difference
  const minorTypo = compareCompanyNames('ABC Technoligies Pvt Ltd', 'ABC Technologies Pvt Ltd');
  assert.ok(minorTypo.compositeScore >= 90);
  assert.equal(minorTypo.interpretation, 'STRONG_MATCH');

  // Unrelated names
  const unrelated = compareCompanyNames('TechNova Solutions Pvt Ltd', 'Nova Enterprise Trading Co');
  assert.ok(unrelated.compositeScore < 75);
  assert.equal(unrelated.interpretation, 'POTENTIAL_MISMATCH');

  // Empty values
  const emptyCmp = compareCompanyNames('', 'ABC Technologies');
  assert.equal(emptyCmp.compositeScore, 0);
  assert.equal(emptyCmp.interpretation, 'POTENTIAL_MISMATCH');

  // Sanity check levenshtein helpers
  assert.equal(levenshteinDistance('kitten', 'sitting'), 3);
  assert.equal(normalizedLevenshteinSimilarity('', ''), 0);
  assert.equal(tokenSortRatio('alpha beta', 'beta alpha'), 100);
});

test('Masking protects bank account numbers', () => {
  assert.equal(maskAccountNumber('50200048192044'), '•••••••• 2044');
  assert.equal(maskAccountNumber('1234'), '••••');
});

test('Client hydration preserves existing full bank account numbers when data is masked', () => {
  const repository = new VendorRepository();
  const existing = repository.listVendors()[0];
  const originalAccountNumber = existing.banking.accountNumber;
  const maskedVendor: VendorRecord = {
    ...existing,
    banking: {
      ...existing.banking,
      accountNumber: maskAccountNumber(originalAccountNumber),
    },
  };

  repository.hydrateFromClient({ vendors: [maskedVendor] });

  assert.equal(repository.getVendor(existing.vendorId)?.banking.accountNumber, originalAccountNumber);
});

test('Settings update validation rejects invalid ranges, threshold ordering, and categories', () => {
  assert.equal(
    validateBusinessRulesSettingsUpdate(
      { nameMatching: { reviewThreshold: 95 } },
      DEFAULT_BUSINESS_RULES
    ).valid,
    false
  );
  assert.equal(
    validateBusinessRulesSettingsUpdate(
      { extractionConfidenceThreshold: 1.1 },
      DEFAULT_BUSINESS_RULES
    ).valid,
    false
  );
  assert.equal(
    validateBusinessRulesSettingsUpdate(
      { requiredDocumentsGlobal: ['INVALID'] },
      DEFAULT_BUSINESS_RULES
    ).valid,
    false
  );
  assert.equal(
    validateBusinessRulesSettingsUpdate(
      { duplicatePolicy: 'ALLOW_ALL' },
      DEFAULT_BUSINESS_RULES
    ).valid,
    false
  );

  const valid = validateBusinessRulesSettingsUpdate(
    { nameMatching: { reviewThreshold: 80 }, mandatoryFields: { requireWebsite: true } },
    DEFAULT_BUSINESS_RULES
  );
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.update.nameMatching?.reviewThreshold, 80);
    assert.equal(valid.update.mandatoryFields?.requireWebsite, true);
    assert.equal(valid.update.mandatoryFields?.requirePanForIndia, true);
  }
});

test('Effective extraction value prefers the latest manual correction', () => {
  const extraction: ExtractionResult = {
    documentId: 'DOC-1',
    sourceDocument: 'pan.pdf',
    documentType: 'PAN_CARD',
    extractionStatus: 'SUCCESS',
    extractedFields: { pan_number: { value: 'AAAAA1111A', confidence: 0.9 } },
    missingFields: [],
    warnings: [],
    isDemoData: false,
    manualCorrections: [
      {
        fieldKey: 'pan_number',
        originalValue: 'AAAAA1111A',
        correctedValue: 'BBBBB2222B',
        actor: 'Reviewer',
        reason: 'Corrected after document review',
        timestamp: '2026-11-28T00:00:00.000Z',
      },
    ],
  };
  assert.deepEqual(getEffectiveFieldValue(extraction, 'pan_number'), {
    value: 'BBBBB2222B',
    confidence: 1,
    corrected: true,
  });
  assert.equal(extraction.extractedFields.pan_number.value, 'AAAAA1111A');
});

test('Duplicate detection identifies matching PAN, GSTIN, or registration number', () => {
  const existing: VendorRecord = {
    vendorId: 'VND-1001',
    submissionId: 'SUB-1001',
    isDemo: true,
    processingMode: 'DEMO',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    company: {
      legalName: 'ABC Technologies Pvt Ltd',
      registrationNumber: 'U72900KA2019PTC128491',
      country: 'India',
      businessAddress: 'Bengaluru',
      industry: 'IT',
    },
    contact: { fullName: 'Rohan', designation: 'VP', email: 'r@abc.com', phone: '9999999999' },
    tax: { taxCountry: 'India', pan: 'AAACA1234B', gstin: '29AAACA1234B1Z5' },
    banking: {
      bankName: 'HDFC',
      accountHolderName: 'ABC Technologies Pvt Ltd',
      accountNumber: '50200048192044',
      ifscCode: 'HDFC0001245',
      bankCountry: 'India',
    },
    documents: [],
    extractions: [],
    validationChecks: [],
    nameComparisons: [],
    duplicates: [],
    currentStatus: 'APPROVED',
    reviewHistory: [],
    followUpDrafts: [],
  };

  const dupResult = detectDuplicates(
    {
      vendorId: 'VND-2002',
      company: { ...existing.company, legalName: 'Apex Digital Systems', registrationNumber: 'REG-999' },
      tax: { taxCountry: 'India', pan: 'AAACA1234B', gstin: '29AAACA1234B1Z5' },
    },
    [existing]
  );

  assert.equal(dupResult.duplicates.length, 2);
  assert.equal(dupResult.duplicates[0].matchingIdentifier, 'PAN');
});

test('Decision engine returns APPROVED, PENDING, and REJECTED according to rules', () => {
  const passChecks: ValidationCheckResult[] = [
    {
      check_name: 'MANDATORY_LEGAL_NAME',
      category: 'MANDATORY',
      status: 'PASS',
      submitted_value: 'ABC',
      extracted_value: null,
      reason: 'Legal name provided.',
    },
  ];
  const approved = generateOnboardingDecision(passChecks, [], DEFAULT_BUSINESS_RULES);
  assert.equal(approved.automated_decision, 'APPROVED');

  const missingDocChecks: ValidationCheckResult[] = [
    ...passChecks,
    {
      check_name: 'REQUIRED_DOCUMENT_GST_CERTIFICATE',
      category: 'DOCUMENT',
      status: 'FAIL',
      submitted_value: 'Missing',
      extracted_value: null,
      reason: 'Missing GST certificate.',
    },
  ];
  const pending = generateOnboardingDecision(missingDocChecks, [], DEFAULT_BUSINESS_RULES);
  assert.equal(pending.automated_decision, 'PENDING');
  assert.equal(pending.review_required, true);

  const rejected = generateOnboardingDecision(
    passChecks,
    [
      {
        existingVendorId: 'VND-1001',
        existingCompanyName: 'ABC Technologies Pvt Ltd',
        existingSubmissionId: 'SUB-1001',
        matchingIdentifier: 'PAN',
        matchedValue: 'AAACA1234B',
        reason: 'Duplicate PAN',
      },
    ],
    { ...DEFAULT_BUSINESS_RULES, duplicatePolicy: 'REJECT_CONFIRMED' }
  );
  assert.equal(rejected.automated_decision, 'REJECTED');
});

test('Safe JSON parser handles markdown fences, repairs slightly malformed JSON, and rejects invalid schemas', () => {
  const fenced = '```json\n{"document_type":"PAN_CARD","confidence":0.95,"reasoning":"PAN layout"}\n```';
  const clsOk = validateClassificationPayload(fenced);
  assert.equal(clsOk.ok, true);
  assert.equal(clsOk.data?.document_type, 'PAN_CARD');

  // Trailing comma repaired conservatively
  const malformed = `{
    "document_type": "GST_CERTIFICATE",
    "extraction_status": "SUCCESS",
    "extracted_fields": {
      "gstin": { "value": "29AAACA1234B1Z5", "confidence": 0.96, },
    },
    "missing_fields": [],
    "warnings": []
  }`;
  const extRepaired = validateExtractionPayload(malformed, {
    documentId: 'D1',
    sourceDocument: 'gst.pdf',
    expectedCategory: 'GST_CERTIFICATE',
  });
  assert.equal(extRepaired.ok, true);
  assert.equal(extRepaired.repaired, true);
  assert.equal(extRepaired.data?.extractedFields.gstin.value, '29AAACA1234B1Z5');

  const garbage = validateExtractionPayload('not json at all {{{', {
    documentId: 'D2',
    sourceDocument: 'bad.pdf',
    expectedCategory: 'PAN_CARD',
  });
  assert.equal(garbage.ok, false);
});

test('Cross-document comparison parser repairs JSON and rejects invalid response shapes', () => {
  const repaired = validateCrossDocumentComparisonPayload(
    '{"overall_consistency":"NEEDS_REVIEW","discrepancies":["Name differs",],"notes":"Check documents"}'
  );
  assert.equal(repaired.ok, true);
  assert.equal(repaired.repaired, true);
  assert.equal(repaired.data?.discrepancies[0], 'Name differs');

  const invalid = validateCrossDocumentComparisonPayload(
    '{"overall_consistency":"UNKNOWN","discrepancies":[],"notes":"No result"}'
  );
  assert.equal(invalid.ok, false);
});
