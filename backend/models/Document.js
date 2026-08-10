const mongoose = require("mongoose");

const versionHistoryEntrySchema = new mongoose.Schema(
  {
    version: {
      type: String,
      default: null
    },
    confidence: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    recorded_at: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const extractionHistoryEntrySchema = new mongoose.Schema(
  {
    version: {
      type: String,
      default: null
    },
    confidence: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    extracted_data: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    validation: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    processing_time: {
      type: Number,
      min: 0,
      default: 0
    },
    recorded_at: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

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
    active_prompt_version: {
      type: String,
      default: null
    },
    version_history: {
      type: [versionHistoryEntrySchema],
      default: []
    },
    extraction_history: {
      type: [extractionHistoryEntrySchema],
      default: []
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
documentSchema.index({ created_at: -1 });

module.exports = mongoose.model("Document", documentSchema);