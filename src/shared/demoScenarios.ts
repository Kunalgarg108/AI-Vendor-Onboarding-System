import type {
  DemoScenarioDefinition,
  DemoScenarioId,
  DocumentCategory,
  ExtractionResult,
  UploadedDocMeta,
  VendorRecord,
} from './types';

export const DEMO_SCENARIOS: DemoScenarioDefinition[] = [
  {
    id: 'SCENARIO_1_APPROVED',
    title: 'Scenario 1 — Normal Approved Vendor',
    subtitle: 'ABC Technologies Pvt Ltd',
    expectedDecision: 'APPROVED',
    companyName: 'ABC Technologies Pvt Ltd',
    highlights: [
      'Complete Indian registration form',
      'Valid PAN & GSTIN structure with matching embedded PAN',
      'All 4 supporting documents present',
      'Strong composite company & bank account holder match',
    ],
  },
  {
    id: 'SCENARIO_2_MISSING_DOC',
    title: 'Scenario 2 — Missing Required Document',
    subtitle: 'XYZ Solutions Pvt Ltd',
    expectedDecision: 'PENDING',
    companyName: 'XYZ Solutions Pvt Ltd',
    highlights: [
      'Complete registration form submitted',
      'PAN, Bank Proof, and Incorporation Certificate provided',
      'GST Registration Certificate missing',
      'Generates automated follow-up email draft',
    ],
  },
  {
    id: 'SCENARIO_3_BANK_MISMATCH',
    title: 'Scenario 3 — Bank Account Holder Mismatch',
    subtitle: 'TechNova Solutions Pvt Ltd',
    expectedDecision: 'PENDING',
    companyName: 'TechNova Solutions Pvt Ltd',
    highlights: [
      'All 4 supporting documents uploaded',
      'Submitted bank account holder differs from extracted bank proof',
      'Routed to Human-in-the-Loop review (never auto-marked fraud)',
      'Shows full Token Sort & Levenshtein breakdown',
    ],
  },
  {
    id: 'SCENARIO_4_DUPLICATE',
    title: 'Scenario 4 — Duplicate Registration',
    subtitle: 'Apex Digital Systems Pvt Ltd (Duplicate PAN/GSTIN)',
    expectedDecision: 'REJECTED',
    companyName: 'Apex Digital Systems Pvt Ltd',
    highlights: [
      'Uses PAN & GSTIN already registered to ABC Technologies Pvt Ltd',
      'Exact identifier duplicate detector flags existing vendor record',
      'Applies configured duplicate policy (REJECTED or PENDING)',
    ],
  },
];

export interface SyntheticScenarioSeed {
  vendorInput: Omit<
    VendorRecord,
    | 'validationChecks'
    | 'nameComparisons'
    | 'duplicates'
    | 'originalDecision'
    | 'currentStatus'
    | 'reviewHistory'
    | 'followUpDrafts'
    | 'latestExecutionId'
  >;
  syntheticExtractions: ExtractionResult[];
}

export function buildSyntheticScenarioInput(
  scenarioId: DemoScenarioId,
  ids: { vendorId: string; submissionId: string; nowIso: string }
): SyntheticScenarioSeed {
  const { vendorId, submissionId, nowIso } = ids;

  if (scenarioId === 'SCENARIO_1_APPROVED') {
    const docs: UploadedDocMeta[] = [
      {
        id: `${vendorId}-DOC-PAN`,
        vendorId,
        fileName: 'ABC_Technologies_PAN_Card.svg',
        mimeType: 'image/svg+xml',
        fileSize: 18420,
        selectedCategory: 'PAN_CARD',
        classifiedCategory: 'PAN_CARD',
        classificationConfidence: 0.99,
        classificationReasoning: 'Synthetic Demo: Indian Income Tax PAN card layout detected.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'PAN_CARD',
      },
      {
        id: `${vendorId}-DOC-GST`,
        vendorId,
        fileName: 'ABC_Technologies_GST_Certificate.svg',
        mimeType: 'image/svg+xml',
        fileSize: 22150,
        selectedCategory: 'GST_CERTIFICATE',
        classifiedCategory: 'GST_CERTIFICATE',
        classificationConfidence: 0.98,
        classificationReasoning: 'Synthetic Demo: Form GST REG-06 registration certificate detected.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'GST_CERTIFICATE',
      },
      {
        id: `${vendorId}-DOC-BANK`,
        vendorId,
        fileName: 'ABC_Technologies_Cancelled_Cheque.svg',
        mimeType: 'image/svg+xml',
        fileSize: 19300,
        selectedCategory: 'BANK_PROOF',
        classifiedCategory: 'BANK_PROOF',
        classificationConfidence: 0.97,
        classificationReasoning: 'Synthetic Demo: Cancelled cheque with IFSC and account holder detected.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'BANK_PROOF',
      },
      {
        id: `${vendorId}-DOC-INC`,
        vendorId,
        fileName: 'ABC_Technologies_COI.svg',
        mimeType: 'image/svg+xml',
        fileSize: 21040,
        selectedCategory: 'INCORPORATION_CERT',
        classifiedCategory: 'INCORPORATION_CERT',
        classificationConfidence: 0.98,
        classificationReasoning: 'Synthetic Demo: Certificate of Incorporation detected.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'INCORPORATION_CERT',
      },
    ];

    const extractions: ExtractionResult[] = [
      {
        documentId: docs[0].id,
        sourceDocument: docs[0].fileName,
        documentType: 'PAN_CARD',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          pan_number: { value: 'AAACA1234B', confidence: 0.98 },
          holder_name: { value: 'ABC TECHNOLOGIES PRIVATE LIMITED', confidence: 0.96 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[1].id,
        sourceDocument: docs[1].fileName,
        documentType: 'GST_CERTIFICATE',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          gstin: { value: '29AAACA1234B1Z5', confidence: 0.97 },
          legal_business_name: { value: 'ABC TECHNOLOGIES PRIVATE LIMITED', confidence: 0.96 },
          registered_address: {
            value: '42 Outer Ring Road, Bellandur, Bengaluru, Karnataka 560103',
            confidence: 0.92,
          },
          registration_status: { value: 'Active (per synthetic document text)', confidence: 0.91 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[2].id,
        sourceDocument: docs[2].fileName,
        documentType: 'BANK_PROOF',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          account_holder_name: { value: 'ABC TECHNOLOGIES PVT LTD', confidence: 0.95 },
          bank_name: { value: 'HDFC Bank', confidence: 0.97 },
          account_number: { value: '50200048192044', confidence: 0.96 },
          ifsc_code: { value: 'HDFC0001245', confidence: 0.97 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[3].id,
        sourceDocument: docs[3].fileName,
        documentType: 'INCORPORATION_CERT',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          registered_company_name: { value: 'ABC Technologies Private Limited', confidence: 0.97 },
          registration_number: { value: 'U72900KA2019PTC128491', confidence: 0.96 },
          incorporation_date: { value: '2019-06-14', confidence: 0.94 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
    ];

    return {
      vendorInput: {
        vendorId,
        submissionId,
        isDemo: true,
        demoScenarioId: scenarioId,
        processingMode: 'DEMO',
        createdAt: nowIso,
        updatedAt: nowIso,
        company: {
          legalName: 'ABC Technologies Pvt Ltd',
          tradingName: 'ABC Tech',
          registrationNumber: 'U72900KA2019PTC128491',
          country: 'India',
          businessAddress: '42 Outer Ring Road, Bellandur, Bengaluru, Karnataka 560103',
          industry: 'Enterprise Software & Cloud Services',
          website: 'https://abctech.example.com',
        },
        contact: {
          fullName: 'Rohan Mehta',
          designation: 'VP Finance',
          email: 'rohan.mehta@abctech.example.com',
          phone: '+91 80 4120 9900',
        },
        tax: {
          taxCountry: 'India',
          pan: 'AAACA1234B',
          gstin: '29AAACA1234B1Z5',
        },
        banking: {
          bankName: 'HDFC Bank',
          accountHolderName: 'ABC Technologies Pvt Ltd',
          accountNumber: '50200048192044',
          ifscCode: 'HDFC0001245',
          bankCountry: 'India',
        },
        documents: docs,
        extractions,
      },
      syntheticExtractions: extractions,
    };
  }

  if (scenarioId === 'SCENARIO_2_MISSING_DOC') {
    const docs: UploadedDocMeta[] = [
      {
        id: `${vendorId}-DOC-PAN`,
        vendorId,
        fileName: 'XYZ_Solutions_PAN_Card.svg',
        mimeType: 'image/svg+xml',
        fileSize: 17120,
        selectedCategory: 'PAN_CARD',
        classifiedCategory: 'PAN_CARD',
        classificationConfidence: 0.97,
        classificationReasoning: 'Synthetic Demo: PAN card document.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'PAN_CARD',
      },
      {
        id: `${vendorId}-DOC-BANK`,
        vendorId,
        fileName: 'XYZ_Solutions_Bank_Proof.svg',
        mimeType: 'image/svg+xml',
        fileSize: 18540,
        selectedCategory: 'BANK_PROOF',
        classifiedCategory: 'BANK_PROOF',
        classificationConfidence: 0.96,
        classificationReasoning: 'Synthetic Demo: Bank cheque proof.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'BANK_PROOF',
      },
      {
        id: `${vendorId}-DOC-INC`,
        vendorId,
        fileName: 'XYZ_Solutions_Incorporation.svg',
        mimeType: 'image/svg+xml',
        fileSize: 20100,
        selectedCategory: 'INCORPORATION_CERT',
        classifiedCategory: 'INCORPORATION_CERT',
        classificationConfidence: 0.97,
        classificationReasoning: 'Synthetic Demo: Certificate of Incorporation.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'INCORPORATION_CERT',
      },
    ];

    const extractions: ExtractionResult[] = [
      {
        documentId: docs[0].id,
        sourceDocument: docs[0].fileName,
        documentType: 'PAN_CARD',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          pan_number: { value: 'AABCX5678K', confidence: 0.97 },
          holder_name: { value: 'XYZ SOLUTIONS PRIVATE LIMITED', confidence: 0.95 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[1].id,
        sourceDocument: docs[1].fileName,
        documentType: 'BANK_PROOF',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          account_holder_name: { value: 'XYZ SOLUTIONS PVT LTD', confidence: 0.95 },
          bank_name: { value: 'ICICI Bank', confidence: 0.96 },
          account_number: { value: '004205009182', confidence: 0.95 },
          ifsc_code: { value: 'ICIC0000042', confidence: 0.96 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[2].id,
        sourceDocument: docs[2].fileName,
        documentType: 'INCORPORATION_CERT',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          registered_company_name: { value: 'XYZ Solutions Private Limited', confidence: 0.96 },
          registration_number: { value: 'U74999MH2020PTC341209', confidence: 0.95 },
          incorporation_date: { value: '2020-02-11', confidence: 0.93 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
    ];

    return {
      vendorInput: {
        vendorId,
        submissionId,
        isDemo: true,
        demoScenarioId: scenarioId,
        processingMode: 'DEMO',
        createdAt: nowIso,
        updatedAt: nowIso,
        company: {
          legalName: 'XYZ Solutions Pvt Ltd',
          tradingName: 'XYZ Logistics',
          registrationNumber: 'U74999MH2020PTC341209',
          country: 'India',
          businessAddress: 'Bandra Kurla Complex, Tower 3, Mumbai, Maharashtra 400051',
          industry: 'Supply Chain & Logistics',
          website: 'https://xyzsolutions.example.com',
        },
        contact: {
          fullName: 'Ananya Deshmukh',
          designation: 'Head of Operations',
          email: 'ananya.d@xyzsolutions.example.com',
          phone: '+91 22 6610 4422',
        },
        tax: {
          taxCountry: 'India',
          pan: 'AABCX5678K',
          gstin: '27AABCX5678K1Z2',
        },
        banking: {
          bankName: 'ICICI Bank',
          accountHolderName: 'XYZ Solutions Pvt Ltd',
          accountNumber: '004205009182',
          ifscCode: 'ICIC0000042',
          bankCountry: 'India',
        },
        documents: docs,
        extractions,
      },
      syntheticExtractions: extractions,
    };
  }

  if (scenarioId === 'SCENARIO_3_BANK_MISMATCH') {
    const docs: UploadedDocMeta[] = [
      {
        id: `${vendorId}-DOC-PAN`,
        vendorId,
        fileName: 'TechNova_PAN_Card.svg',
        mimeType: 'image/svg+xml',
        fileSize: 17800,
        selectedCategory: 'PAN_CARD',
        classifiedCategory: 'PAN_CARD',
        classificationConfidence: 0.98,
        classificationReasoning: 'Synthetic Demo: PAN card document.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'PAN_CARD',
      },
      {
        id: `${vendorId}-DOC-GST`,
        vendorId,
        fileName: 'TechNova_GST_Certificate.svg',
        mimeType: 'image/svg+xml',
        fileSize: 21500,
        selectedCategory: 'GST_CERTIFICATE',
        classifiedCategory: 'GST_CERTIFICATE',
        classificationConfidence: 0.97,
        classificationReasoning: 'Synthetic Demo: GST certificate.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'GST_CERTIFICATE',
      },
      {
        id: `${vendorId}-DOC-BANK`,
        vendorId,
        fileName: 'TechNova_Cancelled_Cheque.svg',
        mimeType: 'image/svg+xml',
        fileSize: 18900,
        selectedCategory: 'BANK_PROOF',
        classifiedCategory: 'BANK_PROOF',
        classificationConfidence: 0.96,
        classificationReasoning: 'Synthetic Demo: Bank cheque proof.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'BANK_PROOF',
      },
      {
        id: `${vendorId}-DOC-INC`,
        vendorId,
        fileName: 'TechNova_COI.svg',
        mimeType: 'image/svg+xml',
        fileSize: 19900,
        selectedCategory: 'INCORPORATION_CERT',
        classifiedCategory: 'INCORPORATION_CERT',
        classificationConfidence: 0.98,
        classificationReasoning: 'Synthetic Demo: Certificate of Incorporation.',
        uploadedAt: nowIso,
        isDemoSynthetic: true,
        syntheticType: 'INCORPORATION_CERT',
      },
    ];

    const extractions: ExtractionResult[] = [
      {
        documentId: docs[0].id,
        sourceDocument: docs[0].fileName,
        documentType: 'PAN_CARD',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          pan_number: { value: 'AABCT9012M', confidence: 0.98 },
          holder_name: { value: 'TECHNOVA SOLUTIONS PRIVATE LIMITED', confidence: 0.96 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[1].id,
        sourceDocument: docs[1].fileName,
        documentType: 'GST_CERTIFICATE',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          gstin: { value: '33AABCT9012M1Z8', confidence: 0.97 },
          legal_business_name: { value: 'TECHNOVA SOLUTIONS PRIVATE LIMITED', confidence: 0.95 },
          registered_address: { value: 'TIDEL Park, Taramani, Chennai, Tamil Nadu 600113', confidence: 0.91 },
          registration_status: { value: 'Active (per synthetic document text)', confidence: 0.9 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[2].id,
        sourceDocument: docs[2].fileName,
        documentType: 'BANK_PROOF',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          account_holder_name: { value: 'NOVA ENTERPRISE TRADING CO', confidence: 0.93 },
          bank_name: { value: 'Axis Bank', confidence: 0.96 },
          account_number: { value: '919020038817220', confidence: 0.95 },
          ifsc_code: { value: 'UTIB0000421', confidence: 0.96 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
      {
        documentId: docs[3].id,
        sourceDocument: docs[3].fileName,
        documentType: 'INCORPORATION_CERT',
        extractionStatus: 'SUCCESS',
        isDemoData: true,
        modelUsed: 'synthetic-demo-dataset',
        extractedFields: {
          registered_company_name: { value: 'TechNova Solutions Private Limited', confidence: 0.96 },
          registration_number: { value: 'U72200TN2021PTC145670', confidence: 0.95 },
          incorporation_date: { value: '2021-08-22', confidence: 0.92 },
        },
        missingFields: [],
        warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
      },
    ];

    return {
      vendorInput: {
        vendorId,
        submissionId,
        isDemo: true,
        demoScenarioId: scenarioId,
        processingMode: 'DEMO',
        createdAt: nowIso,
        updatedAt: nowIso,
        company: {
          legalName: 'TechNova Solutions Pvt Ltd',
          tradingName: 'TechNova',
          registrationNumber: 'U72200TN2021PTC145670',
          country: 'India',
          businessAddress: 'TIDEL Park, Taramani, Chennai, Tamil Nadu 600113',
          industry: 'IT Infrastructure & Security',
          website: 'https://technova.example.com',
        },
        contact: {
          fullName: 'Karthik Subramanian',
          designation: 'Finance Controller',
          email: 'karthik.s@technova.example.com',
          phone: '+91 44 2254 8810',
        },
        tax: {
          taxCountry: 'India',
          pan: 'AABCT9012M',
          gstin: '33AABCT9012M1Z8',
        },
        banking: {
          bankName: 'Axis Bank',
          accountHolderName: 'TechNova Solutions Pvt Ltd',
          accountNumber: '919020038817220',
          ifscCode: 'UTIB0000421',
          bankCountry: 'India',
        },
        documents: docs,
        extractions,
      },
      syntheticExtractions: extractions,
    };
  }

  // SCENARIO_4_DUPLICATE — shares PAN & GSTIN with ABC Technologies Pvt Ltd
  const docs: UploadedDocMeta[] = [
    {
      id: `${vendorId}-DOC-PAN`,
      vendorId,
      fileName: 'Apex_Digital_PAN_Card.svg',
      mimeType: 'image/svg+xml',
      fileSize: 17400,
      selectedCategory: 'PAN_CARD',
      classifiedCategory: 'PAN_CARD',
      classificationConfidence: 0.98,
      classificationReasoning: 'Synthetic Demo: PAN card document.',
      uploadedAt: nowIso,
      isDemoSynthetic: true,
      syntheticType: 'PAN_CARD',
    },
    {
      id: `${vendorId}-DOC-GST`,
      vendorId,
      fileName: 'Apex_Digital_GST_Cert.svg',
      mimeType: 'image/svg+xml',
      fileSize: 20800,
      selectedCategory: 'GST_CERTIFICATE',
      classifiedCategory: 'GST_CERTIFICATE',
      classificationConfidence: 0.97,
      classificationReasoning: 'Synthetic Demo: GST certificate.',
      uploadedAt: nowIso,
      isDemoSynthetic: true,
      syntheticType: 'GST_CERTIFICATE',
    },
    {
      id: `${vendorId}-DOC-BANK`,
      vendorId,
      fileName: 'Apex_Digital_Bank_Proof.svg',
      mimeType: 'image/svg+xml',
      fileSize: 18100,
      selectedCategory: 'BANK_PROOF',
      classifiedCategory: 'BANK_PROOF',
      classificationConfidence: 0.96,
      classificationReasoning: 'Synthetic Demo: Bank cheque proof.',
      uploadedAt: nowIso,
      isDemoSynthetic: true,
      syntheticType: 'BANK_PROOF',
    },
    {
      id: `${vendorId}-DOC-INC`,
      vendorId,
      fileName: 'Apex_Digital_COI.svg',
      mimeType: 'image/svg+xml',
      fileSize: 19600,
      selectedCategory: 'INCORPORATION_CERT',
      classifiedCategory: 'INCORPORATION_CERT',
      classificationConfidence: 0.97,
      classificationReasoning: 'Synthetic Demo: Certificate of Incorporation.',
      uploadedAt: nowIso,
      isDemoSynthetic: true,
      syntheticType: 'INCORPORATION_CERT',
    },
  ];

  const extractions: ExtractionResult[] = [
    {
      documentId: docs[0].id,
      sourceDocument: docs[0].fileName,
      documentType: 'PAN_CARD',
      extractionStatus: 'SUCCESS',
      isDemoData: true,
      modelUsed: 'synthetic-demo-dataset',
      extractedFields: {
        pan_number: { value: 'AAACA1234B', confidence: 0.98 },
        holder_name: { value: 'APEX DIGITAL SYSTEMS PRIVATE LIMITED', confidence: 0.95 },
      },
      missingFields: [],
      warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
    },
    {
      documentId: docs[1].id,
      sourceDocument: docs[1].fileName,
      documentType: 'GST_CERTIFICATE',
      extractionStatus: 'SUCCESS',
      isDemoData: true,
      modelUsed: 'synthetic-demo-dataset',
      extractedFields: {
        gstin: { value: '29AAACA1234B1Z5', confidence: 0.97 },
        legal_business_name: { value: 'APEX DIGITAL SYSTEMS PRIVATE LIMITED', confidence: 0.95 },
        registered_address: { value: 'HSR Layout Sector 2, Bengaluru, Karnataka 560102', confidence: 0.9 },
      },
      missingFields: [],
      warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
    },
    {
      documentId: docs[2].id,
      sourceDocument: docs[2].fileName,
      documentType: 'BANK_PROOF',
      extractionStatus: 'SUCCESS',
      isDemoData: true,
      modelUsed: 'synthetic-demo-dataset',
      extractedFields: {
        account_holder_name: { value: 'APEX DIGITAL SYSTEMS PVT LTD', confidence: 0.95 },
        bank_name: { value: 'Kotak Mahindra Bank', confidence: 0.96 },
        account_number: { value: '331209841220', confidence: 0.95 },
        ifsc_code: { value: 'KKBK0000421', confidence: 0.96 },
      },
      missingFields: [],
      warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
    },
    {
      documentId: docs[3].id,
      sourceDocument: docs[3].fileName,
      documentType: 'INCORPORATION_CERT',
      extractionStatus: 'SUCCESS',
      isDemoData: true,
      modelUsed: 'synthetic-demo-dataset',
      extractedFields: {
        registered_company_name: { value: 'Apex Digital Systems Private Limited', confidence: 0.96 },
        registration_number: { value: 'U72900KA2023PTC179012', confidence: 0.95 },
        incorporation_date: { value: '2023-03-10', confidence: 0.93 },
      },
      missingFields: [],
      warnings: ['Demo Mode: Synthetic extraction payload (not live Gemini OCR).'],
    },
  ];

  return {
    vendorInput: {
      vendorId,
      submissionId,
      isDemo: true,
      demoScenarioId: scenarioId,
      processingMode: 'DEMO',
      createdAt: nowIso,
      updatedAt: nowIso,
      company: {
        legalName: 'Apex Digital Systems Pvt Ltd',
        tradingName: 'Apex Digital',
        registrationNumber: 'U72900KA2023PTC179012',
        country: 'India',
        businessAddress: 'HSR Layout Sector 2, Bengaluru, Karnataka 560102',
        industry: 'Digital Procurement Consulting',
        website: 'https://apexdigital.example.com',
      },
      contact: {
        fullName: 'Vikram Nair',
        designation: 'Managing Director',
        email: 'vikram@apexdigital.example.com',
        phone: '+91 80 3981 1120',
      },
      tax: {
        taxCountry: 'India',
        pan: 'AAACA1234B',
        gstin: '29AAACA1234B1Z5',
      },
      banking: {
        bankName: 'Kotak Mahindra Bank',
        accountHolderName: 'Apex Digital Systems Pvt Ltd',
        accountNumber: '331209841220',
        ifscCode: 'KKBK0000421',
        bankCountry: 'India',
      },
      documents: docs,
      extractions,
    },
    syntheticExtractions: extractions,
  };
}

export function generateSyntheticDocumentSvg(
  doc: UploadedDocMeta,
  vendor: VendorRecord
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const category = doc.classifiedCategory || doc.selectedCategory;
  let title = 'SUPPORTING COMPLIANCE DOCUMENT';
  let rows: [string, string][] = [];

  if (category === 'PAN_CARD') {
    title = 'SYNTHETIC PAN RECORD (DEMO SPECIMEN)';
    rows = [
      ['Permanent Account Number', vendor.tax.pan || 'N/A'],
      ['Entity Name', vendor.company.legalName.toUpperCase()],
      ['Tax Jurisdiction', vendor.tax.taxCountry || 'India'],
    ];
  } else if (category === 'GST_CERTIFICATE') {
    title = 'SYNTHETIC FORM GST REG-06 (DEMO SPECIMEN)';
    rows = [
      ['GSTIN', vendor.tax.gstin || 'N/A'],
      ['Legal Business Name', vendor.company.legalName.toUpperCase()],
      ['Registered Address', vendor.company.businessAddress],
      ['Status Note', 'Synthetic demo specimen only'],
    ];
  } else if (category === 'BANK_PROOF') {
    title = 'SYNTHETIC CANCELLED CHEQUE / BANK PROOF';
    const ext = vendor.extractions.find((e) => e.documentType === 'BANK_PROOF');
    const holder = ext?.extractedFields.account_holder_name?.value || vendor.banking.accountHolderName;
    rows = [
      ['Payee / Account Holder', holder],
      ['Bank Name', vendor.banking.bankName],
      ['Account Number', `•••• ${vendor.banking.accountNumber.slice(-4)}`],
      ['IFSC Code', vendor.banking.ifscCode || 'N/A'],
    ];
  } else {
    title = 'SYNTHETIC CERTIFICATE OF INCORPORATION';
    rows = [
      ['Registered Company Name', vendor.company.legalName],
      ['Registration / CIN', vendor.company.registrationNumber],
      ['Country', vendor.company.country],
      ['Industry', vendor.company.industry],
    ];
  }

  const lines = rows
    .map(
      ([k, v], i) => `
      <text x="48" y="${155 + i * 58}" font-family="sans-serif" font-size="12" fill="#64748b">${esc(k)}</text>
      <text x="48" y="${178 + i * 58}" font-family="monospace" font-size="16" font-weight="600" fill="#0f172a">${esc(v.slice(0, 56))}</text>
      <line x1="48" y1="${194 + i * 58}" x2="672" y2="${194 + i * 58}" stroke="#e2e8f0" stroke-width="1"/>
    `
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="460" viewBox="0 0 720 460">
    <rect width="720" height="460" fill="#f8fafc"/>
    <rect x="24" y="24" width="672" height="412" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
    <rect x="24" y="24" width="672" height="64" rx="12" fill="#0f172a"/>
    <rect x="24" y="72" width="672" height="16" fill="#0f172a"/>
    <text x="48" y="62" font-family="sans-serif" font-size="16" font-weight="700" fill="#ffffff">${esc(title)}</text>
    <text x="48" y="114" font-family="monospace" font-size="12" fill="#2563eb">VENDORFLOW AI · SYNTHETIC DEMO ARTIFACT · ${esc(vendor.submissionId)}</text>
    ${lines}
    <text x="48" y="410" font-family="sans-serif" font-size="11" fill="#94a3b8">For demonstration and testing only. Not an official government or banking document.</text>
  </svg>`;
}
