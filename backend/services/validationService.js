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
const CRITICAL_FIELDS = ["vendor_name", "invoice_number", "invoice_date", "currency", "total_amount"];
const TOTAL_TOLERANCE = 0.01;
const SOFT_TOLERANCE = 1.0;
const MAX_ERROR_PENALTY = 60;
const ERROR_PENALTY_PER_ERROR = 12;
const MAX_WARNING_PENALTY = 25;
const WARNING_PENALTY_PER_WARNING = 4;
const CRITICAL_MISSING_PENALTY = 20;
const NON_CRITICAL_MISSING_PENALTY = 8;
const MINOR_MISMATCH_PENALTY = 5;
const LINE_ITEM_COMPLETENESS_WEIGHT = 15;

const EXTRACTION_SOURCE_ADJUSTMENTS = {
  llm: 3,
  hybrid: 0,
  fallback: -12
};

const KNOWN_CURRENCY_CODES = ["USD", "INR", "EUR", "GBP", "AED", "CAD", "AUD", "JPY", "SGD", "CHF", "CNY"];
const CURRENCY_SYMBOL_TO_CODE = {
  $: "USD",
  "\u20b9": "INR",
  "\u20ac": "EUR",
  "\u00a3": "GBP",
  "\u00a5": "JPY"
};

const toNumber = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string") {
    const cleaned = value
      .replace(/,/g, "")
      .replace(/[A-Za-z]{3}/g, "")
      .replace(/[\u20b9\u20ac\u00a3\u00a5$]/g, "")
      .trim();
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
};

const detectCurrencyToken = (value) => {
  if (value === undefined || value === null) {
    return "";
  }

  const text = String(value).toUpperCase();
  const codeMatch = text.match(/\b([A-Z]{3})\b/);
  if (codeMatch && KNOWN_CURRENCY_CODES.includes(codeMatch[1])) {
    return codeMatch[1];
  }

  for (const [symbol, code] of Object.entries(CURRENCY_SYMBOL_TO_CODE)) {
    if (String(value).includes(symbol)) {
      return code;
    }
  }

  return "";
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
  const warnings = [];
  const normalizedData = {
    ...extractedData,
    invoice_date: normalizeDate(extractedData.invoice_date),
    total_amount: toNumber(extractedData.total_amount),
    tax_amount: toNumber(extractedData.tax_amount),
    line_items: Array.isArray(extractedData.line_items) ? extractedData.line_items : [],
    extraction_source: String(extractedData.extraction_source || "").trim().toLowerCase()
  };

  let missingPenalty = 0;
  let minorMismatchCount = 0;

  REQUIRED_TOP_LEVEL_FIELDS.forEach((field) => {
    const value = normalizedData[field];
    const isMissing =
      value === undefined ||
      value === null ||
      (typeof value === "string" && value.trim() === "") ||
      (field === "line_items" && (!Array.isArray(value) || value.length === 0));

    if (isMissing) {
      errors.push(`Missing required field: ${field}`);
      if (CRITICAL_FIELDS.includes(field)) {
        missingPenalty += CRITICAL_MISSING_PENALTY;
      } else {
        missingPenalty += NON_CRITICAL_MISSING_PENALTY;
      }
    }
  });

  if (extractedData.invoice_date && !normalizedData.invoice_date) {
    errors.push("Malformed invoice_date. Expected a recognizable date format.");
  }

  if (normalizedData.invoice_date) {
    const invoiceDate = new Date(`${normalizedData.invoice_date}T00:00:00Z`);
    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (!Number.isNaN(invoiceDate.getTime()) && invoiceDate > todayUtc) {
      warnings.push(`Invoice date appears in the future: ${normalizedData.invoice_date}`);
    }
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

    const expectedLineTotal = normalizedItem.quantity * normalizedItem.unit_price;
    const lineDiff = Math.abs(expectedLineTotal - normalizedItem.line_total);
    if (normalizedItem.quantity > 0 && normalizedItem.unit_price > 0 && normalizedItem.line_total > 0) {
      if (lineDiff > SOFT_TOLERANCE) {
        errors.push(
          `Line item mismatch at index ${index}: quantity*unit_price=${expectedLineTotal.toFixed(2)} but line_total=${normalizedItem.line_total.toFixed(2)}`
        );
      } else if (lineDiff > TOTAL_TOLERANCE) {
        warnings.push(
          `Line item rounding difference at index ${index}: quantity*unit_price=${expectedLineTotal.toFixed(2)} vs line_total=${normalizedItem.line_total.toFixed(2)}`
        );
        minorMismatchCount += 1;
      }
    }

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
      if (withTaxDifference > SOFT_TOLERANCE) {
        errors.push(
          `Cross-field total mismatch: sum(line_items) + tax_amount = ${(lineItemsSum + taxAmount).toFixed(2)} does not align with total_amount=${totalAmount.toFixed(2)}`
        );
      } else {
        warnings.push(
          `Cross-field rounding difference: sum(line_items)+tax=${(lineItemsSum + taxAmount).toFixed(2)} vs total_amount=${totalAmount.toFixed(2)}`
        );
        minorMismatchCount += 1;
      }
    }
  }

  const declaredCurrency = String(normalizedData.currency || "").trim().toUpperCase();
  const discoveredCurrencies = new Set();
  [
    extractedData.total_amount,
    extractedData.tax_amount,
    ...(Array.isArray(extractedData.line_items) ? extractedData.line_items.flatMap((item = {}) => [item.unit_price, item.line_total]) : [])
  ].forEach((value) => {
    const token = detectCurrencyToken(value);
    if (token) {
      discoveredCurrencies.add(token);
    }
  });

  if (discoveredCurrencies.size > 1) {
    errors.push(`Currency inconsistency detected across amounts: ${Array.from(discoveredCurrencies).join(", ")}`);
  } else if (discoveredCurrencies.size === 1 && declaredCurrency) {
    const onlyDetected = Array.from(discoveredCurrencies)[0];
    if (onlyDetected !== declaredCurrency) {
      errors.push(`Currency mismatch: invoice currency is ${declaredCurrency} but amount values indicate ${onlyDetected}`);
    }
  } else if (discoveredCurrencies.size === 0 && declaredCurrency) {
    warnings.push("Currency symbols/codes were not found in amount fields to cross-verify declared currency.");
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

  const fieldPresenceScore = (presentRequiredCount / REQUIRED_TOP_LEVEL_FIELDS.length) * 55;
  const normalizedLineItems = Array.isArray(normalizedData.line_items) ? normalizedData.line_items : [];
  const lineCompletenessRatio =
    normalizedLineItems.length === 0
      ? 0
      : normalizedLineItems.reduce((sum, item) => {
          const present = REQUIRED_LINE_ITEM_FIELDS.reduce((acc, field) => {
            const value = item[field];
            const exists =
              value !== undefined &&
              value !== null &&
              !(typeof value === "string" && value.trim() === "") &&
              !(typeof value === "number" && !Number.isFinite(value));
            return acc + (exists ? 1 : 0);
          }, 0);
          return sum + present / REQUIRED_LINE_ITEM_FIELDS.length;
        }, 0) / normalizedLineItems.length;
  const lineCompletenessScore = lineCompletenessRatio * LINE_ITEM_COMPLETENESS_WEIGHT;

  const extractionSourceAdjustment = Object.prototype.hasOwnProperty.call(
    EXTRACTION_SOURCE_ADJUSTMENTS,
    normalizedData.extraction_source
  )
    ? EXTRACTION_SOURCE_ADJUSTMENTS[normalizedData.extraction_source]
    : -6;

  const errorPenalty = Math.min(MAX_ERROR_PENALTY, errors.length * ERROR_PENALTY_PER_ERROR);
  const warningPenalty = Math.min(MAX_WARNING_PENALTY, warnings.length * WARNING_PENALTY_PER_WARNING);
  const minorMismatchPenalty = minorMismatchCount * MINOR_MISMATCH_PENALTY;

  const weightedRaw =
    30 +
    fieldPresenceScore +
    lineCompletenessScore +
    extractionSourceAdjustment -
    missingPenalty -
    errorPenalty -
    warningPenalty -
    minorMismatchPenalty;

  const confidenceScore = Number(Math.max(0, Math.min(100, weightedRaw)).toFixed(2));

  return {
    normalized_data: normalizedData,
    errors,
    warnings,
    confidence_score: confidenceScore,
    confidence_breakdown: {
      base_score: 30,
      field_presence_score: Number(fieldPresenceScore.toFixed(2)),
      line_item_completeness_score: Number(lineCompletenessScore.toFixed(2)),
      extraction_source_adjustment: extractionSourceAdjustment,
      missing_penalty: missingPenalty,
      error_penalty: Number(errorPenalty.toFixed(2)),
      warning_penalty: Number(warningPenalty.toFixed(2)),
      minor_mismatch_penalty: minorMismatchPenalty,
      final_score: confidenceScore
    }
  };
};

module.exports = {
  validateExtractedInvoiceData
};