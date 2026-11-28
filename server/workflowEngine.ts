import { buildFollowUpEmailDraft } from '../src/shared/emailDrafts';
import { generateOnboardingDecision } from '../src/shared/decisionEngine';
import {
  detectDuplicates,
  runCompanyNameAndBankValidations,
  runTaxValidations,
  validateMandatoryFields,
} from '../src/shared/validation';
import type {
  ExtractionResult,
  VendorRecord,
  WorkflowExecution,
  WorkflowStageName,
  WorkflowStageStatus,
} from '../src/shared/types';
import {
  classifyDocumentWithGemini,
  compareExtractedDocumentsWithGemini,
  extractDocumentWithGemini,
  isGeminiConfigured,
} from './geminiService';
import { createInitialStages, VendorRepository } from './repository';

function updateStage(
  exec: WorkflowExecution,
  stageName: WorkflowStageName,
  patch: Partial<{
    status: WorkflowStageStatus;
    startedAt: string;
    completedAt: string;
    durationMs: number;
    description: string;
    output: unknown;
    error: string;
  }>
) {
  const stage = exec.stages.find((s) => s.stage === stageName);
  if (stage) {
    Object.assign(stage, patch);
  }
}

async function runStage<T>(
  repo: VendorRepository,
  exec: WorkflowExecution,
  stageName: WorkflowStageName,
  fn: () => Promise<{ status?: WorkflowStageStatus; output?: unknown; result: T }>
): Promise<T> {
  const start = Date.now();
  const startedAt = new Date(start).toISOString();
  updateStage(exec, stageName, { status: 'RUNNING', startedAt, error: undefined });
  repo.saveExecution(exec);

  try {
    const { status = 'COMPLETED', output, result } = await fn();
    const end = Date.now();
    updateStage(exec, stageName, {
      status,
      completedAt: new Date(end).toISOString(),
      durationMs: Math.max(1, end - start),
      output,
    });
    repo.saveExecution(exec);
    return result;
  } catch (err) {
    const end = Date.now();
    const errorMsg = err instanceof Error ? err.message : String(err);
    updateStage(exec, stageName, {
      status: 'FAILED',
      completedAt: new Date(end).toISOString(),
      durationMs: Math.max(1, end - start),
      error: errorMsg,
    });
    exec.status = 'FAILED';
    exec.errorMessage = errorMsg;
    repo.saveExecution(exec);

    repo.appendAudit({
      vendorId: exec.vendorId,
      submissionId: exec.submissionId,
      executionId: exec.executionId,
      eventType: 'WORKFLOW_ERROR',
      description: `Workflow failed at stage ${stageName}: ${errorMsg}`,
      actor: 'SYSTEM',
    });
    throw err;
  }
}

export function startWorkflowExecution(
  repo: VendorRepository,
  vendorId: string,
  options?: { isRetry?: boolean; syntheticExtractions?: ExtractionResult[] }
): WorkflowExecution {
  const vendor = repo.getVendor(vendorId);
  if (!vendor) {
    throw new Error(`Vendor ${vendorId} not found`);
  }

  const executionId = repo.generateId('EXE');
  const mode: WorkflowExecution['mode'] = vendor.isDemo
    ? 'DEMO'
    : isGeminiConfigured()
      ? 'REAL_AI'
      : 'DEMO';

  const exec: WorkflowExecution = {
    executionId,
    vendorId: vendor.vendorId,
    submissionId: vendor.submissionId,
    mode,
    status: 'RUNNING',
    startedAt: new Date().toISOString(),
    rulesetSnapshot: { ...repo.getSettings() },
    stages: createInitialStages(),
  };

  vendor.latestExecutionId = executionId;
  vendor.processingMode = mode;
  repo.saveExecution(exec);
  repo.saveVendor(vendor);

  if (options?.isRetry) {
    repo.appendAudit({
      vendorId: vendor.vendorId,
      submissionId: vendor.submissionId,
      executionId,
      eventType: 'WORKFLOW_RETRY',
      description: `Workflow execution retried (${executionId}).`,
      actor: 'REVIEWER',
      actorName: 'Procurement Analyst',
    });
  }

  // Execute asynchronously so API can immediately return executionId and client tracks live progress
  setImmediate(() => {
    void executeWorkflowPipeline(repo, vendorId, exec, options?.syntheticExtractions);
  });

  return exec;
}

export async function executeWorkflowPipeline(
  repo: VendorRepository,
  vendorId: string,
  exec: WorkflowExecution,
  syntheticExtractions?: ExtractionResult[]
): Promise<VendorRecord | undefined> {
  const pipelineStart = Date.now();
  const vendor = repo.getVendor(vendorId);
  if (!vendor) return undefined;

  const settings = exec.rulesetSnapshot;
  const buffers = repo.getFileBuffersForVendor(vendorId);

  try {
    // 1. Submission Received
    await runStage(repo, exec, 'SUBMISSION_RECEIVED', async () => ({
      output: {
        vendorId: vendor.vendorId,
        submissionId: vendor.submissionId,
        company: vendor.company.legalName,
        mode: exec.mode,
      },
      result: true,
    }));

    // 2. Document Upload Verification
    const verifiedBuffers = await runStage(repo, exec, 'DOCUMENT_UPLOAD_VERIFICATION', async () => {
      const validFiles = vendor.documents.map((d) => {
        const buf = buffers.find((b) => b.documentId === d.id);
        return {
          fileName: d.fileName,
          mimeType: d.mimeType,
          fileSize: d.fileSize,
          hasServerBytes: Boolean(buf) || Boolean(d.isDemoSynthetic),
        };
      });
      return {
        status: vendor.documents.length === 0 ? 'WARNING' : 'COMPLETED',
        output: {
          uploadedCount: vendor.documents.length,
          files: validFiles,
        },
        result: validFiles,
      };
    });

    // 3. Document Classification
    await runStage(repo, exec, 'DOCUMENT_CLASSIFICATION', async () => {
      if (vendor.documents.length === 0) {
        return {
          status: 'SKIPPED',
          output: { reason: 'No documents uploaded.' },
          result: [],
        };
      }

      const classifiedSummary: Record<string, unknown>[] = [];
      for (const doc of vendor.documents) {
        const bufEntry = buffers.find((b) => b.documentId === doc.id);
        if (!vendor.isDemo && isGeminiConfigured() && bufEntry) {
          const cls = await classifyDocumentWithGemini(
            bufEntry.buffer,
            bufEntry.mimeType,
            bufEntry.fileName
          );
          if (cls.ok && cls.data) {
            doc.classifiedCategory = cls.data.document_type;
            doc.classificationConfidence = cls.data.confidence;
            doc.classificationReasoning = cls.data.reasoning;
          } else {
            doc.classifiedCategory = doc.selectedCategory;
            doc.classificationConfidence = 0;
            doc.classificationReasoning = cls.error || 'Classification fallback to selected category.';
          }
        } else {
          doc.classifiedCategory = doc.classifiedCategory || doc.selectedCategory;
          doc.classificationConfidence = doc.classificationConfidence ?? (vendor.isDemo ? 0.97 : 0);
        }

        classifiedSummary.push({
          fileName: doc.fileName,
          selected: doc.selectedCategory,
          classified: doc.classifiedCategory,
          confidence: doc.classificationConfidence,
        });

        repo.appendAudit({
          vendorId: vendor.vendorId,
          submissionId: vendor.submissionId,
          executionId: exec.executionId,
          eventType: 'DOCUMENT_CLASSIFIED',
          description: `Classified ${doc.fileName} as ${doc.classifiedCategory} (${Math.round(
            (doc.classificationConfidence || 0) * 100
          )}% confidence).`,
          actor: 'SYSTEM',
        });
      }

      return {
        status: verifiedBuffers.length > 0 ? 'COMPLETED' : 'SKIPPED',
        output: classifiedSummary,
        result: classifiedSummary,
      };
    });

    // 4. AI Information Extraction
    const extractions = await runStage<ExtractionResult[]>(
      repo,
      exec,
      'AI_INFORMATION_EXTRACTION',
      async () => {
        if (vendor.documents.length === 0) {
          return { status: 'SKIPPED', output: { reason: 'No documents to extract.' }, result: [] };
        }

        if (vendor.isDemo && syntheticExtractions && syntheticExtractions.length > 0) {
          vendor.extractions = syntheticExtractions;
          return {
            status: 'COMPLETED',
            output: {
              source: 'DEMO_SYNTHETIC_DATA',
              documentsProcessed: syntheticExtractions.length,
            },
            result: syntheticExtractions,
          };
        }

        if (vendor.isDemo && vendor.extractions.length > 0) {
          return {
            status: 'COMPLETED',
            output: {
              source: 'DEMO_SYNTHETIC_DATA',
              documentsProcessed: vendor.extractions.length,
            },
            result: vendor.extractions,
          };
        }

        const results: ExtractionResult[] = [];
        let hasWarnings = false;

        for (const doc of vendor.documents) {
          const bufEntry = buffers.find((b) => b.documentId === doc.id);
          const category = doc.classifiedCategory || doc.selectedCategory;

          if (!bufEntry) {
            hasWarnings = true;
            results.push({
              documentId: doc.id,
              sourceDocument: doc.fileName,
              documentType: category,
              extractionStatus: 'NEEDS_REVIEW',
              extractedFields: {},
              missingFields: [],
              warnings: ['Document file bytes not available in server processing buffer; manual review required.'],
              isDemoData: false,
            });
            continue;
          }

          if (!isGeminiConfigured()) {
            hasWarnings = true;
            results.push({
              documentId: doc.id,
              sourceDocument: doc.fileName,
              documentType: category,
              extractionStatus: 'NEEDS_REVIEW',
              extractedFields: {},
              missingFields: [],
              warnings: [
                'Gemini API key is not configured on the server. Extraction skipped for manual review.',
              ],
              isDemoData: false,
              errorMessage: 'GEMINI_API_KEY not configured',
            });
            continue;
          }

          const ext = await extractDocumentWithGemini(bufEntry.buffer, bufEntry.mimeType, {
            documentId: doc.id,
            fileName: doc.fileName,
            category,
          });
          if (ext.extractionStatus !== 'SUCCESS') {
            hasWarnings = true;
          }
          results.push(ext);
        }

        vendor.extractions = results;

        repo.appendAudit({
          vendorId: vendor.vendorId,
          submissionId: vendor.submissionId,
          executionId: exec.executionId,
          eventType: 'AI_EXTRACTION_COMPLETED',
          description: `Processed ${results.length} document(s) for structured extraction.`,
          actor: 'SYSTEM',
        });

        return {
          status: hasWarnings ? 'WARNING' : 'COMPLETED',
          output: results.map((r) => ({
            document: r.sourceDocument,
            type: r.documentType,
            status: r.extractionStatus,
            isDemoData: r.isDemoData,
            fieldsFound: Object.keys(r.extractedFields).length,
          })),
          result: results,
        };
      }
    );

    // 5. Mandatory Field Validation
    const mandatoryChecks = await runStage(repo, exec, 'MANDATORY_FIELD_VALIDATION', async () => {
      const checks = validateMandatoryFields(vendor, settings);
      const hasFail = checks.some((c) => c.status === 'FAIL');
      return {
        status: hasFail ? 'WARNING' : 'COMPLETED',
        output: checks,
        result: checks,
      };
    });

    // 6. Tax ID Validation
    const taxChecks = await runStage(repo, exec, 'TAX_ID_VALIDATION', async () => {
      const checks = runTaxValidations(vendor, extractions, settings);
      const hasIssues = checks.some((c) => c.status !== 'PASS');
      return {
        status: hasIssues ? 'WARNING' : 'COMPLETED',
        output: checks,
        result: checks,
      };
    });

    // 7. Company Name Comparison
    const { nameChecks, bankChecks, nameComparisons } = await runStage(
      repo,
      exec,
      'COMPANY_NAME_COMPARISON',
      async () => {
        const { checks, nameComparisons: cmps } = runCompanyNameAndBankValidations(
          vendor,
          extractions,
          settings
        );
        const nameOnly = checks.filter((c) => c.category === 'NAME_MATCH');
        const bankOnly = checks.filter((c) => c.category !== 'NAME_MATCH');
        const hasIssues = nameOnly.some((c) => c.status !== 'PASS');
        return {
          status: hasIssues ? 'WARNING' : 'COMPLETED',
          output: { comparisons: cmps, checks: nameOnly },
          result: { nameChecks: nameOnly, bankChecks: bankOnly, nameComparisons: cmps },
        };
      }
    );

    // 8. Bank Detail Comparison (+ optional Gemini cross-doc note when configured)
    await runStage(repo, exec, 'BANK_DETAIL_COMPARISON', async () => {
      let crossDocNote: unknown = null;
      if (!vendor.isDemo && isGeminiConfigured() && extractions.length > 0) {
        crossDocNote = await compareExtractedDocumentsWithGemini(
          {
            legalName: vendor.company.legalName,
            pan: vendor.tax.pan,
            gstin: vendor.tax.gstin,
            accountHolderName: vendor.banking.accountHolderName,
            bankName: vendor.banking.bankName,
          },
          extractions
        );
      }
      const hasIssues = bankChecks.some((c) => c.status !== 'PASS');
      return {
        status: hasIssues ? 'WARNING' : 'COMPLETED',
        output: { checks: bankChecks, crossDocNote },
        result: bankChecks,
      };
    });

    // 9. Duplicate Detection
    const { dupChecks, duplicates } = await runStage(repo, exec, 'DUPLICATE_DETECTION', async () => {
      const res = detectDuplicates(vendor, repo.listVendors());
      if (res.duplicates.length > 0) {
        repo.appendAudit({
          vendorId: vendor.vendorId,
          submissionId: vendor.submissionId,
          executionId: exec.executionId,
          eventType: 'DUPLICATE_DETECTED',
          description: `Detected ${res.duplicates.length} duplicate identifier match(es).`,
          actor: 'SYSTEM',
          metadata: { duplicates: res.duplicates },
        });
      }
      return {
        status: res.duplicates.length > 0 ? 'WARNING' : 'COMPLETED',
        output: res,
        result: { dupChecks: res.checks, duplicates: res.duplicates },
      };
    });

    const allChecks = [...mandatoryChecks, ...taxChecks, ...nameChecks, ...bankChecks, ...dupChecks];

    repo.appendAudit({
      vendorId: vendor.vendorId,
      submissionId: vendor.submissionId,
      executionId: exec.executionId,
      eventType: 'VALIDATION_COMPLETED',
      description: `Validation completed: ${allChecks.filter((c) => c.status === 'PASS').length}/${allChecks.length} checks passed.`,
      actor: 'SYSTEM',
    });

    // 10. Decision Generation
    const decision = await runStage(repo, exec, 'DECISION_GENERATION', async () => {
      const dec = generateOnboardingDecision(allChecks, duplicates, settings);
      return {
        status: 'COMPLETED',
        output: dec,
        result: dec,
      };
    });

    // 11. Report Persistence
    await runStage(repo, exec, 'REPORT_PERSISTENCE', async () => {
      vendor.validationChecks = allChecks;
      vendor.nameComparisons = nameComparisons;
      vendor.duplicates = duplicates;
      // Preserve original automated decision if already set; otherwise record it
      if (!vendor.originalDecision) {
        vendor.originalDecision = decision;
      }
      vendor.currentStatus = decision.automated_decision;
      vendor.updatedAt = new Date().toISOString();

      if (decision.automated_decision === 'PENDING') {
        const draft = buildFollowUpEmailDraft(vendor);
        vendor.followUpDrafts = [draft, ...vendor.followUpDrafts];
        repo.appendAudit({
          vendorId: vendor.vendorId,
          submissionId: vendor.submissionId,
          executionId: exec.executionId,
          eventType: 'FOLLOW_UP_DRAFT_CREATED',
          description: 'Generated automated follow-up email draft for pending items.',
          actor: 'SYSTEM',
        });
      }

      repo.saveVendor(vendor);

      repo.appendAudit({
        vendorId: vendor.vendorId,
        submissionId: vendor.submissionId,
        executionId: exec.executionId,
        eventType: 'AUTOMATED_DECISION',
        description: `Automated decision: ${decision.automated_decision}. ${decision.reasons[0] || ''}`,
        actor: 'SYSTEM',
        metadata: {
          automated_decision: decision.automated_decision,
          ruleset_version: decision.ruleset_version,
        },
      });

      return {
        status: 'COMPLETED',
        output: {
          vendorId: vendor.vendorId,
          status: vendor.currentStatus,
          followUpDrafts: vendor.followUpDrafts.length,
        },
        result: true,
      };
    });

    const endMs = Date.now();
    exec.status = 'COMPLETED';
    exec.completedAt = new Date(endMs).toISOString();
    exec.totalDurationMs = Math.max(1, endMs - pipelineStart);
    repo.saveExecution(exec);
    return vendor;
  } catch {
    return vendor;
  }
}
