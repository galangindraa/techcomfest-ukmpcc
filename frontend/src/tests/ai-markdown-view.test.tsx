import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AiMarkdownView } from "@/components/ai-markdown-view";

describe("AiMarkdownView", () => {
  it("renders bold markdown without infinite loop", () => {
    const html = renderToStaticMarkup(
      <AiMarkdownView content="Halo, saya MITRA AI (**Semua Cabang**). Cek `PO-001`." />
    );
    expect(html).toContain(">Semua Cabang</strong>");
    expect(html).toContain("<code");
    expect(html).not.toContain("**");
  });

  it("renders WhatsApp single-asterisk bold and numbered list cleanly without raw asterisks", () => {
    const sample = [
      "*Prediksi Kebutuhan Stok 7 Hari ke Depan (Cabang Pemalang):*",
      "",
      "1. *Americano*: sisa *0 porsi* (estimasi habis: *habis sekarang*, saran restock: *10 porsi*)",
      "2. *Kentang Goreng Frozen*: sisa *0 gr* (estimasi habis: *habis sekarang*, saran restock: *400 gr*)",
      "",
      "Ketik *'pesan stok <nama produk>'* jika ingin menyiapkan Purchase Order ke supplier.",
    ].join("\n");

    const html = renderToStaticMarkup(<AiMarkdownView content={sample} />);
    expect(html).toContain("<ol");
    expect(html).toContain(">Americano</strong>");
    expect(html).toContain(">0 porsi</strong>");
    expect(html).toContain(">Prediksi Kebutuhan Stok 7 Hari ke Depan (Cabang Pemalang):</strong>");
    expect(html).not.toContain("*");
  });
});
