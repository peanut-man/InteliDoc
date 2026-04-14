# InteliDoc

InteliDoc is a production-grade invoice ingestion and extraction platform. It combines a React client, an Express API with advanced validation, and a FastAPI extraction service to process uploaded PDFs into validated structured JSON with confidence scoring, version control, and comprehensive audit trails.

## Key Features

- **Dual-Mode Extraction**: LLM-based extraction with rule-based fallback for robustness
- **Advanced Validation**: Cross-field math validation, currency consistency checks, date sanity, and line-item accuracy
- **Confidence Scoring**: Weighted 0-100 scoring with detailed breakdown of factors affecting score
- **Version History & Rollback**: Complete extraction history per document with ability to roll back to prior versions
- **Reprocessing with Prompt Versions**: Reprocess documents with different prompts and compare results
- **Comprehensive Logging**: Winston-based structured logging with file and console transports
- **Retry Logic & Graceful Degradation**: 3-attempt retry with exponential backoff and fallback extraction
- **Modern React UI**: Drag-and-drop uploads, inline field editing, confidence visualization, validation highlighting
- **Operational Dashboard**: Recharts-based metrics dashboard with charts for status distribution and error analysis
- **Production-Ready**: Comprehensive error handling, process-level crash prevention, timeout management

## Architecture Overview

1. **Frontend** (React + Vite) enables batch PDF upload with drag-drop, inline field editing, and real-time confidence/validation display
2. **Backend** (Node.js + Express) orchestrates extraction, applies advanced validation, manages version history, and provides metrics aggregation
3. **AI Service** (Python + FastAPI) performs LLM-based extraction with strict JSON schema or delegates to rule-based fallback
4. **Database** (MongoDB) persists documents with full extraction lifecycle, version snapshots, and audit trails

### Component Layout

```text
frontend (React/Vite)
    |
    |-- Drag-drop upload, inline edits, confidence bars
    |-- Validation highlighting (red errors, amber warnings)
    |-- Dashboard with Recharts charts
    |
    | HTTP
    v
backend (Express API + orchestration) -----> MongoDB
    |                                          `-- Documents with version_history
    |                                          `-- Extraction snapshots
    |                                          `-- Validation metadata
    |-- Validation service (cross-field math)
    |-- Metrics aggregation (error distribution)
    |-- Winston logging (file + console)
    |-- Retry logic (max 3 attempts)
    |
    | HTTP + Retry loop with fallback
    v
Python AI service (FastAPI + extractor)
    |-- LLM extractor (strict JSON schema + few-shot)
    |-- Rule-based parser (fallback)
    |-- Normalizer (numbers, dates, currencies)
```

## Folder Structure

```text
InteliDoc/
├── backend/
│   ├── controllers/        # API request handlers
│   ├── middleware/         # Express middleware (error handling, etc.)
│   ├── models/             # Mongoose schemas (Document, Prompt)
│   ├── routes/             # API route definitions
│   ├── services/           # Business logic (validation, AI, extraction)
│   ├── utils/              # Utilities (logger, error classes)
│   ├── storage/            # PDF uploads (gitignored)
│   ├── logs/               # Winston logs (gitignored)
│   ├── app.js              # Express app setup
│   ├── server.js           # Server startup
│   ├── main.py             # FastAPI extractor service
│   ├── package.json
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/     # Reusable React components
│   │   ├── pages/          # Page components (Upload, Dashboard, Detail, List)
│   │   ├── services/       # API client (axios)
│   │   ├── assets/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── public/
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── .env.example
├── docs/
│   └── screenshots/        # UI screenshots
├── CONTRIBUTING.md
└── README.md
```

## How To Run Locally

### Prerequisites

- Node.js 18+ and npm
- Python 3.9+
- MongoDB (local or Atlas URI)
- OpenAI API key

### Environment Setup

Create local env files from examples:

**Backend (.env)**
```bash
cd backend
cp .env.example .env
```

Edit `backend/.env` with:
```env
MONGODB_URI=mongodb://localhost:27017/intelidoc
OPENAI_API_KEY=sk-...
AI_EXTRACTOR_URL=http://127.0.0.1:8000
PORT=5000
```

**Frontend (.env)**
```bash
cd frontend
cp .env.example .env
```

Edit `frontend/.env` with:
```env
VITE_API_BASE_URL=http://localhost:5000/api/v1
```

### 1. Start Backend API

```powershell
cd backend
npm install
npm run dev
```

Expected output:
```
[nodemon] starting `node server.js`
[info] MongoDB connected successfully
[info] Server running on port 5000
```

Production run: `npm start`

### 2. Start Python AI Service

```powershell
cd backend

# First time only: create virtual environment
python -m venv .venv
.venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt

# Run service
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Expected output:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
INFO:     Application startup complete
```

### 3. Start Frontend

```powershell
cd frontend
npm install
npm run dev
```

Expected output:
```
VITE v8.0.8 ready in 14ms
➜  Local:   http://localhost:5173/
```

### Service URLs

- **Frontend**: http://localhost:5173
- **Backend API**: http://localhost:5000/api/v1
- **AI Service**: http://localhost:8000
- **Health checks**: 
  - Backend: GET http://localhost:5000/health
  - AI Service: GET http://localhost:8000/health
  - Metrics: GET http://localhost:5000/api/v1/metrics

### 4. (Optional) Seed Initial Prompt

```powershell
cd backend
npm run seed:prompt:v1
```

This creates the default prompt version v1 (idempotent).

## API Endpoints Summary

Backend base: `/api/v1`

### Health & Metrics
- `GET /health` — Service health check
- `GET /metrics` — Dashboard metrics (status distribution, error analysis, KPIs)

### Document Management
- `POST /documents` — Upload single invoice PDF
  - Returns extracted data with confidence score and validation
  - Supports optional `prompt_version` parameter
- `POST /documents/multiple` — Batch upload multiple PDFs
  - Returns array of extraction results
  - Supports optional `prompt_version` parameter
- `GET /documents` — List all documents with pagination
- `GET /documents/:id` — Fetch single document with full version history and extraction snapshots
- `PATCH /documents/:id` — Update document (inline field save)
  - Body: `{ fieldName: value }`
  - Marks field as manually updated
- `DELETE /documents/:id` — Delete document and associated files
- `POST /documents/:id/reprocess` — Reprocess document with optional prompt version
  - Body: `{ prompt_version: "v2.0" }` (optional)
  - Returns new extraction with updated version_history entry
- `POST /documents/:id/rollback` — Restore prior extraction version
  - Body: `{ version: 1 }` — version number from version_history
  - Restores extraction_data and validation from extraction_history snapshot

### Prompt Management
- `GET /prompts` — Fetch available prompt versions
- `POST /prompts` — Create new prompt version (admin use)

### AI Service

AI service base: `/` (default: `http://localhost:8000`)

- `GET /health` — Service health check
- `POST /extract` — Extract invoice fields from PDF
  - Body: FormData with `file` (PDF binary)
  - Returns: `{ extracted_data, extraction_source: "llm|hybrid|fallback" }`

## Initial Seed Data

Seed default prompt version v1:

```powershell
cd backend
npm run seed:prompt:v1
```

The script is idempotent and only inserts v1 when it does not exist.

## Advanced Features

### Validation System

The validation service performs sophisticated multi-level checks:

1. **Field Presence** — Identifies missing critical fields (vendor, invoice number, date, currency, total)
2. **Cross-Field Math** — Validates `total_amount ≈ sum(line_items) + tax` (within ±1% tolerance for errors, ±5% for warnings)
3. **Currency Consistency** — Ensures all amount fields use the same currency code
4. **Date Sanity** — Rejects future invoice dates
5. **Line-Item Math** — Validates `line_total ≈ quantity × unit_price` for each line item

Validation results include:
- **Errors**: Critical issues that typically indicate data quality problems (red highlighting)
- **Warnings**: Minor inconsistencies that users should be aware of (amber highlighting)

### Confidence Scoring (0-100 Scale)

Confidence is calculated using a weighted formula:

```
base_score (30)
+ field_presence_score (0-55)
+ line_completeness_score (0-15)
+ extraction_source_adjustment (-12 to +3)
- missing_field_penalties (-20 per critical, -8 per non-critical)
- error_penalties (-12 per error, max -60)
- warning_penalties (-4 per warning, max -25)
- mismatch_penalties (-5 per mismatch)
= confidence_score (0-100)
```

The `confidence_breakdown` object in validation response shows all contributing factors for transparency.

### Extraction Methods

The system attempts extraction in this order:

1. **LLM Extraction** (FastAPI → OpenAI)
   - Strict JSON schema output format
   - Few-shot examples to prevent hallucination
   - Anti-hallucination rules in prompt
   - Success adds +3 to confidence adjustment

2. **Hybrid Extraction** (Fallback activated during LLM failure)
   - Rule-based parser with field alias mapping
   - Table and text-line detection
   - Heuristic line-item extraction
   - Confidence adjustment: -5

3. **Fallback Extraction** (Complete LLM failure)
   - Returns empty or previously-stored data
   - Confidence adjustment: -12
   - Allows system to continue without crashing

### Retry Logic & Reliability

Backend request handling includes:

- **Retry Strategy**: 3 attempts for transient failures (network, timeout, 5xx errors)
- **Exponential Backoff**: 1.2x multiplier between attempts (1.2s → 1.44s → 1.73s)
- **Timeout Protection**: 30-second configurable timeout per request
- **Graceful Degradation**: Falls back to manual extraction or cached data if AI service unavailable
- **Structured Logging**: Winston logger captures all retries, fallbacks, and errors with timestamps

### Version History & Rollback

Each document maintains complete extraction history:

- **version_history**: Lightweight entries recording version number, confidence, and timestamp
- **extraction_history**: Full snapshots of prior extractions (extracted_data, validation, processing_time)
- **Rollback API**: Restore any prior version atomically with audit trail
- **Reprocess API**: Extract with different prompt version and compare results

### Logging

Production logging uses Winston with:

- **Console Transport**: Colorized output for development
- **File Transport**: JSON-formatted logs to `/logs/error.log` and `/logs/combined.log`
- **Structured Output**: Includes timestamps, log level, module context, and metadata
- **Process-Level Handlers**: Captures unhandledRejection and uncaughtException to prevent silent failures

### UI Features

**React Frontend:**

- **Drag-and-Drop Upload**: Batch upload with visual feedback
- **File Deduplication**: Automatically merges duplicate files by name/size/timestamp
- **Inline Field Editing**: Save individual fields without full document reprocessing
- **Confidence Visualization**: Progress bar with color-coded bands (green ≥85%, amber ≥60%, red <60%)
- **Validation Highlighting**: Distinct colors for errors (red) vs warnings (amber)
- **Line-Item Table**: Grand totals footer with calculated sums
- **Status Badges**: Colored indicators for document processing status
- **Dashboard**: Recharts-based metrics with status distribution donut chart, error distribution bar chart, and KPI cards

## Sample JSON Output

### Document Extraction Response (Enhanced)

```json
{
  "success": true,
  "document_id": "6619fb71f4e90238f64f7f31",
  "prompt_version": "v2.0",
  "extraction_status": "completed",
  "data": {
    "status": "completed",
    "extracted_data": {
      "vendor_name": "Acme Supplies LLC",
      "invoice_number": "INV-2026-0041",
      "invoice_date": "2026-04-10",
      "currency": "USD",
      "total_amount": 1250,
      "tax_amount": 125,
      "line_items": [
        {
          "description": "Cloud Hosting",
          "quantity": 1,
          "unit_price": 1000,
          "line_total": 1000
        },
        {
          "description": "Support Services",
          "quantity": 1,
          "unit_price": 125,
          "line_total": 125
        }
      ]
    },
    "validation": {
      "prompt_version": "v2.0",
      "errors": [],
      "warnings": [
        "Line item total at index 0 does not match quantity × unit_price (1000 vs 1000)"
      ],
      "confidence_score": 92.5,
      "confidence_breakdown": {
        "base_score": 30,
        "field_presence_score": 55,
        "line_completeness_score": 15,
        "extraction_source_adjustment": 3,
        "missing_penalties": 0,
        "error_penalties": 0,
        "warning_penalties": 5,
        "mismatch_penalties": 5
      }
    },
    "extraction_source": "llm",
    "processing_time": 2.34
  }
}
```

### Version History (Document Document Detail)

Each document maintains a complete version history accessible at `/documents/:id`:

```json
{
  "_id": "6619fb71f4e90238f64f7f31",
  "status": "completed",
  "extracted_data": { ... },
  "validation": { ... },
  "confidence_score": 92.5,
  "active_prompt_version": "v2.0",
  "version_history": [
    {
      "version": 1,
      "confidence": 88.5,
      "recorded_at": "2026-04-13T10:22:15.123Z"
    },
    {
      "version": 2,
      "confidence": 92.5,
      "recorded_at": "2026-04-13T10:25:32.456Z"
    }
  ],
  "extraction_history": [
    {
      "version": 1,
      "confidence": 88.5,
      "extracted_data": { ... },
      "validation": { ... },
      "processing_time": 1.89,
      "recorded_at": "2026-04-13T10:22:15.123Z"
    }
  ]
}
```

### Metrics Response (Dashboard)

```json
{
  "success": true,
  "data": {
    "total_documents": 42,
    "completed_documents": 35,
    "failed_documents": 3,
    "processing_documents": 4,
    "avg_processing_time": 2.14,
    "success_rate": 83.33,
    "status_distribution": [
      { "name": "Completed", "value": 35 },
      { "name": "Failed", "value": 3 },
      { "name": "Processing", "value": 4 }
    ],
    "error_distribution": [
      { "name": "Line item mismatch", "value": 8 },
      { "name": "Currency inconsistency", "value": 5 },
      { "name": "Missing vendor name", "value": 3 }
    ]
  }
}
```

## Screenshots

### Upload Page

![Upload Page](docs/screenshots/upload-page.png)

### Dashboard

![Dashboard](docs/screenshots/dashboard.png)

### Document Detail

![Document Detail](docs/screenshots/document-detail.png)

## Troubleshooting

### Backend fails to start: "MONGODB_URI is not defined"

Ensure `.env` file is created in `backend/` directory with valid MongoDB connection string.

### AI Service shows "Address already in use"

Port 8000 is in use by another process. Either:
- Kill the existing process: `Get-Process | Where-Object Name -match python | Stop-Process -Force`
- Or use a different port: `--port 9000` and update `AI_EXTRACTOR_URL` in backend `.env`

### Dashboard shows "Network Error"

Verify:
1. Backend is running: `Invoke-WebRequest http://localhost:5000/health`
2. AI service is running: `Invoke-WebRequest http://localhost:8000/health`
3. Frontend has correct `VITE_API_BASE_URL` in `.env`
4. Browser console (F12) shows which specific request is failing

### Extraction returns empty data

Possible causes:
1. AI service is down → check if fallback extraction is happening (check logs)
2. OpenAI API rate limit → wait and retry
3. PDF is unreadable → check file type and content

Check logs:
```powershell
# Backend logs
Get-Content backend/logs/combined.log -Tail 50

# AI service logs visible in terminal
```

### Metrics not updating on dashboard

API returns 0 documents, but `/documents` shows results:

Verify:
1. Backend service restarted after metrics fix
2. Browser cache cleared (Ctrl+Shift+Delete)
3. Check browser console for errors

Restart backend:
```powershell
# Kill existing process
Get-Process node | Stop-Process -Force

# Restart
cd backend; npm run dev
```

## Linting

Backend:

```powershell
cd backend
npm run lint
```

Frontend:

```powershell
cd frontend
npm run lint
```

