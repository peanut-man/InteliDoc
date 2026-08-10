from __future__ import annotations

import re
from typing import Any

from services.normalizer import normalize_number

FIELD_ALIASES: dict[str, list[str]] = {
    "invoice_number": [
        "invoice number",
        "invoice no",
        "invoice #",
        "inv #",
        "inv no",
        "bill id",
        "bill no",
        "doc no",
        "reference",
        "ref no",
    ],
    "invoice_date": ["invoice date", "date", "bill date", "issued on", "issue date"],
    "vendor_name": ["vendor", "seller", "supplier", "from", "issued by"],
    "total_amount": ["grand total", "total amount", "amount due", "total due", "net payable"],
    "tax_amount": ["tax", "sales tax", "gst", "vat", "cgst", "sgst", "igst"],
    "currency": ["currency", "curr", "bill currency"],
}

LINE_ITEM_ALIASES: dict[str, list[str]] = {
    "description": ["description", "item", "product", "service", "details", "particular"],
    "quantity": ["qty", "quantity", "units", "nos", "count"],
    "unit_price": ["unit price", "rate", "price", "unit cost", "amount each"],
    "line_total": ["line total", "amount", "total", "value", "net amount"],
}

SKIP_LINES = (
    "subtotal",
    "sub total",
    "total due",
    "grand total",
    "amount due",
    "balance due",
)


def _clean_text(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _row_cells(row: list[Any]) -> list[str]:
    return [_clean_text(cell) for cell in row if _clean_text(cell)]


def _looks_numeric(text: str) -> bool:
    cleaned = re.sub(r"[\s\d.,$%\u20b9\u20ac\u00a3\u00a5+\-]", "", text)
    has_digit = bool(re.search(r"\d", text))
    is_date = bool(re.search(r"\d{1,4}[-/]\d{1,4}[-/]\d{1,4}", text))
    
    if not has_digit or is_date:
        return False
        
    return len(cleaned) == 0 or (len(cleaned) / len(text) < 0.25)


def _find_alias_index(header: list[str], aliases: list[str]) -> int | None:
    lowered = [col.lower() for col in header]
    for idx, col in enumerate(lowered):
        for alias in aliases:
            if alias in col:
                return idx
    return None


def _best_header_row(table: list[list[Any]]) -> tuple[int | None, dict[str, int | None]]:
    best_index: int | None = None
    best_score = -1
    best_map: dict[str, int | None] = {"description": None, "quantity": None, "unit_price": None, "line_total": None}

    for idx, row in enumerate(table[:4]):
        header = [str(cell or "").strip().lower() for cell in row]
        col_map = {key: _find_alias_index(header, aliases) for key, aliases in LINE_ITEM_ALIASES.items()}
        score = sum(1 for value in col_map.values() if value is not None)
        if score > best_score:
            best_score = score
            best_index = idx if score > 0 else None
            best_map = col_map

    return best_index, best_map


def _parse_row_with_map(cells: list[str], col_map: dict[str, int | None]) -> dict[str, Any] | None:
    desc_idx = col_map.get("description")
    if desc_idx is None or desc_idx >= len(cells):
        return None

    description = cells[desc_idx].strip()
    if not description or description.lower() in SKIP_LINES:
        return None

    def cell_value(key: str) -> str:
        idx = col_map.get(key)
        if idx is None or idx >= len(cells):
            return ""
        return cells[idx]

    quantity = normalize_number(cell_value("quantity"))
    unit_price = normalize_number(cell_value("unit_price"))
    line_total = normalize_number(cell_value("line_total"))

    if quantity <= 0:
        quantity = 1.0

    if line_total <= 0 and quantity > 0 and unit_price > 0:
        line_total = round(quantity * unit_price, 2)
    if unit_price <= 0 and quantity > 0 and line_total > 0:
        unit_price = round(line_total / quantity, 2)

    if unit_price <= 0 and line_total <= 0:
        return None

    return {
        "description": description,
        "quantity": float(quantity),
        "unit_price": float(unit_price),
        "line_total": float(line_total),
    }


def _parse_row_heuristic(cells: list[str]) -> dict[str, Any] | None:
    if not cells:
        return None

    joined = " ".join(cells)
    if any(token in joined.lower() for token in SKIP_LINES):
        return None

    numeric_values: list[float] = []
    text_parts: list[str] = []

    for cell in cells:
        if _looks_numeric(cell):
            value = normalize_number(cell)
            if value > 0:
                numeric_values.append(value)
        else:
            text_parts.append(cell)

    description = " ".join(text_parts).strip() if text_parts else cells[0].strip()
    if not description:
        return None

    if len(numeric_values) >= 3:
        quantity, unit_price, line_total = numeric_values[0], numeric_values[1], numeric_values[-1]
    elif len(numeric_values) == 2:
        quantity, unit_price = numeric_values[0], numeric_values[1]
        line_total = round(quantity * unit_price, 2)
    elif len(numeric_values) == 1:
        quantity, unit_price, line_total = 1.0, numeric_values[0], numeric_values[0]
    else:
        return None

    if quantity <= 0:
        quantity = 1.0

    return {
        "description": description,
        "quantity": float(quantity),
        "unit_price": float(unit_price),
        "line_total": float(line_total),
    }


def extract_line_items(tables: list[list[list[Any]]], text: str) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []

    for table_group in tables or []:
        for table in table_group or []:
            if not table or len(table) < 2:
                continue

            header_index, col_map = _best_header_row(table)
            start_idx = (header_index + 1) if header_index is not None else 0

            for row in table[start_idx:]:
                cells = _row_cells(row)
                if not cells:
                    continue

                parsed = None
                if header_index is not None:
                    parsed = _parse_row_with_map(cells, col_map)
                if parsed is None:
                    parsed = _parse_row_heuristic(cells)

                if parsed:
                    items.append(parsed)

    # Text fallback if tables are empty or weak.
    if len(items) < 1:
        for raw_line in (text or "").splitlines():
            line = _clean_text(raw_line)
            if not line or any(skip in line.lower() for skip in SKIP_LINES):
                continue

            match = re.match(r"^(.+?)\s+([0-9.,$%\u20b9\u20ac\u00a3\u00a5\-]+)\s+([0-9.,$%\u20b9\u20ac\u00a3\u00a5\-]+)(?:\s+([0-9.,$%\u20b9\u20ac\u00a3\u00a5\-]+))?$", line)
            if not match:
                continue

            description = match.group(1).strip()
            n1 = normalize_number(match.group(2))
            n2 = normalize_number(match.group(3))
            n3 = normalize_number(match.group(4)) if match.group(4) else 0.0

            if n3 > 0:
                quantity, unit_price, line_total = n1, n2, n3
            else:
                quantity, unit_price = n1, n2
                line_total = round(quantity * unit_price, 2)

            if quantity <= 0:
                quantity = 1.0

            if description and (unit_price > 0 or line_total > 0):
                items.append(
                    {
                        "description": description,
                        "quantity": float(quantity),
                        "unit_price": float(unit_price),
                        "line_total": float(line_total),
                    }
                )

    # Dedupe preserving order.
    seen: set[tuple[str, float, float, float]] = set()
    deduped: list[dict[str, Any]] = []
    for item in items:
        key = (
            item["description"].strip().lower(),
            round(float(item["quantity"]), 3),
            round(float(item["unit_price"]), 3),
            round(float(item["line_total"]), 3),
        )
        if key in seen:
            continue
        seen.add(key)
        deduped.append(item)

    return deduped


def _extract_by_alias(text: str, aliases: list[str], value_pattern: str) -> str:
    for alias in aliases:
        pattern = rf"{re.escape(alias)}\s*[:#-]?\s*({value_pattern})"
        match = re.search(pattern, text, flags=re.I)
        if match:
            return _clean_text(match.group(1))
    return ""


def parse_invoice_rules(text: str, tables: list[list[list[Any]]]) -> dict[str, Any]:
    clean_text = text or ""
    lines = [_clean_text(line) for line in clean_text.splitlines() if _clean_text(line)]

    vendor_name = _extract_by_alias(clean_text, FIELD_ALIASES["vendor_name"], r"[^\n]{2,120}")
    if not vendor_name and lines:
        skip_headers = {"invoice", "tax invoice", "bill", "statement", "receipt", "proforma", "purchase order", "po"}
        for line in lines[:3]:
            cleaned_line = line.strip().lower()
            if not any(header in cleaned_line for header in skip_headers) and len(line) > 2:
                vendor_name = line
                break
        if not vendor_name:
            vendor_name = lines[0]

    invoice_number = _extract_by_alias(clean_text, FIELD_ALIASES["invoice_number"], r"[A-Za-z0-9\-/#]{2,80}")
    invoice_date = _extract_by_alias(
        clean_text,
        FIELD_ALIASES["invoice_date"],
        r"(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})",
    )

    currency = _extract_by_alias(clean_text, FIELD_ALIASES["currency"], r"[A-Za-z$\u20b9\u20ac\u00a3\u00a5]{1,6}")

    total_raw = _extract_by_alias(clean_text, FIELD_ALIASES["total_amount"], r"[A-Za-z$\u20b9\u20ac\u00a3\u00a5\s0-9,.-]{1,30}")
    tax_raw = _extract_by_alias(clean_text, FIELD_ALIASES["tax_amount"], r"[A-Za-z$\u20b9\u20ac\u00a3\u00a5\s0-9,.-]{1,30}")

    # Fallback totals by scanning labeled lines when aliases are missed.
    if not total_raw:
        for line in lines:
            if any(tag in line.lower() for tag in FIELD_ALIASES["total_amount"]):
                numbers = re.findall(r"[0-9][0-9,]*(?:\.[0-9]{1,2})?", line)
                if numbers:
                    total_raw = numbers[-1]
                    break

    if not tax_raw:
        for line in lines:
            if any(tag in line.lower() for tag in FIELD_ALIASES["tax_amount"]):
                numbers = re.findall(r"[0-9][0-9,]*(?:\.[0-9]{1,2})?", line)
                if numbers:
                    tax_raw = numbers[-1]
                    break

    line_items = extract_line_items(tables, clean_text)

    return {
        "vendor_name": vendor_name,
        "invoice_number": invoice_number,
        "invoice_date": invoice_date,
        "currency": currency,
        "total_amount": normalize_number(total_raw),
        "tax_amount": normalize_number(tax_raw),
        "line_items": line_items,
    }
