from __future__ import annotations

import re
from datetime import datetime
from typing import Any

CURRENCY_CODE_MAP: dict[str, str] = {
    "USD": "USD",
    "US$": "USD",
    "INR": "INR",
    "RS": "INR",
    "EUR": "EUR",
    "GBP": "GBP",
    "AED": "AED",
    "CAD": "CAD",
    "AUD": "AUD",
    "JPY": "JPY",
    "SGD": "SGD",
    "CHF": "CHF",
    "CNY": "CNY",
}

CURRENCY_SYMBOL_MAP: dict[str, str] = {
    "$": "USD",
    "\u20b9": "INR",
    "\u20ac": "EUR",
    "\u00a3": "GBP",
    "\u00a5": "JPY",
}

DEFAULT_INVOICE: dict[str, Any] = {
    "vendor_name": "",
    "invoice_number": "",
    "invoice_date": "",
    "currency": "",
    "total_amount": 0.0,
    "tax_amount": 0.0,
    "line_items": [],
}


def normalize_number(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)

    raw = str(value).strip()
    if not raw:
        return 0.0

    raw = re.sub(r"(?:USD|INR|EUR|GBP|AED|CAD|AUD|JPY|SGD|CHF|CNY)", "", raw, flags=re.I)
    raw = raw.replace(",", "")
    raw = raw.replace("$", "").replace("\u20b9", "").replace("\u20ac", "")
    raw = raw.replace("\u00a3", "").replace("\u00a5", "")
    raw = re.sub(r"[^0-9.\-]", "", raw)

    if raw.count(".") > 1:
        first = raw.find(".")
        raw = raw[: first + 1] + raw[first + 1 :].replace(".", "")

    try:
        return float(raw)
    except ValueError:
        return 0.0


def normalize_currency(raw_currency: Any, source_text: str = "") -> str:
    candidate = str(raw_currency or "").strip().upper()

    if candidate in CURRENCY_CODE_MAP:
        return CURRENCY_CODE_MAP[candidate]

    candidate = re.sub(r"[^A-Z$\u20b9\u20ac\u00a3\u00a5]", "", candidate)
    if candidate in CURRENCY_CODE_MAP:
        return CURRENCY_CODE_MAP[candidate]
    if candidate in CURRENCY_SYMBOL_MAP:
        return CURRENCY_SYMBOL_MAP[candidate]

    upper_text = (source_text or "").upper()
    for code in ("USD", "INR", "EUR", "GBP", "AED", "CAD", "AUD", "JPY", "SGD", "CHF", "CNY"):
        if re.search(rf"\b{code}\b", upper_text):
            return code

    for symbol, code in CURRENCY_SYMBOL_MAP.items():
        if symbol in source_text:
            return code

    if "RUPEE" in upper_text or ("GST" in upper_text and "INDIA" in upper_text):
        return "INR"

    return ""


def normalize_date(raw_date: Any) -> str:
    text = str(raw_date or "").strip()
    if not text:
        return ""

    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return text

    formats = [
        "%d/%m/%Y",
        "%m/%d/%Y",
        "%d-%m-%Y",
        "%m-%d-%Y",
        "%Y/%m/%d",
        "%Y-%m-%d",
        "%d.%m.%Y",
        "%d %b %Y",
        "%d %B %Y",
        "%b %d, %Y",
        "%B %d, %Y",
    ]
    for fmt in formats:
        try:
            return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue

    match = re.search(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", text)
    if match:
        first, second, year = int(match.group(1)), int(match.group(2)), int(match.group(3))
        if first > 12:
            day, month = first, second
        else:
            month, day = first, second
        if 1 <= month <= 12 and 1 <= day <= 31:
            return f"{year:04d}-{month:02d}-{day:02d}"

    return ""


def normalize_line_items(raw_items: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_items, list):
        return []

    normalized: list[dict[str, Any]] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue

        description = str(item.get("description", "")).strip()
        if not description:
            continue

        quantity = normalize_number(item.get("quantity", 1))
        if quantity <= 0:
            quantity = 1.0

        unit_price = normalize_number(item.get("unit_price", 0))
        line_total = normalize_number(item.get("line_total", 0))

        if line_total <= 0 and quantity > 0 and unit_price > 0:
            line_total = round(quantity * unit_price, 2)
        if unit_price <= 0 and quantity > 0 and line_total > 0:
            unit_price = round(line_total / quantity, 2)

        normalized.append(
            {
                "description": description,
                "quantity": float(quantity),
                "unit_price": float(unit_price),
                "line_total": float(line_total),
            }
        )

    return normalized


def normalize_invoice(raw: dict[str, Any] | None, source_text: str = "") -> dict[str, Any]:
    data = dict(DEFAULT_INVOICE)
    if isinstance(raw, dict):
        data.update(raw)

    normalized = {
        "vendor_name": str(data.get("vendor_name", "")).strip(),
        "invoice_number": str(data.get("invoice_number", "")).strip(),
        "invoice_date": normalize_date(data.get("invoice_date", "")),
        "currency": normalize_currency(data.get("currency", ""), source_text),
        "total_amount": float(normalize_number(data.get("total_amount", 0))),
        "tax_amount": float(normalize_number(data.get("tax_amount", 0))),
        "line_items": normalize_line_items(data.get("line_items", [])),
    }

    if normalized["total_amount"] > 0 and normalized["tax_amount"] > normalized["total_amount"]:
        normalized["tax_amount"] = 0.0

    return normalized


def normalize_number(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)

    raw = str(value).strip()
    if not raw:
        return 0.0

    # Drop known currency symbols/codes and separators while preserving sign/decimal.
    raw = re.sub(r"(?:USD|INR|EUR|GBP|AED|CAD|AUD|JPY|SGD|CHF|CNY)", "", raw, flags=re.I)
    raw = raw.replace(",", "")
    raw = raw.replace("$", "").replace("\u20b9", "").replace("\u20ac", "")
    raw = raw.replace("\u00a3", "").replace("\u00a5", "")
    raw = re.sub(r"[^0-9.\-]", "", raw)

    # Keep only the first decimal point.
    if raw.count(".") > 1:
        first = raw.find(".")
        raw = raw[: first + 1] + raw[first + 1 :].replace(".", "")

    try:
        return float(raw)
    except ValueError:
        return 0.0


def normalize_currency(raw_currency: Any, source_text: str = "") -> str:
    candidate = str(raw_currency or "").strip().upper()

    if candidate in CURRENCY_CODE_MAP:
        return CURRENCY_CODE_MAP[candidate]

    candidate = re.sub(r"[^A-Z$\u20b9\u20ac\u00a3\u00a5]", "", candidate)
    if candidate in CURRENCY_CODE_MAP:
        return CURRENCY_CODE_MAP[candidate]
    if candidate in CURRENCY_SYMBOL_MAP:
        return CURRENCY_SYMBOL_MAP[candidate]

    upper_text = (source_text or "").upper()

    for code in ("USD", "INR", "EUR", "GBP", "AED", "CAD", "AUD", "JPY", "SGD", "CHF", "CNY"):
        if re.search(rf"\b{code}\b", upper_text):
            return code

    for symbol, code in CURRENCY_SYMBOL_MAP.items():
        if symbol in source_text:
            return code

    if "RUPEE" in upper_text or "GST" in upper_text and "INDIA" in upper_text:
        return "INR"

    return ""


def normalize_date(raw_date: Any) -> str:
    text = str(raw_date or "").strip()
    if not text:
        return ""

    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return text

    formats = [
        "%d/%m/%Y",
        "%m/%d/%Y",
        "%d-%m-%Y",
        "%m-%d-%Y",
        "%Y/%m/%d",
        "%Y-%m-%d",
        "%d.%m.%Y",
        "%d %b %Y",
        "%d %B %Y",
        "%b %d, %Y",
        "%B %d, %Y",
    ]
    for fmt in formats:
        try:
            return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue

    match = re.search(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", text)
    if match:
        first, second, year = int(match.group(1)), int(match.group(2)), int(match.group(3))
        if first > 12:
            day, month = first, second
        else:
            month, day = first, second
        if 1 <= month <= 12 and 1 <= day <= 31:
            return f"{year:04d}-{month:02d}-{day:02d}"

    return ""


def normalize_line_items(raw_items: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_items, list):
        return []

    normalized: list[dict[str, Any]] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue

        description = str(item.get("description", "")).strip()
        if not description:
            continue

        quantity = normalize_number(item.get("quantity", 1))
        if quantity <= 0:
            quantity = 1.0

        unit_price = normalize_number(item.get("unit_price", 0))
        line_total = normalize_number(item.get("line_total", 0))

        if line_total <= 0 and quantity > 0 and unit_price > 0:
            line_total = round(quantity * unit_price, 2)
        if unit_price <= 0 and quantity > 0 and line_total > 0:
            unit_price = round(line_total / quantity, 2)

        normalized.append(
            {
                "description": description,
                "quantity": float(quantity),
                "unit_price": float(unit_price),
                "line_total": float(line_total),
            }
        )

    return normalized


def normalize_invoice(raw: dict[str, Any] | None, source_text: str = "") -> dict[str, Any]:
    data = dict(DEFAULT_INVOICE)
    if isinstance(raw, dict):
        data.update(raw)

    normalized = {
        "vendor_name": str(data.get("vendor_name", "")).strip(),
        "invoice_number": str(data.get("invoice_number", "")).strip(),
        "invoice_date": normalize_date(data.get("invoice_date", "")),
        "currency": normalize_currency(data.get("currency", ""), source_text),
        "total_amount": float(normalize_number(data.get("total_amount", 0))),
        "tax_amount": float(normalize_number(data.get("tax_amount", 0))),
        "line_items": normalize_line_items(data.get("line_items", [])),
    }

    # Ensure tax does not exceed total when both exist.
    if normalized["total_amount"] > 0 and normalized["tax_amount"] > normalized["total_amount"]:
        normalized["tax_amount"] = 0.0

    return normalized
