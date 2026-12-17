import asyncio
import json
import re
from typing import Any, Dict, Optional, Type
from google import genai
from google.genai import types
from pydantic import BaseModel

from app.config import get_settings
from app.core.exceptions import ExternalServiceException
from app.core.logging import logger


class GeminiClient:
    """Client wrapper for Google Gemini API via official google-genai SDK."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._client: Optional[genai.Client] = None
        if self.settings.GEMINI_API_KEY and not self.settings.GEMINI_API_KEY.startswith("mock_"):
            try:
                self._client = genai.Client(api_key=self.settings.GEMINI_API_KEY)
            except Exception as exc:
                logger.warning(f"Failed to initialize official Gemini Client: {exc}")

    @property
    def is_configured(self) -> bool:
        return self._client is not None and bool(self.settings.GEMINI_API_KEY)

    async def generate_text(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        temperature: float = 0.3,
    ) -> str:
        """Generates natural language response from Gemini."""
        if not self.is_configured:
            return self._fallback_text_response(prompt)

        try:
            config = types.GenerateContentConfig(
                temperature=temperature,
                system_instruction=system_instruction,
            )
            response = await asyncio.wait_for(
                self._client.aio.models.generate_content(
                    model=self.settings.GEMINI_MODEL,
                    contents=prompt,
                    config=config,
                ),
                timeout=12.0,
            )
            return response.text or ""
        except Exception as exc:
            logger.error(f"Gemini API generate_text failed: {exc}")
            return self._fallback_text_response(prompt)

    async def generate_structured(
        self,
        prompt: str,
        schema: Type[BaseModel],
        system_instruction: Optional[str] = None,
    ) -> BaseModel:
        """Generates JSON validated against a Pydantic schema."""
        if not self.is_configured:
            return self._fallback_structured_response(prompt, schema)

        try:
            config = types.GenerateContentConfig(
                response_mime_type="application/json",
                response_json_schema=schema.model_json_schema(),
                system_instruction=system_instruction,
                temperature=0.1,
            )
            response = await asyncio.wait_for(
                self._client.aio.models.generate_content(
                    model=self.settings.GEMINI_MODEL,
                    contents=prompt,
                    config=config,
                ),
                timeout=12.0,
            )
            raw_text = response.text or "{}"
            return schema.model_validate_json(raw_text)
        except Exception as exc:
            logger.warning(f"Gemini API generate_structured failed or invalid JSON: {exc}. Attempting heuristic fallback.")
            return self._fallback_structured_response(prompt, schema)

    def _fallback_text_response(self, prompt: str) -> str:
        """Heuristic fallback for offline/development test environments."""
        return f"Saya memahami pesan Anda: '{prompt}'. Sistem MITRA siap membantu operasional bisnis Anda."

    def _fallback_structured_response(self, prompt: str, schema: Type[BaseModel]) -> BaseModel:
        """Rule-based heuristic extractor when Gemini API is offline, rate-limited, or unconfigured."""
        p_lower = prompt.lower()
        extracted: Dict[str, Any] = {}

        # Heuristic intent classification with prioritized rules
        # 1. Advice / Consultation questions MUST NOT record expenses or income
        if any(w in p_lower for w in ["saran", "tips", "bagaimana", "rekomendasi", "konsultasi", "ide", "kurangi biaya", "mengurangi biaya"]):
            intent = "general_chat"
        # 2. Top-selling products / Sales performance inquiry
        elif any(w in p_lower for w in ["paling banyak terjual", "terbanyak terjual", "paling laku", "menu apa", "produk apa", "terlaris", "paling laris"]):
            intent = "reporting_summary"
        # 3. Reports & financial summaries
        elif any(w in p_lower for w in ["laporan", "rekap", "untung", "profit", "ringkasan", "minggu ini", "bulan ini", "performa", "berapa pemasukan", "berapa omzet", "berapa pengeluaran"]):
            intent = "reporting_summary"
        # 4. Low stock inquiry / Depletion prediction
        elif any(w in p_lower for w in ["hampir habis", "mau habis", "akan habis", "menipis", "kritis", "stok sedikit", "prediksi", "habis minggu depan", "kapan habis", "ramalan stok", "estimasi habis"]):
            intent = "inventory_prediction"
        # 5. Procurement / Supplier
        elif any(w in p_lower for w in ["supplier", "pesan barang", "draft po", "order stok", "restock", "pemesanan"]):
            intent = "procurement_inquiry"
        # 6. Explicit stock reduction commands (action verbs only)
        elif any(w in p_lower for w in ["kurangi stok", "kurang stok", "buang stok", "pakai stok", "rusak", "basi"]):
            intent = "inventory_stock_out"
        # 7. Explicit stock addition commands
        elif any(w in p_lower for w in ["tambah stok", "isi stok", "masuk stok"]):
            intent = "inventory_stock_in"
        # 8. General stock check
        elif any(w in p_lower for w in ["stok", "sisa", "tinggal berapa", "berapa banyak"]):
            intent = "inventory_inquiry"
        # 9. Purchases & Expenses (recording real expenditures)
        elif any(w in p_lower for w in ["beli", "membeli", "belanja", "pengeluaran", "bayar"]):
            intent = "finance_expense"
        # 10. Recorded sales (must not be an analytical question)
        elif any(w in p_lower for w in ["terjual", "laku", "jual", "pemasukan", "omzet", "pendapatan"]) and any(c.isdigit() for c in p_lower):
            intent = "finance_income"
        elif any(w in p_lower for w in ["setuju", "ya", "oke", "approve", "konfirmasi"]):
            intent = "approval_confirm"
        elif any(w in p_lower for w in ["tolak", "batal", "reject"]):
            intent = "approval_reject"
        else:
            intent = "general_chat"

        extracted["intent"] = intent
        extracted["confidence"] = 0.95

        # 1. Extract quantity and unit first
        # Matches e.g. "50 biji", "50 pcs", "2 kg", "500 gram", "5 cup", "3 liter"
        clean_for_amount = p_lower
        qty_match = re.search(r'(\d+(?:[.,]\d+)?)\s*(kg|kilogram|gram|gr|g|liter|l|ml|pcs|cup|roll|bungkus|biji|buah|butir|lembar|pack|dus|kotak|botol|porsi)\b', p_lower)
        if qty_match:
            try:
                qty = float(qty_match.group(1).replace(",", "."))
                unit = qty_match.group(2)
                # Normalize units
                if unit in ("gram", "gr", "g"):
                    qty = qty / 1000.0
                    unit = "kg"
                elif unit in ("kilogram", "kg"):
                    unit = "kg"
                elif unit in ("l", "liter"):
                    unit = "liter"
                elif unit in ("biji", "buah", "butir", "lembar", "pack", "kotak", "dus", "botol", "porsi"):
                    unit = "pcs"
                extracted["quantity"] = qty
                extracted["unit"] = unit
                # Remove quantity span to avoid confusing amount parser
                clean_for_amount = p_lower[:qty_match.start()] + " " + p_lower[qty_match.end():]
            except ValueError:
                pass

        # 2. Extract amount from text without quantity
        amount_patterns = [
            r'(?:seharga|sebesar|total|harga|bayar)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(ribu|rb|k|juta|jt)?',
            r'(?:rp\.?\s*)(\d+(?:[.,]\d+)?)\s*(ribu|rb|k|juta|jt)?',
            r'(\d+(?:[.,]\d+)?)\s*(ribu|rb|k|juta|jt)',
            r'(?:rp\.?\s*)?(\d{4,})',
        ]

        for pattern in amount_patterns:
            amt_match = re.search(pattern, clean_for_amount)
            if amt_match:
                val_str = amt_match.group(1).replace(".", "").replace(",", ".")
                try:
                    val = float(val_str)
                    multiplier_str = amt_match.group(2) if amt_match.lastindex and amt_match.lastindex >= 2 else None
                    if multiplier_str:
                        multiplier_str = multiplier_str.lower()
                        if multiplier_str in ("juta", "jt"):
                            val *= 1_000_000
                        elif multiplier_str in ("ribu", "rb", "k"):
                            val *= 1_000

                    # If price is specified per unit (e.g. 'per kg', 'sekilo', '@', 'masing-masing'), calculate total amount
                    is_per_unit = bool(re.search(r'\b(?:per\s*(?:kg|kilo|gram|liter|cup|pcs|bungkus|buah|pack|biji|botol|porsi)|sekilo|sebotol|sebungkus|satuan|masing-masing|tiap\s+\w+|@)\b', p_lower))
                    qty_val = float(extracted.get("quantity") or 1.0)
                    if is_per_unit and qty_val > 0:
                        val = val * qty_val

                    extracted["amount"] = val
                    break
                except ValueError:
                    pass

        # Extract item / product name candidate (sorted longest to shortest for specific matching)
        candidates = [
            "biji kopi arabika", "kopi arabika", "arabika",
            "biji kopi robusta", "kopi robusta", "robusta",
            "biji kopi", "beans", "kopi",
            "cup 16oz", "cup 16 oz", "cup 16",
            "cup 8oz", "cup 8 oz", "cup 8",
            "cup",
            "susu full cream", "susu uht", "susu",
            "sirup vanilla", "sirup hazelnut", "syrup", "sirup",
            "coklat bubuk", "coklat",
            "matcha powder", "matcha",
            "gula pasir", "gula",
            "sedotan", "tissue",
        ]
        for candidate in candidates:
            if candidate in p_lower:
                # Normalize candidate name
                if candidate in ("cup 16oz", "cup 16 oz", "cup 16"):
                    extracted["product_name"] = "cup 16oz"
                elif candidate in ("cup 8oz", "cup 8 oz", "cup 8"):
                    extracted["product_name"] = "cup 8oz"
                elif candidate in ("biji kopi arabika", "kopi arabika", "arabika"):
                    extracted["product_name"] = "biji kopi arabika"
                elif candidate in ("biji kopi robusta", "kopi robusta", "robusta"):
                    extracted["product_name"] = "biji kopi robusta"
                elif candidate in ("susu full cream", "susu uht"):
                    extracted["product_name"] = "susu full cream"
                else:
                    extracted["product_name"] = candidate
                break

        try:
            return schema.model_validate(extracted)
        except Exception:
            return schema.model_construct(**extracted)
            # Construct empty or minimum schema instance
            return schema.model_construct(**extracted)
