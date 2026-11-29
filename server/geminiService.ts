import { GoogleGenAI, Type } from '@google/genai';
import {
  redactSensitiveText,
  validateClassificationPayload,
  validateCrossDocumentComparisonPayload,
  validateExtractionPayload,
  type ClassificationPayload,
} from '../src/shared/jsonParser';
import type { DocumentCategory, ExtractionResult } from '../src/shared/types';

export const GEMINI_MODEL = 'gemini-4-hydrogen';
const REQUEST_TIMEOUT_MS = 35000;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withTimeoutAndRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error('Gemini API request timed out')),
          REQUEST_TIMEOUT_MS
        );
      });
      return await Promise.race([fn(), timeoutPromise]);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('timed out') ||
        msg.includes('ECONNRESET');
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      const backoffMs = 800 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, backoffMs));
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
  throw lastErr;
}

const CLASSIFICATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    document_type: {
      type: Type.STRING,
      description:
        'Must be one of: PAN_CARD, GST_CERTIFICATE, BANK_PROOF, INCORPORATION_CERT, OTHER',
    },
    confidence: {
      type: Type.NUMBER,
      description: 'Confidence score between 0 and 1.',
    },
    reasoning: {
      type: Type.STRING,
      description: 'Short factual explanation of visual indicators used to classify the document.',
    },
  },
  required: ['document_type', 'confidence', 'reasoning'],
};

const FIELD_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    value: { type: Type.STRING, nullable: true },
    confidence: { type: Type.NUMBER },
  },
  required: ['value', 'confidence'],
};

const PAN_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    document_type: { type: Type.STRING },
    extraction_status: { type: Type.STRING },
    extracted_fields: {
      type: Type.OBJECT,
      properties: {
        pan_number: FIELD_SCHEMA,
        holder_name: FIELD_SCHEMA,
      },
      required: ['pan_number', 'holder_name'],
    },
    missing_fields: { type: Type.ARRAY, items: { type: Type.STRING } },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['document_type', 'extraction_status', 'extracted_fields', 'missing_fields', 'warnings'],
};

const GST_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    document_type: { type: Type.STRING },
    extraction_status: { type: Type.STRING },
    extracted_fields: {
      type: Type.OBJECT,
      properties: {
        gstin: FIELD_SCHEMA,
        legal_business_name: FIELD_SCHEMA,
        registered_address: FIELD_SCHEMA,
        registration_status: FIELD_SCHEMA,
      },
      required: ['gstin', 'legal_business_name', 'registered_address'],
    },
    missing_fields: { type: Type.ARRAY, items: { type: Type.STRING } },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['document_type', 'extraction_status', 'extracted_fields', 'missing_fields', 'warnings'],
};

const BANK_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    document_type: { type: Type.STRING },
    extraction_status: { type: Type.STRING },
    extracted_fields: {
      type: Type.OBJECT,
      properties: {
        account_holder_name: FIELD_SCHEMA,
        bank_name: FIELD_SCHEMA,
        account_number: FIELD_SCHEMA,
        ifsc_code: FIELD_SCHEMA,
      },
      required: ['account_holder_name', 'bank_name', 'account_number', 'ifsc_code'],
    },
    missing_fields: { type: Type.ARRAY, items: { type: Type.STRING } },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['document_type', 'extraction_status', 'extracted_fields', 'missing_fields', 'warnings'],
};

const INCORPORATION_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    document_type: { type: Type.STRING },
    extraction_status: { type: Type.STRING },
    extracted_fields: {
      type: Type.OBJECT,
      properties: {
        registered_company_name: FIELD_SCHEMA,
        registration_number: FIELD_SCHEMA,
        incorporation_date: FIELD_SCHEMA,
      },
      required: ['registered_company_name', 'registration_number'],
    },
    missing_fields: { type: Type.ARRAY, items: { type: Type.STRING } },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['document_type', 'extraction_status', 'extracted_fields', 'missing_fields', 'warnings'],
};

const CROSS_DOC_COMPARISON_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    overall_consistency: {
      type: Type.STRING,
      description: 'CONSISTENT, NEEDS_REVIEW, or DISCREPANCY_FOUND',
    },
    discrepancies: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    notes: { type: Type.STRING },
  },
  required: ['overall_consistency', 'discrepancies', 'notes'],
};

function getSchemaForCategory(category: DocumentCategory) {
  switch (category) {
    case 'PAN_CARD':
      return PAN_EXTRACTION_SCHEMA;
    case 'GST_CERTIFICATE':
      return GST_EXTRACTION_SCHEMA;
    case 'BANK_PROOF':
      return BANK_EXTRACTION_SCHEMA;
    case 'INCORPORATION_CERT':
    default:
      return INCORPORATION_EXTRACTION_SCHEMA;
  }
}

export async function classifyDocumentWithGemini(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<{ ok: boolean; data?: ClassificationPayload; error?: string }> {
  if (!isGeminiConfigured()) {
    return { ok: false, error: 'GEMINI_API_KEY is not configured on the server.' };
  }

  try {
    const ai = getClient();
    const base64Data = buffer.toString('base64');

    const response = await withTimeoutAndRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: `Classify this uploaded vendor onboarding document (${fileName}) into exactly one of: PAN_CARD, GST_CERTIFICATE, BANK_PROOF, INCORPORATION_CERT, or OTHER. Return strict JSON.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are a compliance document classifier. Do not guess wildly; classify strictly based on visible text and layout.',
          responseMimeType: 'application/json',
          responseSchema: CLASSIFICATION_SCHEMA,
        },
      })
    );

    const validated = validateClassificationPayload(response.text || '');
    if (!validated.ok || !validated.data) {
      return {
        ok: false,
        error: validated.error || 'Classification response failed schema validation.',
      };
    }
    return { ok: true, data: validated.data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gemini classification request failed',
    };
  }
}

export async function extractDocumentWithGemini(
  buffer: Buffer,
  mimeType: string,
  meta: {
    documentId: string;
    fileName: string;
    category: DocumentCategory;
  }
): Promise<ExtractionResult> {
  if (!isGeminiConfigured()) {
    return {
      documentId: meta.documentId,
      sourceDocument: meta.fileName,
      documentType: meta.category,
      extractionStatus: 'FAILED',
      extractedFields: {},
      missingFields: [],
      warnings: ['Gemini API key is not configured. Switch to Demo Mode or configure GEMINI_API_KEY.'],
      isDemoData: false,
      errorMessage: 'GEMINI_API_KEY is not configured on the server.',
    };
  }

  try {
    const ai = getClient();
    const base64Data = buffer.toString('base64');
    const schema = getSchemaForCategory(meta.category);

    const response = await withTimeoutAndRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: `Extract all structured fields from this ${meta.category} document (${meta.fileName}). Never invent or fabricate missing values; return null for any field not clearly visible in the document. Set extraction_status to SUCCESS if key fields are readable, PARTIAL if some are missing, or NEEDS_REVIEW if low quality or unreadable.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are a strict compliance OCR extraction system. Never hallucinate fields. Return null and confidence 0 for missing or unreadable fields.',
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      })
    );

    const rawText = response.text || '';
    const validated = validateExtractionPayload(rawText, {
      documentId: meta.documentId,
      sourceDocument: meta.fileName,
      expectedCategory: meta.category,
      modelUsed: GEMINI_MODEL,
      isDemoData: false,
    });

    if (!validated.ok || !validated.data) {
      return {
        documentId: meta.documentId,
        sourceDocument: meta.fileName,
        documentType: meta.category,
        extractionStatus: 'NEEDS_REVIEW',
        extractedFields: {},
        missingFields: [],
        warnings: ['AI extraction returned malformed JSON that could not be validated.'],
        isDemoData: false,
        modelUsed: GEMINI_MODEL,
        rawResponseRedacted: validated.redactedRaw || redactSensitiveText(rawText).slice(0, 600),
        errorMessage: validated.error,
      };
    }

    return validated.data;
  } catch (err) {
    return {
      documentId: meta.documentId,
      sourceDocument: meta.fileName,
      documentType: meta.category,
      extractionStatus: 'FAILED',
      extractedFields: {},
      missingFields: [],
      warnings: ['Gemini API extraction error occurred; human inspection required.'],
      isDemoData: false,
      modelUsed: GEMINI_MODEL,
      errorMessage: err instanceof Error ? err.message : 'Gemini extraction failed',
    };
  }
}

export async function compareExtractedDocumentsWithGemini(
  submittedSummary: Record<string, unknown>,
  extractions: ExtractionResult[]
): Promise<{ overall_consistency: string; discrepancies: string[]; notes: string } | null> {
  if (!isGeminiConfigured() || extractions.length === 0) return null;

  try {
    const ai = getClient();
    const safeExtractions = extractions.map((e) => ({
      documentType: e.documentType,
      fields: Object.fromEntries(
        Object.entries(e.extractedFields).map(([k, v]) => [
          k,
          k === 'account_number' && v.value ? `****${v.value.slice(-4)}` : v.value,
        ])
      ),
    }));

    const response = await withTimeoutAndRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Compare submitted vendor form data with extracted document fields and highlight any semantic discrepancies.\nSubmitted: ${JSON.stringify(
          submittedSummary
        )}\nExtracted: ${JSON.stringify(safeExtractions)}`,
        config: {
          systemInstruction:
            'Be objective and conservative. Never declare fraud; only note factual differences.',
          responseMimeType: 'application/json',
          responseSchema: CROSS_DOC_COMPARISON_SCHEMA,
        },
      })
    );

    const validated = validateCrossDocumentComparisonPayload(response.text || '');
    if (!validated.ok || !validated.data) return null;
    return validated.data;
  } catch {
    return null;
  }
}
