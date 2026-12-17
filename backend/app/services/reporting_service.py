import os
import uuid
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from typing import List, Optional
import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.repositories.inventory_repo import InventoryRepository
from app.repositories.tenant_repo import TenantRepository
from app.repositories.transaction_repo import TransactionRepository
from app.schemas.reporting import (
    ExpenseBreakdownResponse,
    PeriodicReportResponse,
    TopSellingProductResponse,
)


WIB_TZ = timezone(timedelta(hours=7))


def _to_wib_dt(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).astimezone(WIB_TZ)
    return dt.astimezone(WIB_TZ)


def _wib_date_bounds_to_utc_naive(start_d, end_d) -> tuple[datetime, datetime]:
    start_utc = datetime.combine(start_d, time.min, tzinfo=WIB_TZ).astimezone(timezone.utc).replace(tzinfo=None)
    end_utc = datetime.combine(end_d, time.max, tzinfo=WIB_TZ).astimezone(timezone.utc).replace(tzinfo=None)
    return start_utc, end_utc


class ReportingService:
    """Generates financial summaries, category breakdowns, and Excel exports."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.tx_repo = TransactionRepository(session)
        self.inv_repo = InventoryRepository(session)
        self.tenant_repo = TenantRepository(session)
        self.settings = get_settings()

    async def get_report_for_range(
        self,
        tenant_id: str,
        start_date: datetime,
        end_date: datetime,
        period_type: str = "custom",
        period_label: str = "Custom Period",
        branch_id: Optional[str] = None,
    ) -> PeriodicReportResponse:
        """Assembles a complete financial & sales report for the given date range."""
        agg = await self.tx_repo.get_financial_aggregate(tenant_id, start_date, end_date, branch_id=branch_id)
        breakdown_data = await self.tx_repo.get_expense_breakdown(tenant_id, start_date, end_date, branch_id=branch_id)
        top_products_data = await self.tx_repo.get_top_selling_products(
            tenant_id, start_date, end_date, limit=5, branch_id=branch_id
        )

        return PeriodicReportResponse(
            period_type=period_type,
            period_label=period_label,
            start_date=start_date,
            end_date=end_date,
            total_income=agg["total_income"],
            total_expense=agg["total_expense"],
            net_difference=agg["net_difference"],
            total_transactions=agg["income_count"] + agg["expense_count"],
            income_transactions_count=agg["income_count"],
            expense_transactions_count=agg["expense_count"],
            top_products=[TopSellingProductResponse(**p) for p in top_products_data],
            expense_breakdown=[ExpenseBreakdownResponse(**b) for b in breakdown_data],
        )

    async def get_daily_report(
        self,
        tenant_id: str,
        target_date: Optional[datetime] = None,
        branch_id: Optional[str] = None,
    ) -> PeriodicReportResponse:
        target_wib = _to_wib_dt(target_date) if target_date else datetime.now(WIB_TZ)
        start, end = _wib_date_bounds_to_utc_naive(target_wib.date(), target_wib.date())
        label = f"Laporan Harian ({target_wib.strftime('%d %B %Y')} WIB)"
        return await self.get_report_for_range(tenant_id, start, end, "daily", label, branch_id=branch_id)

    async def get_weekly_report(
        self,
        tenant_id: str,
        target_date: Optional[datetime] = None,
        branch_id: Optional[str] = None,
    ) -> PeriodicReportResponse:
        target_wib = _to_wib_dt(target_date) if target_date else datetime.now(WIB_TZ)
        week_start_date = target_wib.date() - timedelta(days=target_wib.weekday())
        week_end_date = week_start_date + timedelta(days=6)
        start, end = _wib_date_bounds_to_utc_naive(week_start_date, week_end_date)
        label = f"Laporan Mingguan ({week_start_date.strftime('%d %b')} - {week_end_date.strftime('%d %b %Y')} WIB)"
        return await self.get_report_for_range(tenant_id, start, end, "weekly", label, branch_id=branch_id)

    async def get_monthly_report(
        self,
        tenant_id: str,
        year: int,
        month: int,
        branch_id: Optional[str] = None,
    ) -> PeriodicReportResponse:
        first_day = datetime(year, month, 1).date()
        if month == 12:
            last_day = (datetime(year + 1, 1, 1) - timedelta(days=1)).date()
        else:
            last_day = (datetime(year, month + 1, 1) - timedelta(days=1)).date()
        start, end = _wib_date_bounds_to_utc_naive(first_day, last_day)
        label = f"Laporan Bulanan ({first_day.strftime('%B %Y')})"
        return await self.get_report_for_range(tenant_id, start, end, "monthly", label, branch_id=branch_id)

    async def export_excel_report(
        self,
        tenant_id: str,
        start_date: datetime,
        end_date: datetime,
        report_title: str = "Laporan Operasional Bisnis",
    ) -> str:
        """
        Builds a comprehensive multi-sheet Excel report formatted for UMKM.
        Returns the absolute filepath to the generated .xlsx file.
        """
        tenant = await self.tenant_repo.get_by_id(tenant_id)
        business_name = tenant.business_name if tenant else "MITRA Business"

        wb = openpyxl.Workbook()
        ws_summary = wb.active
        ws_summary.title = "Ringkasan Keuangan"

        # Styling
        header_fill = PatternFill(start_color="1F497D", end_color="1F497D", fill_type="solid")
        header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        title_font = Font(name="Calibri", size=16, bold=True, color="1F497D")
        bold_font = Font(name="Calibri", size=11, bold=True)
        thin_border = Border(
            left=Side(style="thin", color="D9D9D9"),
            right=Side(style="thin", color="D9D9D9"),
            top=Side(style="thin", color="D9D9D9"),
            bottom=Side(style="thin", color="D9D9D9"),
        )

        # 1. Summary Sheet
        ws_summary["A1"] = business_name
        ws_summary["A1"].font = title_font
        ws_summary["A2"] = f"{report_title} | Periode: {start_date.strftime('%d/%m/%Y')} - {end_date.strftime('%d/%m/%Y')}"
        ws_summary["A2"].font = Font(name="Calibri", size=10, italic=True)

        agg = await self.tx_repo.get_financial_aggregate(tenant_id, start_date, end_date)

        ws_summary["A4"] = "Metrik"
        ws_summary["B4"] = "Nilai (IDR)"
        ws_summary["A4"].fill = header_fill
        ws_summary["A4"].font = header_font
        ws_summary["B4"].fill = header_fill
        ws_summary["B4"].font = header_font

        metrics = [
            ("Total Pemasukan", float(agg["total_income"])),
            ("Total Pengeluaran", float(agg["total_expense"])),
            ("Selisih Pemasukan & Pengeluaran", float(agg["net_difference"])),
            ("Jumlah Transaksi Pemasukan", agg["income_count"]),
            ("Jumlah Transaksi Pengeluaran", agg["expense_count"]),
        ]

        row_idx = 5
        for label, val in metrics:
            ws_summary.cell(row=row_idx, column=1, value=label).font = bold_font if "Selisih" in label else None
            cell_val = ws_summary.cell(row=row_idx, column=2, value=val)
            if isinstance(val, (int, float)):
                cell_val.number_format = "#,##0.00" if isinstance(val, float) else "#,##0"
            row_idx += 1

        ws_summary.column_dimensions["A"].width = 35
        ws_summary.column_dimensions["B"].width = 25

        # 2. Transactions Sheet
        ws_tx = wb.create_sheet(title="Histori Transaksi")
        tx_headers = ["Nomor Transaksi", "Tanggal", "Tipe", "Kategori", "Metode Bayar", "Jumlah (IDR)", "Keterangan"]
        for col_idx, h in enumerate(tx_headers, 1):
            cell = ws_tx.cell(row=1, column=col_idx, value=h)
            cell.fill = header_fill
            cell.font = header_font

        txs = await self.tx_repo.list_by_tenant(tenant_id, start_date=start_date, end_date=end_date, limit=500)
        for t_idx, t in enumerate(txs, 2):
            ws_tx.cell(row=t_idx, column=1, value=t.transaction_number)
            ws_tx.cell(row=t_idx, column=2, value=_to_wib_dt(t.transaction_date).strftime("%Y-%m-%d %H:%M WIB"))
            ws_tx.cell(row=t_idx, column=3, value=t.transaction_type.upper())
            ws_tx.cell(row=t_idx, column=4, value=t.category)
            ws_tx.cell(row=t_idx, column=5, value=t.payment_method)
            c_amt = ws_tx.cell(row=t_idx, column=6, value=float(t.total_amount))
            c_amt.number_format = "#,##0.00"
            ws_tx.cell(row=t_idx, column=7, value=t.description or "")

        for col in ["A", "B", "C", "D", "E", "F", "G"]:
            ws_tx.column_dimensions[col].width = 20

        # Save workbook
        os.makedirs(self.settings.REPORT_DIR, exist_ok=True)
        filename = f"mitra_report_{tenant_id[:8]}_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.xlsx"
        filepath = os.path.join(self.settings.REPORT_DIR, filename)
        wb.save(filepath)
        return filepath
