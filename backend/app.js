const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");

const documentRoutes = require("./routes/documentRoutes");
const authRoutes = require("./routes/authRoutes");
const errorHandler = require("./middleware/errorHandler");
const notFound = require("./middleware/notFound");
const logger = require("./utils/logger");

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: process.env.MAX_JSON_PAYLOAD_LIMIT || "10mb" }));
app.use(express.urlencoded({ limit: process.env.MAX_JSON_PAYLOAD_LIMIT || "10mb", extended: true }));

app.use(
  morgan("combined", {
    stream: {
      write: (message) => logger.http(message.trim())
    }
  })
);

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Service is healthy"
  });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1", documentRoutes);
app.use("/", documentRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;