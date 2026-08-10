# InteliDoc - Project Overview

## Description
InteliDoc is a production-grade invoice ingestion and extraction platform. It handles batch uploading of PDFs, extracting structured JSON from them, applying advanced validations (like math checks, currency checks), and maintaining an extraction version history.

## Architecture
The application is fully containerized using Docker and orchestrated with Docker Compose:
- **Frontend**: React + Vite using Tailwind CSS and Recharts for the dashboard. Served via Nginx in production.
- **Backend**: Node.js + Express. Orchestrates the upload process, handles API requests, applies validation logic, and interfaces with MongoDB and the AI extraction service.
- **AI Service**: Python + FastAPI. Performs the actual extraction from PDF using Groq LLM (e.g. `llama-3.3-70b-versatile`) with a rule-based fallback method.
- **Database**: MongoDB. Stores document states, extraction history, and prompt versions. Runs in a dedicated container.

## Key Features
- **Dual-Mode Extraction**: Uses LLM-based extraction with a rule-based fallback for high reliability.
- **Authentication & Authorization**: JWT-based secure user authentication with Role-Based Access Control (RBAC) protecting APIs.
- **Advanced Validation**: Features cross-field math validation, currency consistency checks, date sanity checks, and line-item accuracy verifications.
- **Confidence Scoring**: Computes a weighted 0-100 score detailing factors affecting extraction quality.
- **Version History & Rollback**: Keeps a complete extraction history per document with the ability to roll back to prior versions.
- **Reprocessing**: Documents can be reprocessed with different prompts to compare extraction results.
- **Operational Dashboard**: Provides metrics, status distribution, and error analysis.
