const Document = require("../models/Document");

const createDocument = async (payload) => {
  const document = await Document.create(payload);
  return document;
};

const createManyDocuments = async (payload) => {
  const documents = await Document.insertMany(payload);
  return documents;
};

const listDocuments = async (filter = {}, pagination = {}) => {
  const page = Number(pagination.page) > 0 ? Number(pagination.page) : 1;
  const limit = Number(pagination.limit) > 0 ? Number(pagination.limit) : 10;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Document.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit),
    Document.countDocuments(filter)
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
};

const getDocumentById = async (id) => {
  return Document.findById(id);
};

const updateDocument = async (id, updates) => {
  return Document.findByIdAndUpdate(id, updates, {
    new: true,
    runValidators: true
  });
};

const updateDocumentWithHistory = async (id, updates, history = {}) => {
  const pushPayload = {};

  if (history.versionEntry) {
    pushPayload.version_history = history.versionEntry;
  }

  if (history.extractionEntry) {
    pushPayload.extraction_history = history.extractionEntry;
  }

  const query = {
    ...(updates || {})
  };

  if (Object.keys(pushPayload).length > 0) {
    query.$push = pushPayload;
  }

  return Document.findByIdAndUpdate(id, query, {
    new: true,
    runValidators: true
  });
};

const deleteDocument = async (id) => {
  return Document.findByIdAndDelete(id);
};

module.exports = {
  createDocument,
  createManyDocuments,
  listDocuments,
  getDocumentById,
  updateDocument,
  updateDocumentWithHistory,
  deleteDocument
};