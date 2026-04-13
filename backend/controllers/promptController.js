const promptService = require("../services/promptService");
const ApiError = require("../utils/ApiError");

const createPrompt = async (req, res, next) => {
  try {
    const { version, prompt_text } = req.body;

    if (!version || !prompt_text) {
      throw new ApiError(400, "version and prompt_text are required");
    }

    const existing = await promptService.getPromptByVersion(version);
    if (existing) {
      throw new ApiError(409, `Prompt version '${version}' already exists`);
    }

    const created = await promptService.createPrompt({ version, prompt_text });

    res.status(201).json({
      success: true,
      data: created
    });
  } catch (error) {
    next(error);
  }
};

const listPrompts = async (req, res, next) => {
  try {
    const prompts = await promptService.listPrompts();

    res.status(200).json({
      success: true,
      data: prompts
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createPrompt,
  listPrompts
};