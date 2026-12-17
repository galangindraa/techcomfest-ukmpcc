import * as XLSX from "xlsx";
import { RealTransaction } from "@/services/finance.service";
import { RealAttendance } from "@/services/attendance.service";
import { RealCustomer } from "@/services/customer.service";
import { RealVoucher } from "@/services/voucher.service";
import { POSProductItem } from "@/types/api";
import { formatDate } from "./utils";

/**
 * Generic Excel export helper using xlsx
 */
export function exportToExcel(
  data: Record<string, any>[],
  fileName: string,
  sheetName: string = "Data"
) {
  if (!data || data.length === 0) {
    throw new Error("Tidak ada data untuk diekspor ke Excel.");
  }

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  const safeFileName = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(workbook, safeFileName);
}

/**
 * Export Transactions to Excel
 */
export function exportTransactionsToExcel(transactions: RealTransaction[]) {
  const formatted = transactions.map((t, idx) => ({
    No: idx + 1,
    "ID Transaksi": t.id,
    Kategori: t.category,
    Tipe: t.transaction_type === "income" ? "Pemasukan" : "Pengeluaran",
    "Metode Pembayaran": t.payment_method?.toUpperCase() || "CASH",
    "Total (IDR)": Number(t.total_amount),
    Deskripsi: t.description || "-",
    Tanggal: formatDate(t.transaction_date || t.created_at),
  }));

  exportToExcel(formatted, `Laporan_Transaksi_${Date.now()}`, "Transaksi");
}

/**
 * Export Attendance Records to Excel
 */
export function exportAttendanceToExcel(records: RealAttendance[]) {
  const formatted = records.map((a, idx) => ({
    No: idx + 1,
    Tanggal: a.attendance_date || "-",
    "Nama Karyawan": a.employee_name,
    "Jam Masuk (WIB)": a.clock_in || "-",
    "Jam Pulang (WIB)": a.clock_out || "Belum Pulang",
    "Durasi Kerja": a.work_duration || "-",
    Status: a.status === "Pulang" ? "Sudah Pulang" : a.status || "Hadir",
    Catatan: a.notes || "-",
  }));

  exportToExcel(formatted, `Laporan_Absensi_${Date.now()}`, "Absensi");
}

/**
 * Export Products to Excel
 */
export function exportProductsToExcel(products: POSProductItem[]) {
  const formatted = products.map((p, idx) => ({
    No: idx + 1,
    "Nama Produk": p.name,
    Kategori: p.category || "General",
    "Harga Jual (IDR)": Number(p.price),
    Satuan: p.unit || "pcs",
    "Tipe Produk": p.product_type || "finished_good",
  }));

  exportToExcel(formatted, `Katalog_Produk_${Date.now()}`, "Produk");
}

/**
 * Export Customers to Excel
 */
export function exportCustomersToExcel(customers: RealCustomer[]) {
  const formatted = customers.map((c, idx) => ({
    No: idx + 1,
    "Nama Pelanggan": c.name,
    "Nomor WhatsApp": c.phone_number,
    "Tier Loyalty": c.membership_tier,
    "Poin Member": c.points,
    "Total Pesanan": c.total_orders,
    "Total Belanja (IDR)": Number(c.total_spent),
    "Tanggal Bergabung": formatDate(c.created_at),
  }));

  exportToExcel(formatted, `Data_Pelanggan_${Date.now()}`, "Pelanggan");
}

/**
 * Export Vouchers to Excel
 */
export function exportVouchersToExcel(vouchers: RealVoucher[]) {
  const formatted = vouchers.map((v, idx) => ({
    No: idx + 1,
    "Kode Voucher": v.code,
    "Judul Promosi": v.title,
    "Tipe Diskon": v.discount_type === "PERCENT" ? "Persen (%)" : "Nominal (Rp)",
    "Nilai Diskon": Number(v.discount_value),
    "Min. Belanja (IDR)": Number(v.min_order),
    "Maks. Diskon (IDR)": v.max_discount ? Number(v.max_discount) : "Tidak Terbatas",
    "Jumlah Terpakai": v.usage_count,
    Status: v.is_active ? "Aktif" : "Nonaktif",
  }));

  exportToExcel(formatted, `Daftar_Voucher_${Date.now()}`, "Voucher");
}
