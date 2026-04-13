require("dotenv").config();

const mongoose = require("mongoose");
const Prompt = require("../models/Prompt");

const DEFAULT_PROMPT = {
  version: "v1",
  prompt_text:
    "Extract invoice fields as structured JSON. Return vendor_name, invoice_number, invoice_date, currency, total_amount, tax_amount, and line_items with description, quantity, unit_price, and line_total."
};

async function run() {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error("MONGODB_URI is required to seed prompt data");
  }

  await mongoose.connect(mongoUri);

  const existing = await Prompt.findOne({ version: DEFAULT_PROMPT.version });
  if (existing) {
    console.log("Prompt v1 already exists. No changes made.");
    return;
  }

  await Prompt.create(DEFAULT_PROMPT);
  console.log("Prompt v1 created successfully.");
}

run()
  .catch((error) => {
    console.error(`Seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.connection.close();
  });
