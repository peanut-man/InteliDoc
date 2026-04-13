const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");

const documentRoutes = require("./routes/documentRoutes");
const errorHandler = require("./middleware/errorHandler");
const notFound = require("./middleware/notFound");
const logger = require("./utils/logger");

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "2mb" }));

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

app.use("/api/v1", documentRoutes);
app.use("/", documentRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;