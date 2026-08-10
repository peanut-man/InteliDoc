const mongoose = require("mongoose");
const path = require("path");

const documentService = require("../services/documentService");
const promptService = require("../services/promptService");
const aiService = require("../services/aiService");
const fileService = require("../services/fileService");
const queueService = require("../services/queueService");
const ApiError = require("../utils/ApiError");

const MANUAL_OVERRIDE_FIELDS = [
  "vendor_name",
  "invoice_number",
  "invoice_date",
  "currency",
  "total_amount",
  "tax_amount",
  "line_items"
];

const hasChanged = (nextValue, prevValue) => JSON.stringify(nextValue ?? null) !== JSON.stringify(prevValue ?? null);

const resolvePrompt = async (version) => {
  if (version) {
    const selectedPrompt = await promptService.getPromptByVersion(version);
    if (!selectedPrompt) {
      throw new ApiError(404, `Prompt version '${version}' not found`);
    }
    return selectedPrompt;
  }

  const latestPrompt = await promptService.getLatestPrompt();
  if (!latestPrompt) {
    throw new ApiError(400, "No prompts available. Create a prompt first.");
  }
  return latestPrompt;
};

const createDocument = async (req, res, next) => {
  try {
    const selectedPrompt = await resolvePrompt(req.body?.prompt_version);
    const uploadedFiles = [];

    if (req.file) {
      uploadedFiles.push(req.file);
    }

    if (Array.isArray(req.files) && req.files.length > 0) {
      uploadedFiles.push(...req.files);
    }

    if (uploadedFiles.length === 0) {
      throw new ApiError(400, "No PDF files were uploaded");
    }

    const documentsPayload = [];
    for (const file of uploadedFiles) {
      const fileId = await fileService.uploadToGridFS(file.buffer, file.originalname);
      documentsPayload.push({
        file_path: fileId.toString(),
        status: "processing"
      });
    }

    const createdDocuments = await documentService.createManyDocuments(documentsPayload);
    
    // Add each document to the background extraction queue
    createdDocuments.forEach((doc) => {
      queueService.add(doc, selectedPrompt);
    });

    if (createdDocuments.length === 1) {
      res.status(201).json({
        success: true,
        document_id: createdDocuments[0]._id,
        prompt_version: selectedPrompt.version,
        extraction_status: createdDocuments[0].status,
        version_history: createdDocuments[0].version_history || [],
        data: createdDocuments[0]
      });
      return;
    }

    res.status(201).json({
      success: true,
      document_ids: createdDocuments.map((doc) => doc._id),
      prompt_version: selectedPrompt.version,
      processed: {
        total: createdDocuments.length,
        completed: 0,
        failed: 0
      },
      version_history: createdDocuments.map((doc) => ({
        document_id: doc._id,
        versions: doc.version_history || []
      })),
      data: createdDocuments
    });
  } catch (error) {
    next(error);
  }
};

const reprocessDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { prompt_version } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid document ID");
    }

    const document = await documentService.getDocumentById(id);
    if (!document) {
      throw new ApiError(404, "Document not found");
    }

    const selectedPrompt = await resolvePrompt(prompt_version);

    const processingDocument = await documentService.updateDocument(id, {
      status: "processing"
    });

    queueService.add(processingDocument, selectedPrompt);

    res.status(200).json({
      success: true,
      prompt_version: selectedPrompt.version,
      extraction_status: "processing",
      version_history: processingDocument.version_history || [],
      data: processingDocument
    });
  } catch (error) {
    next(error);
  }
};

const rollbackDocumentVersion = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { version } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid document ID");
    }

    const document = await documentService.getDocumentById(id);
    if (!document) {
      throw new ApiError(404, "Document not found");
    }

    const extractionHistory = Array.isArray(document.extraction_history) ? document.extraction_history : [];
    if (extractionHistory.length === 0) {
      throw new ApiError(400, "No previous extraction history available for rollback");
    }

    const selectedSnapshot = version
      ? extractionHistory.slice().reverse().find((entry) => entry.version === version)
      : extractionHistory[extractionHistory.length - 1];

    if (!selectedSnapshot) {
      throw new ApiError(404, `No rollback snapshot found for version '${version}'`);
    }

    const rollbackVersion = selectedSnapshot.version || null;

    const updated = await documentService.updateDocumentWithHistory(
      id,
      {
        extracted_data: selectedSnapshot.extracted_data || {},
        validation: {
          ...(selectedSnapshot.validation || {}),
          rollback_at: new Date().toISOString(),
          rollback_from_version: document.active_prompt_version || null,
          prompt_version: rollbackVersion
        },
        confidence_score: Number(selectedSnapshot.confidence || 0),
        processing_time: Number(selectedSnapshot.processing_time || 0),
        active_prompt_version: rollbackVersion,
        status: "completed"
      },
      {
        versionEntry: {
          version: rollbackVersion,
          confidence: Number(selectedSnapshot.confidence || 0),
          recorded_at: new Date()
        },
        extractionEntry: {
          version: document.active_prompt_version || null,
          confidence: Number(document.confidence_score || 0),
          extracted_data: document.extracted_data || {},
          validation: document.validation || {},
          processing_time: Number(document.processing_time || 0),
          recorded_at: new Date()
        }
      }
    );

    res.status(200).json({
      success: true,
      rolled_back_to_version: rollbackVersion,
      active_prompt_version: updated.active_prompt_version,
      version_history: updated.version_history || [],
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

const listDocuments = async (req, res, next) => {
  try {
    const { status, page, limit } = req.query;
    const filter = status ? { status } : {};

    const result = await documentService.listDocuments(filter, { page, limit });

    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination
    });
  } catch (error) {
    next(error);
  }
};

const getDocumentById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid document ID");
    }

    const document = await documentService.getDocumentById(id);

    if (!document) {
      throw new ApiError(404, "Document not found");
    }

    res.status(200).json({
      success: true,
      data: document
    });
  } catch (error) {
    next(error);
  }
};

const updateDocument = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid document ID");
    }

    const existing = await documentService.getDocumentById(id);
    if (!existing) {
      throw new ApiError(404, "Document not found");
    }

    const updates = { ...req.body };

    if (updates.extracted_data && typeof updates.extracted_data === "object") {
      const existingExtracted = existing.extracted_data || {};
      updates.extracted_data = {
        ...existingExtracted,
        ...updates.extracted_data
      };
      const currentManualOverrides = Array.isArray(existing.validation?.manual_overrides)
        ? existing.validation.manual_overrides
        : [];
      const manualOverrideSet = new Set(currentManualOverrides);

      MANUAL_OVERRIDE_FIELDS.forEach((field) => {
        if (!Object.prototype.hasOwnProperty.call(updates.extracted_data, field)) {
          return;
        }

        if (hasChanged(updates.extracted_data[field], existingExtracted[field])) {
          manualOverrideSet.add(field);
        }
      });

      updates.validation = {
        ...(existing.validation || {}),
        ...(updates.validation || {}),
        manual_overrides: Array.from(manualOverrideSet)
      };
    }

    const updated = await documentService.updateDocument(id, updates);

    res.status(200).json({
      success: true,
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

const deleteDocument = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid document ID");
    }

    const deleted = await documentService.deleteDocument(id);

    if (!deleted) {
      throw new ApiError(404, "Document not found");
    }

    if (mongoose.Types.ObjectId.isValid(deleted.file_path)) {
      await fileService.deleteDocumentFromGridFS(deleted.file_path);
    } else {
      const fs = require("fs");
      const localPath = path.resolve(deleted.file_path);
      fs.unlink(localPath, (err) => {
        if (err && err.code !== "ENOENT") {
          const logger = require("../utils/logger");
          logger.error("Failed to delete local file", { localPath, error: err.message });
        }
      });
    }

    res.status(200).json({
      success: true,
      message: "Document deleted successfully"
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createDocument,
  reprocessDocument,
  rollbackDocumentVersion,
  listDocuments,
  getDocumentById,
  updateDocument,
  deleteDocument
};
