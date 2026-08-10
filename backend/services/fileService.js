const path = require("path");
const multer = require("multer");
const mongoose = require("mongoose");
const stream = require("stream");

const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const isPdfMime = file.mimetype === "application/pdf";
  const isPdfExt = path.extname(file.originalname).toLowerCase() === ".pdf";

  if (isPdfMime && isPdfExt) {
    cb(null, true);
    return;
  }

  cb(new ApiError(400, "Only PDF files are allowed"));
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 10
  }
});

const uploadSinglePdf = upload.single("file");
const uploadMultiplePdfs = upload.array("files", 10);

const uploadToGridFS = (buffer, filename) => {
  return new Promise((resolve, reject) => {
    if (!mongoose.connection.db) {
      reject(new Error("Database connection not established"));
      return;
    }
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
      bucketName: "invoices"
    });
    const uploadStream = bucket.openUploadStream(filename);
    const bufferStream = new stream.PassThrough();
    bufferStream.end(buffer);
    bufferStream.pipe(uploadStream)
      .on("error", reject)
      .on("finish", () => {
        resolve(uploadStream.id);
      });
  });
};

const deleteDocumentFromGridFS = async (fileId) => {
  if (!mongoose.connection.db) {
    logger.error("Database connection not established for GridFS deletion");
    return;
  }
  if (!mongoose.Types.ObjectId.isValid(fileId)) {
    return;
  }
  const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: "invoices"
  });
  try {
    await bucket.delete(new mongoose.Types.ObjectId(fileId));
  } catch (error) {
    logger.error("Failed to delete file from GridFS", { fileId, error: error.message });
  }
};

module.exports = {
  uploadSinglePdf,
  uploadMultiplePdfs,
  uploadToGridFS,
  deleteDocumentFromGridFS
};