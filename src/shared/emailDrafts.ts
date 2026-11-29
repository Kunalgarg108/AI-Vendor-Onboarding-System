import type { FollowUpDraft, VendorRecord } from './types';

export function buildFollowUpEmailDraft(
  vendor: VendorRecord,
  customOptions?: {
    missingDocuments?: string[];
    incorrectFields?: string[];
    requiredCorrections?: string[];
    customNote?: string;
  }
): FollowUpDraft {
  const missingDocs =
    customOptions?.missingDocuments ??
    vendor.validationChecks
      .filter((c) => c.category === 'DOCUMENT' && c.status !== 'PASS')
      .map((c) => c.check_name.replace('REQUIRED_DOCUMENT_', '').replace(/_/g, ' '));

  const incorrectFields =
    customOptions?.incorrectFields ??
    vendor.validationChecks
      .filter((c) => (c.category === 'TAX' || c.category === 'MANDATORY') && c.status !== 'PASS')
      .map((c) => c.reason);

  const requiredCorrections =
    customOptions?.requiredCorrections ??
    (vendor.originalDecision?.required_actions || []);

  const items: string[] = [];
  for (const doc of missingDocs) {
    items.push(`${doc} is missing or unreadable.`);
  }
  for (const field of incorrectFields) {
    if (!items.includes(field)) items.push(field);
  }
  for (const corr of requiredCorrections) {
    if (!items.includes(corr)) items.push(corr);
  }
  if (customOptions?.customNote) {
    items.push(customOptions.customNote);
  }

  if (items.length === 0) {
    items.push('Supporting verification details require clarification before onboarding approval.');
  }

  const numberedList = items.map((line, idx) => `${idx + 1}. ${line}`).join('\n');

  const subject = `Additional Information Required — Vendor Onboarding (${vendor.company.legalName} · ${vendor.submissionId})`;
  const body = [
    `Dear ${vendor.contact.fullName || 'Vendor Partner'},`,
    '',
    `We have reviewed your vendor onboarding submission for ${vendor.company.legalName} (Submission ID: ${vendor.submissionId}).`,
    '',
    'The following information requires your attention:',
    '',
    numberedList,
    '',
    'Please reply with the requested documents or corrected details so we can continue your onboarding verification.',
    '',
    'Regards,',
    'VendorFlow Procurement Compliance Team',
  ].join('\n');

  return {
    id: `DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    subject,
    body,
    missingDocuments: missingDocs,
    incorrectFields,
    requiredCorrections,
    generatedAt: new Date().toISOString(),
  };
}
