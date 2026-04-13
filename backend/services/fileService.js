const fs = require("fs");
const path = require("path");
const multer = require("multer");

const ApiError = require("../utils/ApiError");

const storageDir = path.join(process.cwd(), "storage");

if (!fs.existsSync(storageDir)) {
  fs.mkdirSync(storageDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, storageDir);
  },
  filename: (req, file, cb) => {
    const sanitizedOriginalName = file.originalname.replace(/\s+/g, "-").toLowerCase();
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}-${sanitizedOriginalName}`;
    cb(null, uniqueName);
  }
});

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

module.exports = {
  uploadSinglePdf,
  uploadMultiplePdfs,
  storageDir
};