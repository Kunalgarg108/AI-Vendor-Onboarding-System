# VendorFlow AI — Intelligent Vendor Onboarding & Verification Automation Platform

**VendorFlow AI** is an end-to-end procurement operations and vendor verification platform. It automates vendor registration intake, classifies and extracts structured fields from supporting PDF/image compliance documents using **Google Gemini AI**, enforces deterministic tax/banking/identity validation rules, generates explainable onboarding decisions (`APPROVED`, `PENDING`, `REJECTED`), supports **Human-in-the-Loop (HITL)** verification, and maintains a complete execution and audit trail.

---

## Table of Contents
- [Key Features](#key-features)
- [Tech Stack & Tools Used](#tech-stack--tools-used)
- [Architecture & Data Storage](#architecture--data-storage)
- [Project Structure](#project-structure)
- [Pages & Routes](#pages--routes)
- [11-Stage Verification Pipeline](#11-stage-verification-pipeline)
- [Deterministic Validation & Decision Rules](#deterministic-validation--decision-rules)
- [API Endpoints](#api-endpoints)
- [Local Setup & Running](#local-setup--running)
- [Testing](#testing)
- [Deploying to Render](#deploying-to-render)
- [Demo Scenarios](#demo-scenarios)
- [Known Limitations](#known-limitations)

---

## Key Features

- **5-Section Vendor Onboarding Form:** Collects Company, Contact, Country-conditional Tax (India PAN/GSTIN vs. Global Tax ID), Banking (Account Holder, Account Number, IFSC), and Supporting Documents (`.pdf`, `.jpg`, `.jpeg`, `.png` up to 10 MB each).
- **Gemini AI Classification & Structured OCR Extraction:** Uses server-side `@google/genai` with strict JSON schemas and `jsonrepair` fallback validation to classify uploaded documents and extract fields with per-field confidence scores.
- **Cross-Document Semantic Comparison:** Compares submitted registration fields against extracted document values to surface factual discrepancies.
- **Deterministic Compliance & Fraud-Risk Checks:**
  - Mandatory field & required document completeness (country-aware: India vs. Global)
  - Indian PAN (`^[A-Z]{5}[0-9]{4}[A-Z]$`), GSTIN (15-char + embedded PAN match), and IFSC (`^[A-Z]{4}0[A-Z0-9]{6}$`) syntax validation
  - Company name & bank account holder fuzzy matching using **normalized Token Sort Ratio (50%) + Levenshtein Similarity (50%)**
  - Duplicate vendor detection across PAN, GSTIN, and Company Registration Number
- **Live 11-Stage Workflow Execution Tracking:** Real-time Server-Sent Events (SSE) progress monitor with per-stage timing, outputs, and retry support.
- **Human-in-the-Loop Verification Center:** Side-by-side review queue where reviewers can inspect flagged checks, preview uploaded documents, override decisions (`Approve`, `Reject`, `Request Additional Information`), manually correct low-confidence extracted fields (preserving original AI output), and edit/copy auto-generated follow-up email drafts.
- **Immutable Audit Trail & Printable Reports:** Full chronological audit log with search, filtering, CSV/JSON export, and print-ready verification reports.

---

## Tech Stack & Tools Used

### Frontend
| Package / Technology | Purpose |
|---|---|
| **React 19** (`react`, `react-dom`) | Component-based UI |
| **TypeScript** (`~7.0`) | End-to-end type safety across client, server, and shared rules |
| **Vite 8** (`vite`, `@vitejs/plugin-react`) | Fast frontend bundler and dev middleware |
| **Tailwind CSS v4** (`tailwindcss`, `@tailwindcss/vite`) | Utility-first enterprise SaaS styling |
| **React Router v7** (`react-router-dom`) | Client-side routing across 9 pages/sub-views |
| **Recharts** (`recharts`) | Status distribution and daily submission charts |
| **Lucide React** (`lucide-react`) | UI iconography |
| **Motion** (`motion`) | Smooth UI transitions |

### Backend & AI
| Package / Technology | Purpose |
|---|---|
| **Node.js + Express 4** (`express`) | REST API server, SSE streaming, and static/Vite serving |
| **Google GenAI SDK** (`@google/genai`) | Server-side Gemini API calls for OCR & classification |
| **Multer** (`multer`) | Multipart `form-data` file uploads into memory buffers (max 10 MB, 10 files) |
| **jsonrepair** (`jsonrepair`) | Repairs slightly malformed LLM JSON outputs before schema validation |
| **dotenv** (`dotenv`) | Loads `.env` environment variables on server startup |
| **tsx** (`tsx`) | Runs TypeScript backend (`server.ts`) and unit tests (`node:test`) |

---

## Architecture & Data Storage

VendorFlow AI uses a unified Express + Vite architecture (`server.ts`) with **no external database**:

```text
Browser (React SPA)
 ├── AppContext (React state)
 ├── localStorage ("vendorflow_ai_state_v1")  <── JSON state sync across refreshes
 ├── IndexedDB ("vendorflow_documents_v1" / "document_blobs") <── Uploaded PDF/image files for preview
 │
 └── REST + Multipart Upload + SSE (/api/*)
       │
       ▼
Express Server (server.ts)
 ├── VendorRepository (server/repository.ts)  ── In-memory Maps/Arrays (vendors, executions, audits, settings, fileBuffers)
 ├── WorkflowEngine (server/workflowEngine.ts) ── Async 11-stage verification pipeline
 ├── Shared Rules (src/shared/*.ts)           ── Deterministic validation, fuzzy matching, decision engine
 └── Gemini Service (server/geminiService.ts) ── Classification, structured extraction, cross-doc comparison
```

1. **Server Memory (`server/repository.ts`):** Active runtime state (`vendors`, `executions`, `auditLogs`, `settings`, and raw Multer `fileBuffers`) is held in Node.js memory.
2. **Browser `localStorage` (`src/services/storageService.ts`):** After every mutation, `AppContext` saves a JSON snapshot under key `vendorflow_ai_state_v1`. On browser refresh, `AppContext` posts this snapshot to `POST /api/sync` to re-hydrate server memory if the backend restarted.
3. **Browser `IndexedDB` (`src/services/indexedDbService.ts`):** Raw uploaded images/PDFs are stored in `vendorflow_documents_v1` → `document_blobs` so document previews continue working across reloads.

---

## Project Structure

```text
├── .env.example                 # Environment variable template
├── index.html                   # HTML entry point & SEO metadata
├── metadata.json                # App metadata & capabilities
├── package.json                 # Dependencies and scripts
├── server.ts                    # Express server, API routes, Multer uploads, SSE, Vite/static serving
├── tsconfig.json                # TypeScript configuration
├── vite.config.ts               # Vite + Tailwind + asset copy configuration
├── server/
│   ├── geminiService.ts         # Gemini AI classification, extraction & cross-document comparison
│   ├── repository.ts            # In-memory store, stage metadata & initial 3 demo seeds
│   └── workflowEngine.ts        # 11-stage async verification pipeline orchestrator
└── src/
    ├── App.tsx                  # Route definitions
    ├── index.css                # Tailwind CSS v4 import & print/theme utilities
    ├── main.tsx                 # React mount point
    ├── assets/images/           # Generated UI assets
    ├── components/
    │   ├── DocumentPreviewModal.tsx  # PDF/Image/Synthetic SVG document viewer
    │   ├── Layout.tsx                # Sidebar, header, AI mode badge
    │   └── StatusBadge.tsx           # Status & decision badges
    ├── context/
    │   └── AppContext.tsx            # Global state & localStorage sync lifecycle
    ├── pages/
    │   ├── OverviewPage.tsx          # KPI cards, Recharts analytics, demo scenario runner
    │   ├── AllVendorsPage.tsx        # Searchable/filterable vendor directory
    │   ├── NewOnboardingPage.tsx     # Registration form & document uploader
    │   ├── WorkflowExecutionPage.tsx # Live 11-stage SSE pipeline monitor
    │   ├── VendorDetailPage.tsx      # 5-tab vendor dossier, manual corrections & email drafts
    │   ├── VerificationReportPage.tsx# Printable compliance verification report
    │   ├── VerificationCenterPage.tsx# Human review queue & decision override workspace
    │   ├── AuditLogsPage.tsx         # System & reviewer audit trail + CSV/JSON export
    │   └── SettingsPage.tsx          # Ruleset thresholds, mandatory fields & duplicate policies
    ├── services/
    │   ├── apiClient.ts              # Typed HTTP & XHR upload client
    │   ├── indexedDbService.ts       # Browser IndexedDB document blob store
    │   └── storageService.ts         # Browser localStorage state persistence
    └── shared/
        ├── decisionEngine.ts         # Deterministic APPROVED/PENDING/REJECTED engine
        ├── demoScenarios.ts          # 4 synthetic demo vendor scenarios + SVG specimen generator
        ├── emailDrafts.ts            # Follow-up email draft template generator
        ├── jsonParser.ts             # JSON repair, redaction & schema validators
        ├── rules.test.ts             # Unit tests (node:test)
        ├── types.ts                  # Shared domain types
        └── validation.ts             # Format regexes, normalization, fuzzy matching & duplicate checks
```

---

## Pages & Routes

| Route | Page Component | Purpose |
|---|---|---|
| `/` | `OverviewPage` | KPI overview, approval/submission charts, interactive Demo Scenario runner |
| `/onboarding` | `NewOnboardingPage` | 5-section vendor registration form + drag-and-drop file uploader |
| `/vendors` | `AllVendorsPage` | Filterable & paginated directory of all vendor submissions |
| `/vendors/:id` | `VendorDetailPage` | 5-tab dossier (Company/Banking, Documents & AI, Validation, Decisions/Email Draft, Audit) |
| `/vendors/:id/report` | `VerificationReportPage` | Printable / PDF-exportable verification summary report |
| `/reviews` | `VerificationCenterPage` | Human-in-the-loop review queue, manual field correction & decision actions |
| `/executions` & `/executions/:id` | `WorkflowExecutionPage` | Real-time 11-stage workflow timeline (SSE) with retry support |
| `/audit-logs` | `AuditLogsPage` | Full compliance audit log with search, type filter & CSV/JSON export |
| `/settings` | `SettingsPage` | Configurable matching thresholds, confidence cutoffs, mandatory rules & duplicate policy |

---

## 11-Stage Verification Pipeline

Every submission executes through the following stages in `server/workflowEngine.ts`:

1. **Submission Received** (`SUBMISSION_RECEIVED`) — Assigns `vendorId` and `submissionId`
2. **Document Upload Verification** (`DOCUMENT_UPLOAD_VERIFICATION`) — Validates MIME type & uploaded byte availability
3. **Document Classification** (`DOCUMENT_CLASSIFICATION`) — Classifies each file (`PAN_CARD`, `GST_CERTIFICATE`, `BANK_PROOF`, `INCORPORATION_CERT`, `OTHER`) via Gemini AI
4. **AI Information Extraction** (`AI_INFORMATION_EXTRACTION`) — Extracts structured fields & confidence scores per document type
5. **Mandatory Field Validation** (`MANDATORY_FIELD_VALIDATION`) — Verifies required registration fields and required document categories
6. **Tax ID Validation** (`TAX_ID_VALIDATION`) — Validates PAN/GSTIN formats, embedded PAN inside GSTIN, and extracted vs. submitted matches
7. **Company Name Comparison** (`COMPANY_NAME_COMPARISON`) — Computes normalized Token Sort Ratio + Levenshtein composite scores across PAN, GST, and Incorporation records
8. **Bank Detail Comparison** (`BANK_DETAIL_COMPARISON`) — Validates IFSC, compares account holder/number/bank name against Bank Proof, and runs optional Gemini cross-document check
9. **Duplicate Detection** (`DUPLICATE_DETECTION`) — Scans existing vendors for matching PAN, GSTIN, or Registration Number
10. **Decision Generation** (`DECISION_GENERATION`) — Evaluates checks against ruleset settings to produce `APPROVED`, `PENDING`, or `REJECTED`
11. **Report Persistence** (`REPORT_PERSISTENCE`) — Saves final report, generates follow-up email draft if `PENDING`, and writes audit events

---

## Deterministic Validation & Decision Rules

- **Company Name Normalization:** Lowercases text, converts `&` → `and`, strips punctuation, and expands suffixes (`pvt ltd` → `private limited`, `inc` → `incorporated`, `llp` → `limited liability partnership`, etc.).
- **Fuzzy Match Scoring:** `Composite Score = 0.5 × Token Sort Ratio + 0.5 × Levenshtein Similarity`
  - Default `>= 90%` → `STRONG_MATCH` (`PASS`)
  - Default `75% – 89.99%` → `NEEDS_REVIEW`
  - Default `< 75%` → `POTENTIAL_MISMATCH` (`NEEDS_REVIEW`)
- **Decision Precedence (`src/shared/decisionEngine.ts`):**
  1. Confirmed duplicate with `duplicatePolicy === 'REJECT_CONFIRMED'` → **`REJECTED`**
  2. Any `FAIL` or `NEEDS_REVIEW` check (or duplicate under `PENDING_REVIEW` policy) → **`PENDING`** (routes to Verification Center + drafts follow-up email)
  3. All checks passed & `autoApproveWhenAllPass === true` → **`APPROVED`** (otherwise **`PENDING`** for manual sign-off)

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health status, active AI mode (`REAL_AI` or `DEMO`), and model name |
| `POST` | `/api/sync` | Re-hydrates in-memory server state from client `localStorage` |
| `GET` | `/api/dashboard/stats` | Aggregated vendor counts, approval rate, avg processing time & chart series |
| `GET` | `/api/vendors` | Paginated vendor list with `search`, `status`, `country`, `dateFrom`, `dateTo` filters |
| `POST` | `/api/vendors` | Creates a new vendor registration (with 5-second duplicate double-click guard) |
| `GET` | `/api/vendors/:id` | Retrieves a single vendor record (with masked bank account number) |
| `PUT` | `/api/vendors/:id` | Updates vendor registration fields |
| `POST` | `/api/vendors/:id/documents` | Multipart upload (`documents[]`, `categories`, `documentIds`) up to 10 files × 10 MB |
| `POST` | `/api/vendors/:id/process` | Starts asynchronous 11-stage verification workflow (`202 Accepted`) |
| `POST` | `/api/vendors/:id/retry` | Retries workflow execution for a vendor |
| `GET` | `/api/executions` | Lists all workflow executions |
| `GET` | `/api/vendors/:id/execution` | Fetches execution snapshot by vendor ID or execution ID |
| `GET` | `/api/vendors/:id/execution/stream` | Server-Sent Events (SSE) stream for live execution progress |
| `GET` | `/api/vendors/:id/report` | Returns vendor, latest execution, and vendor-scoped audit logs |
| `GET` | `/api/reviews` | Lists vendors pending or previously reviewed in Verification Center |
| `POST` | `/api/vendors/:id/review` | Records `APPROVE`, `REJECT`, or `REQUEST_INFO` human review action |
| `POST` | `/api/vendors/:id/correct-extraction` | Saves manual extraction field correction (preserves original AI value) & re-validates |
| `POST` | `/api/vendors/:id/follow-up` | Saves or regenerates vendor follow-up email draft |
| `GET` | `/api/audit-logs` | Lists audit events (optionally filtered by `?vendorId=...`) |
| `GET` | `/api/demo/scenarios` | Lists the 4 built-in synthetic demo scenarios |
| `POST` | `/api/demo/run` | Runs a synthetic demo scenario through the workflow engine |
| `POST` | `/api/demo/reset` | Resets demo data back to the 3 initial seeded records (preserves real submissions) |
| `GET` | `/api/settings` | Fetches active business rules configuration |
| `PUT` | `/api/settings` | Updates ruleset thresholds, mandatory fields, and duplicate policies |

---

## Local Setup & Running

### Prerequisites
- **Node.js** `v20+` or `v22+` (recommended) and **npm**
- A **Google AI Studio Gemini API Key** (required for OCR on uploaded PDFs/images)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Create `.env` in the project root:
```env
GEMINI_API_KEY=your_google_ai_studio_api_key_here
PORT=3000
APP_URL=http://localhost:3000
```
- `GEMINI_API_KEY` *(Required for Real AI OCR)* — Obtain from [Google AI Studio](https://aistudio.google.com/).

### 3. Run in Development Mode
Runs both the Express API backend and Vite React frontend on port `3000`:
```bash
npm run dev
```
Open:
- **App URL:** `http://localhost:3000`
- **Backend Health Check:** `http://localhost:3000/api/health`

### 4. Production Build Locally
```bash
npm run build
NODE_ENV=production npx tsx server.ts
```

---

## Testing

Run TypeScript type checking and deterministic rule unit tests (`src/shared/rules.test.ts`):
```bash
# TypeScript check
npm run lint

# Unit tests (9 tests covering PAN/GSTIN/IFSC, fuzzy matching, duplicate detection & decision engine)
npx tsx --test src/shared/rules.test.ts
```
