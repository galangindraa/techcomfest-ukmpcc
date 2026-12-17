import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { exportToExcel } from "@/lib/excel-export";

describe("Excel Export Utility (xlsx)", () => {
  it("throws an error when data is empty", () => {
    expect(() => exportToExcel([], "Test")).toThrow(
      "Tidak ada data untuk diekspor ke Excel."
    );
  });

  it("converts JSON data to XLSX worksheet format accurately", () => {
    const mockData = [
      { ID: 1, Nama: "Kopi Gula Aren", Harga: 18000 },
      { ID: 2, Nama: "Croissant Coklat", Harga: 24000 },
    ];

    const worksheet = XLSX.utils.json_to_sheet(mockData);
    expect(worksheet).toBeDefined();
    expect(worksheet["A1"].v).toBe("ID");
    expect(worksheet["B1"].v).toBe("Nama");
    expect(worksheet["C1"].v).toBe("Harga");
    expect(worksheet["B2"].v).toBe("Kopi Gula Aren");
    expect(worksheet["C2"].v).toBe(18000);
  });
});
