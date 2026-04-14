const mongoose = require("mongoose");
const path = require("path");

const documentService = require("../services/documentService");
const promptService = require("../services/promptService");
const aiService = require("../services/aiService");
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

    const documentsPayload = uploadedFiles.map((file) => ({
      file_path: path.join("storage", file.filename),
      status: "processing"
    }));

    const createdDocuments = await documentService.createManyDocuments(documentsPayload);
    const processedResults = await Promise.all(
      createdDocuments.map((document) => aiService.processDocumentExtraction(document, selectedPrompt))
    );

    const successfulCount = processedResults.filter((result) => result.success).length;
    const failedCount = processedResults.length - successfulCount;
    const updatedDocuments = processedResults.map((result) => result.document);

    if (updatedDocuments.length === 1) {
      res.status(201).json({
        success: true,
        document_id: updatedDocuments[0]._id,
        prompt_version: selectedPrompt.version,
        extraction_status: updatedDocuments[0].status,
        version_history: updatedDocuments[0].version_history || [],
        data: updatedDocuments[0]
      });
      return;
    }

    res.status(201).json({
      success: true,
      document_ids: updatedDocuments.map((doc) => doc._id),
      prompt_version: selectedPrompt.version,
      processed: {
        total: processedResults.length,
        completed: successfulCount,
        failed: failedCount
      },
      version_history: updatedDocuments.map((doc) => ({
        document_id: doc._id,
        versions: doc.version_history || []
      })),
      data: updatedDocuments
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

    const result = await aiService.processDocumentExtraction(processingDocument, selectedPrompt);

    res.status(200).json({
      success: true,
      prompt_version: selectedPrompt.version,
      extraction_status: result.document.status,
      version_history: result.document.version_history || [],
      data: result.document,
      ...(result.success ? {} : { extraction_error: result.error })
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
