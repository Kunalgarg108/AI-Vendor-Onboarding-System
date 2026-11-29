import type {
  BusinessRulesSettings,
  DecisionOutput,
  DuplicateMatchDetail,
  ValidationCheckResult,
} from './types';

function mapCheckToAction(check: ValidationCheckResult): string {
  if (check.check_name.startsWith('REQUIRED_DOCUMENT_')) {
    const doc = check.check_name.replace('REQUIRED_DOCUMENT_', '').replace(/_/g, ' ');
    return `Upload missing required document: ${doc}.`;
  }
  if (check.check_name === 'INDIA_PAN_FORMAT') {
    return 'Verify and correct the 10-character Indian PAN format.';
  }
  if (check.check_name === 'INDIA_GSTIN_FORMAT') {
    return 'Verify and correct the 15-character Indian GSTIN and ensure its embedded PAN matches.';
  }
  if (check.check_name === 'INDIA_IFSC_FORMAT') {
    return 'Verify and correct the 11-character IFSC code.';
  }
  if (check.check_name === 'BANK_ACCOUNT_HOLDER_MATCH' || check.check_name === 'COMPANY_VS_BANK_HOLDER_CONSISTENCY') {
    return 'Request clarification and updated supporting bank documentation for account holder discrepancy.';
  }
  if (check.check_name.startsWith('NAME_MATCH_')) {
    return 'Review company name variation across submitted form and supporting documents.';
  }
  if (check.check_name.startsWith('DUPLICATE_')) {
    return 'Investigate duplicate vendor identifier against existing supplier master record.';
  }
  if (check.check_name.startsWith('EXTRACTION_') || check.check_name.startsWith('LOW_CONFIDENCE_')) {
    return 'Perform manual document inspection due to unreadable or low-confidence AI extraction.';
  }
  return check.reason;
}

export function generateOnboardingDecision(
  validationChecks: ValidationCheckResult[],
  duplicates: DuplicateMatchDetail[],
  settings: BusinessRulesSettings
): DecisionOutput {
  const failedChecks = validationChecks.filter((c) => c.status === 'FAIL');
  const reviewChecks = validationChecks.filter((c) => c.status === 'NEEDS_REVIEW');
  const warningChecks = validationChecks.filter((c) => c.status === 'WARNING');

  const reasons: string[] = [];
  const requiredActions: string[] = [];

  // 1. Confirmed disqualifying condition under policy -> REJECTED
  if (duplicates.length > 0 && settings.duplicatePolicy === 'REJECT_CONFIRMED') {
    for (const dup of duplicates) {
      reasons.push(
        `Confirmed duplicate registration on ${dup.matchingIdentifier} (${dup.matchedValue}) matching ${dup.existingCompanyName} (${dup.existingVendorId}).`
      );
    }
    requiredActions.push(
      'Application disqualified under duplicate registration policy. Use the existing vendor record or escalate to compliance administrator.'
    );
    return {
      automated_decision: 'REJECTED',
      reasons,
      failed_checks: failedChecks.map((c) => c.check_name),
      warnings: warningChecks.map((c) => c.reason),
      required_actions: requiredActions,
      review_required: false,
      decided_at: new Date().toISOString(),
      ruleset_version: settings.version,
    };
  }

  // 2. Any failed checks, needs-review checks, or suspected duplicates under review policy -> PENDING
  const pendingIssues = [...failedChecks, ...reviewChecks];
  if (pendingIssues.length > 0 || (duplicates.length > 0 && settings.duplicatePolicy === 'PENDING_REVIEW')) {
    for (const issue of pendingIssues) {
      reasons.push(issue.reason);
      const action = mapCheckToAction(issue);
      if (!requiredActions.includes(action)) {
        requiredActions.push(action);
      }
    }
    if (duplicates.length > 0) {
      for (const dup of duplicates) {
        if (!reasons.includes(dup.reason)) {
          reasons.push(dup.reason);
        }
      }
    }

    return {
      automated_decision: 'PENDING',
      reasons,
      failed_checks: failedChecks.map((c) => c.check_name),
      warnings: warningChecks.map((c) => c.reason),
      required_actions:
        requiredActions.length > 0
          ? requiredActions
          : ['Human reviewer inspection required before final approval.'],
      review_required: true,
      decided_at: new Date().toISOString(),
      ruleset_version: settings.version,
    };
  }

  // 3. If autoApproveWhenAllPass is disabled, route to PENDING for mandatory sign-off
  if (!settings.autoApproveWhenAllPass) {
    return {
      automated_decision: 'PENDING',
      reasons: [
        'All automated validation checks passed; policy requires final human reviewer sign-off before activation.',
      ],
      failed_checks: [],
      warnings: warningChecks.map((c) => c.reason),
      required_actions: ['Complete final procurement reviewer approval in Verification Center.'],
      review_required: true,
      decided_at: new Date().toISOString(),
      ruleset_version: settings.version,
    };
  }

  // 4. All mandatory checks passed and no unresolved discrepancies -> APPROVED
  const passedSummary = validationChecks
    .filter((c) => c.status === 'PASS')
    .slice(0, 4)
    .map((c) => c.reason);

  return {
    automated_decision: 'APPROVED',
    reasons: [
      'All mandatory fields, required documents, tax formats, company name comparisons, banking proof checks, and duplicate scans passed.',
      ...passedSummary,
    ],
    failed_checks: [],
    warnings: warningChecks.map((c) => c.reason),
    required_actions: ['Proceed with vendor master activation and payment setup.'],
    review_required: false,
    decided_at: new Date().toISOString(),
    ruleset_version: settings.version,
  };
}
