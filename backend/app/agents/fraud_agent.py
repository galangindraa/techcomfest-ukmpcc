"""Fraud Audit Agent for MITRA Multi-Agent LangGraph pipeline."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.state import MITRAState
from app.services.fraud_detection_service import FraudDetectionService, _fmt_idr


CATEGORY_LABELS = {
    "INVENTORY_SHRINKAGE": "Kebocoran Stok & BOM",
    "CASHIER_ANOMALY": "Anomali Kasir & Void",
    "RECEIPT_FRAUD": "Mark-up / Nota Ganda",
    "CASH_LEAKAGE": "Anomali Kas & Biaya",
}

SEVERITY_LABELS = {
    "HIGH": "Risiko Tinggi",
    "MEDIUM": "Risiko Sedang",
    "LOW": "Risiko Rendah",
}


async def fraud_agent_node(state: MITRAState, session: AsyncSession) -> MITRAState:
    """Runs Hybrid Fraud Guard audit for the active branch and formats an actionable Markdown report."""
    tenant_id = state["tenant_id"]
    branch_id = state.get("branch_id")
    branch_name = state.get("branch_name")

    state["agent_name"] = "fraud_agent"

    service = FraudDetectionService(session)
    overview = await service.run_branch_audit(
        tenant_id=tenant_id,
        branch_id=branch_id,
        lookback_days=30,
    )
    await session.flush()

    scope_label = overview.get("branch_name") or branch_name or "Cabang Aktif"
    risk_score = overview.get("risk_score", 0)
    risk_level = overview.get("risk_level", "AMAN")
    open_count = overview.get("open_count", 0)
    est_loss = overview.get("estimated_total_loss", 0)
    alerts = [a for a in overview.get("alerts", []) if a.get("status") in {"OPEN", "INVESTIGATING"}]

    state["agent_result"] = {
        "risk_score": risk_score,
        "risk_level": risk_level,
        "open_count": open_count,
        "estimated_total_loss": est_loss,
        "branch_name": scope_label,
    }

    if not alerts:
        state["final_response"] = (
            f"**Laporan AI Fraud Guard ({scope_label})**\n\n"
            f"- **Skor Risiko Cabang:** {risk_score}/100 ({risk_level})\n"
            f"- **Temuan Aktif:** 0 anomali\n\n"
            f"{overview.get('ai_summary', 'Tidak ditemukan indikasi kecurangan atau kebocoran stok dalam 30 hari terakhir.')}"
        )
        return state

    lines = [
        f"**Laporan AI Fraud Guard ({scope_label})**",
        "",
        f"- **Skor Risiko Cabang:** {risk_score}/100 ({risk_level})",
        f"- **Temuan Aktif:** {open_count} indikasi anomali ({overview.get('high_count', 0)} tinggi, {overview.get('medium_count', 0)} sedang)",
        f"- **Estimasi Potensi Kebocoran:** {_fmt_idr(est_loss)}",
        "",
        f"{overview.get('ai_summary', '')}",
        "",
        "**Detail Temuan Prioritas:**",
    ]

    for idx, alert in enumerate(alerts[:5], start=1):
        sev = SEVERITY_LABELS.get(alert.get("severity", ""), alert.get("severity", ""))
        cat = CATEGORY_LABELS.get(alert.get("category", ""), alert.get("category", ""))
        loss_str = _fmt_idr(alert.get("estimated_loss", 0))
        lines.append(
            f"{idx}. **{alert.get('title')}** ({sev} | {cat} | Estimasi {loss_str})\n"
            f"   - *Bukti:* {alert.get('description')}\n"
            f"   - *Saran AI:* {alert.get('ai_explanation')}"
        )

    lines.append("")
    lines.append("Buka halaman **AI Fraud Guard (`/pos/fraud`)** untuk menandai status investigasi atau melihat bukti statistik lengkap.")

    state["final_response"] = "\n".join(lines)
    return state
