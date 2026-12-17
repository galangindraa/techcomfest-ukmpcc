import asyncio
import os
from decimal import Decimal
from typing import Any, Dict, List, Optional
from PIL import Image
from pydantic import BaseModel, Field
from google.genai import types

from app.config import get_settings
from app.core.exceptions import ValidationException
from app.core.logging import logger
from app.integrations.gemini.client import GeminiClient


class ExtractedReceiptItem(BaseModel):
    name: str = Field(..., description="Item or raw material name on receipt")
    quantity: float = Field(1.0, description="Quantity purchased")
    unit: str = Field("pcs", description="Unit of measurement (kg, pcs, liter, etc.)")
    unit_price: float = Field(0.0, description="Unit price in IDR")
    subtotal: float = Field(0.0, description="Subtotal amount for this line item")


class ExtractedReceiptData(BaseModel):
    store_name: Optional[str] = Field(None, description="Merchant / Supplier name")
    transaction_date: Optional[str] = Field(None, description="ISO date or readable date on receipt")
    items: List[ExtractedReceiptItem] = Field(default_factory=list, description="Extracted line items")
    total_amount: float = Field(..., description="Total bill / receipt amount")
    currency: str = Field("IDR", description="Currency (default IDR)")
    confidence_score: float = Field(0.9, ge=0.0, le=1.0, description="Confidence score of OCR extraction")


class GeminiVisionService:
    """OCR and Document Processing service using Gemini Vision."""

    def __init__(self) -> None:
        self.gemini = GeminiClient()
        self.settings = get_settings()

    async def extract_receipt(self, image_path: str) -> ExtractedReceiptData:
        """Processes receipt image and extracts structured transaction metadata."""
        if not os.path.exists(image_path):
            raise ValidationException("Image file not found.")

        try:
            image = Image.open(image_path)
            # Ensure RGB format for Pillow
            if image.mode != "RGB":
                image = image.convert("RGB")
        except Exception as exc:
            raise ValidationException(f"Invalid image file: {exc}")

        if not self.gemini.is_configured:
            raise ValidationException(
                "Layanan baca nota otomatis (AI Vision) belum dikonfigurasi di server."
            )

        prompt = (
            "Ekstrak data dari nota/struk belanja ini secara teliti dan akurat. "
            "Ambil nama toko/supplier, tanggal, daftar barang (nama, jumlah, satuan, harga satuan, subtotal), "
            "dan total nominal belanja dalam format mata uang IDR. "
            "Berikan confidence_score antara 0.0 sampai 1.0."
        )

        try:
            config = types.GenerateContentConfig(
                response_mime_type="application/json",
                response_json_schema=ExtractedReceiptData.model_json_schema(),
                temperature=0.1,
            )
            response = await asyncio.wait_for(
                self.gemini._client.aio.models.generate_content(
                    model=self.settings.GEMINI_MODEL,
                    contents=[image, prompt],
                    config=config,
                ),
                timeout=25.0,
            )
            return ExtractedReceiptData.model_validate_json(response.text or "{}")
        except asyncio.TimeoutError as exc:
            logger.warning(f"Gemini Vision extraction timed out: {exc}")
            raise ValidationException(
                "Proses baca foto nota terlalu lama (timeout). Pastikan ukuran gambar tidak terlalu besar dan coba lagi."
            ) from exc
        except Exception as exc:
            logger.warning(f"Gemini Vision extraction failed: {exc}")
            raise ValidationException(
                "Gagal membaca foto nota secara otomatis. Pastikan foto nota terlihat jelas dan tidak buram, lalu coba lagi."
            ) from exc

    def _mock_ocr_result(self, image_path: str) -> ExtractedReceiptData:
        """Mock fallback for offline development or testing."""
        filename = os.path.basename(image_path).lower()
        return ExtractedReceiptData(
            store_name="Toko Grosir Sumber Makmur",
            transaction_date="2026-11-17",
            items=[
                ExtractedReceiptItem(name="Biji Kopi Arabika", quantity=2.0, unit="kg", unit_price=85000.0, subtotal=170000.0),
                ExtractedReceiptItem(name="Gula Pasir", quantity=5.0, unit="kg", unit_price=16000.0, subtotal=80000.0),
            ],
            total_amount=250000.0,
            currency="IDR",
            confidence_score=0.95,
        )
