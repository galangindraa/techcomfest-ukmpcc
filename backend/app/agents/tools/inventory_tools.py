from decimal import Decimal
import re
from typing import Any, Dict, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from app.repositories.inventory_repo import InventoryRepository
from app.services.inventory_service import InventoryService
from app.utils.units import convert_quantity


async def get_stock_tool(
    session: AsyncSession,
    tenant_id: str,
    product_name: str,
    source_text: Optional[str] = None,
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Finds product by name or keyword and returns stock details (per-branch when branch_id is provided)."""
    inv_service = InventoryService(session)
    # Use InventoryService so per-branch stock overrides are resolved cleanly
    all_prods = await inv_service.list_products(tenant_id, branch_id=branch_id)
    clean_target = " ".join(product_name.lower().split())
    clean_target = {"beans": "biji kopi", "coffee beans": "biji kopi"}.get(clean_target, clean_target)

    if source_text:
        source = " ".join(source_text.casefold().split())
        # Prefer an explicit catalog product name written in the original message.
        explicit_matches = [p for p in all_prods if " ".join(p.name.casefold().split()) in source]
        if len(explicit_matches) == 1:
            target = explicit_matches[0]
            return {
                "status": "success",
                "product_id": target.id,
                "name": target.name,
                "current_stock": float(target.current_stock),
                "minimum_stock": float(target.minimum_stock),
                "unit": target.unit,
                "is_low": target.current_stock <= target.minimum_stock,
            }
        if len(explicit_matches) > 1:
            names = ", ".join(f"*{p.name}*" for p in explicit_matches)
            return {"status": "ambiguous", "message": f"Pesan cocok dengan beberapa produk: {names}. Sebutkan satu produk saja."}

        # Also recognize a distinctive product word when the message omits a
        # generic word from the catalog name ("biji arabika" -> "Biji Kopi Arabika").
        product_tokens = {
            p.id: set(re.findall(r"[a-z0-9]+", p.name.casefold()))
            for p in all_prods
        }
        token_counts: Dict[str, int] = {}
        for tokens in product_tokens.values():
            for token in tokens:
                token_counts[token] = token_counts.get(token, 0) + 1
        source_tokens = set(re.findall(r"[a-z0-9]+", source))
        distinctive_matches = [
            p for p in all_prods
            if any(token_counts[token] == 1 and token in source_tokens for token in product_tokens[p.id])
        ]
        if len(distinctive_matches) == 1:
            target = distinctive_matches[0]
            return {
                "status": "success",
                "product_id": target.id,
                "name": target.name,
                "current_stock": float(target.current_stock),
                "minimum_stock": float(target.minimum_stock),
                "unit": target.unit,
                "is_low": target.current_stock <= target.minimum_stock,
            }
        if len(distinctive_matches) > 1:
            names = ", ".join(f"*{p.name}*" for p in distinctive_matches)
            return {"status": "ambiguous", "message": f"Pesan cocok dengan beberapa produk: {names}. Sebutkan satu produk saja."}

        # If the model dropped a distinguishing word (e.g. Arabika), use generic
        # words from the original message so we ask instead of guessing a variant.
        for generic in ("biji kopi", "biji", "coffee beans", "beans", "kopi", "stok", "produk"):
            if generic in source:
                clean_target = {"beans": "biji kopi", "coffee beans": "biji kopi", "biji": "biji"}.get(generic, generic)
                if clean_target in ("stok", "produk"):
                    clean_target = ""
                break

    if not clean_target:
        if all_prods:
            lines = ["**Daftar Stok Saat Ini:**\n"]
            serialized = []
            for idx, p in enumerate(all_prods[:15], 1):
                is_low = p.current_stock <= p.minimum_stock
                warn = " **(Menipis)**" if is_low else ""
                lines.append(f"{idx}. **{p.name}**: **{float(p.current_stock):g} {p.unit}**{warn}")
                serialized.append({
                    "product_id": p.id,
                    "name": p.name,
                    "current_stock": float(p.current_stock),
                    "minimum_stock": float(p.minimum_stock),
                    "unit": p.unit,
                    "is_low": is_low,
                })
            return {"status": "success_multi", "message": "\n".join(lines), "items": serialized}
        return {"status": "not_found", "message": "Belum ada produk atau bahan baku yang tercatat di toko ini."}

    exact_matches = [p for p in all_prods if " ".join(p.name.lower().split()) == clean_target]
    matches = exact_matches or [p for p in all_prods if clean_target in p.name.lower() or p.name.lower() in clean_target]
    if len(matches) > 1:
        lines = [f"**Daftar Stok Terkait '{clean_target or product_name}':**\n"]
        serialized = []
        for idx, p in enumerate(matches, 1):
            is_low = p.current_stock <= p.minimum_stock
            warn = " **(Menipis)**" if is_low else ""
            lines.append(f"{idx}. **{p.name}**: **{float(p.current_stock):g} {p.unit}**{warn}")
            serialized.append({
                "product_id": p.id,
                "name": p.name,
                "current_stock": float(p.current_stock),
                "minimum_stock": float(p.minimum_stock),
                "unit": p.unit,
                "is_low": is_low,
            })
        return {"status": "success_multi", "message": "\n".join(lines), "items": serialized}
    target = matches[0] if matches else None

    if not target:
        return {"status": "not_found", "message": f"Produk dengan nama '{product_name or clean_target}' tidak ditemukan di sistem."}

    return {
        "status": "success",
        "product_id": target.id,
        "name": target.name,
        "current_stock": float(target.current_stock),
        "minimum_stock": float(target.minimum_stock),
        "unit": target.unit,
        "is_low": target.current_stock <= target.minimum_stock,
    }


async def add_stock_tool(
    session: AsyncSession,
    tenant_id: str,
    user_id: str,
    product_name: str,
    quantity: float,
    unit: str = "kg",
    reference_id: Optional[str] = None,
    movement_type: str = "MANUAL_IN",
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Increases product stock and records an audit movement (scoped to branch when provided)."""
    service = InventoryService(session)
    stock_info = await get_stock_tool(session, tenant_id, product_name, branch_id=branch_id)
    if stock_info.get("status") in ("ambiguous", "success_multi"):
        if stock_info.get("status") == "success_multi":
            names = ", ".join(f"*{it['name']}*" for it in stock_info.get("items", [])[:6])
            return {
                "status": "ambiguous",
                "message": f"Ada beberapa produk yang cocok ({names}). Sebutkan nama produk yang lebih spesifik untuk menambah stok.",
            }
        return stock_info
    if stock_info.get("status") == "not_found":
        # Create product automatically if not existing
        from app.schemas.inventory import ProductCreate
        new_prod = await service.create_product(
            tenant_id,
            ProductCreate(
                name=product_name.title(),
                category="raw_material",
                product_type="raw_material",
                unit=unit,
                initial_stock=Decimal("0.000"),
                minimum_stock=Decimal("1.000"),
            ),
            branch_id=branch_id,
        )
        product_id = new_prod.id
        prod_name = new_prod.name
        prod_unit = new_prod.unit
    else:
        product_id = stock_info["product_id"]
        prod_name = stock_info["name"]
        prod_unit = stock_info["unit"]

    converted_qty = convert_quantity(Decimal(str(quantity)), unit, prod_unit)
    mov = await service.add_stock(
        product_id=product_id,
        tenant_id=tenant_id,
        quantity=converted_qty,
        user_id=user_id,
        notes=f"Penambahan stok melalui AI ({quantity} {unit})",
        movement_type=movement_type,
        reference_type="transaction" if reference_id else "manual",
        reference_id=reference_id,
        branch_id=branch_id,
    )
    return {
        "status": "success",
        "product_name": prod_name,
        "added_quantity": float(mov.quantity),
        "new_stock": float(mov.new_stock),
        "unit": prod_unit,
    }


async def reduce_stock_tool(
    session: AsyncSession,
    tenant_id: str,
    user_id: str,
    product_name: str,
    quantity: float,
    unit: str = "kg",
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Reduces product stock and records an audit movement (scoped to branch when provided)."""
    service = InventoryService(session)
    stock_info = await get_stock_tool(session, tenant_id, product_name, branch_id=branch_id)
    if stock_info.get("status") != "success":
        return stock_info

    try:
        prod_unit = stock_info["unit"]
        converted_qty = convert_quantity(Decimal(str(quantity)), unit, prod_unit)
        mov = await service.reduce_stock(
            product_id=stock_info["product_id"],
            tenant_id=tenant_id,
            quantity=converted_qty,
            user_id=user_id,
            notes=f"Pengurangan stok melalui AI ({quantity} {unit})",
            movement_type="MANUAL_OUT",
            branch_id=branch_id,
        )
        return {
            "status": "success",
            "product_name": stock_info["name"],
            "reduced_quantity": float(mov.quantity),
            "remaining_stock": float(mov.new_stock),
            "unit": prod_unit,
        }
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


async def get_low_or_depleted_stock_tool(
    session: AsyncSession,
    tenant_id: str,
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Returns all products whose current stock is <= minimum stock or critically low."""
    service = InventoryService(session)
    all_products = await service.list_products(tenant_id, branch_id=branch_id)
    low_products = [p for p in all_products if p.current_stock <= p.minimum_stock]
    preds = await service.predict_depletion(tenant_id, days_ahead=7, branch_id=branch_id)
    pred_map = {p.product_id: p for p in preds}

    items = []
    for p in low_products:
        pred = pred_map.get(p.id)
        days_left = pred.estimated_days_left if pred else None
        items.append({
            "product_id": p.id,
            "product_name": p.name,
            "product_type": p.product_type,
            "current_stock": float(p.current_stock),
            "minimum_stock": float(p.minimum_stock),
            "unit": p.unit,
            "is_exhausted": float(p.current_stock) <= 0.0 or (p.unit == "pcs" and float(p.current_stock) < 1.0),
            "days_left": days_left,
        })
    return {"status": "success", "items": items}


async def predict_stock_tool(
    session: AsyncSession,
    tenant_id: str,
    days_ahead: int = 7,
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Analyzes consumption velocity and predicts depletion within N days."""
    service = InventoryService(session)
    predictions = await service.predict_depletion(tenant_id, days_ahead, branch_id=branch_id)
    items = []
    for p in predictions:
        items.append({
            "product_name": p.product_name,
            "current_stock": float(p.current_stock),
            "unit": p.unit,
            "daily_consumption": float(p.average_daily_consumption),
            "estimated_days_left": p.estimated_days_left,
            "will_deplete": p.will_deplete_in_window,
            "reorder_qty": float(p.recommended_reorder_quantity),
            "alert_level": p.alert_level,
            "message": p.message,
        })
    return {"status": "success", "days_ahead": days_ahead, "predictions": items}
