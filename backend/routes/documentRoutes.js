const express = require("express");

const documentController = require("../controllers/documentController");
const metricsController = require("../controllers/metricsController");
const promptController = require("../controllers/promptController");
const { uploadSinglePdf, uploadMultiplePdfs } = require("../services/fileService");

const router = express.Router();

router.post("/documents", uploadSinglePdf, documentController.createDocument);
router.post("/documents/multiple", uploadMultiplePdfs, documentController.createDocument);
router.post("/documents/:id/reprocess", documentController.reprocessDocument);
router.post("/documents/:id/rollback", documentController.rollbackDocumentVersion);
router.post("/reprocess/:id", documentController.reprocessDocument);
router.get("/documents", documentController.listDocuments);
router.get("/documents/:id", documentController.getDocumentById);
router.patch("/documents/:id", documentController.updateDocument);
router.delete("/documents/:id", documentController.deleteDocument);

router.get("/prompts", promptController.listPrompts);
router.post("/prompts", promptController.createPrompt);
router.get("/metrics", metricsController.getMetrics);

module.exports = router;