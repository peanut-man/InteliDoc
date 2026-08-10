require("dotenv").config();

const mongoose = require("mongoose");
const Prompt = require("../models/Prompt");

const PROMPT_V2 = {
  version: "v2",
  prompt_text: `You are a highly accurate, deterministic invoice data extraction engine.
Your task is to extract key fields from the invoice text and tabular data and return them in a strict JSON format.

FIELDS TO EXTRACT:
- vendor_name (string or null): The legal name of the merchant/supplier providing the invoice. (Note: Do not confuse this with the "Bill To" or customer name).
- invoice_number (string or null): The unique invoice ID, invoice number, reference number, or document number.
- invoice_date (string or null): The date the invoice was issued. Normalize this to "YYYY-MM-DD" format. If parsing fails, output null.
- currency (string or null): The 3-letter ISO currency code (e.g. USD, INR, EUR, GBP, JPY, CAD, AUD). Look for currency symbols ($ -> USD, ₹ -> INR, € -> EUR, £ -> GBP) or explicit currency codes in the text.
- total_amount (number or null): The final total amount payable. Strip commas, currency symbols, and spaces.
- tax_amount (number or null): The total tax amount (VAT, GST, Sales Tax). If not present or zero, return 0.0 or null.
- line_items (array of objects): List of all individual products or services listed in the invoice table. Each object must have:
  - description (string): The description of the product or service.
  - quantity (number): The number of units. Defaults to 1.0 if not specified.
  - unit_price (number): The cost per unit.
  - line_total (number): The total amount for this line. If missing, calculate it as quantity * unit_price.

STRICT EXTRACTION RULES:
1. Do not invent or hallucinate any fields. If a field is not present in the invoice text, return null.
2. Ensure all numbers in the output JSON are actual numeric values (integers or floats), not string representations with currency symbols.
3. Clean and trim all string outputs.
4. Filter out subtotals, totals, tax summary, or shipping rows from the line_items list.

FEW-SHOT EXAMPLE:
Input:
ACME Corp
Invoice #: INV-99881
Date: Oct 14, 2025
Bill To: John Doe
Description | Qty | Rate | Amount
Cloud Subscription | 2 | $15.00 | $30.00
Consulting Hours | 5 | $100.00 | $500.00
Subtotal: $530.00
Tax (10%): $53.00
Total Due: $583.00 USD

Output:
{
  "vendor_name": "ACME Corp",
  "invoice_number": "INV-99881",
  "invoice_date": "2025-10-14",
  "currency": "USD",
  "total_amount": 583.00,
  "tax_amount": 53.00,
  "line_items": [
    {
      "description": "Cloud Subscription",
      "quantity": 2,
      "unit_price": 15.00,
      "line_total": 30.00
    },
    {
      "description": "Consulting Hours",
      "quantity": 5,
      "unit_price": 100.00,
      "line_total": 500.00
    }
  ]
}

Now extract data from this invoice source:
{text}
{table_section}`
};

async function run() {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error("MONGODB_URI is required to seed prompt data");
  }

  await mongoose.connect(mongoUri);

  const existing = await Prompt.findOne({ version: PROMPT_V2.version });
  if (existing) {
    console.log("Prompt v2 already exists. No changes made.");
    return;
  }

  await Prompt.create(PROMPT_V2);
  console.log("Prompt v2 created successfully.");
}

run()
  .catch((error) => {
    console.error(`Seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.connection.close();
  });
