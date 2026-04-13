const Prompt = require("../models/Prompt");

const createPrompt = async ({ version, prompt_text }) => {
  return Prompt.create({ version, prompt_text });
};

const listPrompts = async () => {
  return Prompt.find({}).sort({ created_at: -1 });
};

const getLatestPrompt = async () => {
  return Prompt.findOne({}).sort({ created_at: -1 });
};

const getPromptByVersion = async (version) => {
  return Prompt.findOne({ version });
};

module.exports = {
  createPrompt,
  listPrompts,
  getLatestPrompt,
  getPromptByVersion
};