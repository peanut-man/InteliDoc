"""
extractor.py — Invoice extraction pipeline
==========================================

Design:
  PDFReader          -> raw text + tables from any PDF
  FieldRecovery      -> regex fallbacks for individual missing fields
  LLMClient          -> swappable LLM provider (OpenAI, mock)
  InvoiceExtractor   -> orchestrates the full pipeline

Public API:
  extract_invoice_data(file_path, prompt_template=None) -> Dict[str, Any]
"""

from __future__ import annotations

import json
import logging
import os
import re
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

import pdfplumber
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("invoice-extractor")

SERVICE_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SERVICE_DIR.parent
PROJECT_ROOT = BACKEND_DIR.parent


CURRENCY_CODES: frozenset[str] = frozenset(
    ["EUR", "USD", "GBP", "INR", "AED", "CAD", "AUD", "JPY", "SGD", "CHF", "CNY"]
)

CURRENCY_SYMBOLS: dict[str, str] = {"€": "EUR", "$": "USD", "£": "GBP", "¥": "JPY"}

LINE_ITEM_SKIP_TERMS: frozenset[str] = frozenset(
    [
        "subtotal",
        "sub total",
        "sales tax",
        "tax",
        "vat",
        "gst",
        "shipping",
        "shipping & handling",
        "handling",
        "freight",
        "total",
        "grand total",
        "amount due",
        "balance due",
        "total due",
        "total due by",
        "discount",
    ]
)

LINE_ITEM_SECTION_MARKERS: tuple[str, ...] = (
    "description",
    "item",
    "product",
    "service",
    "make/model",
    "unit price",
    "quantity",
    "qty",
)

COLUMN_ALIASES: dict[str, list[str]] = {
    "description": ["description", "item", "product", "make/model", "details", "service", "name"],
    "quantity": ["quantity", "qty", "qtty", "units", "unit"],
    "unit_price": ["unit price", "price", "rate", "unit cost", "cost"],
    "line_total": ["line total", "total", "amount"],
}


@dataclass
class LineItem:
    description: str
    quantity: float
    unit_price: float
    line_total: float

    def as_dict(self) -> dict:
        return {
            "description": self.description,
            "quantity": self.quantity,
            "unit_price": self.unit_price,
            "line_total": self.line_total,
        }


@dataclass
class InvoiceData:
    vendor_name: str = ""
    invoice_number: str = ""
    invoice_date: str = ""
    currency: str = ""
    total_amount: float = 0.0
    tax_amount: float = 0.0
    line_items: list[LineItem] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {
            "vendor_name": self.vendor_name,
            "invoice_number": self.invoice_number,
            "invoice_date": self.invoice_date,
            "currency": self.currency,
            "total_amount": self.total_amount,
            "tax_amount": self.tax_amount,
            "line_items": [item.as_dict() for item in self.line_items],
        }


class ExtractorError(Exception):
    pass


def _to_float(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    cleaned = re.sub(r"[€$£¥,\s]", "", str(value)).strip()
    try:
        return float(cleaned)
    except ValueError:
        return 0.0


def _clean_cell(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _looks_like_number(value: Any) -> bool:
    return bool(re.fullmatch(r"[€$£¥]?\s*[\d,.]+", _clean_cell(value)))


def _find_column_index(header: list[str], aliases: list[str]) -> Optional[int]:
    lowered = [h.lower() for h in header]
    for alias in aliases:
        for i, h in enumerate(lowered):
            if alias in h:
                return i
    return None


_MONTH_MAP: dict[str, int] = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}


def _normalize_date(raw: str) -> str:
    if not raw:
        return ""

    raw = raw.strip()

    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw):
        return raw

    month_name = re.search(
        r"(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})|([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})",
        raw,
    )
    if month_name:
        g = month_name.groups()
        if g[0]:
            day, mon_str, year = int(g[0]), g[1][:3].lower(), int(g[2])
        else:
            day, mon_str, year = int(g[4]), g[3][:3].lower(), int(g[5])
        month = _MONTH_MAP.get(mon_str)
        if month:
            return f"{year:04d}-{month:02d}-{day:02d}"

    dmy_or_mdy = re.fullmatch(r"(\d{1,2})[./\-](\d{1,2})[./\-](\d{4})", raw)
    if dmy_or_mdy:
        first, second, year = int(dmy_or_mdy.group(1)), int(dmy_or_mdy.group(2)), int(dmy_or_mdy.group(3))
        if first > 12 and 1 <= second <= 12:
            day, month = first, second
            return f"{year:04d}-{month:02d}-{day:02d}"
        if second > 12 and 1 <= first <= 12:
            month, day = first, second
            return f"{year:04d}-{month:02d}-{day:02d}"
        if 1 <= first <= 12 and 1 <= second <= 12:
            day, month = first, second
            return f"{year:04d}-{month:02d}-{day:02d}"

    ymd = re.fullmatch(r"(\d{4})[./\-](\d{1,2})[./\-](\d{1,2})", raw)
    if ymd:
        return f"{int(ymd.group(1)):04d}-{int(ymd.group(2)):02d}-{int(ymd.group(3)):02d}"

    logger.debug("Could not normalize date: %r", raw)
    return ""


class PDFReader:
    def __init__(self, file_path: str) -> None:
        candidate = Path(file_path)
        if candidate.is_absolute():
            resolved = candidate
        else:
            project_candidate = (PROJECT_ROOT / candidate).resolve()
            backend_candidate = (BACKEND_DIR / candidate).resolve()
            resolved = project_candidate if project_candidate.exists() else backend_candidate

        self.path = resolved
        if not self.path.exists():
            raise ExtractorError(f"File not found: {file_path}")
        if self.path.suffix.lower() != ".pdf":
            raise ExtractorError("Only PDF files are supported")

    def extract_text(self) -> str:
        try:
            with pdfplumber.open(self.path) as pdf:
                pages = [page.extract_text() or "" for page in pdf.pages]
            text = "\n".join(pages).strip()
            if not text:
                raise ExtractorError("No text extracted from PDF - may be a scanned image")
            return text
        except ExtractorError:
            raise
        except Exception as exc:
            raise ExtractorError(f"Failed to read PDF: {exc}") from exc

    def extract_tables(self) -> list[list[list[str]]]:
        try:
            with pdfplumber.open(self.path) as pdf:
                return [page.extract_tables() or [] for page in pdf.pages]
        except Exception as exc:
            logger.warning("Table extraction failed for %s: %s", self.path.name, exc)
            return []

    @staticmethod
    def format_tables_for_prompt(tables: list[list[list[str]]]) -> str:
        sections = []
        for page_i, table_group in enumerate(tables, 1):
            for table_i, table in enumerate(table_group, 1):
                if not table:
                    continue
                rows = [
                    " | ".join(_clean_cell(cell) for cell in row)
                    for row in table
                    if any(_clean_cell(cell) for cell in row)
                ]
                if rows:
                    sections.append(f"Page {page_i}, Table {table_i}:\n" + "\n".join(rows))
        return "\n\n".join(sections)

    def extract_left_margin_vertical_text(self) -> str:
        try:
            with pdfplumber.open(self.path) as pdf:
                letters: list[tuple[float, str]] = []
                for page in pdf.pages:
                    for word in page.extract_words() or []:
                        if word.get("x0", 9999) < 90:
                            letters.append((float(word.get("top", 0.0)), str(word.get("text", ""))))
                if not letters:
                    return ""
                letters.sort(key=lambda it: it[0])
                return "".join(letter for _, letter in letters)
        except Exception as exc:
            logger.debug("Could not extract left-margin vertical text: %s", exc)
            return ""


class FieldRecovery:
    @staticmethod
    def invoice_number(text: str) -> str:
        patterns = [
            r"invoice\s*(?:number|no\.?|#)\s*[:\-\s]+([A-Za-z0-9\-\/]*#?[A-Za-z0-9\-\/]+)",
            r"\binv(?:oice)?\s*#\s*([A-Za-z0-9\-\/]+)",
            r"\b([A-Z]{1,8}#\d{2,})\b",
            r"bill\s*(?:id|no\.?)\s*[:\-\s]+([A-Za-z0-9\-\/]+)",
        ]
        for pattern in patterns:
            match = re.search(pattern, text, re.I)
            if match:
                return match.group(1).strip().upper()
        return ""

    @staticmethod
    def invoice_date(text: str) -> str:
        month_pattern = (
            r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
            r"\s+\d{1,2},?\s+\d{4}"
            r"|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}"
        )

        label_match = re.search(
            rf"(?:invoice\s+)?date\s*[:\-]?\s*({month_pattern}|\d{{4}}[-/]\d{{2}}[-/]\d{{2}}|\d{{1,2}}[./-]\d{{1,2}}[./-]\d{{4}})",
            text,
            re.I | re.S,
        )
        if label_match:
            return label_match.group(1)

        for pattern in (
            month_pattern,
            r"\b\d{4}[-/]\d{2}[-/]\d{2}\b",
            r"\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b",
        ):
            for match in re.finditer(pattern, text, re.I):
                context_before = text[max(0, match.start() - 50):match.start()].lower()
                if "total" not in context_before and "due" not in context_before:
                    return match.group(0)

        return ""

    @staticmethod
    def currency(text: str) -> str:
        upper = text.upper()

        bracketed = re.search(rf"\[({'|'.join(CURRENCY_CODES)})\]", upper)
        if bracketed:
            return bracketed.group(1)

        code_match = re.search(
            rf"\b({'|'.join(sorted(CURRENCY_CODES, key=len, reverse=True))})\b",
            upper,
        )
        if code_match:
            return code_match.group(1)

        for symbol, code in CURRENCY_SYMBOLS.items():
            if symbol in text:
                return code

        # Locale fallback: some invoices omit currency symbols/codes.
        euro_hints = (
            "+33",
            "+34",
            "+39",
            "+49",
            "+351",
            "FRANCE",
            "SPAIN",
            "ITALY",
            "GERMANY",
            "PORTUGAL",
            "LISBON",
            "NARBONNE",
            "AUBERVILLIERS",
            "BENSHEIM",
            "HEIDELBERGER",
        )
        if any(hint in upper for hint in euro_hints):
            return "EUR"

        return ""

    @staticmethod
    def vendor_name(lines: list[str]) -> str:
        skip_patterns = re.compile(
            r"invoice|bill|receipt|tax invoice|@|tel:|fax:|http|www\.|^\d{3,}",
            re.I,
        )
        for line in lines[:6]:
            stripped = line.strip()
            if not stripped:
                continue
            if skip_patterns.search(stripped):
                continue
            cleaned = re.sub(r"\s*\binvoice\b.*$", "", stripped, flags=re.I).strip()
            if len(cleaned) > 2:
                return cleaned
        return lines[0].strip() if lines else ""

    @staticmethod
    def amounts(text: str) -> tuple[float, float]:
        total = 0.0
        tax = 0.0

        for line in text.splitlines():
            l = line.strip()
            if not l:
                continue

            lower_l = l.lower()
            numeric_tokens = re.findall(r"[\d,]+(?:\.\d{1,2})?", l)
            if not numeric_tokens:
                continue

            if any(token in lower_l for token in ("total due", "grand total", "amount due", "total payable", "total amount")):
                total = _to_float(numeric_tokens[-1])

            if any(token in lower_l for token in ("sales tax", " vat", "vat", " gst", "gst", "tax")):
                tax = _to_float(numeric_tokens[-1])

        total_match = re.search(
            r"(?:total\s+(?:due|amount|payable)|amount\s+due|grand\s+total)\s*[:\-]?\s*"
            r"(?:[A-Z]{3})?\s*([\d,]+(?:\.\d{1,2})?)",
            text,
            re.I,
        )
        if total_match and not total:
            total = _to_float(total_match.group(1))

        tax_match = re.search(
            r"(?:sales\s+tax|vat|gst|tax)\s*[:\-]?\s*(?:\d+%\s*)?"
            r"(?:[A-Z]{3})?\s*([\d,]+(?:\.\d{1,2})?)",
            text,
            re.I,
        )
        if tax_match and not tax:
            tax = _to_float(tax_match.group(1))

        return total, tax


class LineItemParser:
    def from_tables(self, tables: list[list[list[str]]]) -> list[LineItem]:
        items: list[LineItem] = []

        for table_group in tables:
            for table in table_group:
                if not table or len(table) < 2:
                    continue
                items.extend(self._parse_single_table(table))

        return items

    def _parse_single_table(self, table: list[list[str]]) -> list[LineItem]:
        items: list[LineItem] = []
        header = [_clean_cell(c).lower() for c in table[0]]

        col = {
            field_name: _find_column_index(header, aliases)
            for field_name, aliases in COLUMN_ALIASES.items()
        }

        has_header = col["description"] is not None

        for row in table[1:]:
            clean = [_clean_cell(c) for c in row]
            item = self._parse_row_with_header(clean, col) if has_header else self._parse_row_heuristic(clean)
            if item:
                items.append(item)

        return items

    def _parse_row_with_header(self, row: list[str], col: dict[str, Optional[int]]) -> Optional[LineItem]:
        desc_i = col["description"]
        if desc_i is None or len(row) <= desc_i:
            return None

        description = row[desc_i].splitlines()[0].strip()
        if not description or description.lower() in LINE_ITEM_SKIP_TERMS:
            return None

        def _get(key: str) -> str:
            i = col.get(key)
            return row[i] if i is not None and i < len(row) else ""

        quantity = _to_float(_get("quantity")) or 1.0
        unit_price = _to_float(_get("unit_price"))
        line_total = _to_float(_get("line_total")) or round(quantity * unit_price, 2)

        if not unit_price:
            return None

        return LineItem(description, quantity, unit_price, line_total)

    def _parse_row_heuristic(self, row: list[str]) -> Optional[LineItem]:
        numeric_idx = [i for i, c in enumerate(row) if _looks_like_number(c)]
        text_parts = [c for i, c in enumerate(row) if i not in numeric_idx and c]

        if not text_parts or not numeric_idx:
            return None

        description = " ".join(text_parts)
        if description.lower() in LINE_ITEM_SKIP_TERMS:
            return None

        nums = [_to_float(row[i]) for i in numeric_idx]

        if len(nums) >= 3:
            quantity, unit_price, line_total = nums[0], nums[1], nums[2]
        elif len(nums) == 2:
            quantity, unit_price = nums[0], nums[1]
            line_total = round(quantity * unit_price, 2)
        else:
            quantity, unit_price, line_total = 1.0, nums[0], nums[0]

        if not unit_price:
            return None

        return LineItem(description, quantity, unit_price, line_total)

    def from_text(self, text: str) -> list[LineItem]:
        items: list[LineItem] = []
        in_section = False
        pending: Optional[dict] = None

        for raw_line in text.splitlines():
            line = re.sub(r"\s+", " ", raw_line).strip()
            if not line:
                continue

            lowered = line.lower()

            if any(marker in lowered for marker in LINE_ITEM_SECTION_MARKERS):
                in_section = True
                continue

            if not in_section:
                continue

            if any(skip in lowered for skip in ("subtotal", "total due", "grand total", "amount due")):
                in_section = False
                if pending:
                    items.append(LineItem(pending["description"], 1.0, pending["line_total"], pending["line_total"]))
                    pending = None
                continue

            compact = line.replace(",", "")

            header_m = re.match(
                r"^\d+\.\s+(.+?)\s+(?:[€$£¥]|[A-Z]{3})?\s*([\d.]+)\s*$",
                compact,
                re.I,
            )
            if header_m:
                pending = {"description": header_m.group(1).strip(), "line_total": _to_float(header_m.group(2))}
                continue

            detail_m = re.match(
                r"^([A-Z0-9][\w\-/]{2,})\s+([\d.]+)\s*(?:pcs?|units?)\.?\s+(?:[€$£¥]|[A-Z]{3})?\s*([\d.]+)\s*$",
                compact,
                re.I,
            )
            if detail_m and pending:
                qty = _to_float(detail_m.group(2))
                price = _to_float(detail_m.group(3))
                total = pending["line_total"] or round(qty * price, 2)
                items.append(
                    LineItem(
                        f"{pending['description']} {detail_m.group(1)}".strip(),
                        qty or 1.0,
                        price,
                        total,
                    )
                )
                pending = None
                continue

            four_m = re.match(r"^(.+?)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)$", compact)
            if four_m:
                desc = four_m.group(1).strip()
                if desc and desc.lower() not in LINE_ITEM_SKIP_TERMS:
                    items.append(
                        LineItem(
                            desc,
                            _to_float(four_m.group(2)),
                            _to_float(four_m.group(3)),
                            _to_float(four_m.group(4)),
                        )
                    )
                continue

            three_m = re.match(r"^(.+?)\s+([A-Z0-9][\w\-/]{2,})\s+([\d.]+)$", line, re.I)
            if three_m:
                description = f"{three_m.group(1).strip()} {three_m.group(2).strip()}".strip()
                price = _to_float(three_m.group(3))
                if description.lower() not in LINE_ITEM_SKIP_TERMS and price:
                    items.append(LineItem(description, 1.0, price, price))
                continue

        if pending and pending.get("description"):
            items.append(LineItem(pending["description"], 1.0, pending["line_total"], pending["line_total"]))

        return items


class LLMClient(ABC):
    @abstractmethod
    def extract(self, prompt: str) -> dict[str, Any]:
        ...


class OpenAIClient(LLMClient):
    def __init__(self, api_key: str, model: str = "gpt-4o-mini") -> None:
        self.api_key = api_key
        self.model = model

    def extract(self, prompt: str) -> dict[str, Any]:
        try:
            from openai import OpenAI, AuthenticationError, RateLimitError
        except ImportError as exc:
            raise ExtractorError("openai package not installed") from exc

        client = OpenAI(api_key=self.api_key)
        try:
            completion = client.chat.completions.create(
                model=self.model,
                temperature=0,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": "You are an expert invoice parser. Return strictly valid JSON only."},
                    {"role": "user", "content": prompt},
                ],
            )
        except AuthenticationError as exc:
            raise ExtractorError(f"OpenAI authentication failed: {exc}") from exc
        except RateLimitError as exc:
            raise ExtractorError(f"OpenAI rate limit hit: {exc}") from exc
        except Exception as exc:
            raise ExtractorError(f"OpenAI request failed: {exc}") from exc

        content = completion.choices[0].message.content or ""
        try:
            return json.loads(content)
        except json.JSONDecodeError as exc:
            raise ExtractorError(f"OpenAI returned invalid JSON: {exc}") from exc


class MockClient(LLMClient):
    def extract(self, prompt: str) -> dict[str, Any]:
        logger.info("No LLM API key configured - using regex mock extraction")
        text_match = re.search(r"Invoice text:\n(.*?)(?:\n\nTables:|$)", prompt, re.S)
        text = text_match.group(1) if text_match else prompt

        lines = [l.strip() for l in text.splitlines() if l.strip()]
        recovery = FieldRecovery()
        total, tax = recovery.amounts(text)

        return {
            "vendor_name": recovery.vendor_name(lines),
            "invoice_number": recovery.invoice_number(text),
            "invoice_date": recovery.invoice_date(text),
            "currency": recovery.currency(text),
            "total_amount": total,
            "tax_amount": tax,
            "line_items": [],
        }


def _build_llm_client() -> LLMClient:
    api_key = os.getenv("OPENAI_API_KEY")
    if api_key:
        model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        return OpenAIClient(api_key, model)
    return MockClient()


DEFAULT_PROMPT_TEMPLATE = (
    "Extract invoice data and return only valid JSON with this exact schema:\n"
    "{{\n"
    '  "vendor_name": "string",\n'
    '  "invoice_number": "string",\n'
    '  "invoice_date": "YYYY-MM-DD or empty string",\n'
    '  "currency": "3-letter ISO code",\n'
    '  "total_amount": 0.0,\n'
    '  "tax_amount": 0.0,\n'
    '  "line_items": [{{"description": "string", "quantity": 0, "unit_price": 0.0, "line_total": 0.0}}]\n'
    "}}\n\n"
    "Rules:\n"
    "- vendor_name: the seller/issuer, not the buyer\n"
    "- invoice_number: look for Invoice No, Bill ID, Inv #, Reference, Doc No\n"
    "- invoice_date: normalize ALL formats to YYYY-MM-DD\n"
    "- total_amount: final payable amount. Numbers only.\n"
    "- tax_amount: VAT, GST, or similar. Use 0.0 if absent.\n"
    "- line_items: extract ALL rows from the items table\n"
    "- Return null fields as empty string or 0.0 - never omit keys\n\n"
    "Invoice text:\n{text}{table_section}"
)


def build_prompt(text: str, tables: list[list[list[str]]], template: Optional[str] = None) -> str:
    formatted_tables = PDFReader.format_tables_for_prompt(tables)
    table_section = f"\n\nTables:\n{formatted_tables}" if formatted_tables else ""

    tpl = template or DEFAULT_PROMPT_TEMPLATE
    return tpl.format(text=text, table_section=table_section)


class InvoiceNormalizer:
    REQUIRED_KEYS = {
        "vendor_name",
        "invoice_number",
        "invoice_date",
        "currency",
        "total_amount",
        "tax_amount",
        "line_items",
    }

    def normalize(self, raw: dict[str, Any]) -> InvoiceData:
        for key in self.REQUIRED_KEYS:
            if key not in raw:
                raw[key] = [] if key == "line_items" else ""

        invoice = InvoiceData(
            vendor_name=str(raw.get("vendor_name", "")).strip(),
            invoice_number=str(raw.get("invoice_number", "")).strip(),
            invoice_date=_normalize_date(str(raw.get("invoice_date", ""))),
            currency=str(raw.get("currency", "")).strip().upper(),
            total_amount=_to_float(raw.get("total_amount")),
            tax_amount=_to_float(raw.get("tax_amount")),
            line_items=self._normalize_line_items(raw.get("line_items", [])),
        )

        invoice.currency = re.sub(r"[^A-Z]", "", invoice.currency)

        return invoice

    def _normalize_line_items(self, raw_items: Any) -> list[LineItem]:
        if not isinstance(raw_items, list):
            return []

        items = []
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            description = str(item.get("description", "")).strip()
            if not description or description.lower() in LINE_ITEM_SKIP_TERMS:
                continue
            qty = _to_float(item.get("quantity", 1)) or 1.0
            price = _to_float(item.get("unit_price", 0))
            total = _to_float(item.get("line_total", 0)) or round(qty * price, 2)
            if price > 0:
                items.append(LineItem(description, qty, price, total))

        return items


class InvoiceExtractor:
    def __init__(
        self,
        llm_client: Optional[LLMClient] = None,
        normalizer: Optional[InvoiceNormalizer] = None,
        line_parser: Optional[LineItemParser] = None,
    ) -> None:
        self.llm = llm_client or _build_llm_client()
        self.normalizer = normalizer or InvoiceNormalizer()
        self.parser = line_parser or LineItemParser()

    def extract(self, file_path: str, prompt_template: Optional[str] = None) -> dict[str, Any]:
        reader = PDFReader(file_path)

        text = reader.extract_text()
        tables = reader.extract_tables()

        prompt = build_prompt(text, tables, prompt_template)
        try:
            raw = self.llm.extract(prompt)
        except ExtractorError as exc:
            logger.warning("LLM extraction raised: %s - falling back to mock", exc)
            raw = MockClient().extract(prompt)

        invoice = self.normalizer.normalize(raw)

        recovery = FieldRecovery()
        lines = [l.strip() for l in text.splitlines() if l.strip()]

        if not invoice.vendor_name:
            invoice.vendor_name = recovery.vendor_name(lines)

        if not invoice.invoice_number:
            invoice.invoice_number = recovery.invoice_number(text)

        if not invoice.invoice_number:
            left_margin = reader.extract_left_margin_vertical_text()[::-1]
            recovered_from_margin = recovery.invoice_number(left_margin)
            if recovered_from_margin:
                invoice.invoice_number = recovered_from_margin
            elif left_margin:
                digits = "".join(ch for ch in left_margin if ch.isdigit())
                if digits:
                    invoice.invoice_number = digits

        if not invoice.invoice_date:
            invoice.invoice_date = _normalize_date(recovery.invoice_date(text))

        if not invoice.currency:
            invoice.currency = recovery.currency(text)

        if not invoice.total_amount:
            invoice.total_amount, fallback_tax = recovery.amounts(text)
            if not invoice.tax_amount:
                invoice.tax_amount = fallback_tax

        if not invoice.line_items:
            table_items = self.parser.from_tables(tables)
            text_items = self.parser.from_text(text)

            candidates = max(
                (table_items, text_items),
                key=lambda lst: sum(1 for i in lst if i.unit_price > 0),
                default=[],
            )
            invoice.line_items = [i for i in candidates if i.unit_price > 0]

        logger.info(
            "Extracted %s: vendor=%r number=%r date=%r items=%d",
            Path(file_path).name,
            invoice.vendor_name,
            invoice.invoice_number,
            invoice.invoice_date,
            len(invoice.line_items),
        )

        return invoice.as_dict()


def extract_invoice_data(file_path: str, prompt_template: Optional[str] = None) -> dict[str, Any]:
    extractor = InvoiceExtractor()
    return extractor.extract(file_path, prompt_template)
