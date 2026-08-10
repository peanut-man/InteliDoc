# Changelog

All notable changes to the InteliDoc project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]
### Added
- Created `Agent_Docs/` directory with `overview.md`, `workflow.md`, and `changes.md` to establish foundational context for AI sessions.
- Created `User` schema in MongoDB with hashed passwords using `bcryptjs`.
- Implemented JWT token generation and authentication controllers (`register`, `login`).
- Added authentication middleware (`protect`, `restrictTo`) protecting all document, prompt, and metric routes. Restricted prompt creation strictly to `admin` users.
- Created background job queue (`queueService`) with configurable concurrency (default: 2) to decouple heavy PDF extraction tasks from the request-response cycle.
- Added recovery mechanism (`recoverStuckJobs`) on server startup to find and queue any documents left in `processing` status due to unexpected server crashes.
- Added `Dockerfile`s for the Node.js backend, Python FastAPI AI service, and React frontend (with Nginx proxy support).
- Added `docker-compose.yml` to coordinate the complete multi-container stack, including MongoDB.
- Created `LoginPage` and `RegisterPage` components in the frontend, providing a clean UI for secure account creation and login.
- Created `ProtectedRoute` component to restrict unauthenticated access to workspace pages.
- Configured Axios request interceptor in `api.js` to automatically attach JWT authorization headers to backend requests.
- Added profile greeting and Logout button to the `AppShell` header.

### Changed
- Replaced local storage (`multer.diskStorage`) with MongoDB GridFS (`multer.memoryStorage` + `mongoose.mongo.GridFSBucket`) on MongoDB Atlas for cloud-compatible PDF storage.
- Updated `createDocument` to stream PDF buffers to GridFS, queue extraction in the background, and return status immediately to prevent connection timeouts.
- Updated `reprocessDocument` to queue extraction in the background and return immediately.
- Updated `deleteDocument` to clean up associated GridFS files or legacy local files, fixing a resource leak bug.
- Updated extraction service to download PDFs to temp files dynamically for the AI service to extract and clean them up afterward.
- Configured MongoDB connection with production-grade pooling and timeouts (`maxPoolSize`, `serverSelectionTimeoutMS`, `socketTimeoutMS`).
- Added database index for `created_at` in the `Document` schema to optimize document list queries and sorting.
- Increased Express request payload limit from static `2mb` to a configurable `10mb` (via `MAX_JSON_PAYLOAD_LIMIT` environment variable) for JSON and URL-encoded parsing to prevent server-side rejections on large batch edits.
- Migrated extraction service from OpenAI API to Groq API using the `groq` SDK, defaulting to `llama-3.3-70b-versatile` model.
- Updated environment templates (`.env` and `docker-compose.yml`) to define `GROQ_API_KEY` and `GROQ_MODEL` variables.
- Improved rule-based fallback extractor (`parser.py`) by tightening `_looks_numeric` to prevent alphanumeric strings (e.g. invoice numbers) and dates from polluting line item tables.
- Updated text-based line item fallback parser to match currency symbols (e.g., `$`, `₹`), fixing line item omissions on currency-prefixed line rows.
- Updated `vendor_name` fallback logic to skip generic document titles (e.g., 'INVOICE') and correctly extract the vendor from early lines in the document.
- Fixed critical bug in Python AI service (`main.py`) which ignored the custom prompt from MongoDB by omitting it in `ExtractRequest` and FastAPI parameter forwarding.
- Added safeguard in `llm_extractor.py` to automatically append invoice text and tables to custom prompts that lack the `{text}` placeholder.
- Fixed Pydantic response validation failures on FastAPI by making all fields in `ExtractResponse` optional and nullable, preventing empty fallback responses when any field (e.g., vendor name) is null.
- Updated validation service (`validationService.js`) to remove `tax_amount` from required fields, preventing false missing-field penalties on tax-free invoices.
- Added real-time status polling to `DocumentDetailPage` in the React frontend. When a document is in the `processing` state (e.g., after clicking 'Reprocess with AI'), the UI polls the status every 2 seconds and automatically refreshes all forms and values once extraction finishes.
- Created Prompt version `v2` and added a seed script (`seedPromptV2.js`) to write it to MongoDB. Version `v2` features clearer boundary markers for vendors, detailed few-shot examples, strict formatting requirements, and structured currency rules to improve LLM accuracy on Groq models.
