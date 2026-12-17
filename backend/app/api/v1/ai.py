import os
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.graph import run_mitra_agent
from app.api.dependencies import TenantContext, get_db, require_plan_feature
from app.config import get_settings
from app.core.exceptions import EntityNotFoundException, ValidationException
from app.core.security import UserRole
from app.database.base import utc_now
from app.integrations.gemini.vision import GeminiVisionService
from app.models.conversation import Conversation, Message
from app.models.customer_order import CustomerOrder
from app.models.notification import AgentLog, ApprovalRequest
from app.models.receipt import Receipt
from app.models.transaction import Transaction, TransactionItem
from app.schemas.ai import AIChatRequest, AIChatResponse, ReceiptConfirmationResponse

router = APIRouter(prefix="/ai", tags=["AI & Multi-Agent Operator"])


def _resolve_receipt_upload_dir() -> str:
    settings = get_settings()
    if settings.is_serverless:
        return os.path.join(tempfile.gettempdir(), "mitra_receipts")
    return settings.UPLOAD_DIR


async def verify_receipt_against_db(
    db: AsyncSession,
    tenant_id: str,
    total_amount: float,
    store_name: Optional[str] = None,
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Checks whether a scanned bill/receipt already matches an existing DB transaction or order."""
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=30)
    target = Decimal(str(round(float(total_amount or 0.0), 2)))
    matches: List[Dict[str, Any]] = []

    if target > Decimal("0"):
        tx_stmt = select(Transaction).where(
            Transaction.tenant_id == tenant_id,
            Transaction.created_at >= since,
        )
        if branch_id:
            tx_stmt = tx_stmt.where(Transaction.branch_id == branch_id)
        tx_rows = (
            await db.scalars(
                tx_stmt.order_by(Transaction.created_at.desc()).limit(200)
            )
        ).all()
        for tx in tx_rows:
            if abs((tx.total_amount or Decimal("0")) - target) <= Decimal("1.00"):
                matches.append(
                    {
                        "source": "transaction",
                        "number": tx.transaction_number,
                        "transaction_type": tx.transaction_type,
                        "total_amount": float(tx.total_amount),
                        "description": tx.description or "",
                        "created_at": tx.created_at.isoformat() if tx.created_at else None,
                    }
                )
                if len(matches) >= 3:
                    break

        if len(matches) < 3:
            order_stmt = select(CustomerOrder).where(
                CustomerOrder.tenant_id == tenant_id,
                CustomerOrder.created_at >= since,
            )
            if branch_id:
                order_stmt = order_stmt.where(CustomerOrder.branch_id == branch_id)
            order_rows = (
                await db.scalars(
                    order_stmt.order_by(CustomerOrder.created_at.desc()).limit(100)
                )
            ).all()
            for o in order_rows:
                if abs((o.total_amount or Decimal("0")) - target) <= Decimal("1.00"):
                    matches.append(
                        {
                            "source": "customer_order",
                            "number": o.order_number,
                            "transaction_type": "online_order",
                            "total_amount": float(o.total_amount),
                            "description": o.customer_name or "",
                            "created_at": o.created_at.isoformat() if o.created_at else None,
                        }
                    )
                    if len(matches) >= 3:
                        break

    is_recorded = len(matches) > 0
    if is_recorded:
        first = matches[0]
        summary = (
            f"Nota senilai Rp{int(target):,} ".replace(",", ".")
            + f"sudah cocok dengan catatan {first['number']} ({first['transaction_type']})."
        )
    else:
        summary = (
            f"Nota senilai Rp{int(target):,} ".replace(",", ".")
            + "belum ada di catatan transaksi 30 hari terakhir."
        )

    return {
        "is_recorded": is_recorded,
        "matches": matches,
        "summary": summary,
        "store_name": store_name,
    }


async def confirm_receipt_record(
    db: AsyncSession,
    receipt: Receipt,
    tenant_id: str,
    user_id: str,
    branch_id: Optional[str] = None,
    branch_name: Optional[str] = None,
) -> ReceiptConfirmationResponse:
    """Converts a draft OCR Receipt into a confirmed expense Transaction."""
    if receipt.verification_status == "confirmed":
        raise ValidationException("Receipt has already been confirmed and recorded.")

    extracted = receipt.extracted_data or {}
    total_amt = Decimal(str(extracted.get("total_amount", 0.0)))
    store = extracted.get("store_name", "Supplier")

    tx_number = f"EX-OCR-{uuid.uuid4().hex[:6].upper()}"
    transaction = Transaction(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        branch_id=branch_id,
        transaction_number=tx_number,
        transaction_type="expense",
        category="raw_material",
        total_amount=total_amt,
        payment_method="cash",
        description=f"Pengeluaran nota dari {store}",
        source="ocr",
        created_by=user_id,
    )
    db.add(transaction)

    for item in extracted.get("items", []):
        subtotal = Decimal(str(item.get("subtotal", 0.0)))
        tx_item = TransactionItem(
            id=str(uuid.uuid4()),
            transaction_id=transaction.id,
            item_name=item.get("name", "Item"),
            quantity=Decimal(str(item.get("quantity", 1.0))),
            unit=item.get("unit", "pcs"),
            unit_price=Decimal(str(item.get("unit_price", 0.0))),
            subtotal=subtotal,
        )
        db.add(tx_item)

    receipt.transaction_id = transaction.id
    receipt.verification_status = "confirmed"

    await db.flush()

    branch_suffix = f" ({branch_name})" if branch_name else ""
    amt_fmt = f"Rp{int(total_amt):,}".replace(",", ".")
    return ReceiptConfirmationResponse(
        status="confirmed",
        receipt_id=receipt.id,
        transaction_id=transaction.id,
        transaction_number=transaction.transaction_number,
        total_amount=float(total_amt),
        message=f"Pengeluaran dari nota sebesar {amt_fmt}{branch_suffix} sudah masuk ke Buku Kas.",
    )


def _branch_scope_key(branch_id: Optional[str]) -> str:
    return f"branch:{branch_id}" if branch_id else "branch:all"


@router.get("/history", summary="Load latest saved AI chat conversation for active branch")
async def get_ai_chat_history(
    ctx: TenantContext = Depends(require_plan_feature("ai_assistant", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Returns the latest persisted AI conversation and ordered messages for the current user and branch."""
    scope_key = _branch_scope_key(ctx.branch_id)
    stmt = (
        select(Conversation)
        .where(
            Conversation.tenant_id == ctx.tenant_id,
            Conversation.user_id == ctx.user.id,
            Conversation.channel == "api",
        )
        .order_by(Conversation.updated_at.desc(), Conversation.created_at.desc())
    )
    if ctx.branch_id:
        stmt = stmt.where(Conversation.external_conversation_id == scope_key)
    else:
        stmt = stmt.where(
            (Conversation.external_conversation_id == scope_key)
            | (Conversation.external_conversation_id.is_(None))
        )

    conv = await db.scalar(stmt.limit(1))
    if not conv:
        return {
            "conversation_id": None,
            "branch_id": ctx.branch_id,
            "messages": [],
        }

    msg_rows = (
        await db.scalars(
            select(Message)
            .where(Message.conversation_id == conv.id)
            .order_by(Message.created_at.asc())
            .limit(120)
        )
    ).all()

    return {
        "conversation_id": conv.id,
        "branch_id": ctx.branch_id,
        "messages": [
            {
                "id": m.id,
                "sender": "user" if m.direction == "inbound" else "assistant",
                "text": m.content or "",
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in msg_rows
        ],
    }


@router.post("/history/reset", summary="Archive active AI chat thread and start fresh")
async def reset_ai_chat_history(
    ctx: TenantContext = Depends(require_plan_feature("ai_assistant", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Archives active web AI conversation(s) for the current user and branch so a fresh session starts."""
    scope_key = _branch_scope_key(ctx.branch_id)
    stmt = select(Conversation).where(
        Conversation.tenant_id == ctx.tenant_id,
        Conversation.user_id == ctx.user.id,
        Conversation.channel == "api",
    )
    if ctx.branch_id:
        stmt = stmt.where(Conversation.external_conversation_id == scope_key)
    else:
        stmt = stmt.where(
            (Conversation.external_conversation_id == scope_key)
            | (Conversation.external_conversation_id.is_(None))
        )

    convs = (await db.scalars(stmt)).all()
    for c in convs:
        c.channel = "api_archived"
    await db.flush()
    return {"status": "reset", "archived_count": len(convs)}


@router.post("/chat", response_model=AIChatResponse, summary="Send natural language message to MITRA Multi-Agent")
async def chat_with_mitra(
    data: AIChatRequest,
    ctx: TenantContext = Depends(require_plan_feature("ai_assistant", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """
    Submits a business operator instruction (e.g. 'Beli kopi 2 kg 170 ribu') to the LangGraph Multi-Agent pipeline.
    """
    conv_id = data.conversation_id or str(uuid.uuid4())
    scope_key = _branch_scope_key(ctx.branch_id)

    # Record inbound message
    inbound_msg = Message(
        id=str(uuid.uuid4()),
        conversation_id=conv_id,
        message_type="text",
        content=data.message,
        direction="inbound",
        status="processed",
    )
    # Ensure parent conversation exists and belongs to current tenant
    conv = await db.get(Conversation, conv_id)
    if conv and conv.tenant_id != ctx.tenant_id:
        raise EntityNotFoundException("Conversation", conv_id)
    if not conv:
        conv = Conversation(
            id=conv_id,
            tenant_id=ctx.tenant_id,
            user_id=ctx.user.id,
            channel="api",
            external_conversation_id=scope_key,
        )
        db.add(conv)
    else:
        if not conv.external_conversation_id:
            conv.external_conversation_id = scope_key
        conv.updated_at = utc_now()
    db.add(inbound_msg)

    # Execute LangGraph Multi-Agent (scoped to active branch when X-Branch-ID is sent)
    branch_name = ctx.branch.name if ctx.branch else None
    result = await run_mitra_agent(
        user_message=data.message,
        tenant_id=ctx.tenant_id,
        user_id=ctx.user.id,
        session=db,
        conversation_id=conv_id,
        user_role=ctx.role,
        branch_id=ctx.branch_id,
        branch_name=branch_name,
    )

    # Record outbound reply
    outbound_msg = Message(
        id=str(uuid.uuid4()),
        conversation_id=conv_id,
        message_type="text",
        content=result.get("final_response", ""),
        direction="outbound",
        status="sent",
    )
    db.add(outbound_msg)

    # Audit Agent Log
    agent_log = AgentLog(
        id=str(uuid.uuid4()),
        tenant_id=ctx.tenant_id,
        conversation_id=conv_id,
        agent_name=result.get("agent_name", "orchestrator"),
        intent=result.get("intent"),
        input_summary=data.message[:500],
        output_summary=result.get("final_response", "")[:500],
        execution_status="success",
    )
    db.add(agent_log)

    await db.flush()

    return AIChatResponse(
        response=result.get("final_response", ""),
        intent=result.get("intent", ""),
        agent=result.get("agent_name", ""),
        conversation_id=conv_id,
        requires_approval=result.get("requires_approval", False),
        approval_type=result.get("approval_type"),
        approval_reference_id=result.get("approval_reference_id"),
        data=result.get("agent_result"),
    )


@router.post("/chat/image", summary="Upload receipt or bill image for Gemini Vision OCR")
async def chat_with_receipt_image(
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require_plan_feature("ai_assistant", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """
    Processes an uploaded bill/receipt image, runs Gemini Vision OCR, and creates a draft receipt.
    """
    upload_dir = _resolve_receipt_upload_dir()
    os.makedirs(upload_dir, exist_ok=True)

    max_file_size = 5 * 1024 * 1024
    content = await file.read()
    if not content:
        raise ValidationException("File gambar tidak boleh kosong.")
    if len(content) > max_file_size:
        raise ValidationException("Ukuran file gambar maksimal 5 MB.")

    # Detect actual image format from magic bytes before writing to disk
    if content.startswith(b"\xff\xd8\xff"):
        real_ext = ".jpg"
    elif content.startswith(b"\x89PNG\r\n\x1a\n"):
        real_ext = ".png"
    elif len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        real_ext = ".webp"
    else:
        raise ValidationException("Format file tidak valid. Hanya gambar JPG, PNG, atau WEBP yang diizinkan.")

    safe_filename = f"{uuid.uuid4().hex}{real_ext}"
    saved_path = os.path.join(upload_dir, safe_filename)

    with open(saved_path, "wb") as f:
        f.write(content)

    # Extract OCR data via Gemini Vision; clean up orphaned file on validation failure
    vision_service = GeminiVisionService()
    try:
        extracted = await vision_service.extract_receipt(saved_path)
    except Exception:
        if os.path.exists(saved_path):
            try:
                os.remove(saved_path)
            except OSError:
                pass
        raise

    safe_original_name = os.path.basename(file.filename or f"receipt{real_ext}")[:255] or f"receipt{real_ext}"

    verification = await verify_receipt_against_db(
        db=db,
        tenant_id=ctx.tenant_id,
        total_amount=extracted.total_amount,
        store_name=extracted.store_name,
        branch_id=ctx.branch_id,
    )

    # Save to receipts table
    receipt = Receipt(
        id=str(uuid.uuid4()),
        tenant_id=ctx.tenant_id,
        image_path=saved_path,
        original_filename=safe_original_name,
        extracted_data=extracted.model_dump(),
        ocr_status="completed",
        verification_status="matched" if verification["is_recorded"] else "unverified",
    )
    db.add(receipt)
    await db.flush()

    # Real-time AI Fraud Guard check on uploaded receipt (duplicate & price mark-up)
    from app.services.fraud_detection_service import FraudDetectionService

    fraud_warnings = await FraudDetectionService(db).audit_uploaded_receipt(
        tenant_id=ctx.tenant_id,
        branch_id=ctx.branch_id,
        receipt_id=receipt.id,
        store_name=extracted.store_name,
        total_amount=extracted.total_amount,
        items=[item.model_dump() for item in extracted.items],
    )

    items_count = len(extracted.items)
    tot_fmt = f"Rp{int(extracted.total_amount):,}".replace(",", ".")
    verif_line = (
        f"**Catatan:** {verification['summary']}"
        if verification["is_recorded"]
        else f"{verification['summary']}\nMau sekalian aku catat pengeluaran ini ke Buku Kas?"
    )
    fraud_block = ""
    if fraud_warnings:
        warn_lines = "\n".join(f"- **{w['title']}**: {w['description']}" for w in fraud_warnings)
        fraud_block = f"\n\n**Peringatan AI Fraud Guard:**\n{warn_lines}"

    prompt_reply = (
        f"Aku baca nota dari **{extracted.store_name or 'Toko/Supplier'}** berisi "
        f"**{items_count} item** senilai **{tot_fmt}**.\n"
        f"{verif_line}{fraud_block}"
    )

    return {
        "receipt_id": receipt.id,
        "store_name": extracted.store_name,
        "transaction_date": extracted.transaction_date,
        "total_amount": extracted.total_amount,
        "items": [item.model_dump() for item in extracted.items],
        "confidence_score": extracted.confidence_score,
        "verification": verification,
        "fraud_warnings": [
            {
                "rule_code": w["rule_code"],
                "severity": w["severity"],
                "title": w["title"],
                "description": w["description"],
                "estimated_loss": float(w["estimated_loss"]),
            }
            for w in fraud_warnings
        ],
        "reply_message": prompt_reply,
    }


@router.post("/chat/image/{receipt_id}/confirm", response_model=ReceiptConfirmationResponse, summary="Confirm and record verified receipt as expense")
async def confirm_receipt_expense(
    receipt_id: str,
    ctx: TenantContext = Depends(require_plan_feature("ai_assistant", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """
    Confirms an OCR-processed receipt and converts it into a permanent expense transaction.
    """
    receipt = await db.get(Receipt, receipt_id)
    if not receipt or receipt.tenant_id != ctx.tenant_id:
        raise EntityNotFoundException("Receipt", receipt_id)

    return await confirm_receipt_record(
        db,
        receipt,
        ctx.tenant_id,
        ctx.user.id,
        branch_id=ctx.branch_id,
        branch_name=ctx.branch.name if ctx.branch else None,
    )


@router.get("/receipts/{receipt_id}/image", summary="Download tenant-owned receipt image")
async def get_receipt_image(
    receipt_id: str,
    ctx: TenantContext = Depends(require_plan_feature("ai_assistant", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Serves receipt image strictly to authenticated members of the owning tenant."""
    receipt = await db.get(Receipt, receipt_id)
    if not receipt or receipt.tenant_id != ctx.tenant_id:
        raise EntityNotFoundException("Receipt", receipt_id)

    base_dir = os.path.realpath(_resolve_receipt_upload_dir())
    resolved_path = os.path.realpath(receipt.image_path)
    if not resolved_path.startswith(base_dir + os.sep) or not os.path.isfile(resolved_path):
        raise EntityNotFoundException("ReceiptImage", receipt_id)

    return FileResponse(path=resolved_path, filename=receipt.original_filename)
