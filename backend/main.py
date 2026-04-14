import logging
from typing import Any, Dict, Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from services.extractor import ExtractorError, extract_invoice_data
from services.normalizer import DEFAULT_INVOICE, normalize_invoice


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("invoice-extractor-api")


class ExtractRequest(BaseModel):
    file_path: str = Field(..., description="Absolute or relative PDF file path")


class ExtractResponse(BaseModel):
    vendor_name: str
    invoice_number: str
    invoice_date: str
    currency: str
    total_amount: float
    tax_amount: float
    line_items: list[dict[str, Any]]
    extraction_source: Optional[str] = None


app = FastAPI(title="Invoice Extraction Service", version="1.0.0")


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.post("/extract", response_model=ExtractResponse)
def extract_invoice(payload: ExtractRequest) -> Dict[str, Any]:
    try:
        result = extract_invoice_data(payload.file_path)
        return normalize_invoice(result)
    except ExtractorError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected extraction failure")
        return normalize_invoice(dict(DEFAULT_INVOICE))
