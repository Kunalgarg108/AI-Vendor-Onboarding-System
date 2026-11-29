import { jsonrepair } from 'jsonrepair';
import type { DocumentCategory, ExtractedField, ExtractionResult, ExtractionStatus } from './types';

export interface SafeParseResult<T> {
  ok: boolean;
  data?: T;
  repaired: boolean;
  error?: string;
  redactedRaw?: string;
}

export function redactSensitiveText(input: string): string {
  return input
    // Mask long numeric account-like sequences (9-18 digits)
    .replace(/\b(\d{4,14})(\d{4})\b/g, (_m, prefix: string, tail: string) =>
      `${'*'.repeat(Math.min(prefix.length, 8))}${tail}`
    )
    // Partially mask PANs
    .replace(/\b([A-Z]{5})([0-9]{4})([A-Z])\b/g, '$1****$3');
}

function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

export function parseJsonWithRepair(rawText: string): {
  parsed: unknown | null;
  repaired: boolean;
  error?: string;
} {
  if (!rawText || typeof rawText !== 'string') {
    return { parsed: null, repaired: false, error: 'Empty or non-string AI response' };
  }

  const stripped = stripMarkdownCodeFences(rawText);

  try {
    return { parsed: JSON.parse(stripped), repaired: false };
  } catch {
    try {
      const repairedStr = jsonrepair(stripped);
      const parsed = JSON.parse(repairedStr);
      return { parsed, repaired: true };
    } catch (err) {
      return {
        parsed: null,
        repaired: true,
        error: err instanceof Error ? err.message : 'JSON parse and repair failed',
      };
    }
  }
}

const VALID_DOC_CATEGORIES = new Set<DocumentCategory>([
  'PAN_CARD',
  'GST_CERTIFICATE',
  'BANK_PROOF',
  'INCORPORATION_CERT',
  'OTHER',
]);

export interface ClassificationPayload {
  document_type: DocumentCategory;
  confidence: number;
  reasoning: string;
}

export interface CrossDocumentComparisonPayload {
  overall_consistency: 'CONSISTENT' | 'NEEDS_REVIEW' | 'DISCREPANCY_FOUND';
  discrepancies: string[];
  notes: string;
}

export function validateCrossDocumentComparisonPayload(
  rawText: string
): SafeParseResult<CrossDocumentComparisonPayload> {
  const { parsed, repaired, error } = parseJsonWithRepair(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      repaired,
      error: error || 'Comparison response is not a JSON object',
      redactedRaw: redactSensitiveText(rawText).slice(0, 800),
    };
  }

  const obj = parsed as Record<string, unknown>;
  const consistency = obj.overall_consistency;
  if (
    consistency !== 'CONSISTENT' &&
    consistency !== 'NEEDS_REVIEW' &&
    consistency !== 'DISCREPANCY_FOUND'
  ) {
    return {
      ok: false,
      repaired,
      error: 'Invalid overall_consistency value in comparison response.',
      redactedRaw: redactSensitiveText(rawText).slice(0, 800),
    };
  }
  if (
    !Array.isArray(obj.discrepancies) ||
    obj.discrepancies.some((item) => typeof item !== 'string') ||
    typeof obj.notes !== 'string'
  ) {
    return {
      ok: false,
      repaired,
      error: 'Comparison response must include string notes and a string discrepancies array.',
      redactedRaw: redactSensitiveText(rawText).slice(0, 800),
    };
  }

  return {
    ok: true,
    repaired,
    data: {
      overall_consistency: consistency,
      discrepancies: obj.discrepancies.map((item) => String(item)),
      notes: obj.notes,
    },
  };
}

export function validateClassificationPayload(
  rawText: string
): SafeParseResult<ClassificationPayload> {
  const { parsed, repaired, error } = parseJsonWithRepair(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      repaired,
      error: error || 'Classification response is not a JSON object',
      redactedRaw: redactSensitiveText(rawText).slice(0, 600),
    };
  }

  const obj = parsed as Record<string, unknown>;
  const docType = typeof obj.document_type === 'string' ? obj.document_type.toUpperCase() : '';
  if (!VALID_DOC_CATEGORIES.has(docType as DocumentCategory)) {
    return {
      ok: false,
      repaired,
      error: `Invalid document_type: ${String(obj.document_type)}`,
      redactedRaw: redactSensitiveText(rawText).slice(0, 600),
    };
  }

  const conf = typeof obj.confidence === 'number' ? obj.confidence : Number(obj.confidence);
  if (Number.isNaN(conf) || conf < 0 || conf > 1) {
    return {
      ok: false,
      repaired,
      error: `Invalid confidence score: ${String(obj.confidence)}`,
      redactedRaw: redactSensitiveText(rawText).slice(0, 600),
    };
  }

  return {
    ok: true,
    repaired,
    data: {
      document_type: docType as DocumentCategory,
      confidence: conf,
      reasoning: typeof obj.reasoning === 'string' ? obj.reasoning : '',
    },
  };
}

const VALID_EXTRACTION_STATUSES = new Set<ExtractionStatus>([
  'SUCCESS',
  'PARTIAL',
  'FAILED',
  'NEEDS_REVIEW',
]);

export function validateExtractionPayload(
  rawText: string,
  meta: {
    documentId: string;
    sourceDocument: string;
    expectedCategory: DocumentCategory;
    modelUsed?: string;
    isDemoData?: boolean;
  }
): SafeParseResult<ExtractionResult> {
  const { parsed, repaired, error } = parseJsonWithRepair(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      repaired,
      error: error || 'Extraction response is not a JSON object',
      redactedRaw: redactSensitiveText(rawText).slice(0, 800),
    };
  }

  const obj = parsed as Record<string, unknown>;
  const rawDocType =
    typeof obj.document_type === 'string' ? obj.document_type.toUpperCase() : meta.expectedCategory;
  const documentType = VALID_DOC_CATEGORIES.has(rawDocType as DocumentCategory)
    ? (rawDocType as DocumentCategory)
    : meta.expectedCategory;

  const rawStatus =
    typeof obj.extraction_status === 'string' ? obj.extraction_status.toUpperCase() : 'NEEDS_REVIEW';
  const extractionStatus: ExtractionStatus = VALID_EXTRACTION_STATUSES.has(
    rawStatus as ExtractionStatus
  )
    ? (rawStatus as ExtractionStatus)
    : 'NEEDS_REVIEW';

  if (!obj.extracted_fields || typeof obj.extracted_fields !== 'object' || Array.isArray(obj.extracted_fields)) {
    return {
      ok: false,
      repaired,
      error: 'Missing or malformed extracted_fields object in AI response',
      redactedRaw: redactSensitiveText(rawText).slice(0, 800),
    };
  }

  const rawFields = obj.extracted_fields as Record<string, unknown>;
  const extractedFields: Record<string, ExtractedField> = {};

  for (const [key, val] of Object.entries(rawFields)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const f = val as Record<string, unknown>;
      const rawVal = f.value === undefined || f.value === null ? null : String(f.value).trim();
      const confNum = typeof f.confidence === 'number' ? f.confidence : Number(f.confidence);
      const confidence = Number.isNaN(confNum) ? 0 : Math.max(0, Math.min(1, confNum));
      extractedFields[key] = {
        value: rawVal === '' ? null : rawVal,
        confidence,
      };
    } else if (val === null || typeof val === 'string' || typeof val === 'number') {
      extractedFields[key] = {
        value: val === null ? null : String(val).trim() || null,
        confidence: val === null ? 0 : 0.7,
      };
    }
  }

  const missingFields = Array.isArray(obj.missing_fields)
    ? obj.missing_fields.map((x) => String(x))
    : [];
  const warnings = Array.isArray(obj.warnings) ? obj.warnings.map((x) => String(x)) : [];
  if (repaired) {
    warnings.push('AI JSON response required conservative structural repair before parsing.');
  }

  return {
    ok: true,
    repaired,
    data: {
      documentId: meta.documentId,
      sourceDocument: meta.sourceDocument,
      documentType,
      extractionStatus,
      extractedFields,
      missingFields,
      warnings,
      isDemoData: Boolean(meta.isDemoData),
      modelUsed: meta.modelUsed,
    },
  };
}
