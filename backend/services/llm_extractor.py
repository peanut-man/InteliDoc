from __future__ import annotations

import json
import os
import re
from typing import Any


class LLMExtractionError(Exception):
    pass


DEFAULT_PROMPT_TEMPLATE = (
    "PROMPT_VERSION: invoice-extraction-v2.0\n"
    "You are a deterministic invoice extraction engine.\n"
    "Return exactly one JSON object and nothing else.\n\n"
    "STRICT OUTPUT RULES:\n"
    "1) Output must be valid JSON (no markdown, no comments).\n"
    "2) Output must follow this exact schema and key order:\n"
    "{\n"
    '  "vendor_name": string | null,\n'
    '  "invoice_number": string | null,\n'
    '  "invoice_date": string | null,\n'
    '  "currency": string | null,\n'
    '  "total_amount": number | null,\n'
    '  "tax_amount": number | null,\n'
    '  "line_items": [\n'
    "    {\n"
    '      "description": string,\n'
    '      "quantity": number,\n'
    '      "unit_price": number,\n'
    '      "line_total": number\n'
    "    }\n"
    "  ]\n"
    "}\n"
    "3) If a top-level field is missing, ambiguous, or not found, return null for that field.\n"
    "4) Never invent values. If not present in source, use null.\n"
    "5) Normalize invoice_date to YYYY-MM-DD when parseable, else null.\n"
    "6) Currency must be ISO code if inferable (USD, INR, EUR, GBP, AED, CAD, AUD, JPY, SGD, CHF, CNY).\n"
    "   Map symbols where possible: $->USD, \u20b9->INR, \u20ac->EUR, \u00a3->GBP, \u00a5->JPY.\n"
    "7) line_items: include all valid line rows from tables/text blocks.\n"
    "   - If quantity missing but price exists, set quantity=1.\n"
    "   - If line_total missing and quantity+unit_price exist, compute line_total=quantity*unit_price.\n"
    "   - If unit_price missing and quantity+line_total exist, compute unit_price=line_total/quantity.\n"
    "   - Skip subtotal/tax/total summary rows.\n"
    "8) Numeric fields must be numbers (no commas/currency symbols in output).\n"
    "9) If no line items found, return an empty list.\n\n"
    "FEW-SHOT EXAMPLES:\n"
    "Example A Input Snippet:\n"
    "Invoice No: INV-1023\\n"
    "Date: 03/12/2025\\n"
    "Currency: USD\\n"
    "Widget A   2   $50.00   $100.00\\n"
    "Grand Total: $118.00\\n"
    "Tax: $18.00\n"
    "Example A Output:\n"
    "{\n"
    '  "vendor_name": null,\n'
    '  "invoice_number": "INV-1023",\n'
    '  "invoice_date": "2025-03-12",\n'
    '  "currency": "USD",\n'
    '  "total_amount": 118.0,\n'
    '  "tax_amount": 18.0,\n'
    '  "line_items": [{"description":"Widget A","quantity":2,"unit_price":50.0,"line_total":100.0}]\n'
    "}\n\n"
    "Example B Input Snippet:\n"
    "Bill ID: B-77\\n"
    "Inv Date: 2025-11-01\\n"
    "Particulars | Qty | Amount\\n"
    "Consulting Service | 3 | INR 4500\\n"
    "Amount Due: INR 13500\n"
    "Example B Output:\n"
    "{\n"
    '  "vendor_name": null,\n'
    '  "invoice_number": "B-77",\n'
    '  "invoice_date": "2025-11-01",\n'
    '  "currency": "INR",\n'
    '  "total_amount": 13500.0,\n'
    '  "tax_amount": null,\n'
    '  "line_items": [{"description":"Consulting Service","quantity":3,"unit_price":4500.0,"line_total":13500.0}]\n'
    "}\n\n"
    "Now extract from this invoice source:\n"
    "Invoice text:\n{text}{table_section}"
)


def _format_tables(tables: list[list[list[str]]]) -> str:
    chunks: list[str] = []
    for page_idx, group in enumerate(tables or [], start=1):
        for table_idx, table in enumerate(group or [], start=1):
            if not table:
                continue
            rows = []
            for row in table:
                cells = [str(cell or "").strip() for cell in row]
                if any(cells):
                    rows.append(" | ".join(cells))
            if rows:
                chunks.append(f"Page {page_idx} Table {table_idx}:\n" + "\n".join(rows))
    return "\n\n".join(chunks)


def _extract_json_from_text(content: str) -> dict[str, Any]:
    content = (content or "").strip()
    if not content:
        raise LLMExtractionError("LLM returned empty content")

    try:
        return json.loads(content)
    except json.JSONDecodeError:
        pass

    fenced = re.search(r"```(?:json)?\s*(\{[\s\S]*\})\s*```", content, re.I)
    if fenced:
        try:
            return json.loads(fenced.group(1))
        except json.JSONDecodeError:
            pass

    brace = re.search(r"(\{[\s\S]*\})", content)
    if brace:
        try:
            return json.loads(brace.group(1))
        except json.JSONDecodeError:
            pass

    raise LLMExtractionError("LLM returned non-JSON output")
class LLMExtractor:
    def __init__(self) -> None:
        self.api_key = os.getenv("GROQ_API_KEY", "").strip()
        self.model = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

    def is_enabled(self) -> bool:
        return bool(self.api_key)

    def extract(self, text: str, tables: list[list[list[str]]], prompt_template: str | None = None) -> dict[str, Any]:
        if not self.is_enabled():
            raise LLMExtractionError("GROQ_API_KEY not configured")

        try:
            from groq import Groq
        except ImportError as exc:
            raise LLMExtractionError("groq package missing") from exc

        table_block = _format_tables(tables)
        table_section = f"\n\nTables:\n{table_block}" if table_block else ""
        template = prompt_template or DEFAULT_PROMPT_TEMPLATE
        if "{text}" not in template:
            template = template + "\n\nInvoice text:\n{text}{table_section}"
        prompt = template.replace("{text}", text).replace("{table_section}", table_section)

        try:
            client = Groq(api_key=self.api_key)
            response = client.chat.completions.create(
                model=self.model,
                temperature=0,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": "You are an expert invoice parser. Return valid JSON only."},
                    {"role": "user", "content": prompt},
                ],
            )
        except Exception as exc:
            raise LLMExtractionError(f"Groq call failed: {exc}") from exc

        content = response.choices[0].message.content if response.choices else ""
        return _extract_json_from_text(content or "")
