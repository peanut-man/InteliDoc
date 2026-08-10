const path = require("path");
const axios = require("axios");
const mongoose = require("mongoose");

const documentService = require("./documentService");
const { validateExtractedInvoiceData } = require("./validationService");
const logger = require("../utils/logger");

const AI_EXTRACTOR_URL = process.env.AI_EXTRACTOR_URL || "http://localhost:8000/extract";
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const AI_REQUEST_TIMEOUT_MS = Number(process.env.AI_REQUEST_TIMEOUT_MS || 30000);
const AI_MAX_RETRIES = 3;
const AI_RETRY_DELAY_MS = Number(process.env.AI_RETRY_DELAY_MS || 1200);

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

const hasExtractedData = (value) => {
  if (!value || typeof value !== "object") {
    return false;
  }

  return Object.keys(value).length > 0;
};

const buildHistorySnapshot = (document, fallbackPromptVersion) => {
  const previousVersion = document.validation?.prompt_version || fallbackPromptVersion || null;

  if (!hasExtractedData(document.extracted_data)) {
    return null;
  }

  return {
    version: previousVersion,
    confidence: Number(document.confidence_score || 0),
    extracted_data: document.extracted_data || {},
    validation: document.validation || {},
    processing_time: Number(document.processing_time || 0),
    recorded_at: new Date()
  };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableError = (error) => {
  if (!error) {
    return false;
  }

  const code = error.code || "";
  const status = error.response?.status;

  if (code === "ECONNABORTED" || code === "ETIMEDOUT" || code === "ECONNRESET" || code === "ENOTFOUND") {
    return true;
  }

  if (status === 429 || (status >= 500 && status < 600)) {
    return true;
  }

  return false;
};

const buildEmptyFallbackExtraction = (filePath) => ({
  vendor_name: null,
  invoice_number: null,
  invoice_date: null,
  currency: null,
  total_amount: null,
  tax_amount: null,
  line_items: [],
  extraction_source: "fallback",
  extraction_note: `AI extractor unavailable for ${path.basename(filePath)}`
});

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

  let lastError = null;

  for (let attempt = 1; attempt <= AI_MAX_RETRIES; attempt += 1) {
    try {
      const response = await axios.post(
        AI_EXTRACTOR_URL,
        payload,
        {
          timeout: AI_REQUEST_TIMEOUT_MS,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );

      return response.data;
    } catch (error) {
      lastError = error;
      const retryable = isRetryableError(error);

      logger.warn("AI extraction call failed", {
        attempt,
        maxAttempts: AI_MAX_RETRIES,
        retryable,
        code: error.code,
        status: error.response?.status,
        message: error.message
      });

      if (!retryable || attempt === AI_MAX_RETRIES) {
        break;
      }

      await sleep(AI_RETRY_DELAY_MS * attempt);
    }
  }

  throw lastError;
};

const processDocumentExtraction = async (document, prompt) => {
  const startedAt = Date.now();

  try {
    let extractedData;
    let usedAiFallback = false;
    let tempPath = null;
    try {
      if (mongoose.Types.ObjectId.isValid(document.file_path)) {
        const fs = require("fs");
        const os = require("os");
        const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
          bucketName: "invoices"
        });
        tempPath = path.join(os.tmpdir(), `intelidoc-${Date.now()}-${document._id}.pdf`);
        const writeStream = fs.createWriteStream(tempPath);
        
        await new Promise((resolve, reject) => {
          bucket.openDownloadStream(new mongoose.Types.ObjectId(document.file_path))
            .pipe(writeStream)
            .on("error", reject)
            .on("finish", resolve);
        });
        
        extractedData = await callExtractionApi(tempPath, prompt);
      } else {
        extractedData = await callExtractionApi(document.file_path, prompt);
      }
    } catch (aiError) {
      usedAiFallback = true;
      logger.error("AI service unavailable after retries. Using graceful fallback.", {
        documentId: String(document._id),
        filePath: document.file_path,
        message: aiError.message,
        code: aiError.code,
        status: aiError.response?.status
      });

      extractedData = hasExtractedData(document.extracted_data)
        ? { ...document.extracted_data, extraction_source: "fallback" }
        : buildEmptyFallbackExtraction(document.file_path);
    } finally {
      if (tempPath) {
        const fs = require("fs");
        fs.unlink(tempPath, (err) => {
          if (err && err.code !== "ENOENT") {
            logger.error("Failed to delete temp file", { tempPath, error: err.message });
          }
        });
      }
    }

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
    const promptVersion = prompt?.version || null;
    const previousSnapshot = buildHistorySnapshot(document, promptVersion);

    const historyPayload = {
      versionEntry: {
        version: promptVersion,
        confidence: validationResult.confidence_score,
        recorded_at: new Date()
      }
    };

    if (previousSnapshot) {
      historyPayload.extractionEntry = previousSnapshot;
    }

    const updated = await documentService.updateDocumentWithHistory(document._id, {
      extracted_data: validationResult.normalized_data,
      status: "completed",
      confidence_score: validationResult.confidence_score,
      processing_time: processingTime,
      active_prompt_version: promptVersion,
      validation: {
        ...(document.validation || {}),
        prompt_version: promptVersion,
        manual_overrides: manualOverrides,
        errors: validationResult.errors,
        warnings: validationResult.warnings,
        confidence_breakdown: validationResult.confidence_breakdown,
        extraction_error: usedAiFallback ? "AI service unavailable; graceful fallback used" : null
      }
    }, historyPayload);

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

    let failedDocument = null;
    try {
      failedDocument = await documentService.updateDocument(document._id, {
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
          errors: [errorMessage],
          warnings: []
        }
      });
    } catch (updateError) {
      logger.error("Failed to persist extraction failure state", {
        documentId: String(document._id),
        updateError: updateError.message
      });
      failedDocument = {
        ...document,
        status: "failed",
        confidence_score: 0,
        processing_time: processingTime
      };
    }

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