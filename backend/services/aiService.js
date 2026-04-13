const path = require("path");
const axios = require("axios");

const documentService = require("./documentService");
const { validateExtractedInvoiceData } = require("./validationService");

const AI_EXTRACTOR_URL = process.env.AI_EXTRACTOR_URL || "http://localhost:8000/extract";
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

const applyManualOverrides = (aiData, existingData, manualOverrides) => {
  const merged = { ...(aiData || {}) };

  if (!Array.isArray(manualOverrides) || manualOverrides.length === 0) {
    return merged;
  }

  manualOverrides.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(existingData || {}, field)) {
      merged[field] = existingData[field];
    }
  });

  return merged;
};

const callExtractionApi = async (filePath, prompt) => {
  const absoluteFilePath = path.resolve(filePath);
  const relativeProjectPath = path.relative(PROJECT_ROOT, absoluteFilePath).replace(/\\/g, "/");
  const payload = {
    file_path: relativeProjectPath || absoluteFilePath
  };

  if (prompt) {
    payload.prompt_text = prompt.prompt_text;
    payload.prompt_version = prompt.version;
  }

  const response = await axios.post(
    AI_EXTRACTOR_URL,
    payload,
    {
      timeout: 30000,
      headers: {
        "Content-Type": "application/json"
      }
    }
  );

  return response.data;
};

const processDocumentExtraction = async (document, prompt) => {
  const startedAt = Date.now();

  try {
    const extractedData = await callExtractionApi(document.file_path, prompt);
    const aiValidationResult = validateExtractedInvoiceData(extractedData);
    const manualOverrides = Array.isArray(document.validation?.manual_overrides)
      ? document.validation.manual_overrides
      : [];
    const mergedExtractedData = applyManualOverrides(
      aiValidationResult.normalized_data,
      document.extracted_data || {},
      manualOverrides
    );
    const validationResult = validateExtractedInvoiceData(mergedExtractedData);
    const processingTime = Number(((Date.now() - startedAt) / 1000).toFixed(2));

    const updated = await documentService.updateDocument(document._id, {
      extracted_data: validationResult.normalized_data,
      status: "completed",
      confidence_score: validationResult.confidence_score,
      processing_time: processingTime,
      validation: {
        ...(document.validation || {}),
        prompt_version: prompt?.version || null,
        manual_overrides: manualOverrides,
        errors: validationResult.errors
      }
    });

    return {
      success: true,
      document: updated
    };
  } catch (error) {
    const errorMessage =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message ||
      "Extraction failed";
    const processingTime = Number(((Date.now() - startedAt) / 1000).toFixed(2));

    const failedDocument = await documentService.updateDocument(document._id, {
      status: "failed",
      confidence_score: 0,
      processing_time: processingTime,
      validation: {
        ...(document.validation || {}),
        prompt_version: prompt?.version || null,
        manual_overrides: Array.isArray(document.validation?.manual_overrides)
          ? document.validation.manual_overrides
          : [],
        extraction_error: errorMessage,
        errors: [errorMessage]
      }
    });

    return {
      success: false,
      document: failedDocument,
      error: errorMessage
    };
  }
};

module.exports = {
  processDocumentExtraction
};