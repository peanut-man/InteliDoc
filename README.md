# InteliDoc

InteliDoc is an invoice ingestion and extraction platform for take-home evaluation. It combines a React client, an Express API, and a FastAPI extraction service to process uploaded PDFs into validated structured JSON.

## Architecture Overview

1. Frontend (React + Vite) uploads one or more invoice PDFs.
2. Backend (Node.js + Express) stores files, orchestrates extraction, validates results, and persists document records.
3. AI Service (Python + FastAPI) extracts invoice fields from document content.
4. MongoDB stores documents, prompt versions, and processing metadata.

### Component Layout

```text
frontend (React/Vite)
    |
    | HTTP
    v
backend (Express API + orchestration) -----> MongoDB
    |
    | HTTP (AI_EXTRACTOR_URL)
    v
Python AI service (FastAPI + extractor)
```

## Folder Structure

```text
InteliDoc/
|- backend/
|  |- controllers/
|  |- middleware/
|  |- models/
|  |- routes/
|  |- scripts/
|  |- services/
|  |- storage/              # ignored uploads; contains .gitkeep only
|  |- utils/
|  |- app.js
|  |- server.js
|  |- main.py
|  |- package.json
|  `- requirements.txt
|- frontend/
|  |- src/
|  |- public/
|  `- package.json
|- CONTRIBUTING.md
`- README.md
```

## Environment Configuration

Environment templates are committed; real secrets are not.

- backend/.env.example
- frontend/.env.example

Create local env files from examples before running:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Required variables used by the project:

```env
MONGODB_URI=
OPENAI_API_KEY=
AI_EXTRACTOR_URL=
VITE_API_BASE_URL=
```

## How To Run Locally

### 1. Start Backend API

```powershell
cd backend
npm install
npm run dev
```

Production backend run:

```powershell
npm start
```

### 2. Start Python AI Service

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### 3. Start Frontend

```powershell
cd frontend
npm install
npm run dev
```

Default local URLs:

- Frontend: http://localhost:5173
- Backend: http://localhost:5000
- Backend API: http://localhost:5000/api/v1
- AI service: http://localhost:8000

## API Endpoints Summary

Backend base: /api/v1

- GET /health
- POST /documents
- POST /documents/multiple
- GET /documents
- GET /documents/:id
- PATCH /documents/:id
- DELETE /documents/:id
- POST /documents/:id/reprocess
- POST /reprocess/:id
- GET /prompts
- POST /prompts
- GET /metrics

AI service base: /

- GET /health
- POST /extract

## Initial Seed Data

Seed default prompt version v1:

```powershell
cd backend
npm run seed:prompt:v1
```

The script is idempotent and only inserts v1 when it does not exist.

## Sample JSON Output

### Document Extraction Response

```json
{
  "success": true,
  "document_id": "6619fb71f4e90238f64f7f31",
  "prompt_version": "v1",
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
        }
      ]
    },
    "validation": {
      "prompt_version": "v1",
      "errors": []
    },
    "confidence_score": 96.43
  }
}
```

### Metrics Response

```json
{
  "success": true,
  "data": {
    "avg_processing_time": 2.14,
    "success_rate": 84.62,
    "failed_documents": 2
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

## Submission Checklist

- No secrets committed (.env files are ignored).
- Upload artifacts/logs are ignored.
- Dependencies are declared in backend/package.json, frontend/package.json, and backend/requirements.txt.
- Backend, frontend, and AI service each run locally with the commands above.