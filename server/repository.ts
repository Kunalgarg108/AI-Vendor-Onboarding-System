import { buildSyntheticScenarioInput } from '../src/shared/demoScenarios';
import { generateOnboardingDecision } from '../src/shared/decisionEngine';
import { buildFollowUpEmailDraft } from '../src/shared/emailDrafts';
import {
  DEFAULT_BUSINESS_RULES,
  detectDuplicates,
  runCompanyNameAndBankValidations,
  runTaxValidations,
  validateMandatoryFields,
} from '../src/shared/validation';
import type {
  AuditLogEvent,
  BusinessRulesSettings,
  DashboardStats,
  DemoScenarioId,
  VendorRecord,
  WorkflowExecution,
  WorkflowStageName,
  WorkflowStageRecord,
} from '../src/shared/types';

export interface UploadedFileBuffer {
  documentId: string;
  vendorId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

export const STAGE_METADATA: { stage: WorkflowStageName; label: string; description: string }[] = [
  {
    stage: 'SUBMISSION_RECEIVED',
    label: 'Submission Received',
    description: 'Vendor registration payload received and assigned unique identifiers.',
  },
  {
    stage: 'DOCUMENT_UPLOAD_VERIFICATION',
    label: 'Document Upload Verification',
    description: 'Verifies attached PDF and image payloads, MIME types, and byte integrity.',
  },
  {
    stage: 'DOCUMENT_CLASSIFICATION',
    label: 'Document Classification',
    description: 'Identifies document types (PAN, GST, Bank Proof, Incorporation).',
  },
  {
    stage: 'AI_INFORMATION_EXTRACTION',
    label: 'AI Information Extraction',
    description: 'Extracts structured fields and confidence scores using native JSON schemas.',
  },
  {
    stage: 'MANDATORY_FIELD_VALIDATION',
    label: 'Mandatory Field Validation',
    description: 'Checks required company, contact, banking, and document completeness.',
  },
  {
    stage: 'TAX_ID_VALIDATION',
    label: 'Tax ID Validation',
    description: 'Validates PAN, GSTIN, embedded PAN, and document-to-form consistency.',
  },
  {
    stage: 'COMPANY_NAME_COMPARISON',
    label: 'Company Name Comparison',
    description: 'Runs normalization, Token Sort Ratio, and Levenshtein composite scoring.',
  },
  {
    stage: 'BANK_DETAIL_COMPARISON',
    label: 'Bank Detail Comparison',
    description: 'Validates IFSC and compares bank proof fields against submitted account data.',
  },
  {
    stage: 'DUPLICATE_DETECTION',
    label: 'Duplicate Detection',
    description: 'Scans existing vendor registry for duplicate PAN, GSTIN, or registration ID.',
  },
  {
    stage: 'DECISION_GENERATION',
    label: 'Decision Generation',
    description: 'Applies deterministic ruleset to generate APPROVED, PENDING, or REJECTED.',
  },
  {
    stage: 'REPORT_PERSISTENCE',
    label: 'Report Persistence',
    description: 'Saves verification report, follow-up drafts, and immutable audit trail.',
  },
];

export function createInitialStages(): WorkflowStageRecord[] {
  return STAGE_METADATA.map((m, idx) => ({
    stage: m.stage,
    label: m.label,
    order: idx + 1,
    status: 'PENDING',
    description: m.description,
  }));
}

export class VendorRepository {
  private vendors = new Map<string, VendorRecord>();
  private executions = new Map<string, WorkflowExecution>();
  private auditLogs: AuditLogEvent[] = [];
  private settings: BusinessRulesSettings = { ...DEFAULT_BUSINESS_RULES };
  private fileBuffers = new Map<string, UploadedFileBuffer>();

  constructor() {
    this.seedInitialDemoData();
  }

  public generateId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;
  }

  public getSettings(): BusinessRulesSettings {
    return this.settings;
  }

  public updateSettings(next: Partial<BusinessRulesSettings>): BusinessRulesSettings {
    const versionParts = this.settings.version.replace('v', '').split('.').map(Number);
    const patch = (versionParts[2] || 0) + 1;
    const nextVersion = `v${versionParts[0] || 1}.${versionParts[1] || 2}.${patch}`;

    this.settings = {
      ...this.settings,
      ...next,
      mandatoryFields: {
        ...this.settings.mandatoryFields,
        ...(next.mandatoryFields || {}),
      },
      nameMatching: {
        ...this.settings.nameMatching,
        ...(next.nameMatching || {}),
      },
      version: nextVersion,
      updatedAt: new Date().toISOString(),
    };

    this.appendAudit({
      vendorId: 'SYSTEM',
      eventType: 'SETTINGS_UPDATED',
      description: `Business rules updated to ${this.settings.version}.`,
      actor: 'REVIEWER',
      actorName: 'Procurement Admin',
      metadata: { version: this.settings.version },
    });

    return this.settings;
  }

  public listVendors(): VendorRecord[] {
    return Array.from(this.vendors.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public getVendor(vendorId: string): VendorRecord | undefined {
    return this.vendors.get(vendorId);
  }

  public saveVendor(vendor: VendorRecord): VendorRecord {
    this.vendors.set(vendor.vendorId, vendor);
    return vendor;
  }

  public getExecution(executionId: string): WorkflowExecution | undefined {
    return this.executions.get(executionId);
  }

  public getLatestExecutionForVendor(vendorId: string): WorkflowExecution | undefined {
    const vendor = this.vendors.get(vendorId);
    if (vendor?.latestExecutionId && this.executions.has(vendor.latestExecutionId)) {
      return this.executions.get(vendor.latestExecutionId);
    }
    return Array.from(this.executions.values())
      .filter((e) => e.vendorId === vendorId)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())[0];
  }

  public listExecutions(): WorkflowExecution[] {
    return Array.from(this.executions.values()).sort(
      (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
    );
  }

  public saveExecution(exec: WorkflowExecution): WorkflowExecution {
    this.executions.set(exec.executionId, exec);
    return exec;
  }

  public appendAudit(
    partial: Omit<AuditLogEvent, 'eventId' | 'timestamp'> & { timestamp?: string }
  ): AuditLogEvent {
    const event: AuditLogEvent = {
      eventId: this.generateId('AUD'),
      timestamp: partial.timestamp || new Date().toISOString(),
      ...partial,
    };
    this.auditLogs.push(event);
    return event;
  }

  public listAuditLogs(vendorId?: string): AuditLogEvent[] {
    const list = vendorId
      ? this.auditLogs.filter((a) => a.vendorId === vendorId)
      : this.auditLogs;
    return [...list].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  public saveFileBuffer(entry: UploadedFileBuffer): void {
    this.fileBuffers.set(entry.documentId, entry);
  }

  public getFileBuffersForVendor(vendorId: string): UploadedFileBuffer[] {
    return Array.from(this.fileBuffers.values()).filter((f) => f.vendorId === vendorId);
  }

  public hydrateFromClient(payload: {
    vendors?: VendorRecord[];
    executions?: WorkflowExecution[];
    auditLogs?: AuditLogEvent[];
    settings?: BusinessRulesSettings;
  }): void {
    if (Array.isArray(payload.vendors) && payload.vendors.length > 0) {
      const currentVendors = new Map(this.vendors);
      this.vendors.clear();
      for (const vendor of payload.vendors) {
        const existing = currentVendors.get(vendor.vendorId);
        this.vendors.set(
          vendor.vendorId,
          existing
            ? {
                ...vendor,
                banking: {
                  ...vendor.banking,
                  accountNumber: existing.banking.accountNumber,
                },
              }
            : vendor
        );
      }
    }
    if (Array.isArray(payload.executions) && payload.executions.length > 0) {
      this.executions.clear();
      for (const execution of payload.executions) {
        this.executions.set(execution.executionId, execution);
      }
    }
    if (Array.isArray(payload.auditLogs) && payload.auditLogs.length > 0) {
      this.auditLogs = [...payload.auditLogs];
    }
    if (payload.settings) {
      this.settings = payload.settings;
    }
  }

  public getDashboardStats(): DashboardStats {
    const all = this.listVendors();
    const total = all.length;
    const approved = all.filter((v) => v.currentStatus === 'APPROVED').length;
    const pending = all.filter((v) => v.currentStatus === 'PENDING').length;
    const rejected = all.filter((v) => v.currentStatus === 'REJECTED').length;
    const approvalRate = total > 0 ? Number(((approved / total) * 100).toFixed(1)) : 0;

    const completedExecs = Array.from(this.executions.values()).filter(
      (e) => typeof e.totalDurationMs === 'number' && e.totalDurationMs > 0
    );
    const avgProcessingTimeMs =
      completedExecs.length > 0
        ? Math.round(
            completedExecs.reduce((sum, e) => sum + (e.totalDurationMs || 0), 0) /
              completedExecs.length
          )
        : 0;

    const statusDistribution = [
      { name: 'Approved', value: approved, fill: '#16A34A' },
      { name: 'Pending', value: pending, fill: '#D97706' },
      { name: 'Rejected', value: rejected, fill: '#DC2626' },
    ];

    const byDay = new Map<
      string,
      { date: string; total: number; approved: number; pending: number; rejected: number }
    >();

    for (const v of all) {
      const day = v.createdAt.slice(0, 10);
      const curr = byDay.get(day) || { date: day, total: 0, approved: 0, pending: 0, rejected: 0 };
      curr.total += 1;
      if (v.currentStatus === 'APPROVED') curr.approved += 1;
      else if (v.currentStatus === 'PENDING') curr.pending += 1;
      else curr.rejected += 1;
      byDay.set(day, curr);
    }

    const submissionsOverTime = Array.from(byDay.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    return {
      totalVendors: total,
      approvedVendors: approved,
      pendingVendors: pending,
      rejectedVendors: rejected,
      approvalRate,
      avgProcessingTimeMs,
      realSubmissionsCount: all.filter((v) => !v.isDemo).length,
      demoSubmissionsCount: all.filter((v) => v.isDemo).length,
      statusDistribution,
      submissionsOverTime,
    };
  }

  public resetDemoData(): { removedDemoCount: number; seededCount: number } {
    let removed = 0;
    const realVendorIds = new Set<string>();

    for (const [id, v] of this.vendors.entries()) {
      if (v.isDemo) {
        this.vendors.delete(id);
        removed++;
      } else {
        realVendorIds.add(id);
      }
    }

    for (const [eid, e] of this.executions.entries()) {
      if (!realVendorIds.has(e.vendorId)) {
        this.executions.delete(eid);
      }
    }

    this.auditLogs = this.auditLogs.filter(
      (a) => a.vendorId === 'SYSTEM' || realVendorIds.has(a.vendorId)
    );

    const seededCount = this.seedInitialDemoData();
    return { removedDemoCount: removed, seededCount };
  }

  private seedInitialDemoData(): number {
    // Seed Scenarios 1, 2, and 3 across recent dates for initial analytics & review queue
    const seeds: {
      scenario: DemoScenarioId;
      vendorId: string;
      submissionId: string;
      daysAgo: number;
    }[] = [
      {
        scenario: 'SCENARIO_1_APPROVED',
        vendorId: 'VND-DEMO-001',
        submissionId: 'SUB-DEMO-1001',
        daysAgo: 4,
      },
      {
        scenario: 'SCENARIO_2_MISSING_DOC',
        vendorId: 'VND-DEMO-002',
        submissionId: 'SUB-DEMO-1002',
        daysAgo: 2,
      },
      {
        scenario: 'SCENARIO_3_BANK_MISMATCH',
        vendorId: 'VND-DEMO-003',
        submissionId: 'SUB-DEMO-1003',
        daysAgo: 1,
      },
    ];

    let seeded = 0;
    const baseNow = Date.now();

    for (const item of seeds) {
      if (this.vendors.has(item.vendorId)) continue;
      const createdAt = new Date(baseNow - item.daysAgo * 86400_000).toISOString();
      const seed = buildSyntheticScenarioInput(item.scenario, {
        vendorId: item.vendorId,
        submissionId: item.submissionId,
        nowIso: createdAt,
      });

      const existingList = this.listVendors();
      const mandatoryChecks = validateMandatoryFields(seed.vendorInput, this.settings);
      const taxChecks = runTaxValidations(
        seed.vendorInput,
        seed.syntheticExtractions,
        this.settings
      );
      const { checks: nameBankChecks, nameComparisons } = runCompanyNameAndBankValidations(
        seed.vendorInput,
        seed.syntheticExtractions,
        this.settings
      );
      const { checks: dupChecks, duplicates } = detectDuplicates(
        seed.vendorInput,
        existingList
      );

      const allChecks = [...mandatoryChecks, ...taxChecks, ...nameBankChecks, ...dupChecks];
      const decision = generateOnboardingDecision(allChecks, duplicates, this.settings);

      const execId = `EXE-DEMO-${item.vendorId.slice(-3)}`;
      const stages = createInitialStages().map((st, idx) => {
        const stStart = new Date(new Date(createdAt).getTime() + idx * 140).toISOString();
        const stEnd = new Date(new Date(createdAt).getTime() + (idx + 1) * 140).toISOString();
        return {
          ...st,
          status: 'COMPLETED' as const,
          startedAt: stStart,
          completedAt: stEnd,
          durationMs: 140,
        };
      });

      const execution: WorkflowExecution = {
        executionId: execId,
        vendorId: item.vendorId,
        submissionId: item.submissionId,
        mode: 'DEMO',
        status: 'COMPLETED',
        startedAt: createdAt,
        completedAt: new Date(new Date(createdAt).getTime() + 1540).toISOString(),
        totalDurationMs: 1540,
        rulesetSnapshot: { ...this.settings },
        stages,
      };

      const fullVendor: VendorRecord = {
        ...seed.vendorInput,
        validationChecks: allChecks,
        nameComparisons,
        duplicates,
        originalDecision: decision,
        currentStatus: decision.automated_decision,
        reviewHistory: [],
        followUpDrafts: [],
        latestExecutionId: execId,
      };

      if (fullVendor.currentStatus === 'PENDING') {
        fullVendor.followUpDrafts.push(buildFollowUpEmailDraft(fullVendor));
      }

      this.vendors.set(fullVendor.vendorId, fullVendor);
      this.executions.set(execId, execution);

      this.appendAudit({
        vendorId: fullVendor.vendorId,
        submissionId: fullVendor.submissionId,
        executionId: execId,
        eventType: 'VENDOR_SUBMITTED',
        description: `Demo vendor ${fullVendor.company.legalName} submitted (${item.scenario}).`,
        actor: 'SYSTEM',
        timestamp: createdAt,
      });

      this.appendAudit({
        vendorId: fullVendor.vendorId,
        submissionId: fullVendor.submissionId,
        executionId: execId,
        eventType: 'AUTOMATED_DECISION',
        description: `Automated decision: ${decision.automated_decision}. ${decision.reasons[0]}`,
        actor: 'SYSTEM',
        timestamp: execution.completedAt,
      });

      seeded++;
    }

    return seeded;
  }
}

export const repository = new VendorRepository();
