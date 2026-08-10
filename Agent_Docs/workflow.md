# InteliDoc - System Workflow

## 0. User Authentication & Authorization
- **Registration & Login UI**: Users can sign up (`RegisterPage`) or sign in (`LoginPage`) on the frontend using their email and password.
- **Token Storage**: Upon successful authentication, the backend issues a JWT, which the frontend saves in `localStorage` alongside the user profile.
- **API Interceptor**: The Axios client in `api.js` automatically injects the token as a `Bearer <token>` inside the `Authorization` header for all backend requests.
- **Route Guard**: The `ProtectedRoute` component guards all dashboard and workspace pages, redirecting unauthenticated users to `/login`.
- **Role-Based Access Control**: Standard users can manage documents. Admin role is required to configure prompts (`POST /api/v1/prompts`).

## 1. Document Upload
- The user uploads one or multiple invoice PDFs via the React frontend.
- Files are sent as `FormData` to the backend Express API (`POST /api/v1/documents` or `POST /api/v1/documents/multiple`).
- The backend streams the uploaded files directly into MongoDB GridFS on MongoDB Atlas (serving as cloud file storage).
- A document entry is created in MongoDB with the `file_path` set to the GridFS ObjectId string, and its status set to `processing`.

## 2. Processing & Extraction
- The Node.js backend retrieves the active or specified `prompt_version`.
- A database entry is created (or updated) for the document with the status set to `processing`.
- The Node.js backend returns a `201 Created` or `200 OK` response immediately to the client to prevent connection timeouts.
- The document is added to an asynchronous background job queue (`queueService`) with a configured concurrency limit (default is 2).
- The worker downloads the PDF file from GridFS to a temporary local file.
- The worker forwards the path of this temporary file to the Python FastAPI AI Service (`/extract`).
- The AI Service attempts an LLM-based extraction. If this fails due to API errors or formatting issues, it falls back to a rule-based hybrid extractor.
- Once extraction is complete, the background worker deletes the temporary local file.
- Extracted data is normalized into a standard format and returned to the worker.

## 3. Validation & Confidence Scoring
- The Node backend validates the extracted data using several checks:
  - Missing field checks (e.g., vendor, invoice number, dates, totals).
  - Cross-field math validation (e.g., `total_amount ≈ sum(line_items) + tax`).
  - Currency consistency validation.
- A Confidence Score (0-100) is calculated based on the presence of fields, LLM extraction success, and any validation penalties (warnings or errors).
- The document state, alongside its `extraction_history` snapshots, is persisted in MongoDB. The status is updated to `completed` or `failed`.

## 4. User Interaction
- **Review & Edit**: Users can review extractions on the frontend and manually override incorrect fields via inline editing (`PATCH /documents/:id`).
- **Reprocessing**: Users can trigger reprocessing of a document using a different prompt version (`POST /documents/:id/reprocess`) to see if extraction improves.
- **Rollback**: Users can roll back to a previous extraction version if a new extraction or edit is unsatisfactory (`POST /documents/:id/rollback`).
