const mongoose = require("mongoose");

const promptSchema = new mongoose.Schema(
  {
    version: {
      type: String,
      required: true,
      trim: true,
      unique: true
    },
    prompt_text: {
      type: String,
      required: true,
      trim: true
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

promptSchema.index({ created_at: -1 });

module.exports = mongoose.model("Prompt", promptSchema);