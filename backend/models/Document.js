const mongoose = require("mongoose");

const documentSchema = new mongoose.Schema(
  {
    file_path: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: ["processing", "completed", "failed"],
      default: "processing"
    },
    extracted_data: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    validation: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    confidence_score: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    processing_time: {
      type: Number,
      min: 0,
      default: 0
    },
    created_at: {
      type: Date,
      default: Date.now,
      immutable: true
    }
  },
  {
    versionKey: false
  }
);

documentSchema.index({ status: 1, created_at: -1 });

module.exports = mongoose.model("Document", documentSchema);