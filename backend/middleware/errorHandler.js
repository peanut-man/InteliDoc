const logger = require("../utils/logger");

const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const isProduction = process.env.NODE_ENV === "production";

  if (res.headersSent) {
    return next(err);
  }

  logger.error(`${req.method} ${req.originalUrl} - ${err.message}`, {
    statusCode,
    stack: err.stack
  });

  res.status(statusCode).json({
    success: false,
    message: err.message || "Internal Server Error",
    ...(isProduction ? {} : { stack: err.stack })
  });
};

module.exports = errorHandler;