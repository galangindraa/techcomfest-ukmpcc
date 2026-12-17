import base64
import json
import os
import uuid
from typing import Optional
import httpx
from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, require_role
from app.config import get_settings
from app.core.exceptions import ExternalServiceException, ValidationException
from app.core.logging import logger
from app.core.security import UserRole
from app.models.tenant import Tenant

router = APIRouter(prefix="/upload", tags=["File & Media Upload"])

ALLOWED_IMAGE_EXTENSIONS = {"", ".jpg", ".jpeg", ".png", ".webp", ".jfif"}
MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 MB

EXT_TO_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


class Base64UploadRequest(BaseModel):
    image_base64: str = Field(..., description="Base64 encoded string or Data URI (data:image/png;base64,...)")
    filename: Optional[str] = None


def validate_image_bytes(contents: bytes) -> str:
    """Validate raw image bytes via magic headers and return normalized extension."""
    if contents.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if contents.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if contents.startswith(b"RIFF") and contents[8:12] == b"WEBP":
        return ".webp"
    raise ValidationException(
        "File tidak valid. Konten file harus berupa gambar asli format PNG, JPG/JPEG, atau WEBP."
    )


def parse_base64_data(raw: str) -> tuple[bytes, str]:
    """Decode base64 string (with or without data:image/...;base64, prefix) and validate magic bytes."""
    data_str = raw.strip()
    if "," in data_str and data_str.startswith("data:"):
        _, data_str = data_str.split(",", 1)

    try:
        contents = base64.b64decode(data_str, validate=True)
    except Exception:
        raise ValidationException("Data Base64 tidak valid atau rusak.")

    if len(contents) > MAX_FILE_SIZE:
        raise ValidationException("Ukuran gambar terlalu besar. Maksimal 5 MB.")
    if len(contents) < 16:
        raise ValidationException("Ukuran gambar terlalu kecil atau kosong.")

    ext = validate_image_bytes(contents)
    return contents, ext


async def _upload_to_fivemanage(
    contents: bytes,
    filename: str,
    ext: str,
    metadata: dict,
) -> str:
    """Uploads an image to Fivemanage v3 base64 API and returns its permanent CDN URL."""
    settings = get_settings()
    api_key = settings.FIVEMANAGE_API_KEY.strip()
    mime = EXT_TO_MIME.get(ext.lower(), "image/jpeg")
    encoded = base64.b64encode(contents).decode("ascii")

    payload = {
        "base64": f"data:{mime};base64,{encoded}",
        "filename": filename,
        "metadata": json.dumps(metadata),
    }

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                settings.FIVEMANAGE_UPLOAD_URL,
                headers={
                    "Authorization": api_key,
                    "Content-Type": "application/json",
                },
                json=payload,
            )
    except httpx.HTTPError as exc:
        logger.error(f"Fivemanage upload request failed: {exc}")
        raise ExternalServiceException("Fivemanage", "Gagal terhubung ke layanan penyimpanan gambar.")

    if not resp.is_success:
        logger.error(f"Fivemanage upload error {resp.status_code}: {resp.text[:300]}")
        raise ExternalServiceException(
            "Fivemanage",
            f"Gagal mengunggah gambar ke storage cloud (HTTP {resp.status_code}).",
        )

    try:
        body = resp.json()
    except Exception:
        raise ExternalServiceException("Fivemanage", "Respons layanan penyimpanan gambar tidak valid.")

    url = (body.get("data") or {}).get("url") if isinstance(body, dict) else None
    if not url and isinstance(body, dict):
        url = body.get("url")

    if not url or not isinstance(url, str):
        logger.error(f"Fivemanage response missing URL: {str(body)[:300]}")
        raise ExternalServiceException("Fivemanage", "URL gambar tidak ditemukan dari Fivemanage.")

    return url


async def _store_public_image(
    contents: bytes,
    category: str,
    filename: str,
    ext: str,
    tenant_id: str,
    user_id: Optional[str] = None,
) -> str:
    """Stores image permanently on Fivemanage when configured, otherwise saves locally."""
    settings = get_settings()
    if settings.FIVEMANAGE_API_KEY.strip():
        return await _upload_to_fivemanage(
            contents=contents,
            filename=filename,
            ext=ext,
            metadata={
                "tenantId": tenant_id,
                "userId": user_id or "",
                "category": category,
            },
        )

    target_dir = (
        settings.resolved_logos_dir
        if category == "logos"
        else settings.resolved_products_dir
    )
    os.makedirs(target_dir, exist_ok=True)
    filepath = os.path.join(target_dir, filename)
    with open(filepath, "wb") as f:
        f.write(contents)
    return f"/storage/{category}/{filename}"


@router.post("/logo", summary="Upload business logo image (Multipart)")
async def upload_logo(
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise ValidationException("Format file tidak didukung. Sistem hanya menerima file gambar format PNG dan JPG/JPEG.")

    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise ValidationException("Ukuran file terlalu besar. Maksimal 5 MB.")

    real_ext = validate_image_bytes(contents)
    filename = f"logo_{ctx.tenant_id}_{uuid.uuid4().hex[:8]}{real_ext}"
    url = await _store_public_image(
        contents=contents,
        category="logos",
        filename=filename,
        ext=real_ext,
        tenant_id=ctx.tenant_id,
        user_id=ctx.user.id,
    )

    # Auto update tenant's logo_url in DB
    tenant = await db.get(Tenant, ctx.tenant_id)
    if tenant:
        tenant.logo_url = url
        await db.commit()

    return {
        "url": url,
        "filename": filename,
        "message": "Logo usaha berhasil diunggah.",
    }


@router.post("/logo/base64", summary="Upload business logo as Base64 JSON")
async def upload_logo_base64(
    payload: Base64UploadRequest,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    contents, ext = parse_base64_data(payload.image_base64)
    filename = f"logo_{ctx.tenant_id}_{uuid.uuid4().hex[:8]}{ext}"
    url = await _store_public_image(
        contents=contents,
        category="logos",
        filename=filename,
        ext=ext,
        tenant_id=ctx.tenant_id,
        user_id=ctx.user.id,
    )

    # Auto update tenant's logo_url in DB
    tenant = await db.get(Tenant, ctx.tenant_id)
    if tenant:
        tenant.logo_url = url
        await db.commit()

    return {
        "url": url,
        "filename": filename,
        "message": "Logo usaha berhasil diunggah via Base64.",
    }


@router.post("/product", summary="Upload product/menu image (Multipart)")
async def upload_product_image(
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise ValidationException("Format file tidak didukung. Sistem hanya menerima file gambar format PNG dan JPG/JPEG.")

    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise ValidationException("Ukuran file terlalu besar. Maksimal 5 MB.")

    real_ext = validate_image_bytes(contents)
    filename = f"prod_{ctx.tenant_id}_{uuid.uuid4().hex[:8]}{real_ext}"
    url = await _store_public_image(
        contents=contents,
        category="products",
        filename=filename,
        ext=real_ext,
        tenant_id=ctx.tenant_id,
        user_id=ctx.user.id,
    )

    return {
        "url": url,
        "filename": filename,
        "message": "Foto produk berhasil diunggah.",
    }


@router.post("/product/base64", summary="Upload product/menu image as Base64 JSON")
async def upload_product_image_base64(
    payload: Base64UploadRequest,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
):
    contents, ext = parse_base64_data(payload.image_base64)
    filename = f"prod_{ctx.tenant_id}_{uuid.uuid4().hex[:8]}{ext}"
    url = await _store_public_image(
        contents=contents,
        category="products",
        filename=filename,
        ext=ext,
        tenant_id=ctx.tenant_id,
        user_id=ctx.user.id,
    )

    return {
        "url": url,
        "filename": filename,
        "message": "Foto produk berhasil diunggah via Base64.",
    }
