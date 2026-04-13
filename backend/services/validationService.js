const REQUIRED_TOP_LEVEL_FIELDS = [
  "vendor_name",
  "invoice_number",
  "invoice_date",
  "currency",
  "total_amount",
  "tax_amount",
  "line_items"
];

const REQUIRED_LINE_ITEM_FIELDS = ["description", "quantity", "unit_price", "line_total"];
const TOTAL_TOLERANCE = 0.01;
const MAX_ERROR_PENALTY = 50;
const ERROR_PENALTY_PER_ERROR = 7.5;

const toNumber = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string") {
    const cleaned = value.replace(/,/g, "").trim();
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
};

const pad2 = (value) => String(value).padStart(2, "0");

const normalizeDate = (input) => {
  if (!input) {
    return "";
  }

  const raw = String(input).trim();
  const isoMatch = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  const dmyMatch = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getUTCFullYear()}-${pad2(parsed.getUTCMonth() + 1)}-${pad2(parsed.getUTCDate())}`;
  }

  return "";
};

const validateExtractedInvoiceData = (extractedData = {}) => {
  const errors = [];
  const normalizedData = {
    ...extractedData,
    invoice_date: normalizeDate(extractedData.invoice_date),
    total_amount: toNumber(extractedData.total_amount),
    tax_amount: toNumber(extractedData.tax_amount),
    line_items: Array.isArray(extractedData.line_items) ? extractedData.line_items : []
  };

  REQUIRED_TOP_LEVEL_FIELDS.forEach((field) => {
    const value = normalizedData[field];
    const isMissing =
      value === undefined ||
      value === null ||
      (typeof value === "string" && value.trim() === "") ||
      (field === "line_items" && (!Array.isArray(value) || value.length === 0));

    if (isMissing) {
      errors.push(`Missing required field: ${field}`);
    }
  });

  if (extractedData.invoice_date && !normalizedData.invoice_date) {
    errors.push("Malformed invoice_date. Expected a recognizable date format.");
  }

  if (!String(normalizedData.vendor_name || "").trim()) {
    errors.push("Vendor name is missing or empty.");
  }

  if (String(normalizedData.currency || "").trim() && !/^[A-Z]{3}$/.test(String(normalizedData.currency).trim())) {
    errors.push("Currency must be a 3-letter ISO code (e.g., EUR, USD).");
  }

  if (normalizedData.total_amount > 0 && normalizedData.tax_amount > normalizedData.total_amount) {
    errors.push("tax_amount cannot be greater than total_amount.");
  }

  normalizedData.line_items = normalizedData.line_items.map((item = {}, index) => {
    const normalizedItem = {
      description: String(item.description || "").trim(),
      quantity: toNumber(item.quantity),
      unit_price: toNumber(item.unit_price),
      line_total: toNumber(item.line_total)
    };

    REQUIRED_LINE_ITEM_FIELDS.forEach((field) => {
      const value = normalizedItem[field];
      const isMissing =
        value === undefined ||
        value === null ||
        (typeof value === "string" && value.trim() === "");

      if (isMissing) {
        errors.push(`Missing line_items[${index}].${field}`);
      }
    });

    return normalizedItem;
  });

  const lineItemsSum = normalizedData.line_items.reduce((sum, item) => sum + toNumber(item.line_total), 0);
  const totalAmount = normalizedData.total_amount;
  const taxAmount = normalizedData.tax_amount;

  if (normalizedData.line_items.length > 0 && totalAmount > 0) {
    const directDifference = Math.abs(lineItemsSum - totalAmount);
    const withTaxDifference = Math.abs(lineItemsSum + taxAmount - totalAmount);
    const residualCharge = totalAmount - (lineItemsSum + taxAmount);

    // Allow small positive residuals (e.g., shipping/handling) even when no explicit field exists.
    const allowedResidual = Math.max(5, totalAmount * 0.05);
    const matchesWithResidual = residualCharge >= 0 && residualCharge <= allowedResidual;

    if (directDifference > TOTAL_TOLERANCE && withTaxDifference > TOTAL_TOLERANCE && !matchesWithResidual) {
      errors.push(
        `Line item total mismatch: sum(line_items.line_total)=${lineItemsSum.toFixed(2)} does not align with total_amount=${totalAmount.toFixed(2)} (tax_amount=${taxAmount.toFixed(2)})`
      );
    }
  }

  const presentRequiredCount = REQUIRED_TOP_LEVEL_FIELDS.reduce((count, field) => {
    const value = normalizedData[field];
    const isPresent =
      value !== undefined &&
      value !== null &&
      !(typeof value === "string" && value.trim() === "") &&
      !(field === "line_items" && (!Array.isArray(value) || value.length === 0));
    return count + (isPresent ? 1 : 0);
  }, 0);

  const fieldPresenceScore = (presentRequiredCount / REQUIRED_TOP_LEVEL_FIELDS.length) * 100;
  const errorPenalty = Math.min(MAX_ERROR_PENALTY, errors.length * ERROR_PENALTY_PER_ERROR);
  const confidenceScore = Number(Math.max(0, fieldPresenceScore - errorPenalty).toFixed(2));

  return {
    normalized_data: normalizedData,
    errors,
    confidence_score: confidenceScore
  };
};

module.exports = {
  validateExtractedInvoiceData
};