from decimal import Decimal
from typing import Any, Dict, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from app.repositories.supplier_repo import SupplierRepository
from app.schemas.supplier import PurchaseOrderCreate, PurchaseOrderItemCreate
from app.services.inventory_service import InventoryService
from app.services.supplier_service import SupplierService


async def create_po_draft_tool(
    session: AsyncSession,
    tenant_id: str,
    user_id: str,
    product_name: Optional[str] = None,
    quantity: float = 10.0,
    branch_id: Optional[str] = None,
    branch_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Creates a purchase order draft and marks it requiring owner approval."""
    sup_repo = SupplierRepository(session)
    suppliers = await sup_repo.list_by_tenant(tenant_id)
    if not suppliers:
        return {
            "status": "error",
            "message": "Belum ada supplier yang terdaftar di sistem. Daftarkan supplier terlebih dahulu.",
        }

    supplier = suppliers[0]
    inv_service = InventoryService(session)
    prods = await inv_service.list_products(tenant_id, branch_id=branch_id)
    if not prods:
        return {"status": "error", "message": "Belum ada produk untuk dilakukan restock."}

    target_prod = prods[0]
    if product_name:
        for p in prods:
            if product_name.lower() in p.name.lower():
                target_prod = p
                break

    clean_branch = (branch_name or "").strip()
    branch_suffix = (
        f" ({clean_branch})"
        if clean_branch and clean_branch.lower().startswith("cabang")
        else (f" (Cabang {clean_branch})" if clean_branch else "")
    )
    sup_service = SupplierService(session)
    po = await sup_service.create_purchase_order_draft(
        tenant_id=tenant_id,
        data=PurchaseOrderCreate(
            supplier_id=supplier.id,
            items=[
                PurchaseOrderItemCreate(
                    product_id=target_prod.id,
                    quantity=Decimal(str(quantity)),
                    unit_price=target_prod.purchase_price,
                )
            ],
            notes=f"Draft restock {target_prod.name}{branch_suffix} dibuat oleh AI",
        ),
        requested_by=user_id,
    )

    return {
        "status": "success",
        "requires_approval": True,
        "purchase_order_id": po.id,
        "order_number": po.order_number,
        "supplier_name": supplier.name,
        "product_name": target_prod.name,
        "quantity": quantity,
        "unit": target_prod.unit,
        "total_amount": float(po.total_amount),
    }


async def approve_po_tool(
    session: AsyncSession,
    tenant_id: str,
    user_id: str,
    po_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Approves a pending purchase order."""
    sup_service = SupplierService(session)
    if not po_id:
        pending_pos = await sup_service.repo.list_purchase_orders(tenant_id, status="PENDING_APPROVAL", limit=1)
        if not pending_pos:
            return {"status": "not_found", "message": "Tidak ada draft purchase order yang menunggu persetujuan."}
        po_id = pending_pos[0].id

    po = await sup_service.approve_purchase_order(tenant_id, po_id, approved_by=user_id)
    wa_note = (
        " dan pesan PO otomatis telah dikirim ke WhatsApp supplier."
        if po.status == "ORDERED"
        else " (hubungkan WhatsApp & isi nomor WA supplier untuk kirim PO otomatis)."
    )
    return {
        "status": "success",
        "order_number": po.order_number,
        "status_name": po.status,
        "message": f"Purchase Order {po.order_number} berhasil disetujui{wa_note}",
    }


async def reject_po_tool(
    session: AsyncSession,
    tenant_id: str,
    po_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Rejects/cancels the latest pending purchase order in the database."""
    sup_service = SupplierService(session)
    if not po_id:
        pending_pos = await sup_service.repo.list_purchase_orders(tenant_id, status="PENDING_APPROVAL", limit=1)
        if not pending_pos:
            return {"status": "not_found", "message": "Tidak ada draft purchase order yang menunggu persetujuan."}
        po_id = pending_pos[0].id

    po = await sup_service.reject_purchase_order(tenant_id, po_id)
    return {
        "status": "success",
        "order_number": po.order_number,
        "status_name": po.status,
        "message": f"Draft Purchase Order {po.order_number} telah dibatalkan.",
    }
