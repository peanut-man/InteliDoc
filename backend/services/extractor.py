from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import pdfplumber
from dotenv import load_dotenv

from services.llm_extractor import LLMExtractionError, LLMExtractor
from services.normalizer import DEFAULT_INVOICE, normalize_invoice
from services.parser import parse_invoice_rules

load_dotenv()

logger = logging.getLogger("invoice-extractor")

SERVICE_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SERVICE_DIR.parent
PROJECT_ROOT = BACKEND_DIR.parent


class ExtractorError(Exception):
    pass


class PDFReader:
    def __init__(self, file_path: str) -> None:
        candidate = Path(file_path)
        if candidate.is_absolute():
            resolved = candidate
        else:
            project_candidate = (PROJECT_ROOT / candidate).resolve()
            backend_candidate = (BACKEND_DIR / candidate).resolve()
            resolved = project_candidate if project_candidate.exists() else backend_candidate

        if not resolved.exists():
            raise ExtractorError(f"File not found: {file_path}")
        if resolved.suffix.lower() != ".pdf":
            raise ExtractorError("Only PDF files are supported")

        self.path = resolved

    def extract_text(self) -> str:
        try:
            with pdfplumber.open(self.path) as pdf:
                pages = [page.extract_text() or "" for page in pdf.pages]
            return "\n".join(pages).strip()
        except Exception as exc:
            raise ExtractorError(f"Failed to read PDF text: {exc}") from exc

    def extract_tables(self) -> list[list[list[Any]]]:
        try:
            with pdfplumber.open(self.path) as pdf:
                return [page.extract_tables() or [] for page in pdf.pages]
        except Exception as exc:
            logger.warning("Failed to extract tables from %s: %s", self.path.name, exc)
            return []


class InvoiceExtractor:
    def __init__(self, llm: LLMExtractor | None = None) -> None:
        self.llm = llm or LLMExtractor()

    @staticmethod
    def _pick_value(primary: Any, fallback: Any) -> Any:
        if primary is None:
            return fallback
        if isinstance(primary, str) and not primary.strip():
            return fallback
        if isinstance(primary, (int, float)) and float(primary) == 0.0 and fallback not in (None, "", 0, 0.0):
            return fallback
        if isinstance(primary, list) and len(primary) == 0 and isinstance(fallback, list):
            return fallback
        return primary

    def extract(self, file_path: str, prompt_template: str | None = None) -> dict[str, Any]:
        reader = PDFReader(file_path)
        text = reader.extract_text()
        tables = reader.extract_tables()

        llm_raw: dict[str, Any] = {}
        llm_failed = False
        try:
            llm_raw = self.llm.extract(text, tables, prompt_template)
        except LLMExtractionError as exc:
            llm_failed = True
            logger.warning("LLM extraction failed. Falling back to rule parser. reason=%s", exc)

        rule_raw = parse_invoice_rules(text, tables)

        merged: dict[str, Any] = {}
        for key in DEFAULT_INVOICE.keys():
            merged[key] = self._pick_value(llm_raw.get(key) if isinstance(llm_raw, dict) else None, rule_raw.get(key))

        # Always preserve rule-based line items if LLM misses or returns sparse rows.
        if len(merged.get("line_items", [])) < len(rule_raw.get("line_items", [])):
            merged["line_items"] = rule_raw.get("line_items", [])

        normalized = normalize_invoice(merged, source_text=text)

        if llm_failed:
            normalized["extraction_source"] = "fallback"
        elif llm_raw:
            normalized["extraction_source"] = "hybrid" if normalized.get("line_items") == rule_raw.get("line_items") else "llm"
        else:
            normalized["extraction_source"] = "fallback"

        logger.info(
            "Extracted invoice file=%s vendor=%r number=%r date=%r currency=%r items=%d",
            Path(file_path).name,
            normalized.get("vendor_name"),
            normalized.get("invoice_number"),
            normalized.get("invoice_date"),
            normalized.get("currency"),
            len(normalized.get("line_items", [])),
        )

        return normalized


def extract_invoice_data(file_path: str, prompt_template: str | None = None) -> dict[str, Any]:
    extractor = InvoiceExtractor()
    return extractor.extract(file_path, prompt_template)
