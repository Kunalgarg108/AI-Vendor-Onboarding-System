import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { buildSyntheticScenarioInput, DEMO_SCENARIOS } from './src/shared/demoScenarios';
import { buildFollowUpEmailDraft } from './src/shared/emailDrafts';
import {
  maskAccountNumber,
  runCompanyNameAndBankValidations,
  runTaxValidations,
  sanitizeText,
  validateMandatoryFields,
  detectDuplicates,
  validateBusinessRulesSettingsUpdate,
} from './src/shared/validation';
import { generateOnboardingDecision } from './src/shared/decisionEngine';
import type {
  DemoScenarioId,
  DocumentCategory,
  UploadedDocMeta,
  VendorRecord,
  VendorStatus,
} from './src/shared/types';
import { GEMINI_MODEL, isGeminiConfigured } from './server/geminiService';
import { repository } from './server/repository';
import { startWorkflowExecution } from './server/workflowEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}. Allowed: PDF, JPG, JPEG, PNG.`));
    }
  },
});

function toPublicVendor(vendor: VendorRecord, includeFullBank = false): VendorRecord {
  if (includeFullBank) return vendor;
  return {
    ...vendor,
    banking: {
      ...vendor.banking,
      accountNumber: maskAccountNumber(vendor.banking.accountNumber),
    },
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Health & AI Configuration Status (never exposes API keys)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      aiMode: isGeminiConfigured() ? 'REAL_AI' : 'DEMO',
      aiConfigured: isGeminiConfigured(),
      model: GEMINI_MODEL,
    });
  });

  // Client LocalStorage hydration sync on startup
  app.post('/api/sync', (req, res) => {
    try {
      const { vendors, executions, auditLogs, settings } = req.body || {};
      repository.hydrateFromClient({ vendors, executions, auditLogs, settings });
      res.json({
        synced: true,
        vendorCount: repository.listVendors().length,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to sync repository state',
      });
    }
  });

  // Dashboard stats
  app.get('/api/dashboard/stats', (_req, res) => {
    res.json(repository.getDashboardStats());
  });

  // List vendors with search, status, country, date range, pagination
  app.get('/api/vendors', (req, res) => {
    const search = sanitizeText(req.query.search).toLowerCase();
    const status = sanitizeText(req.query.status).toUpperCase();
    const country = sanitizeText(req.query.country).toLowerCase();
    const dateFrom = sanitizeText(req.query.dateFrom);
    const dateTo = sanitizeText(req.query.dateTo);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20));

    let items = repository.listVendors();

    if (search) {
      items = items.filter(
        (v) =>
          v.company.legalName.toLowerCase().includes(search) ||
          v.vendorId.toLowerCase().includes(search) ||
          v.submissionId.toLowerCase().includes(search) ||
          v.contact.fullName.toLowerCase().includes(search)
      );
    }
    if (status && status !== 'ALL') {
      items = items.filter((v) => v.currentStatus === status);
    }
    if (country && country !== 'all') {
      items = items.filter((v) => v.company.country.toLowerCase() === country);
    }
    if (dateFrom) {
      const fromMs = new Date(dateFrom).getTime();
      if (!Number.isNaN(fromMs)) {
        items = items.filter((v) => new Date(v.createdAt).getTime() >= fromMs);
      }
    }
    if (dateTo) {
      const toMs = new Date(dateTo).getTime() + 86400_000;
      if (!Number.isNaN(toMs)) {
        items = items.filter((v) => new Date(v.createdAt).getTime() <= toMs);
      }
    }

    const total = items.length;
    const start = (page - 1) * limit;
    const paged = items.slice(start, start + limit).map((v) => toPublicVendor(v, false));

    res.json({
      items: paged,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  });

  // Create vendor registration
  app.post('/api/vendors', (req, res) => {
    const body = req.body || {};
    const company = body.company || {};
    const contact = body.contact || {};
    const tax = body.tax || {};
    const banking = body.banking || {};

    if (!sanitizeText(company.legalName)) {
      return res.status(400).json({ error: 'Legal company name is required to create a submission.' });
    }

    // Accidental duplicate double-click protection within 5 seconds for same legalName & email
    const now = Date.now();
    const recentSame = repository.listVendors().find(
      (v) =>
        !v.isDemo &&
        v.company.legalName.toLowerCase() === sanitizeText(company.legalName).toLowerCase() &&
        v.contact.email.toLowerCase() === sanitizeText(contact.email).toLowerCase() &&
        now - new Date(v.createdAt).getTime() < 5000
    );
    if (recentSame) {
      return res.status(409).json({
        error: 'Duplicate submission prevented. This vendor was just submitted.',
        vendor: toPublicVendor(recentSame),
      });
    }

    const vendorId = sanitizeText(body.vendorId) || repository.generateId('VND');
    const submissionId = sanitizeText(body.submissionId) || repository.generateId('SUB');
    const nowIso = new Date().toISOString();

    const vendor: VendorRecord = {
      vendorId,
      submissionId,
      isDemo: false,
      processingMode: isGeminiConfigured() ? 'REAL_AI' : 'DEMO',
      createdAt: nowIso,
      updatedAt: nowIso,
      company: {
        legalName: sanitizeText(company.legalName),
        tradingName: sanitizeText(company.tradingName) || undefined,
        registrationNumber: sanitizeText(company.registrationNumber),
        country: sanitizeText(company.country) || 'India',
        businessAddress: sanitizeText(company.businessAddress),
        industry: sanitizeText(company.industry),
        website: sanitizeText(company.website) || undefined,
      },
      contact: {
        fullName: sanitizeText(contact.fullName),
        designation: sanitizeText(contact.designation),
        email: sanitizeText(contact.email),
        phone: sanitizeText(contact.phone),
      },
      tax: {
        taxCountry: sanitizeText(tax.taxCountry) || sanitizeText(company.country) || 'India',
        taxIdNumber: sanitizeText(tax.taxIdNumber) || undefined,
        pan: sanitizeText(tax.pan).toUpperCase() || undefined,
        gstin: sanitizeText(tax.gstin).toUpperCase() || undefined,
      },
      banking: {
        bankName: sanitizeText(banking.bankName),
        accountHolderName: sanitizeText(banking.accountHolderName),
        accountNumber: sanitizeText(banking.accountNumber),
        ifscCode: sanitizeText(banking.ifscCode).toUpperCase() || undefined,
        bankCountry: sanitizeText(banking.bankCountry) || sanitizeText(company.country) || 'India',
      },
      documents: [],
      extractions: [],
      validationChecks: [],
      nameComparisons: [],
      duplicates: [],
      currentStatus: 'PENDING',
      reviewHistory: [],
      followUpDrafts: [],
    };

    repository.saveVendor(vendor);
    repository.appendAudit({
      vendorId: vendor.vendorId,
      submissionId: vendor.submissionId,
      eventType: 'VENDOR_SUBMITTED',
      description: `Vendor registration submitted for ${vendor.company.legalName}.`,
      actor: 'SYSTEM',
    });

    res.status(201).json(toPublicVendor(vendor));
  });

  // Get single vendor
  app.get('/api/vendors/:id', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });
    res.json(toPublicVendor(vendor));
  });

  // Update vendor
  app.put('/api/vendors/:id', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    const body = req.body || {};
    const updated: VendorRecord = {
      ...vendor,
      company: body.company ? { ...vendor.company, ...body.company } : vendor.company,
      contact: body.contact ? { ...vendor.contact, ...body.contact } : vendor.contact,
      tax: body.tax ? { ...vendor.tax, ...body.tax } : vendor.tax,
      banking: body.banking ? { ...vendor.banking, ...body.banking } : vendor.banking,
      updatedAt: new Date().toISOString(),
    };
    repository.saveVendor(updated);
    res.json(toPublicVendor(updated));
  });

  // Upload documents (multipart/form-data)
  app.post('/api/vendors/:id/documents', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    upload.array('documents', 10)(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Document upload validation failed.' });
      }

      const files = (req.files as Express.Multer.File[]) || [];
      let categories: string[] = [];
      let documentIds: string[] = [];
      try {
        categories = req.body.categories ? JSON.parse(req.body.categories) : [];
        documentIds = req.body.documentIds ? JSON.parse(req.body.documentIds) : [];
      } catch {
        categories = [];
      }

      const nowIso = new Date().toISOString();
      const addedDocs: UploadedDocMeta[] = [];

      files.forEach((f, idx) => {
        const docId = documentIds[idx] || repository.generateId('DOC');
        const category = (categories[idx] as DocumentCategory) || 'OTHER';
        const meta: UploadedDocMeta = {
          id: docId,
          vendorId: vendor.vendorId,
          fileName: f.originalname,
          mimeType: f.mimetype,
          fileSize: f.size,
          selectedCategory: category,
          uploadedAt: nowIso,
          isDemoSynthetic: false,
        };
        vendor.documents.push(meta);
        addedDocs.push(meta);

        repository.saveFileBuffer({
          documentId: docId,
          vendorId: vendor.vendorId,
          fileName: f.originalname,
          mimeType: f.mimetype,
          buffer: f.buffer,
        });

        repository.appendAudit({
          vendorId: vendor.vendorId,
          submissionId: vendor.submissionId,
          eventType: 'DOCUMENT_UPLOADED',
          description: `Uploaded ${f.originalname} (${Math.round(f.size / 1024)} KB) as ${category}.`,
          actor: 'SYSTEM',
        });
      });

      vendor.updatedAt = nowIso;
      repository.saveVendor(vendor);

      res.status(201).json({
        documents: addedDocs,
        vendor: toPublicVendor(vendor),
      });
    });
  });

  // Trigger workflow processing
  app.post('/api/vendors/:id/process', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    const exec = startWorkflowExecution(repoProxy(), vendor.vendorId);
    res.status(202).json({
      executionId: exec.executionId,
      vendorId: vendor.vendorId,
      execution: exec,
    });
  });

  // Retry failed workflow
  app.post('/api/vendors/:id/retry', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    const exec = startWorkflowExecution(repoProxy(), vendor.vendorId, { isRetry: true });
    res.status(202).json({
      executionId: exec.executionId,
      vendorId: vendor.vendorId,
      execution: exec,
    });
  });

  // List all executions
  app.get('/api/executions', (_req, res) => {
    res.json(repository.listExecutions());
  });

  // Get latest execution for vendor (or by executionId)
  app.get('/api/vendors/:id/execution', (req, res) => {
    const execById = repository.getExecution(req.params.id);
    if (execById) {
      const v = repository.getVendor(execById.vendorId);
      return res.json({ execution: execById, vendor: v ? toPublicVendor(v) : null });
    }
    const exec = repository.getLatestExecutionForVendor(req.params.id);
    if (!exec) return res.status(404).json({ error: 'Workflow execution not found.' });
    const v = repository.getVendor(req.params.id);
    res.json({ execution: exec, vendor: v ? toPublicVendor(v) : null });
  });

  // SSE stream for live execution tracking
  app.get('/api/vendors/:id/execution/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const sendSnapshot = () => {
      const exec =
        repository.getExecution(req.params.id) ||
        repository.getLatestExecutionForVendor(req.params.id);
      if (!exec) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: 'Execution not found' })}\n\n`);
        return true;
      }
      const v = repository.getVendor(exec.vendorId);
      res.write(
        `data: ${JSON.stringify({ execution: exec, vendor: v ? toPublicVendor(v) : null })}\n\n`
      );
      return exec.status === 'COMPLETED' || exec.status === 'FAILED';
    };

    if (sendSnapshot()) {
      res.end();
      return;
    }

    const timer = setInterval(() => {
      const done = sendSnapshot();
      if (done) {
        clearInterval(timer);
        res.end();
      }
    }, 250);

    req.on('close', () => {
      clearInterval(timer);
    });
  });

  // Verification Report
  app.get('/api/vendors/:id/report', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });
    const execution = repository.getLatestExecutionForVendor(vendor.vendorId);
    const audits = repository.listAuditLogs(vendor.vendorId);
    res.json({
      vendor: toPublicVendor(vendor),
      execution,
      auditLogs: audits,
    });
  });

  // Human Review Queue
  app.get('/api/reviews', (_req, res) => {
    const all = repository.listVendors();
    const queue = all
      .filter(
        (v) =>
          v.currentStatus === 'PENDING' ||
          v.originalDecision?.review_required ||
          v.reviewHistory.length > 0
      )
      .map((v) => toPublicVendor(v));
    res.json(queue);
  });

  // Perform Human Review Action (Approve / Reject / Request Additional Info)
  app.post('/api/vendors/:id/review', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    const { action, comment, reviewerName, requestedItems } = req.body || {};
    const validActions = new Set(['APPROVE', 'REJECT', 'REQUEST_INFO']);
    if (!validActions.has(action)) {
      return res.status(400).json({ error: 'Invalid review action.' });
    }
    const cleanComment = sanitizeText(comment);
    if (!cleanComment) {
      return res.status(400).json({ error: 'A reviewer comment or reason is required.' });
    }

    const previousStatus = vendor.currentStatus;
    let newStatus: VendorStatus = previousStatus;
    if (action === 'APPROVE') newStatus = 'APPROVED';
    else if (action === 'REJECT') newStatus = 'REJECTED';
    else newStatus = 'PENDING';

    const timestamp = new Date().toISOString();
    const actorName = sanitizeText(reviewerName) || 'Claire Vance';

    vendor.reviewHistory.unshift({
      id: repository.generateId('REV'),
      action,
      previousStatus,
      newStatus,
      reviewerName: actorName,
      comment: cleanComment,
      requestedItems: Array.isArray(requestedItems) ? requestedItems : undefined,
      timestamp,
    });

    vendor.currentStatus = newStatus;
    vendor.updatedAt = timestamp;

    if (action === 'REQUEST_INFO') {
      const draft = buildFollowUpEmailDraft(vendor, {
        requiredCorrections: Array.isArray(requestedItems) ? requestedItems : undefined,
        customNote: cleanComment,
      });
      vendor.followUpDrafts.unshift(draft);
      repository.appendAudit({
        vendorId: vendor.vendorId,
        submissionId: vendor.submissionId,
        executionId: vendor.latestExecutionId,
        eventType: 'FOLLOW_UP_DRAFT_CREATED',
        description: `Follow-up email draft created by ${actorName}.`,
        actor: 'REVIEWER',
        actorName,
      });
    }

    repository.saveVendor(vendor);

    const eventType =
      action === 'APPROVE'
        ? 'MANUAL_APPROVAL'
        : action === 'REJECT'
          ? 'MANUAL_REJECTION'
          : 'ADDITIONAL_INFO_REQUESTED';

    repository.appendAudit({
      vendorId: vendor.vendorId,
      submissionId: vendor.submissionId,
      executionId: vendor.latestExecutionId,
      eventType,
      description: `${action} by ${actorName}: ${cleanComment}`,
      actor: 'REVIEWER',
      actorName,
      metadata: {
        previousStatus,
        newStatus,
        originalAutomatedDecision: vendor.originalDecision?.automated_decision,
      },
    });

    if (previousStatus !== newStatus) {
      repository.appendAudit({
        vendorId: vendor.vendorId,
        submissionId: vendor.submissionId,
        executionId: vendor.latestExecutionId,
        eventType: 'STATUS_CHANGED',
        description: `Vendor status changed from ${previousStatus} to ${newStatus}.`,
        actor: 'REVIEWER',
        actorName,
      });
    }

    res.json(toPublicVendor(vendor));
  });

  // Manual Extraction Correction (preserves original AI-extracted value)
  app.post('/api/vendors/:id/correct-extraction', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    const { documentId, fieldKey, correctedValue, reason, actorName } = req.body || {};
    const cleanVal = sanitizeText(correctedValue);
    const cleanReason = sanitizeText(reason);
    if (!documentId || !fieldKey || !cleanVal || !cleanReason) {
      return res
        .status(400)
        .json({ error: 'documentId, fieldKey, correctedValue, and reason are required.' });
    }

    const extraction = vendor.extractions.find((e) => e.documentId === documentId);
    if (!extraction) {
      return res.status(404).json({ error: 'Extraction record for document not found.' });
    }

    const originalValue = extraction.extractedFields[fieldKey]?.value ?? null;
    const timestamp = new Date().toISOString();
    const actor = sanitizeText(actorName) || 'Claire Vance';

    extraction.manualCorrections = extraction.manualCorrections || [];
    extraction.manualCorrections.push({
      fieldKey,
      originalValue,
      correctedValue: cleanVal,
      actor,
      reason: cleanReason,
      timestamp,
    });

    // Re-run deterministic validations without overwriting originalDecision
    const settings = repository.getSettings();
    const mandatory = validateMandatoryFields(vendor, settings);
    const tax = runTaxValidations(vendor, vendor.extractions, settings);
    const { checks: nameBank, nameComparisons } = runCompanyNameAndBankValidations(
      vendor,
      vendor.extractions,
      settings
    );
    const { checks: dup, duplicates } = detectDuplicates(vendor, repository.listVendors());

    vendor.validationChecks = [...mandatory, ...tax, ...nameBank, ...dup];
    vendor.nameComparisons = nameComparisons;
    vendor.duplicates = duplicates;
    vendor.updatedAt = timestamp;

    repository.saveVendor(vendor);
    repository.appendAudit({
      vendorId: vendor.vendorId,
      submissionId: vendor.submissionId,
      executionId: vendor.latestExecutionId,
      eventType: 'MANUAL_EXTRACTION_CORRECTION',
      description: `Corrected ${extraction.documentType}.${fieldKey} from "${originalValue ?? 'null'}" to "${cleanVal}" (${cleanReason}).`,
      actor: 'REVIEWER',
      actorName: actor,
    });

    res.json(toPublicVendor(vendor));
  });

  // Follow-up email draft save / regenerate
  app.post('/api/vendors/:id/follow-up', (req, res) => {
    const vendor = repository.getVendor(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    const { subject, body, regenerate } = req.body || {};
    if (regenerate) {
      const draft = buildFollowUpEmailDraft(vendor);
      vendor.followUpDrafts.unshift(draft);
      vendor.updatedAt = new Date().toISOString();
      repository.saveVendor(vendor);
      repository.appendAudit({
        vendorId: vendor.vendorId,
        submissionId: vendor.submissionId,
        eventType: 'FOLLOW_UP_DRAFT_CREATED',
        description: 'Regenerated follow-up email draft.',
        actor: 'REVIEWER',
        actorName: 'Claire Vance',
      });
      return res.json(toPublicVendor(vendor));
    }

    if (!sanitizeText(subject) || !sanitizeText(body)) {
      return res.status(400).json({ error: 'Subject and body are required.' });
    }

    const latest = vendor.followUpDrafts[0];
    if (latest) {
      latest.subject = sanitizeText(subject);
      latest.body = String(body);
      latest.editedAt = new Date().toISOString();
    } else {
      vendor.followUpDrafts.unshift({
        id: repository.generateId('DRAFT'),
        subject: sanitizeText(subject),
        body: String(body),
        missingDocuments: [],
        incorrectFields: [],
        requiredCorrections: [],
        generatedAt: new Date().toISOString(),
        editedAt: new Date().toISOString(),
      });
    }
    vendor.updatedAt = new Date().toISOString();
    repository.saveVendor(vendor);
    res.json(toPublicVendor(vendor));
  });

  // Audit logs
  app.get('/api/audit-logs', (req, res) => {
    const vendorId = sanitizeText(req.query.vendorId) || undefined;
    res.json(repository.listAuditLogs(vendorId));
  });

  // Demo scenarios
  app.get('/api/demo/scenarios', (_req, res) => {
    res.json(DEMO_SCENARIOS);
  });

  app.post('/api/demo/run', (req, res) => {
    const scenarioId = req.body?.scenarioId as DemoScenarioId;
    const valid = DEMO_SCENARIOS.some((s) => s.id === scenarioId);
    if (!valid) {
      return res.status(400).json({ error: 'Invalid demo scenarioId.' });
    }

    const vendorId = repository.generateId('VND-DEMO');
    const submissionId = repository.generateId('SUB-DEMO');
    const nowIso = new Date().toISOString();

    const seed = buildSyntheticScenarioInput(scenarioId, { vendorId, submissionId, nowIso });
    const vendor: VendorRecord = {
      ...seed.vendorInput,
      validationChecks: [],
      nameComparisons: [],
      duplicates: [],
      currentStatus: 'PENDING',
      reviewHistory: [],
      followUpDrafts: [],
    };

    repository.saveVendor(vendor);
    repository.appendAudit({
      vendorId: vendor.vendorId,
      submissionId: vendor.submissionId,
      eventType: 'VENDOR_SUBMITTED',
      description: `Demo scenario ${scenarioId} triggered for ${vendor.company.legalName}.`,
      actor: 'SYSTEM',
    });

    const exec = startWorkflowExecution(repoProxy(), vendor.vendorId, {
      syntheticExtractions: seed.syntheticExtractions,
    });

    res.status(202).json({
      vendorId: vendor.vendorId,
      submissionId: vendor.submissionId,
      executionId: exec.executionId,
      execution: exec,
    });
  });

  app.post('/api/demo/reset', (_req, res) => {
    const summary = repository.resetDemoData();
    res.json({
      ok: true,
      ...summary,
      vendors: repository.listVendors().map((v) => toPublicVendor(v)),
      executions: repository.listExecutions(),
      auditLogs: repository.listAuditLogs(),
    });
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    res.json(repository.getSettings());
  });

  app.put('/api/settings', (req, res) => {
    const validation = validateBusinessRulesSettingsUpdate(req.body, repository.getSettings());
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }
    const updated = repository.updateSettings(validation.update);
    res.json(updated);
  });

  function repoProxy() {
    return repository;
  }

  // Mount Vite middleware in dev or static files in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VendorFlow AI server running on http://localhost:${port}/`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
